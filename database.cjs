"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {headless,openFolder} = require("./prompt.cjs");
const catalog = require("./catalog.json");
const {createStore,DbError,types}=require("./store.js");
const engine=fs.readFileSync(path.join(__dirname,"TempleDB.HC"));
const version=buf=>createHash("sha256").update(buf).digest("hex").slice(0,20);
function openDB({empty=false}={}) {
  const vm=headless();
  return createStore({vm,folder:openFolder(),catalog,engine,version,empty});
}
module.exports={openDB,DbError,types};
