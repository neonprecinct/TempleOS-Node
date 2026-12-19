"use strict";
(() => {
  const workerURL=new URL("./worker.js",document.currentScript.src);
  let worker,n=0;
  const pending=new Map();
  window.pagesRequest=(url,options)=>new Promise((resolve,reject)=>{
    if(!worker){
      worker=new Worker(workerURL);
      worker.onmessage=({data})=>{
        const p=pending.get(data.id);
        if(!p)return;
        pending.delete(data.id);
        if(data.error)p.reject(Object.assign(Error(data.error),{fatal:data.fatal}));
        else p.resolve(data.answer);
      };
      worker.onerror=()=>{
        for(const p of pending.values())p.reject(Object.assign(Error("Unable to load the database worker. Serve these files over HTTPS or localhost."),{fatal:true}));
        pending.clear();worker.terminate();worker=null;
      };
    }
    pending.set(++n,{resolve,reject});
    worker.postMessage({id:n,url,options});
  });
})();
