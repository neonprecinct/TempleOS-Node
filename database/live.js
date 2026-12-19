"use strict";
const $=id=>document.getElementById(id);
function el(tag,cls,text){
  const node=document.createElement(tag);
  node.className=cls;node.textContent=text;
  return node;
}
const web=typeof TempleActivity!=="undefined";
let events=[],source="",pinned=null,epoch=0;
let requested=web?location.hash.slice(1):"";
if(!web)$("device").classList.add("guest-label");
if(web){
  $("intro").textContent="Follow searches and edits from this browser’s TempleDB tabs.";
  $("sender").textContent="Sent by worker";
  $("hostKey").textContent="Browser and IndexedDB";
  $("device").textContent="IndexedDB";
  $("latest").textContent="Waiting for a request";
  $("direction").textContent="This browser · Last 12 requests";
  $("sync").textContent="Clear history";
  $("sync").title="Clear recent traces in this browser. Library entries stay unchanged.";
  $("sync").disabled=true;
  $("note").textContent="This browser keeps the last 12 successful requests, including search terms, titles and request excerpts. Clear history removes those traces without changing library entries. Timings cover guest execution and file transfer. The highlighted lines are excerpts from the loaded program.";
}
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
  if(!web)excerpt("sync=DbSync(0",1,"DbSync",4);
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
    if(!web){
      excerpt("if (DbSync(1",1,"DbSync",4);
      excerpt('if (old && FileWrite("L:/',2,"FileWrite",4);
    }
  }
  if(web)excerpt('FileWrite("T:/Home/Linux/Trace.TXT"',1,"FileWrite",8);
}
const states={stored:"Saved in browser",checked:"Trace verified",current:"Up to date",imported:"Imported from Linux",saved:"Saved to Linux",created:"Created on Linux",failed:"Sync failed",unconfirmed:"Save unconfirmed"};
const routes={current:"L: and T: match",imported:"Linux → TempleOS",saved:"TempleOS → Linux",created:"TempleOS → Linux"};
function syncInfo(e){
  const s=e.sync;
  if(web){
    $("ack").textContent=states[s.state];
    $("message").textContent="Table · "+s.bytes.toLocaleString()+" bytes";
    const last=events.find(item=>item.sync.state==="stored");
    $("latest").textContent=last?"Last save · "+desc(last):"Browser storage · "+s.bytes.toLocaleString()+" bytes";
    $("direction").textContent=(last?localTime(last)+" · ":"")+"TempleDB.TXT · This browser";
    return;
  }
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
  const e=pinned||events[0];
  if(web){
    $("sync").disabled=!events.length;
    $("empty").hidden=!!e;
    if(!e){
      $("tracebox").hidden=true;
      $("latest").textContent="No recent requests";
      $("direction").textContent="This browser · Last 12 requests";
      $("rows").replaceChildren();
    }
  }
  if(!e)return;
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
    b.toggleAttribute("data-failed",!!item.failed);
    const guest=item.failed?"":" guest";
    // Only DbSync acknowledgments come from HolyC. Browser storage reports its own status.
    const status=item.sync.ack?"syncstate guest":"syncstate";
    b.append(el("span","",localTime(item)),el("span","badge"+guest,item.op),
      el("span","description"+guest,desc(item)),el("span",status,states[item.sync.state]),
      el("span","",item.ms+" ms"));
    b.setAttribute("aria-pressed",String(item.ticket===e.ticket));
    b.onclick=()=>{pinned=item;if(web)history.replaceState(null,"","#"+item.ticket);render();$("tracebox").scrollIntoView({block:"center"})};
    return b;
  }));
}
function failure(message){
  $("err").hidden=!message;$("err").textContent=message||"";
}
async function browserEvents(){
  if(!source){
    const response=await fetch("./TempleDB.HC");
    if(!response.ok)throw Error("Could not load TempleDB.HC.");
    source=await response.text();
  }
  const recent=await TempleActivity.history();
  if(!requested && recent[0]?.ticket===events[0]?.ticket && (recent.length || !$("empty").hidden))
    return {unchanged:true};
  return {recent,source};
}
async function poll(){
  const my=++epoch;
  try{
    let data;
    if(web)data=await browserEvents();
    else{
      const res=await fetch("/api/live?since="+(events[0]?.ticket||""));
      if(!res.ok)throw Error("The server does not have live tracing.");
      data=await res.json();
    }
    if(my!==epoch)return;
    if($("conn").classList.contains("off"))failure("");
    $("conn").className="connection ok";$("conn").textContent="Live";
    if(!data.unchanged){
      if(source && source!==data.source)pinned=null;
      source=data.source;events=data.recent;
      if(requested){
        pinned=events.find(e=>e.ticket===requested)||null;
        if(!pinned && events.length)failure("This trace has expired. Showing the latest request.");
        requested="";
      }
      if(!events.length)pinned=null;
      render();
    }
  }catch(e){
    if(my!==epoch)return;
    $("conn").className="connection off";$("conn").textContent="Offline";
    failure(web?e.message:"Waiting for the TempleDB server. "+e.message);
  }
}
async function run(){
  const button=$("run").querySelector("button");
  button.disabled=true;
  pinned=null;
  try{
    const query="entries?q="+encodeURIComponent($("term").value);
    if(web){
      button.textContent="Running…";
      await window.pagesRequest(query);
      history.replaceState(null,"",location.pathname);
    }else{
      const res=await fetch("/api/"+query);
      const data=await res.json();
      if(!res.ok)throw Error(data.error||"Search failed");
    }
    failure("");await poll();render();
  }catch(e){failure(e.message)}finally{button.disabled=false;button.textContent="Run query"}
}
$("sync").onclick=async()=>{
  $("sync").disabled=true;
  pinned=null;
  try{
    if(web){
      await TempleActivity.history(true);
      history.replaceState(null,"",location.pathname);
      failure("");return;
    }
    const res=await fetch("/api/sync",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
    const data=await res.json();
    if(!res.ok)throw Error(data.error||"Sync failed.");
    failure("");
  }catch(error){failure(error.message)}
  finally{await poll();render();$("sync").disabled=web && !events.length}
};
$("run").onsubmit=e=>{e.preventDefault();run()};
$("follow").onclick=()=>{
  pinned=null;
  if(web)history.replaceState(null,"",location.pathname);
  render();
};
$("full").onclick=()=>{$("source").textContent=source;$("all").showModal()};
(async()=>{
  await poll();
  if(!events.length && !web)await run();
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)poll()});
  for(;;){await new Promise(r=>setTimeout(r,600));if(!document.hidden)await poll()}
})();
