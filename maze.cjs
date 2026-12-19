#!/usr/bin/env node
"use strict";
// Run beside holyc.cjs and runtime.wasm from the HolyC Node demo.
// node maze.cjs           new maze
// node maze.cjs 42        repeat a specific maze
// node maze.cjs 42 --plain   plain text, no animation
const {createSession} = require("./holyc.cjs");
const {randomInt} = require("node:crypto");
const {setTimeout: wait} = require("node:timers/promises");
const assert = require("node:assert/strict");

// HOLYC SOURCE
// Each function goes to the prompt separately to respect its 500-character limit.
// The 61 x 21 grid has 30 x 10 rooms on odd coordinates, surrounded by walls.
const source = [
  "I64 mzW=61,mzH=21;",
  "U8 *board=CAlloc(mzW*mzH); I64 *trail=CAlloc(8*mzW*mzH);",

  // Convert a compass direction to a signed offset in the flat array.
  `I64 MDir(I64 k)
  {
    if(k==0) return 1;
    if(k==1) return mzW;
    if(k==2) return -1;
    return -mzW;
  }`,

  // Each dig moves through one wall to the next room, two squares away.
  `I64 CanDig(I64 p,I64 d)
  {
    if(d==1)   return p%mzW < mzW-2;
    if(d==-1)  return p%mzW > 1;
    if(d==mzW) return p/mzW < mzH-2;
    return p/mzW > 1;
  }`,

  // Randomized depth-first search. Each new room has one way in.
  // Backtrack through the stack when no unexplored neighbors remain.
  `I64 Carve(U8 *m,I64 *stack,I64 seed)
  {
    I64 t=0,p,i,d,count=1;
    stack[0]=mzW+1;
    m[mzW+1]=1;
    while(t>=0){
      p=stack[t];
      seed=seed*16807%2147483647;
      for(i=0;i<4;i++){
        d=MDir((seed+i)%4);
        if(CanDig(p,d) && !m[p+2*d]) break;
      }
      if(i==4) t--;
      else {
        m[p+d]=1;
        m[p+2*d]=1;
        stack[++t]=p+2*d;
        count++;
      }
    }
    return count;
  }`,

  // Breadth-first search from the entrance. Wall=0, open=1, visited=2..5
  // (the direction used to arrive), entrance=6. The outer wall stays closed.
  `I64 SearchMaze(U8 *m,I64 *q)
  {
    I64 head=0,tail=1,p,i,next;
    q[0]=mzW+1;
    m[q[0]]=6;
    while(head<tail){
      p=q[head++];
      if(p==mzW*(mzH-1)-2) return head;
      for(i=0;i<4;i++){
        next=p+MDir(i);
        if(m[next]==1){
          m[next]=2+i;
          q[tail++]=next;
        }
      }
    }
    return -1;
  }`,

  // Follow the stored directions backward from exit to entrance.
  `I64 TraceMaze(U8 *m,I64 *q)
  {
    I64 p=mzW*(mzH-1)-2,n=0;
    while(p!=mzW+1 && n<mzW*mzH-1){
      if(m[p]<2 || m[p]>5) return -1;
      q[n++]=p;
      p-=MDir(m[p]-2);
    }
    q[n]=p;
    return n;
  }`,

  // Return one row as a 61-bit integer and five cell indices per I64.
  `I64 MazeRow(U8 *m,I64 row)
  {
    I64 bits=0,i;
    for(i=mzW-1;i>=0;i--)
      bits=bits*2+(m[row*mzW+i]!=0);
    return bits;
  }`,

  `I64 RoutePack(I64 *q,I64 k)
  {
    I64 i,bits=0;
    for(i=0;i<5;i++){
      bits*=2048;
      if(k>=0) bits+=q[k--];
    }
    return bits;
  }`
];

// NODE HOST
// The Node side calls HolyC, decodes its results and draws the terminal.
function solve(seed) {
  const hc = createSession();
  for (const definition of source) hc(definition);
  const width = Number(hc("mzW;")), height = Number(hc("mzH;"));
  const rooms = Number(hc(`Carve(board,trail,${seed});`));
  assert.equal(rooms, (width-1)*(height-1)/4);
  const open = [];
  for (let y=0; y<height; y++) {
    const row = hc(`MazeRow(board,${y});`);
    for (let x=0; x<width; x++) open.push(Boolean(row & (1n << BigInt(x))));
  }
  assert.equal(open.filter(Boolean).length, rooms*2-1);
  function readTrail(count) {
    assert.ok(count>0 && count<=open.length, "HolyC returned an invalid trail");
    const cells = [];
    for (let k=count-1; k>=0; k-=5) {
      const batch = hc(`RoutePack(trail,${k});`);
      for (let i=0; i<5 && i<=k; i++)
        cells.push(Number((batch >> BigInt((4-i)*11)) & 2047n));
    }
    return cells;
  }
  const visited = readTrail(Number(hc("SearchMaze(board,trail);"))).reverse();
  const path = readTrail(1 + Number(hc("TraceMaze(board,trail);")));
  hc("Free(board);Free(trail);0;");

  const start = width+1, end = width*(height-1)-2;
  for (const cells of [visited, path]) {
    assert.equal(cells[0], start);
    assert.equal(cells.at(-1), end);
    assert.equal(new Set(cells).size, cells.length);
    assert.ok(cells.every(cell => open[cell]), "Trail crosses a wall");
  }
  for (let i=1; i<path.length; i++) {
    const a=path[i-1], b=path[i];
    const dx=Math.abs(a%width-b%width);
    const dy=Math.abs(Math.floor(a/width)-Math.floor(b/width));
    assert.equal(dx+dy, 1, "Non-adjacent steps");
  }
  return {width, height, open, rooms, visited, path, start, end};
}

async function main() {
  const args = process.argv.slice(2).filter(a => a !== "--plain");
  if (args.length>1 || (args.length && !/^\d+$/.test(args[0])))
    throw Error("Usage: node maze.cjs [seed] [--plain]");
  const seed = args.length ? Number(args[0]) : randomInt(1,2147483647);
  if (seed<1 || seed>=2147483647) throw Error("Choose a seed from 1 to 2147483646.");
  const {width, height, open, rooms, visited, path, start, end} = solve(seed);
  const out = process.stdout;
  const animate = out.isTTY && out.columns>width && out.rows>=height+3 &&
    !process.argv.includes("--plain") && !("NO_COLOR" in process.env) && process.env.TERM!=="dumb";
  const header = `HOLYC   /   MAZE     ${rooms} rooms     seed ${seed}`;
  const stats = `Solved    ${path.length-1} steps    ${visited.length} squares searched`;
  const grid = open.map(v => v ? " " : "#");
  grid[start]="S";
  grid[end]="E";
  if (!animate) {
    console.log(header);
    for (const p of path.slice(1,-1)) grid[p]=".";
    for (let y=0;y<height;y++) console.log(grid.slice(y*width,(y+1)*width).join(""));
    console.log(stats);
    return;
  }
  const paint = (code, text) => "\x1b[38;5;" + code + "m" + text + "\x1b[0m";
  const glyphs = {
    "#":paint(61,"█"), " ":" ", "S":paint(120,"S"), "E":paint(213,"E"),
    "+":paint(39,"·"), ".":paint(221,"●"), "@":paint(231,"◆")
  };
  // Only redraw the rows occupied by the maze. Leave shell history intact.
  const frame = (label, first=false) => {
    const lines=[];
    for (let y=0;y<height;y++)
      lines.push(grid.slice(y*width,(y+1)*width).map(s=>glyphs[s]).join(""));
    const up = first ? "" : "\r\x1b[" + height + "A";
    out.write(up + lines.join("\n") + "\n\x1b[2K" + label);
  };
  console.log(paint(123,header));
  frame("Searching from S to E",true);
  for (const [cells,mark,label] of [[visited,"+","Searching"],[path,".","Tracing route"]]) {
    const batch=Math.max(1,Math.ceil(cells.length/48));
    for (let i=1;i<cells.length-1;) {
      const last=Math.min(i+batch,cells.length-1);
      for (;i<last;i++) grid[cells[i]]=mark;
      const tip=cells[i-1];
      grid[tip]="@";
      frame(label+"    "+i+" / "+(cells.length-1));
      grid[tip]=mark;
      await wait(34);
    }
  }
  for (const cell of visited) if (grid[cell]==="+") grid[cell]=" ";
  frame(paint(120,stats));
  out.write("\n");
}
main().catch(error => {console.error(error.message);process.exitCode=1;});
