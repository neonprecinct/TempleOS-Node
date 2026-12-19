"use strict";
// Exercise the packaged server, the actual Wasm compiler, and a separate
// TempleOS prompt. This only ever uses a temporary home directory.
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const {spawn,spawnSync}=require("node:child_process");
const {once}=require("node:events");
const cwd=path.join(__dirname,"..");
const temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),"templedb-test-"));
function launch(home,args=[]) {
  return new Promise((resolve,reject)=>{
    const p=spawn(process.execPath,["server.cjs",...args],{cwd,env:{...process.env,HOME:home,PORT:"0"}});
    let log="";
    const timeout=setTimeout(()=>{p.kill();reject(Error("Startup timeout. "+log));},30000);
    p.stderr.on("data",b=>log+=b);
    p.on("error",reject);
    p.on("exit",()=>{clearTimeout(timeout);reject(Error("Server quit. "+log));});
    p.stdout.on("data",b=>{
      log+=b;
      const found=log.match(/http:\/\/127\.0\.0\.1:\d+/);
      if(found){
        clearTimeout(timeout);
        resolve({
          get:(route,options)=>fetch(found[0]+route,options),
          async close(){if (p.exitCode!==null)return;const ended=once(p,"exit");p.kill("SIGTERM");await ended;}
        });
      }
    });
  });
}
function write(method,version,data){
  return {method,headers:{"Content-Type":"application/json","If-Match":version},body:data?JSON.stringify(data):undefined};
}

test("Real guest queries, concurrent edits, restart, source and Linux bridge",async t=>{
  const home=temp(),dir=path.join(home,"TempleOS"),file=path.join(dir,"TempleDB.TXT");
  fs.mkdirSync(dir,{mode:0o700});
  fs.writeFileSync(path.join(dir,"notes2.TXT"),"Unrelated personal data");
  let app=await launch(home);
  t.after(async()=>{await app.close();fs.rmSync(home,{recursive:true,force:true});});
  let response=await app.get("/");
  assert.match(await response.text(),/TempleOS Library/);
  const data=await (await app.get("/api/entries")).json();
  assert.equal(data.rows.length,18);
  assert.equal(data.ms>0,true);
  const games=await (await app.get("/api/entries?category=2&q=mAZe")).json();
  assert.deepEqual(games.rows.map(e=>e.title),["Maze"]);
  assert.equal((await (await app.get("/api/entries?category=1&q=mAZe")).json()).rows.length,0);
  assert.match((await (await app.get("/api/entries/1/source")).json()).text,/#define ATTR/);
  assert.equal((await app.get("/api/entries/100/source")).status,404);
  assert.equal((await app.get("/api/entries",{headers:{Origin:"https://invalid.example"}})).status,403);
  const op="/api/entries";
  const item={category:3,icon:3,title:"A test 𝄞",saved:true,path:"T:/Home/Linux/notes2.TXT",
    summary:'Hello back!\n"quotes"\tDel("Linux/*"); <b>text</b>'};
  const race=await Promise.all([app.get(op,write("POST",data.version,item)),app.get(op,write("POST",data.version,item))]);
  assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  const created=await race.find(x=>x.status===201).json();
  assert.equal(created.id,19);
  const endpoint=op+"/"+created.id;
  assert.equal((await app.get(endpoint+"/source")).status,404);
  const inspection=await (await app.get("/api/database")).json();
  assert.match(inspection.holyC,/FileRead/);
  assert.match(inspection.holyC,/FileWrite/);
  assert.equal(inspection.raw,fs.readFileSync(file,"ascii"));
  assert.doesNotMatch(inspection.raw,/Unrelated personal data/);
  assert.equal(fs.statSync(file).mode&0o777,0o600);
  await app.close();
  const probe=spawnSync(process.execPath,["prompt.cjs","--mount"],{cwd,env:{...process.env,HOME:home},
    input:'Type("T:/Home/Linux/TempleDB.TXT");\n',encoding:"utf8",timeout:30000});
  assert.equal(probe.status,0,probe.stderr);
  assert.match(probe.stdout,/Hello back!/);
  app=await launch(home);
  const result=await (await app.get(op+"?saved=1&q="+encodeURIComponent("𝄞"))).json();
  assert.equal(result.rows.length,1);
  assert.equal(result.rows[0].summary,item.summary);
  assert.equal(result.rows[0].title,item.title);
  const edited=await app.get(endpoint,write("PUT",result.version,{...item,title:"Revised"}));
  assert.equal(edited.status,200);
  const rev=(await edited.json()).version;
  assert.equal((await (await app.get(endpoint)).json()).rows[0].title,"Revised");
  const raw=fs.readFileSync(file,"utf8");
  fs.writeFileSync(file,"invalid file\n");
  assert.equal((await app.get(op)).status,409);
  assert.equal(fs.readFileSync(file,"utf8"),"invalid file\n");
  fs.writeFileSync(file,raw.replace("Revised","Linux edit"));
  assert.equal((await app.get(endpoint,write("DELETE",rev))).status,409);
  const update=await (await app.get(endpoint)).json();
  assert.equal(update.rows[0].title,"Linux edit");
  assert.equal((await app.get(endpoint,write("DELETE",update.version))).status,200);
  assert.equal((await app.get(endpoint)).status,404);
  assert.equal(fs.readFileSync(path.join(dir,"notes2.TXT"),"utf8"),"Unrelated personal data");
  assert.doesNotMatch(fs.readFileSync(file,"utf8"),/Linux edit/);
});

test("Optional empty catalog can accept a first entry",async t=>{
  const home=temp(),app=await launch(home,["--empty"]);
  t.after(async()=>{await app.close();fs.rmSync(home,{recursive:true,force:true});});
  const first=await (await app.get("/api/entries")).json();
  assert.deepEqual(first.rows,[]);
  const entry={title:"First",category:1,icon:0,saved:false,path:"",summary:""};
  const res=await app.get("/api/entries",write("POST",first.version,entry));
  assert.equal(res.status,201);
  assert.equal((await res.json()).id,1);
  assert.equal((await (await app.get("/api/entries/1")).json()).rows[0].title,"First");
});

test("HTTP sync shows the guest acknowledgment and reports read-only saves honestly",async t=>{
  const home=temp(),app=await launch(home);
  t.after(async()=>{await app.close();fs.rmSync(home,{recursive:true,force:true});});
  const file=path.join(home,"TempleOS","TempleDB.TXT");
  const before=fs.readFileSync(file,"ascii"),changed=before.replace("Maze\t","From Linux\t");
  fs.writeFileSync(file,changed);
  const res=await app.get("/api/sync",write("POST","",{}));
  assert.equal(res.status,200);
  const {sync}=await res.json();
  assert.equal(sync.state,"imported");assert.equal(sync.ack,2);
  const live=async()=>(await (await app.get("/api/live")).json()).recent[0];
  assert.equal((await live()).ticket,sync.ticket);
  const entry=await (await app.get("/api/entries/1")).json();
  assert.equal(entry.rows[0].title,"From Linux");
  fs.chmodSync(file,0o400);
  const save=()=>app.get("/api/entries/1",write("PUT",entry.version,{...entry.rows[0],title:"Guest edit"}));
  assert.equal((await save()).status,503);
  assert.equal(fs.readFileSync(file,"ascii"),changed);
  const failure=await live();
  assert.equal(failure.sync.ack,null);assert.equal(failure.failed,true);
  fs.chmodSync(file,0o600);
  const retry=await save();
  assert.equal(retry.status,200);
  assert.equal((await retry.json()).sync.ack,4);
  assert.match(fs.readFileSync(file,"ascii"),/Guest edit\t/);
  assert.equal((await live()).sync.state,"saved");
});
