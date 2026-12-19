"use strict";
const { performance } = require("node:perf_hooks");
const assert = require("node:assert/strict");
const { createSession } = require("./holyc.cjs");

// Sum 1 through 50,000. Every intermediate fits in each representation.
const n = 50000;
const expected = n * (n + 1) / 2;
function sumNumber(count) {
  let s = 0;
  for (let i = 1; i <= count; i++) s += i;
  return s;
}
function sumBigInt(count) {
  let s = 0n;
  for (let i = 1n; i <= count; i++) s += i;
  return s;
}
let guestMs;
const evaluate = createSession((ms, value) => {
  if (value === BigInt(expected)) guestMs = ms;
});
evaluate("I64 Sum(I64 count){I64 i=0,s=0;for(i=1;i<=count;i++)s+=i;return s;}");
const command = "Sum(" + n + ");";
function time(fn, arg, expected) {
  const start = performance.now();
  const result = fn(arg);
  const ms = performance.now() - start;
  assert.equal(result, expected);
  return ms;
}
const samples = [[], [], [], []];
for (let i = 0; i < 60; i++) {
  guestMs = undefined;
  const times = [time(sumNumber, n, expected),
                 time(sumBigInt, BigInt(n), BigInt(expected)),
                 time(evaluate, command, BigInt(expected)), guestMs];
  assert.ok(Number.isFinite(guestMs));
  if (i >= 9) times.forEach((ms, k) => samples[k].push(ms));
}
const labels = ["JavaScript Number", "JavaScript BigInt",
                "HolyC prompt, including compilation", "HolyC execution within that prompt"];
console.log(process.version + " | 1 through " + n + " = " + expected);
console.log("Median of 51 runs, milliseconds per sum, excluding startup");
samples.forEach((values, i) => {
  values.sort((a,b) => a-b);
  console.log(labels[i].padEnd(38) + values[25].toFixed(4));
});
