"use strict";
// One synchronous device scope per HolyC invocation. Node checks access,
// format, version, and the trace before publishing any bytes to Linux.
// Only a guest FileWrite to the exact device can enter write().
const DB="TempleDB.TXT";
const states=["","current","imported","created","saved"];
const operations=["SELECT","INSERT","UPDATE","DELETE","SYNC","SYNC"];
const elapsed=start=>+(performance.now()-start).toFixed(2);
function linuxSync({vm,folder,trace,unpack,version,same,diskError,seed}){
  let broken=false;
  function run(command,req,id,expected){
    if(broken)throw diskError(503,"Restart the server to reopen TempleOS.");
    const start=performance.now(),ticket=trace.begin(vm);
    const boot=command===5, scan=command>=4, op=scan?0:command;
    let before,initial=false,total,read=false,published=false,validated,proof;
    const assert=(v,msg)=>{if(!v)throw diskError(500,msg);};
    const check=(result)=>trace.check({vm,ticket,op,total,result,ms:elapsed(start),req});
    if(boot)vm.put("Seed.TXT",seed());
    vm.put("Request.TXT",req);
    const device={
      read(){
        assert(!read,"Repeated sync request.");
        read=true;
        let input;
        try{input=folder.hostRead(DB);}
        catch{throw diskError(409,"Cannot read a safe Linux database file. Check permissions and format.");}
        initial=boot && input==null;
        if(!initial && !input)throw diskError(409,"The Linux database file is missing. Restore it before continuing.");
        before=initial?Buffer.from(vm.get("Seed.TXT")):Buffer.from(input);
        try{total=unpack(before).length;}
        catch{throw diskError(409,"Invalid TempleDB.TXT. Restore a valid backup. Nothing was overwritten.");}
        if(op && expected!==version(before))
          throw diskError(409,"The database changed. Refresh the page before editing again.");
        if(op===1 && total>=300)throw diskError(409,"The library has reached its 300-entry limit.");
        // An absent file is different from a failed read. Only a first
        // boot can select Seed.TXT in the guest and request creation.
        return initial?null:before;
      },
      write(data){
        assert(read && before && !published && (op || initial),"Unexpected Linux write request.");
        assert(same(data,vm.get(DB)),"The guest disk differs from the sync buffer.");
        const result=initial?total:op===1?Number(before.toString("ascii",5,11)):id;
        if(initial){
          assert(same(data,before)&&same(vm.get("Results.TXT"),before),"Guest startup check failed.");
        }else{
          const count=unpack(data).length;
          assert(count===total+(op===1?1:op===3?-1:0),"Unexpected guest row count.");
        }
        // This runs inside the FileWrite callback, before the fsync/rename.
        proof=check(result);
        validated=result;
        let status;
        try { status=folder.save(DB,data,initial?null:before); }
        catch { throw diskError(503,"Linux did not confirm the save. Check file permissions and refresh."); }
        if(status==="conflict")
          throw diskError(409,"Linux changed the file during this edit. Refresh to try again.");
        assert(status===undefined,"Unexpected Linux save response.");
        published=true;
      }
    };
    try{
      let rc;
      try { rc=vm.evaluate('#include "Linux/Engine.HC";',device); }
      catch {broken=true;throw diskError(503,"HolyC stopped. Restart the server.");}
      if(device.error)throw device.error;
      if(rc===-3)throw diskError(404,"This entry no longer exists.");
      if(rc===-4)throw diskError(409,"The database is full. Shorten or remove an entry.");
      assert(read && before && Number.isSafeInteger(rc) && rc>=0,"HolyC could not synchronize the file.");
      const state=Math.floor(rc/2**32),result=rc>>>0;
      if(op || initial){
        assert(published && result===validated && state===(initial?3:4),"Missing HolyC save acknowledgment.");
      }else{
        assert(!published && (state===1 || state===2) && same(vm.get(DB),before),"Guest import did not complete.");
        proof=check(result);
      }
      if(scan)assert(result===total && same(vm.get("Results.TXT"),before),"TempleOS self-test failed.");
      const ms=elapsed(start);
      proof.ms=ms;
      proof.op=operations[command];
      proof.sync={state:states[state],ack:state,bytes:published?proof.bytes:before.length,ticket};
      return {result,ms,proof,before,total};
    }catch(error){
      const reason=error.status?error.message:"The guest trace or database could not be verified.";
      trace.failure({ticket,op:operations[command],ms:elapsed(start),request:req.slice(0,150),
        requestLength:req.length,detail:reason,raw:proof?.raw||"",scanned:proof?.scanned,
        sync:{state:published?"unconfirmed":"failed",ticket,ack:null}});
      throw error;
    }
  }
  return {run};
}
module.exports={linuxSync};
