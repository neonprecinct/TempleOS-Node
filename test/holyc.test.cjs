"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const path = require("node:path");
const {run, createSession} = require("..");

function cli(file, ...args) {
  return execFileSync(process.execPath, [path.join(__dirname, "..", file), ...args],
    {encoding: "utf8", timeout: 30000});
}

test("HolyC returns 64-bit integers and retains functions within a session", () => {
  assert.equal(run("6*7;"), 42n);
  const hc = createSession();
  hc("I64 Square(I64 n){return n*n;}");
  assert.equal(hc("Square(12);"), 144n);
  assert.equal(hc("Square(100000001);"), 10000000200000001n);
  assert.equal(cli("holyc.cjs", path.join(__dirname, "..", "total.HC")).trim(), "3750");
});

test("Maze repeats a seed and traces a shortest path from S to E", () => {
  const printMaze = seed => cli("maze.cjs", String(seed), "--plain").trimEnd().split("\n");
  const first = printMaze(42);
  assert.deepEqual(first, printMaze(42));
  const board = first.slice(1, -1);
  assert.notDeepEqual(board, printMaze(43).slice(1, -1));
  assert.match(first[0], /300 rooms\s+seed 42$/);
  assert.equal(board.length, 21);
  for (const row of board) assert.match(row, /^[# .SE]{61}$/);

  // Check the terminal output independently of the HolyC trail decoder.
  const cells = board.join("");
  const start = cells.indexOf("S"), end = cells.indexOf("E");
  assert.equal(start, 62);
  assert.equal(end, cells.length-63);
  function distance(allowed) {
    const queue = [start], steps = new Map([[start, 0]]);
    for (const p of queue) {
      if (p === end) return steps.get(p);
      for (const n of [p-61, p+61, p-1, p+1]) {
        if (allowed.includes(cells[n]) && !steps.has(n)) {
          steps.set(n, steps.get(p)+1);
          queue.push(n);
        }
      }
    }
    assert.fail("No path reaches the exit");
  }
  const shortest = distance(" .E");
  assert.equal(distance(".E"), shortest);
  assert.equal(cells.split(".").length, shortest);
  assert.match(first.at(-1), new RegExp("^Solved +"+shortest+" steps"));
});
