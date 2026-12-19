#!/usr/bin/env node
"use strict";
const http=require("node:http");
const net=require("node:net");
const fs=require("node:fs");
const path=require("node:path");
const {createHash}=require("node:crypto");
const {openDB,DbError}=require("./database.cjs");
const {homedir}=require("node:os");

async function jsonBody(req) {
  if(!/^application\/json\b/i.test(req.headers["content-type"]||""))
    throw new DbError(415,"Use a JSON body.");
  const chunks=[];
  let length=0;
  for await (const chunk of req) {
    if ((length+=chunk.length)>32768) throw new DbError(413,"Too much data.");
    chunks.push(chunk);
  }
  try{return JSON.parse(Buffer.concat(chunks).toString());}
  catch{throw new DbError(400,"Invalid JSON.");}
}

function createServer(db) {
  const assets=new Map();
  for (const name of ["live.html","live.css","live.js","index.html","app.js","art.js","style.css","favicon.svg",
    ...fs.readdirSync(path.join(__dirname,"public/fonts")).filter(f=>f.endsWith(".woff2")).map(f=>"fonts/"+f)]) {
    const mime={html:"text/html",css:"text/css",js:"text/javascript",svg:"image/svg+xml",woff2:"font/woff2"};
    assets.set("/"+name,{type:mime[name.split(".").at(-1)],body:fs.readFileSync(path.join(__dirname,"public",name))});
  }
  assets.set("/",assets.get("/index.html"));
  assets.set("/live",assets.get("/live.html"));
  return http.createServer({requestTimeout:12000},async(req,res)=>{
    res.setHeader("Content-Security-Policy","default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Cross-Origin-Resource-Policy","same-origin");
    res.setHeader("Cache-Control","no-store");
    function json(value,status=200){
      const body=JSON.stringify(value);
      res.writeHead(status,{"Content-Type":"application/json; charset=utf-8"});
      res.end(body);
    }
    try {
      const host=req.headers.host, port=req.socket.localPort;
      if (![ "127.0.0.1:"+port,"localhost:"+port ].includes(host) ||
        (req.headers.origin && req.headers.origin!=="http://"+host))
        throw new DbError(403,"Use the local TempleDB address.");
      const {pathname,searchParams:params}=new URL(req.url,"http://"+host);
      if(req.method==="POST" && pathname==="/api/sync"){
        await jsonBody(req);
        return json(db.sync());
      }
      if(req.method==="GET"){
        const file=assets.get(pathname);
        if(file) {
          res.writeHead(200,{"Content-Type":file.type});
          return res.end(file.body);
        }
        if(pathname==="/api/live")return json(db.live(params.get("since")));
        if(pathname==="/api/database")return json(db.info());
        if(pathname==="/api/entries")return json(db.query({
          q:params.get("q")||"",category:Number(params.get("category")||0),saved:params.get("saved")==="1"}));
        const read=pathname.match(/^\/api\/entries\/([1-9]\d{0,5})(\/source)?$/);
        if(read) {
          if(read[2])return json(db.source(+read[1]));
          const response=db.query({id:+read[1]});
          if(!response.rows.length)throw new DbError(404,"Entry not found.");
          return json(response);
        }
      }
      const matched=pathname.match(/^\/api\/entries\/([1-9]\d{0,5})$/);
      if((req.method==="POST" && pathname==="/api/entries") ||
         (matched && (req.method==="PUT" || req.method==="DELETE"))) {
        const entry=req.method==="DELETE"?null:await jsonBody(req);
        const op={POST:"INSERT",PUT:"UPDATE",DELETE:"DELETE"}[req.method];
        const result=db.change(op,matched?+matched[1]:0,entry,req.headers["if-match"]);
        return json(result,matched?200:201);
      }
      throw new DbError(404,"Page not found.");
    } catch(e) {
      if (!e.status) console.error(e);
      json({error:e.status?e.message:"Unable to access the TempleOS database. Check the server log."},e.status||500);
    }
  });
}

function start(){
  if(process.platform!=="linux")throw Error("TempleDB uses the Linux folder bridge. Run it on Linux or WSL.");
  const port=Number(process.env.PORT??3210);
  if(!Number.isInteger(port)||port<0||port>65535) throw Error("Invalid PORT");
  // Linux abstract sockets disappear at process exit, even on a crash.
  const lock=net.createServer(s=>s.destroy());
  const name=createHash("sha256").update(fs.realpathSync(homedir())).digest("hex").slice(0,32);
  lock.on("error",e=>{console.error(e.code==="EADDRINUSE"?"A TempleDB server is already running for this home directory.":e.message);process.exitCode=1;});
  lock.listen("\0templedb-"+name,()=>{
    try {
      const db=openDB({empty:process.argv.includes("--empty")});
      const server=createServer(db);
      function end(){server.close(()=>{db.close();lock.close();});}
      server.once("error",e=>{console.error(e.message);db.close();lock.close();process.exitCode=1;});
      server.listen(port,"127.0.0.1",()=>{
        console.log("TempleDB ready at http://127.0.0.1:"+server.address().port);
        console.log("DbSync()  T:/Home/Linux/TempleDB.TXT  ↔  L:/TempleDB.TXT  ↔  ~/TempleOS/TempleDB.TXT");
        console.log("Watch HolyC at http://127.0.0.1:"+server.address().port+"/live");
        console.log("Press Ctrl+C to stop.");
        process.once("SIGINT",end);
        process.once("SIGTERM",end);
      });
    } catch(e){console.error(e.message);lock.close();process.exitCode=1;}
  });
}
if(require.main===module)start();
module.exports={createServer};
