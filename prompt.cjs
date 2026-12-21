#!/usr/bin/env node
"use strict";
// TempleOS V5.03 text terminal for the HolyC Node demo.
// Uses the existing Wasm kernel, compiler, task scheduler, disk and text cells.
// Based on the Node/browser hosts in neonprecinct/TemplsOSWASM.
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const {gunzipSync} = require("node:zlib");
const {performance} = require("node:perf_hooks");
const {setTimeout: sleep} = require("node:timers/promises");
const {stdin: input, stdout: out} = process;
const interactive = Boolean(input.isTTY && out.isTTY);
const colour = interactive && !process.env.NO_COLOR && process.env.TERM !== "dumb";
const ESC = "\x1b[";
const reset = ESC + "0m";
let fileService;
let result, os, cols, rows, previous = [], active = false, tick;

// Optional, one-directory text bridge. All Linux paths come from the fixed
// directory and a checked basename, never an interpreted guest command.
const mountEnabled = process.argv.includes("--mount");
const guestRoot = "T:/Home/Linux";
const maxText = 1024 * 1024;
const plainName = name => name.length<=37 && /^[a-z0-9][a-z0-9_. -]*\.(txt|hc|hh|in|prj|md|dd|csv|log)$/i.test(name);
const plainText = bytes => bytes.length<=maxText && !/[^\x09\x0a\x0d\x20-\x7e]/.test(bytes.toString("latin1"));
let mount, notice="";
function report(message) {
  notice=message;
  if (!interactive || !active) console.error(message);
}

// The T: drive has 512-byte sectors and contiguous 64-byte RedSea directory
// entries. Read only the saved text bytes, even for files longer than the screen.
// Check all offsets against the virtual drive, not the whole Wasm heap.
function guestFiles() {
  const disk=Buffer.from(os.memory.buffer,os.mount(),64*1024*1024);
  const at=i=>Number(disk.readBigUInt64LE(i));
  function directory(start) {
    if (!(start>=33*512 && start+512<=disk.length && at(start+40)*512===start))
      throw Error("Missing guest directory");
    const length=at(start+48);
    if (length<512 || length%512 || start+length>disk.length)
      throw Error("Invalid guest directory");
    const files=new Map();
    for (let i=start+128; i<start+length && disk[i+2]; i+=64) {
      const attr=disk.readUInt16LE(i);
      if (attr&0x100) continue; // deleted
      const name=disk.subarray(i+2,i+40);
      const n=name.indexOf(0);
      if (n<1) continue;
      files.set(name.toString("latin1",0,n),{attr,p:at(i+40)*512,len:at(i+48)});
    }
    return files;
  }
  let start=at(24)*512;
  for (const name of ["Home","Linux"]) {
    const dir=directory(start).get(name);
    if (!dir || !(dir.attr&16)) throw Error("Missing "+guestRoot);
    start=dir.p;
  }
  const files=new Map();
  for (const [name,{attr,p,len}] of directory(start)) {
    if (!plainName(name) || (attr&16)) continue;
    const ok=(attr&0xc00)===0x800 && len<=maxText && (!len || p>=33*512) && p+len<=disk.length;
    files.set(name,ok ? disk.subarray(p,p+len) : null);
  }
  return files;
}

// Use the same kernel calls as compiled HolyC, without injecting text into
// the prompt. Service IDs are from source/program.h and syssignatures.inc
// in the bundled runtime. Del is native slot 2248 plus NATIVE_ID (4096).
const WRITE=34n, MAKE_DIR=36n, CALLOC=165n, DEALLOC=177n, DEL=6344n;
function guestFile(op,name,data) {
  if (op!==MAKE_DIR && !plainName(name)) throw Error("Invalid shared filename");
  const filename=op===MAKE_DIR ? guestRoot : guestRoot+"/"+name;
  const size=data?.length ?? 0;
  const count=filename.length+1+size+1;
  const ptr=os.svc(CALLOC,BigInt(count),0n,0n,0n,0n,0n);
  if (ptr<=0n || Number(ptr)+count>os.memory.buffer.byteLength)
    throw Error("Guest allocation failed");
  try {
    const block=Buffer.from(os.memory.buffer,Number(ptr),count);
    block.write(filename,0,"ascii");
    if (op===MAKE_DIR) {
      if (os.svc(MAKE_DIR,ptr,0n,0n,0n,0n,0n)!==1n) throw Error("Cannot create "+guestRoot);
      return;
    }
    if (op===DEL) {
      // Only literal basenames are allowed. Disable masks, directories and output.
      if (os.svc(DEL,ptr,0n,0n,0n,0n,0n)!==1n) throw Error("Guest deletion failed");
      return;
    }
    const offset=filename.length+1;
    data.copy(block,offset);
    if (os.svc(WRITE,ptr,ptr+BigInt(offset),BigInt(size),0n,0n,0n)<=0n)
      throw Error("Guest directory full or write failed");
  } finally { os.svc(DEALLOC,ptr,0n,0n,0n,0n,0n); }
}

function openFolder() {
  if (process.platform!=="linux") throw Error("--mount requires Linux");
  const root=path.join(require("node:os").homedir(),"TempleOS");
  const {O_DIRECTORY,O_NOFOLLOW,O_RDONLY,O_NONBLOCK}=fs.constants;
  try { fs.mkdirSync(root,{mode:0o700}); } catch(e) { if (e.code!=="EEXIST") throw e; }
  // Keep a handle to the original directory even if another process moves it.
  const fd=fs.openSync(root,O_RDONLY|O_DIRECTORY|O_NOFOLLOW);
  const safeDir="/proc/self/fd/"+fd;
  const stat=fs.fstatSync(fd);
  if (stat.uid!==process.getuid() || (stat.mode&0o022))
    throw Error("~/TempleOS must be owned by you and not writable by other users");
  function hostRead(name,forWrite=false) {
    const file=path.join(safeDir,name);
    let f;
    try {
      f=fs.openSync(file,O_RDONLY|O_NOFOLLOW|O_NONBLOCK);
      const st=fs.fstatSync(f);
      if (!st.isFile() || st.nlink!==1 || st.uid!==process.getuid() || st.size>maxText)
        throw Error("Not a private text file");
      if (forWrite && !(st.mode&0o200)) throw Error("File is read-only");
      const data=Buffer.alloc(st.size);
      if (fs.readSync(f,data)!==st.size || !plainText(data)) throw Error("Expected ASCII text");
      return data;
    } catch(e) {
      if (e.code==="ENOENT") return null;
      throw e;
    } finally { if (f!==undefined) fs.closeSync(f); }
  }
  function save(name,data,expected) {
    // Publish a complete private file. New names are created exclusively.
    const dest=path.join(safeDir,name);
    const tmp=path.join(safeDir,".write-"+require("node:crypto").randomUUID());
    const file=fs.openSync(tmp,"wx",0o600);
    try {
      try { fs.writeFileSync(file,data); fs.fsyncSync(file); } finally { fs.closeSync(file); }
      if (expected) {
        const current=hostRead(name,true);
        if (current?.equals(data)) return;
        if (!current?.equals(expected)) return "conflict";
        fs.renameSync(tmp,dest);
      } else {
        try { fs.linkSync(tmp,dest); }
        catch(e) {
          if (e.code!=="EEXIST" || !hostRead(name)) throw e;
          return "conflict";
        }
      }
    } finally {
      try { fs.unlinkSync(tmp); } catch(e) { if(e.code!=="ENOENT") throw e; }
    }
  }
  return {fd,safeDir,hostRead,save,close:()=>fs.closeSync(fd)};
}

function shareText() {
  const {fd,safeDir,hostRead,save}=openFolder();
  const baseline=new Map(), conflicts=new Map();
  const rejected=new Set();
  function sync(incoming) {
    let files;
    try { files=guestFiles(); } catch(e) { report(e.message); return; }
    for (const [name,bytes] of files) {
      const old=baseline.get(name);
      if (bytes && (old?.equals(bytes) || conflicts.get(name)?.equals(bytes))) continue;
      if (!bytes || !plainText(bytes)) {
        if (!rejected.has(name)) report("Not saved: "+name+" (plain ASCII up to 1 MiB)");
        rejected.add(name);
        continue;
      }
      rejected.delete(name);
      try {
        // A one-line FileWrite may target a change that arrived just as
        // Enter was pressed. Keep that unseen Linux edit as well.
        if (incoming?.has(name) || save(name,bytes,old)==="conflict") {
          // Publishing a separate copy makes both versions available after exit.
          const ext=path.extname(name), suffix="-"+Date.now()+ext;
          const copy=name.slice(0,-ext.length).slice(0,37-suffix.length)+suffix;
          if (save(copy,bytes,null)) throw Error("Backup name taken");
          conflicts.set(name,Buffer.from(bytes));
          report("Linux changed | guest saved as "+copy);
          continue;
        }
        conflicts.delete(name);
        baseline.set(name,Buffer.from(bytes));
        report("Saved ~/TempleOS/"+name);
      } catch(e) {
        report("Save failed: "+name+" | "+(e.code || e.message)+" | use a new name");
      }
    }
  }
  function refresh(mode="manual") {
    const auto=mode==="auto";
    if (mode!=="startup" && (os.inputWaiting() || os.readerWaiting() || os.running() || os.macroEditor())) {
      if (!auto) report("Refresh at the TempleOS prompt after closing Ed");
      return;
    }
    const files=guestFiles(), incoming=new Set();
    let removed=0,skipped=0,warning="";
    const entries=fs.readdirSync(safeDir,{withFileTypes:true});
    const present=new Set(entries.map(entry=>entry.name));
    function saved(name,bytes) {
      return bytes && (baseline.get(name)?.equals(bytes) || conflicts.get(name)?.equals(bytes));
    }
    // Free the old slots before importing renames, including in a full directory.
    // A skipped or unreadable host entry is never evidence of a deletion.
    for (const name of new Set([...baseline.keys(),...conflicts.keys()])) {
      if (present.has(name)) continue;
      try {
        if (fs.lstatSync(path.join(safeDir,name),{throwIfNoEntry:false})) continue;
        if (files.has(name)) {
          if (!saved(name,files.get(name))) throw Error("Unsaved guest changes");
          guestFile(DEL,name);
          files.delete(name);
          removed++;
        }
        baseline.delete(name);
        conflicts.delete(name);
        rejected.delete(name);
      } catch(e) {
        skipped++;
        warning=name+" | "+(e.code || e.message);
      }
    }
    for (const entry of entries) {
      const name=entry.name;
      if (!entry.isFile() || !plainName(name)) continue;
      try {
        const data=hostRead(name);
        if (!data) continue;
        const live=files.get(name);
        // Guest-only deletions stay deleted until an explicit reload or restart.
        if (auto && !files.has(name) && baseline.get(name)?.equals(data)) continue;
        if (!live?.equals(data)) {
          if (files.has(name) && !saved(name,live)) {
            skipped++;
            warning=name+" has unsaved guest changes";
            continue;
          }
          if (!files.has(name) && files.size>=61) throw Error("Guest directory full");
          guestFile(WRITE,name,data);
          files.set(name,data);
          incoming.add(name);
        }
        conflicts.delete(name);
        baseline.set(name,data);
      } catch(e) {
        skipped++;
        warning=name+" | "+(e.code || e.message);
      }
    }
    if (!auto || incoming.size || removed || skipped)
      report("Mounted ~/TempleOS | "+incoming.size+" loaded"+(removed?" | "+removed+" removed":"")+
             (skipped?" | "+skipped+" skipped | "+warning:""));
    return incoming;
  }
  function screen() {
    const name="Screen-"+Date.now()+".txt";
    const text=readScreen(false,false).join("\n").trimEnd().replaceAll("·","?")+"\n";
    if (save(name,Buffer.from(text),null)) throw Error("Screen file already exists");
    report("Saved ~/TempleOS/"+name);
  }
  guestFile(MAKE_DIR);
  refresh("startup");
  return {sync,refresh,screen,close:()=>fs.closeSync(fd)};
}

// Use the original guest task's entry point for blocking reads and timer wakes.
// A nested compilation can temporarily replace the active function.
function boot() {
  const file = path.join(__dirname, "runtime.wasm");
  if (!fs.existsSync(file)) throw Error("Put prompt.cjs next to runtime.wasm from the HolyC Node demo.");
  const kernel = new WebAssembly.Module(fs.readFileSync(file));
  const [disk] = WebAssembly.Module.customSections(kernel,"temple.volume.gz");
  if (!disk) throw Error("This runner needs the packaged HolyC Node runtime.");
  let current, depth = 0;
  const workers = new Map();
  function resume() { return result=current(0n,0n,0n,0n,0n,0n,0n); }
  function execute(ptr,size) {
    const parent = current, slot = os.workerModule(ptr);
    const cached = slot > 0 && workers.get(slot);
    depth++;
    try {
      if (cached && cached.id === os.workerIdentity()) current = cached.entry;
      else {
        const code = new WebAssembly.Module(new Uint8Array(os.memory.buffer,ptr,size));
        current = new WebAssembly.Instance(code,{h:{svc:fileService || os.svc}}).exports.f;
        if (slot>0) workers.set(slot,{id:os.workerIdentity(),entry:current});
      }
      return resume();
    } finally {
      depth--;
      if (depth || slot) current = parent;
    }
  }
  const browser = {execute,resume,sin:Math.sin,cos:Math.cos,
    clock: () => performance.now(),
    date: () => (BigInt(Date.now()) << 32n) / 86400000n + (719527n << 32n)};
  os = new WebAssembly.Instance(kernel,{browser,math:Math}).exports;
  new Uint8Array(os.memory.buffer).set(gunzipSync(Buffer.from(disk)),os.mount());
  if (interactive) os.terminalMenu(); // request guest menu labels during paint
  os.resize(640,480);
  os.key(110); // decline installation
  os.key(110); // skip tour
  os.key(324); // maximize the active terminal
  os.key(323); // hide the graphical completion pane
  cols=80; rows=60;
  const text = readScreen(false).join("\n");
  if (!text.includes("TempleOS V5.03") || !text.includes("T:/Home>"))
    throw Error("Unexpected guest display layout. Use runtime.wasm from the original Node demo.");
}

// Read the live labels and selection produced by the same guest DrawMenu
// as the graphical display. Each record is one flag byte and 32 name bytes.
// Avoid writing any control sequences or unchecked guest bytes to the TTY.
function paintMenu(lines,width) {
  const ptr=os.terminalMenu();
  if (!ptr) return false;
  const labels=new Uint8Array(os.memory.buffer,ptr,513*33);
  const headings=[], items=[];
  for (let i=0;i<512 && labels[i*33];i++) {
    const flags=labels[i*33];
    let name="";
    for(let j=i*33+1;j<i*33+33 && labels[j];j++) {
      const c=labels[j];
      name+=c>=32 && c<127 ? String.fromCharCode(c) : "?";
    }
    (flags&1 ? headings : items).push({name,hot:!!(flags&4),checked:!!(flags&8)});
  }
  if(!headings.length) return false;
  let bar="", column=0;
  for(const h of headings) {
    if (h.hot) column=bar.length;
    bar+=(h.hot ? "["+h.name+"]" : " "+h.name+" ")+" ";
  }
  const strip=(line,active)=> {
    const fixed=line.slice(0,width).padEnd(width);
    return colour ? ESC+(active ? "34;103m" : "93;44m")+fixed+reset : fixed;
  };
  const left=Math.max(0, Math.min(bar.length-width, column-Math.floor(width/4)));
  lines[0]=strip(bar.slice(left),false);
  const visible=lines.length-1, focus=items.findIndex(it=>it.hot);
  const start=Math.max(0,Math.min(items.length-visible,focus-visible+1));
  const indent=Math.min(Math.max(0,column-left),width-4-Math.max(0,...items.map(it=>it.name.length)));
  for (let i=0;i<visible && start+i<items.length;i++) {
    const {name,hot,checked}=items[start+i];
    const more=i===0 && start>0 ? "^" : i===visible-1 && start+visible<items.length ? "v" : " ";
    lines[i+1]=strip(" ".repeat(Math.max(0,indent))+(hot?">":" ")+(checked?"*":" ")+name+" "+more,hot);
  }
  return true;
}
const ansi = [30,34,32,36,31,35,33,37,90,94,92,96,91,95,93,97];
function readScreen(style,caret=interactive) {
  os.paint(0);
  const cells = new Uint32Array(os.memory.buffer,os.terminalCells(),cols*rows);
  const lines = [];
  // Strip the window manager's status line, caption and borders.
  for (let y=2;y<rows-1;y++) {
    let line = "", last = -1;
    for (let x=1;x<cols-1;x++) {
      const cell=cells[y*cols+x], code=cell&255;
      let attr=cell>>>8 & 255;
      if (attr===14) attr=224; // keep the yellow caret visible between paints
      if (style && attr!==last) {
        line += ESC + ansi[attr&15] + ";" + (ansi[attr>>4]+10) + "m";
        last=attr;
      }
      const ch=code>=32 && code<127 ? String.fromCharCode(code) : code>127 ? "·" : " ";
      line += !style && caret && attr===224 ? ESC+"7m"+ch+reset : ch;
    }
    lines.push(style ? line+reset : line.trimEnd());
  }
  return lines;
}
function resize() {
  if (interactive && (out.columns<48 || out.rows<12)) {
    out.write(ESC+"2J"+ESC+"HResize to at least 48 x 12. Ctrl+C exits.");
    previous=[];
    return;
  }
  cols=interactive ? Math.min(out.columns+2,240) : 122;
  rows=interactive ? Math.min(out.rows+2,160) : 256;
  os.resize(cols*8,rows*8);
  previous=[];
  if (interactive) { out.write(ESC+"2J"); render(); }
}
function render() {
  if (!active || out.columns<48 || out.rows<12) return;
  const lines=readScreen(colour);
  const menu=paintMenu(lines,cols-2);
  const state=os.inputWaiting() ? "Waiting for input or timer" : "Live CD";
  const storage=mount ? "~/TempleOS | Ctrl+] w screen" : "Ctrl+] keys | No disk saves";
  const status=(prefix ? keyHint() : notice ? " "+notice : menu ? " Arrows move | Enter selects | Esc closes" : " F10 menu | TempleOS 5.03 | "+state+" | "+storage+" | Ctrl+C exits").slice(0,cols-3);
  lines.push(colour ? ESC+"97;44m"+status.padEnd(cols-2)+reset : status);
  let buffer="";
  for (let i=0;i<lines.length;i++) {
    if(lines[i]===previous[i]) continue;
    buffer+=ESC+(i+1)+";1H"+lines[i]+(colour?"":ESC+"K");
  }
  previous=lines;
  if (buffer) out.write(buffer);
}
function service() {
  if (os.workerDelay()===0) os.wakeWorkers();
  if (os.wakeDelay()===0) os.wakeTask();
}
function schedule() {
  clearTimeout(tick);
  const delays=[os.wakeDelay(),os.workerDelay()].filter(n=>n>=0);
  if (!delays.length) return;
  tick=setTimeout(()=>{
    service();
    if (!os.inputWaiting()) mount?.sync();
    render();
    schedule();
  }, Math.min(2147483647, Math.ceil(Math.min(...delays))));
}
// The prompt uses the port's command codes (browser.js). A running HolyC
// program, including Ed, takes PC scans with modifier bits (input.js).
const SHIFT=0x200, CTRL=0x400, ALT=0x800;
const promptCodes={escape:27,return:13,enter:13,backspace:8,tab:9,delete:127,
  home:292,end:291,left:293,up:294,right:295,down:296,pageup:297,pagedown:298};
const scans={escape:1,backspace:14,tab:15,return:28,enter:28,
  home:199,up:200,pageup:201,left:203,right:205,end:207,down:208,pagedown:209,
  insert:210,delete:211};
for (let f=1;f<=12;f++) scans["f"+f]=f<=10 ? 58+f : 76+f;
const normal="1234567890-=";
const shifted="!@#$%^&*()_+";
const consoleF=["[25~","[26~","[28~","[29~","[31~","[32~","[33~","[34~"];
const chars=new Map();
for (const [first,lo,hi] of [[2,normal,shifted],[16,"qwertyuiop[]","QWERTYUIOP{}"],
  [30,"asdfghjkl;'\u0060","ASDFGHJKL:\"~"],[43,"\\zxcvbnm,./","|ZXCVBNM<>?"],[57," "," "]]) {
  for (let i=0;i<lo.length;i++) {
    chars.set(lo[i],{scan:first+i,shift:0});
    if (lo[i]!==hi[i]) chars.set(hi[i],{scan:first+i,shift:SHIFT});
  }
}
function readKey(s,k) {
  const seq=k.sequence||"";
  let name=k.name, text=s;
  let flags=(k.shift?SHIFT:0)|(k.ctrl?CTRL:0)|(k.meta?ALT:0);
  // readline marks even a lone Esc as Meta. Linux console and rxvt
  // encode Shift+F1..F8 as F13..F20 instead of xterm's modifier suffix.
  if (name==="escape") flags&=~ALT;
  else if (seq.startsWith("\x1b\x1b")) flags|=ALT;
  const legacy=consoleF.indexOf(k.code);
  if (legacy>=0) {name="f"+(legacy+1); flags|=SHIFT;}
  // Terminals that distinguish Shift+Esc or Shift+Backspace using CSI u.
  const ext=/^\x1b\[(\d{1,3});([1-8])u$/.exec(seq);
  if (ext) {
    const code=Number(ext[1]), mod=Number(ext[2])-1;
    flags=(mod&1?SHIFT:0)|(mod&2?ALT:0)|(mod&4?CTRL:0);
    name=({27:"escape",127:"backspace",8:"backspace",9:"tab",13:"return"})[code];
    text=String.fromCharCode(code);
  } else if (/^\x1b[\x01-\x1a]$/.test(seq) && !name) {
    name=String.fromCharCode(seq.charCodeAt(1)+96);
    flags=CTRL|ALT;
  } else if (k.meta && seq.length===2) text=seq[1];
  if (Object.hasOwn(scans,name)) return {name,scan:scans[name],flags,ch:-1};
  if (flags&CTRL && /^[a-z]$/.test(name)) text=name;
  if (seq==="\0") {text=" "; flags=CTRL;}
  if (seq==="\x1c") {text="\\"; flags=CTRL;}
  if (seq==="\x1e") {text="6"; flags=CTRL|SHIFT;}
  if (seq==="\x1f") {text="-"; flags=CTRL|SHIFT;}
  if (typeof text!=="string" || !chars.has(text)) return;
  const {scan,shift}=chars.get(text);
  return {name:text.toLowerCase(),scan,flags:flags|shift,ch:text.charCodeAt(0)};
}
function guestKey({name,scan,flags,ch}) {
  const shift=!!(flags&SHIFT), ctrl=!!(flags&CTRL), alt=!!(flags&ALT);
  if (flags===(CTRL|ALT) && (name==="n" || name==="tab") &&
      os.inputWaiting() && os.focusWaitingTerminal(0,0,1)) return;
  const peer=os.peerTyping();
  const base=scan&127;
  if (!flags && [68,1,28,75,77,72,80].includes(base)) {
    if (os.menuKey(base)) return;
  } else os.menuKey(0); // dismiss without losing the next typed character
  if ((os.inputWaiting() && !peer) || os.readerWaiting()) {
    os.keyEvent(ch,scan,flags,0);
    if (os.inputWaiting() && !os.peerTyping()) os.keyEvent(ch,scan,flags,1);
    else os.releaseKeys();
    return;
  }
  const f=/^f\d+$/.test(name) ? Number(name.slice(1)) : 0;
  if (ctrl && alt) {
    if (name==="b") os.key(329);
    else {
      const letter=name==="tab"?"n":name==="escape"?"t":name;
      if (/^[a-z]$/.test(letter)) os.shortcut(letter.toUpperCase().charCodeAt(0),+shift);
    }
  } else if (ctrl && !peer) {
    if (f && f<=10) os.key((shift?350:340)+f-1);
    else if (/^\d$/.test(name)) os.key((shift?370:360)+Number(name));
    else if (name==="m") os.key(shift?332:330);
    else if (name==="o") os.collapseDocument(+shift);
  } else if (!ctrl && !alt) {
    if (f) {
      const special=shift && ({1:333,6:334,7:327})[f];
      os.key(special || (f<=10 ? 300+f : f===11 ? 323 : 324));
    } else if (shift && name==="escape") os.key(28);
    else if (shift && name==="tab") os.key(331);
    else if (Object.hasOwn(promptCodes,name)) os.key(promptCodes[name]);
    else if (ch>=32) os.key(ch);
  }
}
// Ctrl+] arms a single guest key when the desktop intercepts a shortcut.
let prefix=null;
function keyHint() {
  const mods=(prefix.flags&CTRL?"Ctrl+":"")+(prefix.flags&ALT?"Alt+":"")+(prefix.flags&SHIFT?"Shift+":"");
  if (mount && !prefix.literal && !prefix.flags) return " w save screen | r reload Linux | 1..0 - = F1..12 | s Shift c Ctrl a Alt";
  return " "+mods+(prefix.literal?"Next key":"1..0 - = for F1..12 | s Shift c Ctrl a Alt | Space literal | Ctrl+] cancel");
}
function dispatch(s,key) {
  notice="";
  if (key.sequence==="\x1d") {
    prefix=prefix ? null : {flags:0,literal:false};
    return;
  }
  let event=readKey(s,key);
  if (!event) return;
  if (prefix) {
    if (mount && !prefix.literal && !prefix.flags && (s==="r" || s==="w")) {
      prefix=null;
      try {
        if (s==="w") mount.screen();
        else mount.refresh();
      } catch(e) { report("Folder error: "+(e.code || e.message)); }
      return;
    }
    if (!prefix.literal) {
      if (s===" ") {prefix.literal=true;return;}
      if (s==="s" || s==="c" || s==="a") {
        prefix.flags^=({s:SHIFT,c:CTRL,a:ALT})[s];
        return;
      }
      const index=typeof s==="string" && s.length===1 ? Math.max(normal.indexOf(s),shifted.indexOf(s)) : -1;
      if (index>=0) {
        const name="f"+(index+1);
        event={name,scan:scans[name],ch:-1,flags:event.flags};
      }
    }
    event.flags|=prefix.flags;
    prefix=null;
  } else if (event.flags===CTRL) {
    if (event.name==="c" || event.name==="d") return stop();
    if (event.name==="e") event={name:"escape",scan:1,flags:0,ch:-1};
    else if (event.name==="b") {
      os.menuKey(0);
      if (os.inputWaiting()) os.keyEvent(99,46,CTRL|ALT,0);
      else os.key(27);
      return;
    }
  }
  // Check right before submitting the line, even if it was already typed
  // when the Linux editor saved. Never replace a live Ed buffer.
  let incoming;
  if (mount && (event.name==="return" || event.name==="enter")) {
    try { incoming=mount.refresh("auto"); }
    catch(e) { report("Folder error: "+(e.code || e.message)); }
  }
  guestKey(event);
  return incoming;
}
function stop() {
  if (!active) return;
  active=false;
  clearTimeout(tick);
  input.setRawMode(false);
  input.pause();
  out.write(reset+ESC+"?25h"+ESC+"?1049l");
  mount?.sync();
  mount?.close();
}
function keypress(s,key={}) {
  if (!active) return;
  if (out.columns<48 || out.rows<12) {
    if (key.ctrl && ["c","d"].includes(key.name)) stop();
    return;
  }
  const wasWaiting=os.inputWaiting();
  const incoming=dispatch(s,key);
  if (!active) return;
  if (mount && !os.inputWaiting() && (wasWaiting || key.name==="return" || key.name==="enter" || key.name==="escape"))
    mount.sync(incoming);
  render();
  schedule();
}
async function main() {
  if (process.argv.includes("--help")) {
    console.log([
      "node prompt.cjs [--mount]",
      "--mount shares plain text in ~/TempleOS as T:/Home/Linux.",
      'Try Ed("Linux/notes.TXT"); in mounted mode. Uppercase .TXT avoids a warning in Ed.',
      "Linux edits and deletions sync before each prompt command. Ctrl+] then r reloads.",
      "Guest Del leaves Linux files in place. Ctrl+] then w saves the visible screen.",
      "F7 inserts a word. Shift+F7 selects a Bible passage.",
      "If keys are intercepted, press Ctrl+] then 7 for F7 or Ctrl+] then s then 7 for Shift+F7.",
      "Esc or Ctrl+E saves and exits Ed. Ctrl+] then s then Esc cancels Ed.",
      "Ctrl+B interrupts a waiting command. Ctrl+C or Ctrl+D exits Node.",
      "Text mode. ASCII input. The virtual disk resets on exit."
    ].join("\n"));
    return;
  }
  boot();
  if (mountEnabled) mount=shareText();
  if (!interactive) {
    if(input.isTTY) throw Error("Use a terminal or pipe commands to stdin.");
    resize();
    const source=fs.readFileSync(0,"utf8").replace(/\r\n?/g,"\n");
    if (/[^ -~\n\t]/.test(source)) throw Error("Use printable ASCII input.");
    for(const c of source) {
      const ch=c==="\n"?13:c.charCodeAt(0);
      const held=os.inputWaiting() && !os.peerTyping();
      os.key(ch);
      if (held && os.inputWaiting()) os.keyEvent(ch,0,0,1);
      while (os.wakeDelay()>=0) {
        await sleep(Math.min(100,Math.ceil(os.wakeDelay())));
        service();
      }
    }
    mount?.sync();
    mount?.close();
    console.log(readScreen(false).join("\n").trimEnd());
    if(os.inputWaiting()) process.exitCode=2;
    return;
  }
  // Keep ANSI arrow sequences intact without a half-second wait for Esc.
  readline.emitKeypressEvents(input, {escapeCodeTimeout: 100});
  input.setRawMode(true);
  active=true;
  process.once("exit",stop);
  for (const signal of ["SIGINT","SIGTERM","SIGHUP"]) process.once(signal,stop);
  out.write(ESC+"?1049h"+ESC+"?25l");
  resize();
  out.on("resize",resize);
  input.on("keypress",keypress);
  input.resume();
  schedule();
}
if (require.main===module) main().catch(err=>{stop();console.error(err.message);process.exitCode=1;});

// In-process access for the trusted TempleDB server. This deliberately
// does not import the rest of the Linux directory into the guest.
function headless() {
  boot();
  guestFile(MAKE_DIR);
  return {
    put(name,data){guestFile(WRITE,name,Buffer.from(data));},
    get(name){
      const data=guestFiles().get(name);
      if (!data) throw Error("No guest file "+name);
      return Buffer.from(data);
    },
    evaluate(source,device){
      if (!/^[ -~]{1,500}$/.test(source)) throw Error("Invalid guest command");
      result=undefined;
      if(device)fileService=require("./linux-file.cjs").services(os,device);
      try {
        for (const ch of source) os.key(ch.charCodeAt(0));
        os.key(13);
      } finally { fileService=undefined; }
      if (os.inputWaiting() || os.readerWaiting() || os.running() || typeof result!=="bigint") {
        const tail=readScreen(false,false).join("\n").trimEnd().slice(-390);
        throw Error("HolyC could not complete the command. "+tail);
      }
      return Number(result);
    },
    // FileRead returns a guest allocation. The server only passes paths
    // from its bundled public catalog to this function.
    readSource(filename){
      const arg=os.svc(CALLOC,BigInt(filename.length+9),0n,0n,0n,0n,0n);
      if (!arg) throw Error("Cannot allocate path");
      let ptr;
      try {
        const input=Buffer.from(os.memory.buffer,Number(arg),filename.length+9);
        input.write(filename,8,"ascii");
        ptr=os.svc(33n,arg+8n,arg,0n,0n,0n,0n);
        const size=Number(input.readBigUInt64LE(0));
        if (!ptr || size>150000) throw Error("Cannot read source");
        return Buffer.from(new Uint8Array(os.memory.buffer,Number(ptr),size));
      } finally {
        if (ptr) os.svc(DEALLOC,ptr,0n,0n,0n,0n,0n);
        os.svc(DEALLOC,arg,0n,0n,0n,0n,0n);
      }
    },
    display(){return readScreen(false,false).join("\n").trimEnd();}
  };
}
module.exports={headless,openFolder};
