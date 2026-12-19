"use strict";
// The worker and monitor share one database per origin and site directory.
// Reading the activity log never runs a guest query or modifies the table.
const TempleActivity=(()=>{
  const name="TempleDB:v1:"+new URL(".",self.location.href).pathname;
  const key="Recent.TXT";
  let connection;
  function open(){
    if(!connection)connection=new Promise((resolve,reject)=>{
      const req=indexedDB.open(name,1);
      req.onupgradeneeded=()=>req.result.createObjectStore("disk");
      req.onerror=()=>reject(Error("IndexedDB is unavailable. Check browser storage permissions."));
      req.onsuccess=()=>{
        req.result.onversionchange=()=>{req.result.close();connection=null;};
        resolve(req.result);
      };
    }).catch(e=>{connection=null;throw e;});
    return connection;
  }
  async function history(clear=false){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("disk",clear?"readwrite":"readonly");
      const store=tx.objectStore("disk");
      const request=clear?store.delete(key):store.get(key);
      tx.oncomplete=()=>resolve(request.result||[]);
      tx.onabort=()=>reject(tx.error || Error("Could not read activity."));
    });
  }
  return {open,key,history};
})();
