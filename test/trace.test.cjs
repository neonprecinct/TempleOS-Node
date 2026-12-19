"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {headless}=require("../prompt.cjs");
const {liveTrace}=require("../trace.cjs");
const {createStore}=require("../store.js");
const engine=fs.readFileSync(path.join(__dirname,"../TempleDB.HC"),"ascii");
const data=require("../catalog.json");

// An isolated guest with a memory-only Linux-side snapshot. No user files.
function open(hc=engine,options={}){
  const vm=headless();
  const trace=liveTrace(Buffer.from(hc));
  let snapshot;
  const folder={hostRead:()=>snapshot,save:(_,b)=>{snapshot=b},close(){}};
  const db=createStore({vm,folder,engine:Buffer.from(hc),trace,catalog:options.catalog||data,version:b=>b.length});
  return {db,vm,raw:()=>snapshot};
}
test("A change to only the HolyC predicate changes the result for identical input",()=>{
  const a=open(),hit=a.db.query({q:"Maze"});
  const reduced=engine.replace("ok=len==9 || StrIMatch(req+9,p+25)!=0;","ok=len==9;");
  assert.notEqual(reduced,engine);
  const b=open(reduced),none=b.db.query({q:"Maze"});
  assert.deepEqual(a.raw(),b.raw());
  assert.deepEqual(a.vm.get("Request.TXT"),b.vm.get("Request.TXT"));
  assert.equal(hit.rows[0].title,"Maze");
  assert.equal(none.rows.length,0);
  assert.match(a.db.live().recent[0].raw,/scanned=18 return=1 .*ids=000001/);
  assert.match(b.db.live().recent[0].raw,/scanned=18 return=0 .*ids=$/);
});
test("Stale guest trace blocks a write before Linux persistence",()=>{
  const {db,vm,raw}=open();
  const data=db.query({q:"Maze"}),before=raw(),get=vm.get,old=vm.get("Trace.TXT");
  vm.get=name=>name==="Trace.TXT"?old:get(name);
  assert.throws(()=>db.change("DELETE",1,null,data.version),/stale/);
  assert.deepEqual(raw(),before);
  assert.deepEqual(vm.get("TempleDB.TXT"),before);
  vm.get=get;
  assert.equal(db.query({q:"Maze"}).rows.length,1);
});
test("An engine that does not write a new trace cannot start",()=>{
  assert.throws(()=>open(engine.replace('FileWrite("T:/Home/Linux/Trace.TXT",trace,StrLen(trace));','rc=rc;')),/Trace.TXT/);
});
test("Trace holds all IDs at the 300-row limit and no hits on empty search results",()=>{
  const {db}=open(engine,{catalog:Array(300).fill(data[0])});
  assert.equal(db.query().rows.length,300);
  const last=db.live().recent[0];
  assert.match(last.raw,/000299 000300 $/);
  assert.equal(db.live(last.ticket).unchanged,true);
  assert.equal(db.query({q:"nothing here"}).rows.length,0);
  assert.notEqual(db.live().recent[0].ticket,last.ticket);
});
