"use strict";
// Static build only. Each tab boots one headless TempleOS Wasm guest.
// Store the RedSea table and the last twelve checked traces in IndexedDB.
importScripts("./store.js","./trace.js","./activity.js");

async function asset(name){
  const res=await fetch(new URL(name,self.location.href));
  if(!res.ok) throw Error("Missing "+name+" ("+res.status+")");
  return new Uint8Array(await res.arrayBuffer());
}
async function unzip(data){
  const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function guest(){
  const bytes=await asset("runtime.bin");
  const kernel=await WebAssembly.compile(bytes[0]===31?await unzip(bytes):bytes);
  const volume=await unzip(WebAssembly.Module.customSections(kernel,"temple.volume.gz")[0]);
  let os,entry,answer,depth=0;
  function resume(){return answer=entry(0n,0n,0n,0n,0n,0n,0n);}
  function execute(ptr,size){
    const parent=entry;
    depth++;
    try{
      const code=new WebAssembly.Module(new Uint8Array(os.memory.buffer,ptr,size));
      entry=new WebAssembly.Instance(code,{h:{svc:os.svc}}).exports.f;
      return resume();
    }finally{if(--depth)entry=parent;}
  }
  const browser={execute,resume,sin:Math.sin,cos:Math.cos,
    clock:()=>performance.now(),date:()=>(BigInt(Date.now())<<32n)/86400000n+(719527n<<32n)};
  os=new WebAssembly.Instance(kernel,{browser,math:Math}).exports;
  new Uint8Array(os.memory.buffer).set(volume,os.mount());
  os.resize(640,480);
  os.key(110);os.key(110);os.key(324);os.key(323);
  const encoder=new TextEncoder();
  const root="T:/Home/Linux";
  // Program.h service numbers in this specific Wasm port.
  const call=(service,a,b=0n,c=0n)=>os.svc(service,a,b,c,0n,0n,0n);
  function file(op,filename,content){
    const name=encoder.encode(filename);
    const data=typeof content==="string"?encoder.encode(content):content;
    const size=(data?.length||0)+name.length+10;
    const p=call(165n,BigInt(size));
    if(!p)throw Error("Out of guest memory.");
    let src;
    try{
      const buf=new Uint8Array(os.memory.buffer,Number(p),size);
      buf.set(name,8);
      const fileName=p+8n;
      if(op==="mkdir"){
        if(call(36n,fileName)!==1n)throw Error("Could not create the guest folder.");
      }else if(op==="write"){
        buf.set(data,name.length+9);
        if(!call(34n,fileName,p+BigInt(name.length+9),BigInt(data.length)))throw Error("Guest write failed.");
      }else{
        src=call(33n,fileName,p);
        const n=Number(new DataView(buf.buffer,buf.byteOffset,8).getBigUint64(0,true));
        if(!src || n>262144)throw Error("Guest read failed.");
        return new Uint8Array(os.memory.buffer,Number(src),n).slice();
      }
    }finally{
      if(src)call(177n,src);
      call(177n,p);
    }
  }
  file("mkdir",root);
  return {
    put(name,content){file("write",root+"/"+name,content);},
    get(name){return file("read",root+"/"+name);},
    readSource(name){return file("read",name);},
    evaluate(line){
      if(line!=='#include "Linux/Engine.HC";')throw Error("Unsupported operation");
      answer=undefined;
      for(const ch of line)os.key(ch.charCodeAt(0));
      os.key(13);
      if(typeof answer!=="bigint" || os.inputWaiting() || os.running())throw Error("HolyC did not finish.");
      return Number(answer);
    }
  };
}

const versions=new WeakMap();
function version(bytes){
  if(!versions.has(bytes))versions.set(bytes,crypto.randomUUID());
  return versions.get(bytes);
}
function route(db,{url,options={}}){
  const path=new URL(url,"https://local.invalid/"),p=path.searchParams;
  const method=options.method||"GET";
  if(method==="GET"){
    if(path.pathname==="/database")return db.info();
    if(path.pathname==="/entries")return db.query({category:+p.get("category"),saved:p.get("saved")==="1",q:p.get("q")||""});
    const s=path.pathname.match(/^\/entries\/([1-9][0-9]*)\/source$/);
    if(s)return db.source(+s[1]);
  }
  const m=path.pathname.match(/^\/entries(?:\/([1-9][0-9]*))?$/);
  const op={POST:"INSERT",PUT:"UPDATE",DELETE:"DELETE"}[method];
  if(m&&op)return db.change(op,Number(m[1]||0),options.body?JSON.parse(options.body):null,options.headers["If-Match"]);
  throw Error("Unknown operation");
}
let runtime,db,current,dirty,recorded;
// IndexedDB serializes transactions, including between tabs. Only acknowledge
// a web edit after the browser commits the new bytes from the guest.
function transact({disk,vm,catalog,engine},request){
  return new Promise((resolve,reject)=>{
    const tx=disk.transaction("disk","readwrite");
    const store=tx.objectStore("disk");
    let answer,problem;
    // A failed transaction must publish neither the edit nor a success trace.
    tx.oncomplete=()=>{resolve(answer);};
    tx.onabort=()=>{db=null;reject(problem||tx.error||Error("Could not save browser data."));};
    const history=store.get(TempleActivity.key);
    store.get("TempleDB.TXT").onsuccess=event=>{
      current=event.target.result;
      dirty=false;recorded=null;
      try{
        if(!db)db=TempleStore.createStore({
          vm,catalog,engine,version,
          trace:TempleTrace.liveTrace(engine,event=>{ recorded=event; }),
          folder:{hostRead:()=>current,save:(_,data)=>{dirty=true;current=data;},close(){}}
        });
        answer=route(db,request);
        if(dirty)store.put(current,"TempleDB.TXT");
        if(recorded){
          // The initial SELECT can also seed the catalog. Only edits are user saves.
          recorded.sync={state:dirty && recorded.op!=="SELECT"?"stored":"checked",bytes:current.length};
          store.put([recorded,...(history.result||[])].slice(0,12),TempleActivity.key);
        }
      }catch(e){
        problem=e;
        tx.abort();
      }
    };
  });
}
async function boot(){
  const [disk,vm,catalog,engine]=await Promise.all([TempleActivity.open(),guest(),asset("catalog.json"),asset("TempleDB.HC")]);
  return {disk,vm,engine,catalog:JSON.parse(new TextDecoder().decode(catalog))};
}
self.onmessage=async event=>{
  const {id}=event.data;
  try{
    runtime??=boot();
    const answer=await transact(await runtime,event.data);
    self.postMessage({id,answer});
  }catch(e){
    if(!e.status)runtime=db=null;
    self.postMessage({id,error:e.message||"TempleOS failed to start.",fatal:!e.status});
  }
};
