// Build only the public database client, with no access to local user files.
"use strict";
const fs=require("node:fs"), path=require("node:path"), {gzipSync}=require("node:zlib");
function buildPages(dest,{home}={}){
  if(fs.existsSync(dest)&&fs.readdirSync(dest).length) throw Error("Select a new or empty output directory.");
  fs.mkdirSync(dest,{recursive:true});
  for(const dir of ["public","pages"])fs.cpSync(path.join(__dirname,dir),dest,{recursive:true});
  for(const name of ["catalog.json","TempleDB.HC","store.js"])fs.copyFileSync(path.join(__dirname,name),path.join(dest,name));
  fs.copyFileSync(path.join(__dirname,"trace.cjs"),path.join(dest,"trace.js"));
  fs.writeFileSync(path.join(dest,".nojekyll"),"");
  fs.writeFileSync(path.join(dest,"runtime.bin"),gzipSync(fs.readFileSync(path.join(__dirname,"runtime.wasm"))));
  for(const filename of ["index.html","live.html","style.css"]){
    const p=path.join(dest,filename);
    let content=fs.readFileSync(p,"utf8").replaceAll('href="/live"','href="./live.html"')
      .replaceAll('href="/','href="./').replaceAll('src="/','src="./').replaceAll('url(/fonts/','url(./fonts/');
    if(filename==="index.html"){
      content=content.replace('<script src="./app.js"', '<script src="./pages.js" defer></script><script src="./app.js"');
      if(home)content=content.replace('href="#library"','href="'+home+'" title="TempleOS for Node.js home"')
        .replace('<footer class="wrap">','<footer class="wrap"><a href="'+home+'">← TempleOS for Node.js</a>');
    }
    if(filename==="live.html"){
      content=content.replace('<script defer src="./live.js">',
        '<script defer src="./activity.js"></script><script defer src="./pages.js"></script><script defer src="./live.js">');
      if(home)content=content.replace('href="./" class="logo"','href="'+home+'" class="logo" title="TempleOS for Node.js home"');
    }
    fs.writeFileSync(p,content);
  }
}
if(require.main===module){
  const dest=path.resolve(process.argv[2]||"dist");
  buildPages(dest);
  console.log("Static TempleDB site built in "+dest);
}
module.exports={buildPages};
