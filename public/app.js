"use strict";
const $=s=>document.querySelector(s);
const names=["All","Apps","Games","Demos","Docs","Music"];
const icons={
  pulse:"M2 12h5l3-9 4 18 3-9h5",
  books:"M3 4v16h4V4zM8 5h4v15H8zM14 5l4-1 4 15-4 1zM3 8h4m1 8h4",
  bookmark:"M6 4Q6 3 7 3H17Q18 3 18 4V21L12 17L6 21Z",
  db:"M3 6a9 3.5 0 1 0 18 0a9 3.5 0 1 0-18 0M3 6v12c0 4.7 18 4.7 18 0V6M3 12c0 4.7 18 4.7 18 0",
  grid:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  apps:"M3 4h18v16H3zM3 9h18M6 6.5h.01M9 6.5h.01",
  games:"M8 6H16Q20 6 21 12L22 17Q22 21 19 20L15 16H9L5 20Q2 21 2 17L3 12Q4 6 8 6ZM6 11H10M8 9V13M15 12h.1M18 10h.1",
  demos:"M5 3L21 12L5 21z",
  docs:"M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h4",
  music:"M9 17V6L20 3V15M9 9L20 6M9 17a3.5 2.8 0 1 1-7 0a3.5 2.8 0 1 1 7 0M20 15a3.5 2.8 0 1 1-7 0a3.5 2.8 0 1 1 7 0",
  search:"M17.5 10.5a7 7 0 1 1-14 0a7 7 0 1 1 14 0M16 16l5 5",
  plus:"M12 4v16M4 12h16",list:"M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5",
  down:"M6 9l6 6 6-6",sort:"M3 5h12M3 10h8M3 15h4M17 7v13M13 16l4 4 4-4",
  arrow:"M4 12h16m-6-6 6 6-6 6",left:"M15 6l-6 6 6 6",right:"M9 6l6 6-6 6",
  close:"M5 5l14 14M19 5L5 19",file:"M5 2h9l5 5v15H5zM14 2v6h5",
  code:"M7 6l-6 6 6 6M17 6l6 6-6 6M14 3l-4 18",
  export:"M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6",clock:"M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 7v5l3 2",
  edit:"M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4"
};
function el(tag,cls="",text=""){
  const n=document.createElement(tag);if(cls)n.className=cls;
  if(text!=="")n.textContent=text;
  return n;
}
function icon(name){
  const ns="http://www.w3.org/2000/svg";
  const svg=document.createElementNS(ns,"svg"), path=document.createElementNS(ns,"path");
  svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");
  path.setAttribute("d",icons[name]);svg.append(path);return svg;
}
function btn(label,cls,click,glyph){
  const n=el("button",cls,label);n.type="button";
  if(glyph)n.prepend(icon(glyph));n.onclick=click;return n;
}
function mark(button,active){
  button.setAttribute("aria-pressed",String(active));button.classList.toggle("active",active);
}
document.querySelectorAll("[data-ico]").forEach(i=>i.append(icon(i.dataset.ico)));
const dialog=$("#dialog"),query=$("#query"),entries=$("#entries");
let page="library",category=0,mode="grid",number=1,request=0,result,toastTimer,searchTimer;
const pageSize=9;
function toast(msg){
  clearTimeout(toastTimer);$("#toast").textContent=msg;$("#toast").hidden=false;
  toastTimer=setTimeout(()=>$("#toast").hidden=true,3700);
}
function status(ok){
  $("#connection").textContent=ok?(window.pagesRequest?"Local TempleOS":"TempleOS online"):"Offline";
  $("#connection").className="connection "+(ok?"ok":"off");
}
async function api(url,options){
  if(window.pagesRequest){
    try{
      const data=await window.pagesRequest(url,options);
      status(true);
      return data;
    } catch(err){if(err.fatal)status(false);throw err;}
  }
  let response;
  try{ response=await fetch("/api/"+url,options); }
  catch{status(false);throw Error("Cannot reach TempleOS. Check that node server.cjs is running.");}
  const data=await response.json();
  status(response.status<500);
  if(!response.ok)throw Error(data.error||"Database request failed.");
  return data;
}
function empty(title,text,action,fn){
  const n=el("div","empty");n.append(icon("search"),el("h2","",title),el("p","",text),btn(action,"btn",fn));return n;
}
function route(){
  clearTimeout(searchTimer);
  if(dialog.open)dialog.close();
  const dest=location.hash.slice(1);
  page=["saved","database"].includes(dest)?dest:"library";
  document.querySelectorAll("[data-page]").forEach(a=>{
    if(a.dataset.page===page)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
  });
  $("#database").hidden=page!=="database";$("#library").hidden=page==="database";
  window.scrollTo(0,0);
  if(page==="database"){request++;return inspect();}
  $("#title").textContent=page==="saved"?"Saved entries":"TempleOS Library";
  $("#tagline").textContent=page==="saved"?"Your bookmarks, saved on the TempleOS disk.":"Explore programs, games, and documents stored in TempleOS.";
  reset();
}
function reset(){category=0;query.value="";number=1;load();}
window.addEventListener("hashchange",route);
window.addEventListener("keydown",e=>{
  if(!dialog.open && page!=="database" && e.key==="/" && document.activeElement!==query){e.preventDefault();query.focus();}
});
$(".logo").onclick=()=>{if(page==="library")reset();};
["grid","apps","games","demos","docs","music"].forEach((glyph,i)=>{
  const b=btn(i?names[i]:"All","",()=>{category=i;number=1;load();},glyph);
  $("#categories").append(b);
});
$("#search").onsubmit=e=>{e.preventDefault();number=1;load();};
query.oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{number=1;load();},275);};
$("#sort").onchange=()=>{number=1;draw();};
$("#grid").onclick=()=>{mode="grid";draw();};
$("#list").onclick=()=>{mode="list";draw();};
$("#timing").onclick=()=>location.hash="database";
$("#new").onclick=()=>edit();
async function load(){
  clearTimeout(searchTimer);
  const seq=++request;
  if(!result)$("#count").textContent="Starting TempleOS…";
  entries.setAttribute("aria-busy","true");
  [...$("#categories").children].forEach((b,i)=>mark(b,i===category));
  const params=new URLSearchParams({category,q:query.value,saved:page==="saved"?1:0});
  try{
    const data=await api("entries?"+params);
    if(seq!==request)return;
    result=data;draw();
  }catch(err){
    if(seq===request){
      result=null;$("#count").textContent="";$("#timing").hidden=true;$("#pager").replaceChildren();
      entries.replaceChildren(empty("Library unavailable",err.message,"Try again",load));
    }
  }finally{if(seq===request)entries.removeAttribute("aria-busy");}
}
function badge(i){return el("span","badge c"+i,["","App","Game","Demo","Doc","Music"][i]);}
function card(item){
  const card=el("article","card"),head=el("div","card-head"),name=el("div","card-name"),title=el("h2");
  const open=btn(item.title,"open",()=>details(item));open.title=item.title;
  title.append(open);name.append(title,badge(item.category));
  const star=btn("","mark",()=>toggle(item,star),"bookmark");
  star.title=(item.saved?"Unsave ":"Save ")+item.title;star.setAttribute("aria-label",star.title);mark(star,item.saved);
  head.append(sprite(item.icon),name,star);
  const foot=el("div","card-foot");foot.append(icon("file"),el("span","",item.path||"Record #"+item.id),icon("arrow"));
  card.append(head,el("p","",item.summary||"No description yet."),foot);
  return card;
}
function draw(){
  for(const v of ["grid","list"])mark($("#"+v),v===mode);
  if(!result)return;
  entries.className=mode;
  const rows=result.rows.slice(),sort=$("#sort").value;
  if(sort==="alpha") rows.sort((a,b)=>a.title.localeCompare(b.title));
  if(sort==="recent")rows.sort((a,b)=>b.id-a.id);
  if(sort==="changed")rows.sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
  const n=rows.length,pages=Math.ceil(n/pageSize);
  number=Math.max(1,Math.min(number,pages));
  $("#count").textContent=n+(n===1?" entry":" entries")+(query.value.trim()?" found":"");
  $("#timing").hidden=false;$("#timing").replaceChildren(icon("db"),"HolyC · "+result.ms.toFixed(1)+" ms");
  entries.replaceChildren(...rows.slice((number-1)*pageSize,number*pageSize).map(card));
  if(!n){
    if(query.value||category)entries.append(empty("No matches","Try another search or category.","Clear filters",reset));
    else if(page==="saved")entries.append(empty("No bookmarks yet","Use the bookmark on an entry to keep it here.","Browse library",()=>location.hash="library"));
    else entries.append(empty("The library is empty","Add a record to your TempleOS database.","Add entry",()=>edit()));
  }
  const p=$("#pager");p.replaceChildren();
  if(pages>1){
    const go=i=>()=>{number=i;draw();$(".controls").scrollIntoView({block:"start"});};
    const prev=btn("","",go(number-1),"left");prev.setAttribute("aria-label","Previous page");prev.disabled=number===1;p.append(prev);
    for(let i=1;i<=pages;i++){
      if(i!==1&&i!==pages&&Math.abs(i-number)>1){if(Math.abs(i-number)===2)p.append("…");continue;}
      const b=btn(String(i),"",go(i));if(i===number)b.className="active";p.append(b);
    }
    const next=btn("","",go(number+1),"right");next.setAttribute("aria-label","Next page");next.disabled=number===pages;p.append(next);
  }
}
function popup(title,wide=false,form=false){
  const area=el(form?"form":"div","inside");
  const close=btn("","close",()=>dialog.close(),"close");close.setAttribute("aria-label","Close");
  const h=el("h2","",title);h.id="dialog-title";area.append(h);
  dialog.className=wide?"wide":"";
  dialog.replaceChildren(close,area);
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
  return area;
}
dialog.onclick=e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.x||e.clientX>b.right||e.clientY<b.y||e.clientY>b.bottom)dialog.close();}};
function details(item){
  const box=popup(item.title);
  const sub=el("div","card-head");sub.append(sprite(item.icon),badge(item.category),el("span","fileinfo","#"+item.id));
  const foot=el("div","actions");
  foot.append(btn("Edit entry","btn",()=>edit(item),"edit"));
  if(item.hasSource)foot.append(btn("View source","primary",()=>source(item),"code"));
  box.append(sub,el("p","",item.summary||"No description yet."),el("div","fileinfo",(item.path||"No file path")+"  ·  Updated "+item.date),foot);
}
async function source(item){
  const box=popup(item.title+" · Source",true);
  const text=el("pre","","Reading the TempleOS disk…");
  const back=btn("Back to entry","btn",()=>details(item),"left");
  box.append(text,back);
  try{
    const data=await api("entries/"+item.id+"/source");
    box.insertBefore(el("div","fileinfo",data.path+" · "+data.bytes.toLocaleString()+" bytes"+(data.partial?" · Text preview only. Binary data omitted.":" · Raw text")),text);
    text.textContent=data.text;
  }catch(e){text.textContent=e.message;}
}
let writing=false;
async function change(method,id,entry,revision){
  if(writing)throw Error("Another change is in progress.");
  writing=true;
  try{
    return await api("entries"+(id?"/"+id:""),{method,headers:{"Content-Type":"application/json","If-Match":revision},body:entry?JSON.stringify(entry):undefined});
  }finally{writing=false;}
}
async function toggle(item,b){
  b.disabled=true;
  try{
    await change("PUT",item.id,{...item,saved:!item.saved},result.version);
    await load();toast(item.saved?"Bookmark removed":"Saved to TempleOS");
  }catch(e){toast(e.message);b.disabled=false;}
}
function edit(item){
  if(!result){toast("Wait for the database to load.");return;}
  const version=result?.version,form=popup(item?"Edit entry":"Add entry",false,true);
  function field(label,name,tag,max,placeholder){
    const l=el("label","",label),f=el(tag);f.name=name;f.value=item?.[name]||"";
    if(max)f.maxLength=max;
    if(placeholder)f.placeholder=placeholder;
    l.append(f);form.append(l);return f;
  }
  const title=field("Title","title","input",80,"Entry title");title.required=true;
  const categoryInput=field("Category","category","select");
  names.slice(1).forEach((n,i)=>categoryInput.add(new Option(n,i+1)));
  categoryInput.value=item?.category||category||1;
  const file=field("File path (optional)","path","input",145,"T:/Home/Linux/Example.HC");
  const summary=field("Description","summary","textarea",1200,"What does it do?");
  const group=el("fieldset");group.append(el("legend","","Icon"));
  const options=el("div","choices");group.append(options);form.append(group);
  let selected=item?.icon??8;
  ["Maze","Music","Castle","Paint","Book","Car","Palette","Clock","Disk","Moon","Rocket","Calculator"].forEach((name,i)=>{
    const b=btn("","",()=>{selected=i;[...options.children].forEach((n,j)=>mark(n,i===j));});
    b.append(sprite(i));b.title=name;b.setAttribute("aria-label",name);mark(b,selected===i);options.append(b);
  });
  const actions=el("div","actions"),msg=el("p","error");msg.setAttribute("role","alert");msg.hidden=true;
  const submit=el("button","primary",item?"Save changes":"Add entry");submit.type="submit";
  if(item)actions.append(btn("Delete","danger",()=>confirmDelete(item,version)));
  actions.append(btn("Cancel","btn",()=>dialog.close()),submit);form.append(msg,actions);
  title.focus();
  form.onsubmit=async e=>{
    e.preventDefault();submit.disabled=true;
    try {
      const entry={title:title.value.trim(),category:+categoryInput.value,path:file.value.trim(),summary:summary.value.trim(),
        saved:item?.saved??(page==="saved"),icon:selected};
      const saved=await change(item?"PUT":"POST",item?.id,entry,version);
      if(form.isConnected)dialog.close();
      toast((item?"Updated":"Added")+" record #"+saved.id+" in TempleOS");
      if(page==="database")inspect();
      else if(!item){$("#sort").value="recent";reset();}
      else load();
    }catch(e){msg.textContent=e.message;msg.hidden=false;submit.disabled=false;}
  };
}
function confirmDelete(item,version){
  const box=popup("Delete this entry?"),actions=el("div","actions");
  const del=btn("Delete entry","danger",async()=>{
    del.disabled=true;
    try{
      await change("DELETE",item.id,null,version);dialog.close();toast("Entry deleted");
      if(page==="database")inspect();else load();
    }catch(e){box.append(el("p","error",e.message));del.disabled=false;}
  });
  actions.append(btn("Cancel","btn",()=>edit(item)),del);
  box.append(el("p","","Remove “"+item.title+"” from the catalog? Its source file will stay on the TempleOS disk."),actions);
}
function table(headers,rows){
  const wrap=el("div","tablewrap"),t=el("table"),h=el("tr");
  headers.forEach(title=>h.append(el("th","",title)));t.append(h);
  for(const cells of rows){const tr=el("tr");for(const c of cells){const td=el("td");td.append(c);tr.append(td);}t.append(tr);}
  wrap.append(t);return wrap;
}
function exportCSV(rows){
  function cell(s){
    let value=String(s);
    if(/^[\s]*[=+@-]/.test(value))value="'"+value;
    return '"'+value.replaceAll('"','""')+'"';
  }
  const text=["id,title,category,path,description,saved,updated",...rows.map(e=>
    [e.id,e.title,names[e.category],e.path,e.summary,e.saved,e.date].map(cell).join(","))].join("\r\n");
  const a=el("a");a.download="TempleDB.csv";a.href=URL.createObjectURL(new Blob([text],{type:"text/csv"}));a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
let pane="Records";
async function inspect(){
  const seq=++request,area=$("#database");
  area.replaceChildren(el("p","","Reading the guest disk…"));
  try{
    const records=await api("entries"),info=await api("database");
    if(seq!==request)return;
    result=records;
    const head=el("div","pagehead"),tools=el("div","tools");
    tools.append(btn("Refresh","btn",inspect),btn("Export CSV","primary",()=>exportCSV(records.rows),"export"));
    const link=el("a","btn","Live HolyC");
    link.href=window.pagesRequest?"./live.html":"/live";
    link.target="_blank";link.rel="noopener";
    tools.prepend(link);
    head.append(el("h1","","Database"),tools);
    const tabs=el("div","subnav"),body=el("div");
    const views={
      Records:()=>table(["ID","Entry","Category","Path","Updated"],records.rows.map(e=>
        [String(e.id),btn(e.title,"",()=>details(e)),badge(e.category),el("code","",e.path||"—"),e.date])),
      "Query log":()=>table(["Local time","Operation","Selection","Rows","Guest time"],info.log.map(e=>
        [new Date(e.time).toLocaleTimeString(),el("code","",e.op),e.detail,String(e.count),e.ms+" ms"])),
      "Raw file":()=>el("pre","",info.raw),
      "HolyC source":()=>el("pre","",info.holyC)
    };
    function switchTab(k){
      pane=k;[...tabs.children].forEach(b=>mark(b,b.textContent===k));body.replaceChildren(views[k]());
    }
    Object.keys(views).forEach(k=>tabs.append(btn(k,"",()=>switchTab(k))));
    switchTab(pane);
    area.replaceChildren(head,el("p","",window.pagesRequest ?
      "HolyC runs on the TempleOS RedSea disk in this browser. The database stays in this browser profile using IndexedDB." :
      "HolyC reads and writes the RedSea disk inside TempleOS. DbSync() uses the L: bridge to synchronize ~/TempleOS/TempleDB.TXT."),
      el("div","fileinfo dbinfo",info.guestPath+" · "+info.total+" of "+info.maxRows+" entries · "+info.bytes.toLocaleString()+" of "+info.maxBytes.toLocaleString()+" bytes"),
      tabs,body);
  }catch(e){if(seq===request)area.replaceChildren(empty("Database unavailable",e.message,"Retry",inspect));}
}
route();
