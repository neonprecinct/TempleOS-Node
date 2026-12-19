// Assemble the landing page and browser-only TempleDB under one Pages root.
"use strict";
const fs=require("node:fs"), path=require("node:path");
const {buildPages}=require("./build-pages.cjs");
const dest=path.resolve(process.argv[2]||"dist");
if(fs.existsSync(dest)&&fs.readdirSync(dest).length)throw Error("Select a new or empty output directory.");
fs.cpSync(path.join(__dirname,"site"),dest,{recursive:true});
fs.writeFileSync(path.join(dest,".nojekyll"),"");
buildPages(path.join(dest,"database"),{home:"../"});
const shots=path.join(dest,"screenshots");
fs.mkdirSync(shots);
for(const name of ["runner","maze","prompt","templedb"]){
  fs.copyFileSync(path.join(__dirname,"docs/screenshots",name+".png"),path.join(shots,name+".png"));
}
console.log("Built the project site in "+dest);
