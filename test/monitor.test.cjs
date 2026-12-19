"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {spawn} = require("node:child_process");
const {once} = require("node:events");
const {createInterface} = require("node:readline");

test("The terminal monitor follows atomic table replacements without changing the file",
  {timeout: 20000, skip: process.platform !== "linux"}, async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "templedb-watch-"));
    const file = path.join(dir, "TempleDB.TXT");
    function save(title) {
      const row = title ? "000001\t2\t0\t00\t2026-01-01\t"+title+"\t\t\n" : "";
      const data = "TDB1\t000002\n"+row;
      fs.writeFileSync(file+".new", data);
      fs.renameSync(file+".new", file);
      return data;
    }
    save("");
    const proc = spawn(process.execPath, [path.resolve(__dirname, "../watch-templedb.cjs"), file]);
    const lines = createInterface({input: proc.stdout});
    t.after(async () => {
      if (proc.exitCode === null && proc.signalCode === null) {
        const done = once(proc, "exit");
        proc.kill();
        await done;
      }
      fs.rmSync(dir, {recursive:true, force:true});
    });
    const output = lines[Symbol.asyncIterator]();
    async function check(expected) {
      const line = await output.next();
      assert.match(line.value, expected);
    }
    await check(/Watching/);
    await check(/READY +0 records/);
    save("Maze");
    await check(/INSERT +#1 +"Maze"/);
    const updated = save("Maze 2");
    await check(/UPDATE +#1 +title "Maze" → "Maze 2"/);
    assert.equal(fs.readFileSync(file, "utf8"), updated);
    save("");
    await check(/DELETE +#1 +"Maze 2"/);
  });
