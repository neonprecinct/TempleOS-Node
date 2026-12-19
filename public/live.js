"use strict";
const $=id=>document.getElementById(id);
function el(tag,cls,text){
  const node=document.createElement(tag);
  node.className=cls;node.textContent=text;
  return node;
}
let events=[],source="",pinned=null,epoch=0;
const localTime=e=>new Date(e.time).toTimeString().slice(0,8)+e.time.slice(19,23);
function code(e){
  const lines=source.split("\n"),box=$("code");
  box.replaceChildren();
  // Show excerpts from the engine that was copied into the guest.
  // Match anchors, not absolute numbers, so edits above them are harmless.
  function excerpt(anchor,number,highlight,indent=2){
    const first=lines.findIndex(l=>l.includes(anchor));
    if(first===-1)return;
    if(box.children.length)box.append(el("div","line ln","⋯"));
    for(let i=first;i<first+number&&i<lines.length;i++){
      const row=el("div","line"+(highlight&&lines[i].includes(highlight)?" hit":""),"");
      row.append(el("span","ln",String(i+1)));
      const code=el("span","","");
      for(const part of lines[i].slice(indent).split(/("[^"]*"|\b(?:if|while|else|goto|FileRead|FileWrite|DbId|DbSync|StrIMatch|MemCpy|StrMatch)\b)/)){
        const cls=part.startsWith('"')?"lit":/^[A-Z]/.test(part)?"fun":/^(if|while|else|goto)$/.test(part)?"keyword":"";
        code.append(el("span",cls,part));
      }
      row.append(code);box.append(row);
    }
  }
  if(e.op==="SYNC" || e.failed){
    excerpt("I64 DbSync(",2,"DbSync",0);
    excerpt('incoming=FileRead("L:/',1,"FileRead");
    excerpt("if (old && old_size",6,e.sync.state==="current"?"state=1":"FileWrite");
    excerpt("sync=DbSync(0",5,"DbSync",4);
    if(e.sync.state==="created" || (e.failed && e.scanned!=null))excerpt('if (old && FileWrite("L:/',2,"FileWrite",4);
    return;
  }
  excerpt("sync=DbSync(0",1,"DbSync",4);
  excerpt("db=FileRead",1);
  excerpt("while (p<db+size)",5,"scanned++");
  if(e.op==="SELECT"){
    excerpt("ok=len==9",3,"StrIMatch",6);
    excerpt("MemCpy(out,p,n)",3,"found++",8);
    excerpt('if (FileWrite("T:/Home/Linux/Results',2,"FileWrite",4);
  }else{
    if(e.op==="UPDATE")excerpt("if (op==2)",4,"MemCpy",4);
    if(e.op==="INSERT")excerpt("key=next_id;",5,"MemCpy(out,db",4);
    if(e.op==="DELETE")excerpt("} else if (op==1",6,"DbId",4);
    excerpt('if (FileWrite("T:/Home/Linux/TempleDB',2,"FileWrite");
    excerpt("if (DbSync(1",1,"DbSync",4);
    excerpt('if (old && FileWrite("L:/',2,"FileWrite",4);
  }
}
const states={current:"Up to date",imported:"Imported from Linux",saved:"Saved to Linux",created:"Created on Linux",failed:"Sync failed",unconfirmed:"Save unconfirmed"};
const routes={current:"L: and T: match",imported:"Linux → TempleOS",saved:"TempleOS → Linux",created:"TempleOS → Linux"};
function syncInfo(e){
  const s=e.sync;
  $("ack").textContent="DbSync() · "+states[s.state];
  $("message").textContent=s.ack?"ACK "+s.ack+" · "+s.bytes.toLocaleString()+" bytes":"No acknowledgment";
  $("receipt").toggleAttribute("data-failed",!!e.failed);
  $("matches").toggleAttribute("data-failed",!!e.failed);
  const last=events.find(t=>t.sync.state!=="current" || t.op==="SYNC")||events[0];
  $("latest").toggleAttribute("data-failed",!!last.failed);
  $("latest").textContent=states[last.sync.state]+" · "+localTime(last);
  $("direction").textContent=last.failed?last.detail:routes[last.sync.state]+"  /  ~/TempleOS/TempleDB.TXT";
}
function desc(e){
  if(e.failed)return e.op+" · "+states[e.sync.state];
  if(e.op==="SYNC")return e.detail==="Startup"?"Server startup":"Check Linux file";
  if(e.op==="SELECT")return e.detail==="All entries"?e.detail:"Find “"+e.detail+"”";
  const [old,next]=e.titles;
  return "#"+e.result+"  "+(old&&next&&old!==next?old+" → "+next:(old||next||""));
}
function render(){
  const e=pinned||events[0];if(!e)return;
  $("tracebox").hidden=false;
  syncInfo(e);
  $("op").textContent=e.op;
  const select=e.op==="SELECT";
  $("op").toggleAttribute("data-write",!select);
  $("time").textContent=localTime(e);
  $("label").textContent=desc(e);
  $("scan").textContent=e.scanned??"—";
  $("unit").textContent=e.failed?"Confirmed":e.op==="SYNC"?"Rows checked":select?"Matches":"Row changed";
  $("affected").textContent=e.failed?0:select||e.op==="SYNC"?e.result:1;
  $("ms").textContent=e.ms;
  $("outfile").textContent=e.failed?"No confirmed change":e.op==="SYNC"?"L:/TempleDB.TXT":e.file;
  $("size").textContent=e.failed?"":e.bytes+" bytes";
  $("matches").textContent=e.failed?e.detail:e.op==="SYNC"?routes[e.sync.state]:select?(e.titles.join(" · ")+(e.result>6?" …":"")||"No matches"):
    (e.op==="DELETE"?"Removed record #":"Saved record #")+e.result+" to the guest disk";
  $("input").textContent=e.request.replaceAll("\t","  ").trimEnd()+(e.requestLength>e.request.length?"…":"");
  $("raw").textContent=e.raw||"No verified guest trace.";
  $("follow").hidden=!pinned;
  $("hint").hidden=!!pinned;
  code(e);
  $("rows").replaceChildren(...events.map(item=>{
    const b=el("button","event","");
    const badge=el("span","badge",item.op);
    badge.toggleAttribute("data-write",item.op!=="SELECT");
    b.toggleAttribute("data-failed",!!item.failed);
    b.append(el("span","",localTime(item)),badge,el("span","",desc(item)),
      el("span","syncstate",states[item.sync.state]),el("span","",item.ms+" ms"));
    b.setAttribute("aria-pressed",String(item.ticket===e.ticket));
    b.onclick=()=>{pinned=item;render();$("tracebox").scrollIntoView({block:"center"})};
    return b;
  }));
}
function failure(message){
  $("err").hidden=!message;$("err").textContent=message||"";
}
async function poll(){
  const my=++epoch;
  try{
    const res=await fetch("/api/live?since="+(events[0]?.ticket||""));
    if(!res.ok)throw Error("The server does not have live tracing.");
    const data=await res.json();
    if(my!==epoch)return;
    if($("conn").classList.contains("off"))failure("");
    $("conn").className="connection ok";$("conn").textContent="Live";
    if(!data.unchanged){
      if(source && source!==data.source)pinned=null;
      source=data.source;events=data.recent;render();
    }
  }catch(e){
    if(my!==epoch)return;
    $("conn").className="connection off";$("conn").textContent="Offline";
    failure("Waiting for the TempleDB server. "+e.message);
  }
}
async function run(){
  const button=$("run").querySelector("button");
  button.disabled=true;
  pinned=null;
  try{
    const res=await fetch("/api/entries?q="+encodeURIComponent($("term").value));
    const data=await res.json();
    if(!res.ok)throw Error(data.error||"Search failed");
    failure("");await poll();render();
  }catch(e){failure(e.message)}finally{button.disabled=false}
}
$("sync").onclick=async()=>{
  $("sync").disabled=true;
  pinned=null;
  try{
    const res=await fetch("/api/sync",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
    const data=await res.json();
    if(!res.ok)throw Error(data.error||"Sync failed.");
    failure("");
  }catch(error){failure(error.message)}
  finally{await poll();render();$("sync").disabled=false}
};
$("run").onsubmit=e=>{e.preventDefault();run()};
$("follow").onclick=()=>{pinned=null;render()};
$("full").onclick=()=>{$("source").textContent=source;$("all").showModal()};
(async()=>{
  await poll();
  if(!events.length)await run();
  for(;;){await new Promise(r=>setTimeout(r,600));if(!document.hidden)await poll()}
})();
