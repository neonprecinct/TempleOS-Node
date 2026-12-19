"use strict";
const $=id=>document.getElementById(id);
for(const step of document.querySelectorAll("[data-icon]"))step.prepend(sprite(+step.dataset.icon));

async function search(){
  const button=$("lookup").querySelector("button");
  if(button.disabled)return;
  button.disabled=true;
  $("status").className="connection";
  $("status").textContent="Running HolyC";
  $("trace").hidden=true;
  try{
    const {rows,scanned,ms,ticket}=await window.pagesRequest("entries?q="+encodeURIComponent($("term").value));
    const results=$("result");
    results.replaceChildren();
    if(!rows.length)results.textContent="No matches. Try another title or clear the search to see all entries.";
    for(const row of rows){
      const item=document.createElement("div"),info=document.createElement("div");
      const title=document.createElement("h3"),path=document.createElement("code");
      title.textContent=row.title;
      path.textContent=row.path;
      info.append(title,path);
      item.append(sprite(row.icon),info);
      results.append(item);
    }
    $("count").textContent=scanned+" scanned · "+rows.length+" found · "+ms+" ms";
    $("trace").href="./database/live.html#"+ticket;
    $("trace").hidden=false;
    $("status").className="connection ok";
    $("status").textContent="TempleOS online";
  }catch(error){
    $("status").className="connection off";
    $("status").textContent="Unavailable";
    $("result").textContent=error.message;
    $("count").textContent="Allow site storage and try again.";
  }finally{button.disabled=false}
}
$("lookup").onsubmit=e=>{e.preventDefault();search()};
search();

const demos={
  maze:["node maze.cjs 42","HolyC carves 300 rooms and finds the shortest route. Node.js draws the maze in your terminal. Seed 42 gives a 128-step solution.","#start-with-maze","Terminal Maze with a yellow 128-step path from S to E"],
  runner:['node holyc.cjs "6*7;"',"Pass an expression to the TempleOS compiler and get 42 back in your shell. Run node example.cjs to call a HolyC function from JavaScript.","/blob/main/docs/holyc.md","HolyC expressions and a repeated-sum benchmark in the terminal"],
  prompt:["node prompt.cjs --mount",'On Linux or WSL, share text files between ~/TempleOS and T:/Home/Linux. At the prompt, enter Ed("Linux/notes.TXT"); to write a note. Press Esc to save.',"/blob/main/docs/prompt.md","TempleOS reading a text file shared with Linux"],
  templedb:["node server.cjs --trace","On Linux or WSL, open http://127.0.0.1:3210/ and select Monitor. The same HolyC program runs the table and requests file sync. Node.js serves the pages and writes ~/TempleOS/TempleDB.TXT.","/blob/main/docs/templedb.md","TempleDB showing the library on the local Node.js server"]
};
let reset;
for(const button of document.querySelectorAll(".pick button"))button.onclick=()=>{
  const name=button.dataset.name;
  const [command,description,path,alt]=demos[name];
  for(const b of document.querySelectorAll(".pick button"))b.setAttribute("aria-pressed",String(b===button));
  $("command").textContent=command;
  $("explain").textContent=description;
  $("guide").textContent=button.textContent+" guide";
  $("guide").href="https://github.com/neonprecinct/TempleOS-Node"+path;
  $("preview").alt=alt;
  $("preview").src=$("shot").href="./screenshots/"+name+".png";
  $("copy").textContent="Copy commands";
};
$("copy").onclick=async()=>{
  try{
    await navigator.clipboard.writeText($("shell").textContent);
    $("copy").textContent="Copied";
  }catch{
    const range=document.createRange();
    range.selectNodeContents($("shell"));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    $("copy").textContent="Copy selected text";
  }
  clearTimeout(reset);
  reset=setTimeout(()=>{$("copy").textContent="Copy commands"},2400);
};
