"use strict";
// This adapter is shared by Node.js and the static browser worker.
const DB = "TempleDB.TXT";
const textDecoder=new TextDecoder("utf-8",{fatal:true});
const textEncoder=new TextEncoder();
const same=(a,b)=>a.length===b.length && a.every((v,i)=>v===b[i]);
function ascii(buf) {
  const text=textDecoder.decode(buf);
  if (/[^\t\n -~]/.test(text) || text.length!==buf.length) throw Error("Non-ASCII disk file");
  return text;
}
const types = ["All","Apps","Games","Demos","Docs","Music"];
const maxBytes=262144, maxRows=300;
const idText = id => String(id).padStart(6,"0");
const today = () => new Date().toISOString().slice(0,10);

class DbError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
function requireValue(ok,msg,status=400) {
  if (!ok) throw new DbError(status,msg);
}
// ASCII transport for the shared disk. Text is always data, including quotes,
// newlines and strings that look like HolyC instructions.
const encode = text => JSON.stringify(text).slice(1,-1)
  .replace(/[^ -~]/g,ch=>"\\u"+ch.charCodeAt(0).toString(16).padStart(4,"0"));
const decode = str => JSON.parse('"'+str+'"');
function validate(o) {
  requireValue(o && typeof o==="object","Expected an entry.");
  for(const [key,max] of [["title",80],["path",145],["summary",1200]]) {
    requireValue(typeof o[key]==="string" && o[key].length<=max,key+" must be at most "+max+" characters.");
  }
  requireValue(o.title.trim() && !/[\r\n\t]/.test(o.title+o.path),"Give the entry a single-line title and path.");
  requireValue(Number.isInteger(o.category) && o.category>0 && o.category<types.length,"Pick a category.");
  requireValue(Number.isInteger(o.icon) && o.icon>=0 && o.icon<=11,"Pick an icon.");
  requireValue(typeof o.saved==="boolean","Invalid bookmark.");
  return o;
}
function row(item,id) {
  const e=validate(item);
  return [idText(id),e.category,Number(e.saved),String(e.icon).padStart(2,"0"),e.date || today(),
    encode(e.title.trim()),encode(e.path.trim()),encode(e.summary.trim())].join("\t")+"\n";
}
function unpack(buf) {
  if (!buf || buf.length>maxBytes || buf.at(-1)!==10) throw Error("Invalid size or newline");
  const lines=ascii(buf).slice(0,-1).split("\n");
  const header=lines.shift();
  if (!/^TDB1\t[0-9]{6}$/.test(header) || lines.length>maxRows || !Number(header.slice(5))) throw Error("Invalid header");
  const ids=new Set();
  return lines.map(line=>{
    const [id,cat,star,icon,date,title,file,desc]=line.split("\t");
    const e=validate({id:+id,category:+cat,saved:star==="1",icon:+icon,date,
      title:decode(title),path:decode(file),summary:decode(desc)});
    if (e.id<1 || e.id>=+header.slice(5) || ids.has(id) || !/^\d{4}-\d\d-\d\d$/.test(date) ||
        row(e,e.id)!==line+"\n") throw Error("Invalid row");
    ids.add(id);
    return e;
  });
}
function seed(empty,catalog) {
  const items=empty?[]:catalog;
  return textEncoder.encode("TDB1\t"+idText(items.length+1)+"\n"+items.map(([category,icon,title,file,summary],i)=>
    row({category,icon,title,path:file,summary,saved:false},i+1)).join(""));
}

// One long-lived Wasm instance and one serialized synchronous writer.
// Only the single database file is imported from the Linux folder.
function createStore({folder,vm,catalog,engine,version,trace,empty=false}) {
  // CommonJS callers always use the guest file device and a checked trace.
  // The standalone browser worker has no Linux device.
  const node=typeof module!=="undefined" && !!module.exports;
  if (node)
    trace??=require("./trace.cjs").liveTrace(engine);
  const sources = new Set(catalog.map(row => row[3]));
  let baseline, total, broken=false;
  const log=[];
  function load(bytes) {
    try { total=unpack(bytes).length; }
    catch { throw new DbError(409,"Invalid TempleDB.TXT. Restore a valid backup to continue. Nothing was overwritten."); }
    vm.put(DB,bytes);
    baseline=bytes;
  }
  // Browser builds use IndexedDB. On Linux the only route to the folder
  // is through the virtual file services called by DbSync in TempleDB.HC.
  function reload() {
    if (broken) throw new DbError(503,"Restart the server to reopen the database.");
    if(device)return;
    const current=folder.hostRead(DB);
    requireValue(current,"The browser database is missing. Reload the page to continue.",409);
    if (!same(current,baseline)) load(current);
  }
  function diskError(status,message) { return new DbError(status,message); }
  const device=node && require("./sync.cjs").linuxSync({
    vm,folder,trace,unpack,version,same,diskError,
    seed:()=>seed(empty,catalog)
  });
  function run(op,cat,star,id,payload,expected) {
    const req=String(op)+cat+Number(star)+idText(id)+payload;
    requireValue(req.length<=16384,"Entry too large.",413);
    if(device){
      const outcome=device.run(op,req,id,expected);
      baseline=outcome.before;
      total=outcome.total;
      return outcome;
    }
    const start=performance.now();
    const ticket=trace?.begin(vm);
    vm.put("Request.TXT",req);
    let result;
    try {result=vm.evaluate('#include "Linux/Engine.HC";');}
    catch(e) {broken=true; console.error(e); throw new DbError(503,"HolyC stopped. Restart the server.");}
    const ms=+(performance.now()-start).toFixed(2);
    if (result===-3) throw new DbError(404,"This entry no longer exists.");
    if (result===-4) throw new DbError(409,"The database is full. Shorten or remove an entry.");
    requireValue(Number.isSafeInteger(result) && result>=0,"HolyC reported a disk error.",500);
    const proof=trace?.check({vm,ticket,op,total,result,ms,req});
    return {result,ms,proof};
  }
  function record(op,ms,count,detail) {
    log.unshift({op,ms,count,detail,time:new Date().toISOString()});
    if (log.length>12) log.pop();
  }
  function query({category=0,saved=false,q="",id=0}={}) {
    requireValue(typeof q==="string" && q.length<=100,"Search up to 100 characters.");
    requireValue(Number.isInteger(category) && category>=0 && category<types.length &&
      Number.isInteger(id) && id>=0 && id<1000000 && typeof saved==="boolean","Unknown filter.");
    reload();
    const {result,ms,proof}=run(0,category,saved,id,encode(q.trim()));
    const rows=unpack(vm.get("Results.TXT"));
    for (const item of rows) item.hasSource=sources.has(item.path);
    requireValue(rows.length===result,"Incomplete result from HolyC.",500);
    record("SELECT",ms,result,[id?"#"+id:"",category?types[category]:"",saved?"Saved":"",q.trim()].filter(Boolean).join(" · ")||"All entries");
    trace?.publish(proof,log[0],rows.slice(0,6).map(e=>e.title));
    return {rows,total,ms,version:version(baseline),bytes:baseline.length,sync:proof?.sync,
      ...(!device && proof ? {ticket:proof.ticket,scanned:proof.scanned} : {})};
  }
  function change(action,id,entry,expected) {
    const op=["","INSERT","UPDATE","DELETE"].indexOf(action);
    requireValue(op>0 && Number.isSafeInteger(id) && (op===1 ? id===0 : id>0 && id<1000000),"Invalid action.");
    reload();
    if(!device)requireValue(expected===version(baseline),"The database changed. Refresh the page before editing again.",409);
    if(!device)requireValue(op!==1 || total<maxRows,"The library has reached its 300-entry limit.",409);
    const payload=op===3 ? "" : row({...validate(entry),date:today()},id);
    try {
      const {result,ms,proof}=run(op,0,false,id,payload,expected);
      const updated=vm.get(DB);
      const next=unpack(updated),count=next.length;
      const before=trace && unpack(baseline).find(e=>e.id===result)?.title;
      const after=trace && next.find(e=>e.id===result)?.title;
      requireValue(count===total+(op===1?1:op===3?-1:0) && (op===1?result===+ascii(baseline.subarray(5,11)):result===id),
        "Unexpected response from HolyC.",500);
      if (!device && folder.save(DB,updated,baseline)==="conflict") throw new DbError(409,"The file changed during this edit. Refresh to try again.");
      baseline=updated;
      total=count;
      record(action,ms,1,"#"+result);
      trace?.publish(proof,log[0],[before,after]);
      return {id:result,ms,version:version(updated),sync:proof?.sync};
    } catch(e) {
      if (!device) vm.put(DB,baseline);
      throw e;
    }
  }
  function source(id) {
    const entry=query({id}).rows[0];
    requireValue(id>0 && entry && entry.hasSource,"No bundled source for this entry.",404);
    const bytes=vm.readSource(entry.path);
    const text=new TextDecoder("windows-1252").decode(bytes).split("\x00")[0].replace(/[^\n\t\r -~]/g,"·");
    return {text,bytes:bytes.length,partial:text.length<bytes.length,path:entry.path};
  }
  function sync(manual=true) {
    reload();
    const {ms,proof}=run(4,0,false,0,"");
    if(manual || proof.sync.state==="imported"){
      record("SYNC",ms,total,proof.sync.state);
      trace.publish(proof,log[0],[]);
    }
    return {total,ms,version:version(baseline),sync:proof.sync};
  }
  function info() {
    if(device) sync(false); else reload();
    return {log,bytes:baseline.length,total,maxBytes,maxRows,types,filename:DB,
      version:version(baseline),guestPath:"T:/Home/Linux/"+DB,raw:ascii(vm.get(DB)),
      holyC:ascii(engine)};
  }
  try {
    vm.put("Engine.HC",engine);
    if(device) {
      const boot=run(5,0,false,0,"");
      trace.publish(boot.proof,{time:new Date().toISOString(),detail:"Startup"},[]);
    }else{
      const initial=folder.hostRead(DB);
      load(initial || seed(empty,catalog));
      const boot=run(0,0,false,0,"");
      requireValue(boot.result===total && same(vm.get("Results.TXT"),baseline),"TempleOS self-test failed.",500);
      if (!initial && folder.save(DB,vm.get(DB),null)) throw Error("Another process initialized TempleDB.TXT. Restart the server.");
    }
    return {query,change,source,info,sync:device?sync:undefined,live:trace?.list,close:folder.close};
  } catch(e) {folder.close();throw e;}
}
if(typeof module!=="undefined")module.exports={createStore,DbError,types};
else self.TempleStore={createStore,DbError,types};
