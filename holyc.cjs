"use strict";
// Headless host adapted from neonprecinct/TemplsOSWASM tests/consolecheck.cjs.
const fs = require("node:fs");
const path = require("node:path");
const { gunzipSync } = require("node:zlib");
const { performance } = require("node:perf_hooks");

let kernel, disk;
function loadRuntime() {
  if (disk) return;
  kernel = new WebAssembly.Module(fs.readFileSync(path.join(__dirname, "runtime.wasm")));
  const [data] = WebAssembly.Module.customSections(kernel, "temple.volume.gz");
  if (!data) throw Error("Missing embedded TempleOS disk. Use the included runtime.wasm.");
  disk = gunzipSync(Buffer.from(data));
}

function createSession(onExecution) {
  loadRuntime();
  let os, current, result, depth = 0;
  function resume() {
    return result = current(0n, 0n, 0n, 0n, 0n, 0n, 0n);
  }
  function execute(ptr, size) {
    const parent = current;
    depth++;
    try {
      const bytes = new Uint8Array(os.memory.buffer, ptr, size);
      const code = new WebAssembly.Module(bytes);
      current = new WebAssembly.Instance(code, {h: {svc: os.svc}}).exports.f;
      if (!onExecution || depth !== 1) return resume();
      const start = performance.now();
      const value = resume();
      onExecution(performance.now() - start, value);
      return value;
    } finally {
      if (--depth) current = parent;
    }
  }
  const browser = {
    execute, resume, sin: Math.sin, cos: Math.cos,
    clock: () => performance.now(),
    date: () => (BigInt(Date.now()) << 32n) / 86400000n + (719527n << 32n)
  };
  os = new WebAssembly.Instance(kernel, {browser, math: Math}).exports;
  new Uint8Array(os.memory.buffer).set(disk, os.mount());
  os.resize(640, 480);
  os.key(110); // decline installation
  os.key(110); // skip tour

  return function evaluate(source) {
    // The command line accepts at most 500 printable ASCII characters.
    // Preserve spaces in string literals, and reject line comments because
    // the prompt reads a single physical line.
    const line = source.trim().replace(/[\r\n\t]/g, " ");
    if (!line || line.length > 500 || /[^ -~]/.test(line))
      throw Error("Use a nonempty HolyC snippet of at most 500 ASCII characters.");
    if (line.includes("//")) throw Error("This demo takes one prompt line. Remove // comments.");
    result = undefined;
    for (const ch of line) os.key(ch.charCodeAt(0));
    os.key(13);
    if (os.inputWaiting() || os.readerWaiting() || os.running())
      throw Error("Interactive or suspended programs are outside this demo.");
    if (typeof result !== "bigint")
      throw Error("No result. Check HolyC syntax and finish with an integer expression and semicolon.");
    return result;
  };
}
function run(source) { return createSession()(source); }
module.exports = {run, createSession};

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    let source;
    if (!args.length) source = fs.readFileSync(path.join(__dirname, "total.HC"), "utf8");
    else if (args.length === 1 && /\.HC$/i.test(args[0])) source = fs.readFileSync(args[0], "utf8");
    else if (args.length === 1) source = args[0];
    else throw Error('Usage: node holyc.cjs [total.HC | "6*7;"]');
    console.log(run(source).toString());
  } catch (err) {
    console.error("HolyC:", err.message);
    process.exitCode = 1;
  }
}
