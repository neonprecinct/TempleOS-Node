"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {createHash}=require("node:crypto");
const {headless}=require("../prompt.cjs");
const {liveTrace}=require("../trace.cjs");
const {createStore}=require("../store.js");
const catalog=require("../catalog.json");
const source=fs.readFileSync(path.join(__dirname,"..","TempleDB.HC"),"ascii");
const version=b=>createHash("sha256").update(b).digest("hex").slice(0,20);

function fixture(hc=source,initial=null){
  const vm=headless(),engine=Buffer.from(hc),trace=liveTrace(engine);
  let inside=false;
  const events=[];
  const evaluate=vm.evaluate;
  vm.evaluate=(cmd,device)=>{
    inside=true;
    try{return evaluate(cmd,device);}finally{inside=false;}
  };
  const folder={
    bytes:initial,
    hostRead(name){
      assert(inside,"A host read escaped the HolyC invocation");
      assert.equal(name,"TempleDB.TXT");
      events.push("read");
      return folder.bytes;
    },
    save(name,data,expected){
      assert(inside,"A host write escaped the HolyC invocation");
      assert.equal(name,"TempleDB.TXT");
      events.push("write");
      if(folder.fail)throw Error("Disk error");
      if(folder.race){folder.bytes=folder.race;folder.race=null;}
      if(expected && !expected.equals(folder.bytes))return "conflict";
      folder.bytes=Buffer.from(data);
    },
    close(){}
  };
  const db=createStore({folder,vm,trace,catalog,engine,version});
  return {vm,folder,db,events,latest:()=>db.live().recent[0]};
}

test("HolyC initiates creation, reads, explicit refresh, import and save",()=>{
  const {vm,folder,db,events,latest}=fixture();
  assert.deepEqual(events,["read","write"]);
  assert.equal(latest().sync.state,"created");
  assert.equal(latest().sync.ack,3);
  const first=db.query({q:"Maze"});
  assert.equal(first.sync.ack,1);
  assert.equal(first.sync.state,"current");
  assert.equal(first.sync.ticket,latest().ticket);
  const old=folder.bytes;
  folder.bytes=Buffer.from(old.toString().replace("Maze\t","Maze 2\t"));
  assert.deepEqual(vm.get("TempleDB.TXT"),old);
  const pulled=db.sync();
  assert.equal(pulled.sync.ack,2);
  assert.equal(pulled.sync.state,"imported");
  assert.deepEqual(vm.get("TempleDB.TXT"),folder.bytes);
  assert.notEqual(first.version,pulled.version);
  assert.equal(latest().op,"SYNC");
  assert.equal(db.sync().sync.ack,1);
  assert.deepEqual(events,["read","write","read","read","read"]);
  const updated=db.change("UPDATE",1,{...first.rows[0],title:"Maze 3"},pulled.version);
  assert.equal(updated.sync.ack,4);
  assert.equal(updated.sync.state,"saved");
  assert.match(folder.bytes.toString(),/Maze 3\t/);
  assert.deepEqual(folder.bytes,vm.get("TempleDB.TXT"));
  assert.deepEqual(events.slice(-2),["read","write"]);
  assert.equal(latest().sync.ticket,updated.sync.ticket);
});

test("Write failure and a late Linux edit cause a guest rollback with no success acknowledgment",()=>{
  const {vm,folder,db,latest}=fixture();
  const original=folder.bytes;
  folder.fail=true;
  assert.throws(()=>db.change("DELETE",1,null,version(original)),e=>e.status===503);
  assert.equal(latest().sync.state,"failed");
  assert.equal(latest().sync.ack,null);
  assert.deepEqual(vm.get("TempleDB.TXT"),original);
  assert.deepEqual(folder.bytes,original);
  folder.fail=false;
  folder.race=Buffer.from(original.toString().replace("Maze\t","From Linux\t"));
  assert.throws(()=>db.change("DELETE",1,null,version(original)),e=>e.status===409);
  assert.equal(latest().failed,true);
  assert.deepEqual(vm.get("TempleDB.TXT"),original);
  assert.match(folder.bytes.toString(),/From Linux\t/);
  assert.equal(db.query({q:"From Linux"}).sync.state,"imported");
  assert.equal(db.query({q:"From Linux"}).rows.length,1);
  folder.bytes=null;
  assert.throws(()=>db.sync(),e=>e.status===409);
  assert.equal(folder.bytes,null);
  assert.equal(latest().sync.state,"failed");
});

test("No host fallback if the HolyC push is removed",()=>{
  const sample=fixture().folder.bytes;
  const muted=source.replace("if (DbSync(1,0)!=4)","if (0)");
  assert.notEqual(muted,source);
  const {db,folder,events,latest}=fixture(muted,sample);
  assert.throws(()=>db.change("DELETE",1,null,version(sample)),/acknowledgment/);
  assert.equal(latest().sync.state,"failed");
  assert.deepEqual(folder.bytes,sample);
  assert.equal(events.includes("write"),false);
  assert.equal(db.query({q:"Maze"}).rows.length,1);
});

test("The service accepts only the exact L: file path",()=>{
  const vm=headless();
  const calls=[];
  const device={read(){calls.push("read");return Buffer.from("123456789012");},
    write(bytes){calls.push(bytes.toString());}};
  vm.put("Check.HC",`I64 Probe() {
  I64 n=0;
  U8 *p=FileRead("L:/TempleDB.TXT",&n);
  FileWrite("L:/notes.TXT",p,n);
  FileWrite("L:/TempleDB.TXT.bak",p,n);
  FileWrite("L:/TempleDB.TXT",p,n);
  Free(p);
  return n;
}
Probe();`);
  assert.equal(vm.evaluate('#include "Linux/Check.HC";',device),12);
  assert.deepEqual(calls,["read","123456789012"]);
});

test("A published edit with a bad guest response is reported as unconfirmed",()=>{
  const altered=source.replace("sync=4;","sync=1;");
  assert.notEqual(altered,source);
  const {db,folder,latest}=fixture(altered);
  const first=db.query({q:"Maze"});
  assert.throws(()=>db.change("UPDATE",1,{...first.rows[0],title:"Maze 2"},first.version),
    /acknowledgment/);
  assert.match(folder.bytes.toString(),/Maze 2\t/);
  assert.equal(latest().sync.state,"unconfirmed");
  assert.equal(latest().sync.ack,null);
  assert.equal(db.query({q:"Maze 2"}).rows.length,1);
});
