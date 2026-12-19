"use strict";
// Service ABI for this TempleOS Wasm build. Only the trusted server installs
// this adapter, and only while evaluating the bundled engine. The path is a
// fixed device name, never a filename supplied to the host by the guest.
const NAME=Buffer.from("L:/TempleDB.TXT\0","ascii");
const READ=33n, WRITE=34n, CALLOC=165n;
const MAX=262144;
function services(os,device){
  function range(p,n) {
    if(p<=0n || p+BigInt(n)>BigInt(os.memory.buffer.byteLength))
      throw Error("Invalid virtual file buffer.");
    return Buffer.from(os.memory.buffer,Number(p),n);
  }
  return function svc(id,a,b,c,d,e,f){
    if((id===READ || id===WRITE) && a>0n &&
       a+BigInt(NAME.length)<=BigInt(os.memory.buffer.byteLength) &&
       range(a,NAME.length).equals(NAME)){
      if(device.error)return 0n;
      try{
        if(id===READ){
          const length=range(b,8);
          length.writeBigInt64LE(0n);
          const data=device.read();
          if(data===null)return 0n;
          if(!data.length || data.length>MAX)throw Error("Invalid virtual file size.");
          const ptr=os.svc(CALLOC,BigInt(data.length+1),0n,0n,0n,0n,0n);
          if(!ptr)throw Error("Guest allocation failed.");
          range(ptr,data.length).set(data);
          range(b,8).writeBigInt64LE(BigInt(data.length));
          return ptr;
        }
        if(c<12n || c>BigInt(MAX))throw Error("Invalid virtual write size.");
        device.write(Buffer.from(range(b,Number(c))));
        return 1n; // Success only after the backing file has been published.
      }catch(error){
        // Return an I/O failure through the normal HolyC ABI. Let DbRun
        // release allocations and restore the guest copy before propagating.
        device.error=error;
        return 0n;
      }
    }
    return os.svc(id,a,b,c,d,e,f);
  };
}
module.exports={services};
