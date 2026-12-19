"use strict";
const {randomBytes}=require("node:crypto");
const operations=["SELECT","INSERT","UPDATE","DELETE"];

// Node supplies a ticket. Only DbRun in TempleDB.HC writes Trace.TXT.
// Check the ticket and actual output before returning a result or saving.
function liveTrace(engine) {
  const recent=[];
  function begin(vm) {
    const ticket=randomBytes(8).toString("hex");
    vm.put("Ticket.TXT",ticket);
    return ticket;
  }
  function check({vm,ticket,op,total,result,ms,req}) {
    const raw=vm.get("Trace.TXT").toString("ascii");
    const file=op?"TempleDB.TXT":"Results.TXT";
    const bytes=vm.get(file);
    let expected=ticket+" op="+op+" scanned="+total+" return="+result+" bytes="+bytes.length;
    if(op) expected+=" id="+result;
    else {
      const rows=bytes.toString("ascii").trimEnd().split("\n").slice(1);
      expected+=" ids="+rows.map(line=>line.slice(0,6)+" ").join("");
      if(rows.length!==result)throw Error("Unexpected HolyC row count.");
    }
    if(raw!==expected)throw Error("Missing, stale or inconsistent trace from HolyC.");
    return {ticket,op:operations[op],scanned:total,result,ms,raw,file,bytes:bytes.length,
      request:req.slice(0,150),requestLength:req.length};
  }
  function publish(proof,entry,titles) {
    const event={...proof,time:entry.time,detail:entry.detail,titles};
    recent.unshift(event);
    if(recent.length>12)recent.pop();
    if(process.argv.includes("--trace")){
      const text=titles.length && event.op!=="SELECT"?titles.filter(Boolean).join(" → "):entry.detail;
      console.log(event.time.slice(11,23),"HolyC",event.op,JSON.stringify(text),
        "| DbSync",event.sync.state,"|",event.scanned??"-","scanned |",event.ticket);
    }
  }
  // Looking at this list does not itself execute a query.
  function list(since) {
    if (since && since===recent[0]?.ticket) return {unchanged:true};
    return {recent,source:engine.toString("ascii")};
  }
  function failure(event){
    publish({...event,failed:true},{time:new Date().toISOString(),detail:event.detail},[]);
  }
  return {begin,check,publish,list,failure};
}
module.exports={liveTrace};
