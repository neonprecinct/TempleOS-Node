"use strict";
const nodeHost=typeof module!=="undefined" && !!module.exports;
const decodeTrace=bytes=>new TextDecoder("utf-8",{fatal:true}).decode(bytes);
const operations=["SELECT","INSERT","UPDATE","DELETE"];

// The host supplies a ticket. Only DbRun in TempleDB.HC writes Trace.TXT.
// Check the ticket and actual output before returning a result or saving.
function liveTrace(engine,onEvent) {
  const recent=[];
  function begin(vm) {
    const ticket=Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,"0")).join("");
    vm.put(nodeHost?"Ticket.TXT":"WebTicket.TXT",ticket);
    return ticket;
  }
  function check({vm,ticket,op,total,result,ms,req}) {
    const raw=decodeTrace(vm.get("Trace.TXT"));
    const file=op?"TempleDB.TXT":"Results.TXT";
    const bytes=vm.get(file);
    let expected=ticket+" op="+op+" scanned="+total+" return="+result+" bytes="+bytes.length;
    if(op) expected+=" id="+result;
    else {
      const rows=decodeTrace(bytes).trimEnd().split("\n").slice(1);
      expected+=" ids="+rows.map(line=>line.slice(0,6)+" ").join("");
      if(rows.length!==result)throw Error("Unexpected HolyC row count.");
    }
    if(raw!==expected)throw Error("Missing, stale or inconsistent trace from HolyC.");
    return {ticket,op:operations[op],scanned:total,result,ms,raw,file,bytes:bytes.length,
      request:req.slice(0,150),requestLength:req.length};
  }
  function publish(proof,entry,titles) {
    const event={...proof,time:entry.time,detail:entry.detail,titles};
    if(onEvent) return onEvent(event);
    recent.unshift(event);
    if(recent.length>12)recent.pop();
    if(nodeHost && process.argv.includes("--trace")){
      const text=titles.length && event.op!=="SELECT"?titles.filter(Boolean).join(" → "):entry.detail;
      console.log(event.time.slice(11,23),"HolyC",event.op,JSON.stringify(text),
        "| DbSync",event.sync.state,"|",event.scanned??"-","scanned |",event.ticket);
    }
  }
  // Looking at this list does not itself execute a query.
  function list(since) {
    if (since && since===recent[0]?.ticket) return {unchanged:true};
    return {recent,source:decodeTrace(engine)};
  }
  function failure(event){
    publish({...event,failed:true},{time:new Date().toISOString(),detail:event.detail},[]);
  }
  return {begin,check,publish,list,failure};
}
if(nodeHost) module.exports={liveTrace};
else self.TempleTrace={liveTrace};
