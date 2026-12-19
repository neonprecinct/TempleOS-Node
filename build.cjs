// Optional: rebuild this demo's self-contained Wasm module from a checkout.
// node build.cjs /path/to/TemplsOSWASM
const fs = require("node:fs");
const path = require("node:path");
const {gzipSync} = require("node:zlib");
const root = process.argv[2];
if (!root) throw Error("Pass the TemplsOSWASM directory as an argument.");
const base = fs.readFileSync(path.join(root, "temple.wasm"));
const disk = gzipSync(fs.readFileSync(path.join(root, "volume.dat")), {level: 9});

// A WebAssembly custom section is ignored by the program itself. The Node
// host reads this one before it boots the guest. No changes to code or data.
function leb128(x) {
  const bytes = [];
  do {
    bytes.push((x & 127) | (x >= 128 ? 128 : 0));
    x >>>= 7;
  } while (x);
  return Buffer.from(bytes);
}
const name = Buffer.from("temple.volume.gz");
const section = Buffer.concat([leb128(name.length), name, disk]);
const output = Buffer.concat([base, Buffer.from([0]), leb128(section.length), section]);
if (!WebAssembly.validate(output)) throw Error("Invalid Wasm module");
fs.writeFileSync(path.join(__dirname, "runtime.wasm"), output);
