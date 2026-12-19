// Build static assets without reading the user's database.
const fs=require("node:fs"), path=require("node:path"), {gzipSync}=require("node:zlib");
const dest=path.resolve(process.argv[2]||"dist");
if(fs.existsSync(dest)&&fs.readdirSync(dest).length) throw Error("Select a new or empty output directory.");
fs.mkdirSync(dest,{recursive:true});
for(const dir of ["public","pages"])fs.cpSync(path.join(__dirname,dir),dest,{recursive:true});
for(const name of ["catalog.json","TempleDB.HC","store.js"])fs.copyFileSync(path.join(__dirname,name),path.join(dest,name));
fs.writeFileSync(path.join(dest,".nojekyll"),"");
fs.writeFileSync(path.join(dest,"runtime.bin"),gzipSync(fs.readFileSync(path.join(__dirname,"runtime.wasm"))));
for(const filename of ["index.html","style.css"]){
  const p=path.join(dest,filename);
  const content=fs.readFileSync(p,"utf8").replaceAll('href="/','href="./').replaceAll('src="/','src="./')
    .replaceAll('url(/fonts/','url(./fonts/').replace('<script src="./app.js"', '<script src="./pages.js" defer></script><script src="./app.js"');
  fs.writeFileSync(p,content);
}
console.log("Static TempleDB site built in "+dest);
