// TempleDB v1. This runs inside TempleOS. All I/O uses guest paths.
// Request = operation, category, favorites only, six ID digits, payload.
// Record = ID, category, star, icon, date, title, path, summary (tab-separated).
// The transport checks all field widths and limits before submitting a request.

I64 DbId(U8 *p)
{
  I64 n=0,i;
  for (i=0;i<6;i++)
    n=n*10+p[i]-48;
  return n;
}

// L: is a single-file device provided by the Node server. T: is the
// TempleOS RedSea disk. The browser-only build never opens L:.
// Return 1 for current, 2 for imported, 3 for first boot, 4 for saved.
I64 DbSync(I64 push,I64 first)
{
  I64 size=0,old_size=0,state=-5;
  U8 *incoming=NULL,*old=NULL;
  if (push) {
    old=FileRead("T:/Home/Linux/TempleDB.TXT",&size);
    if (old && FileWrite("L:/TempleDB.TXT",old,size))
      state=4;
    Free(old);
    return state;
  }
  incoming=FileRead("L:/TempleDB.TXT",&size);
  if (!incoming && first) {
    incoming=FileRead("T:/Home/Linux/Seed.TXT",&size);
    state=3;
  }
  if (!incoming || size<12 || size>262144) {
    Free(incoming);
    return -5;
  }
  if (FileFind("T:/Home/Linux/TempleDB.TXT"))
    old=FileRead("T:/Home/Linux/TempleDB.TXT",&old_size);
  if (old && old_size==size && !MemCmp(old,incoming,size))
    state=1;
  else if (!FileWrite("T:/Home/Linux/TempleDB.TXT",incoming,size))
    state=-5;
  else if (state!=3)
    state=2;
  Free(old);
  Free(incoming);
  return state;
}

I64 DbRun()
{
  I64 size=0,len=0,op,cat,stars,key,next_id,found=0,n,i,ok=0,rc=-1;
  U8 *db,*req,*buf,*out,*p,*end;
  I64 scanned=0,ticket_len=0;
  U8 *ticket,*trace,*hit;
  // Keep up to 300 matching 6-digit IDs in scan order.
  U8 ids[2102];
  I64 sync=0,first=0;
  hit=ids;
  req=FileRead("T:/Home/Linux/Request.TXT",&len);
  if (!req || len<9) {
    Free(req);
    return -1;
  }
  if (FileFind("T:/Home/Linux/Ticket.TXT")) {
    first=req[0]==53;
    sync=DbSync(0,first);
    if (sync<0) {
      Free(req);
      return -5;
    }
  }
  db=FileRead("T:/Home/Linux/TempleDB.TXT",&size);
  if (!db || !req || size<12 || size>262144 || len<9 || len>16384) {
    Free(db);
    Free(req);
    return -1;
  }
  op=req[0]-48;
  if (op==4 || first) op=0; // Manual sync and boot also verify the table.
  cat=req[1]-48;
  stars=req[2]-48;
  key=DbId(req+3);
  next_id=DbId(db+5);
  buf=CAlloc(size+len+1);
  if (!buf) {
    Free(db);
    Free(req);
    return -2;
  }
  MemCpy(buf,db,12);
  out=buf+12;
  p=db+12;
  while (p<db+size) {
    end=StrMatch("\n",p);
    if (!end || end-p<27) goto done;
    n=end-p+1;
    scanned++;
    if (!op) {
      if ((!cat || p[7]==cat+48) && (!stars || p[9]==49) &&
          (!key || DbId(p)==key)) {
        *end=0;
        ok=len==9 || StrIMatch(req+9,p+25)!=0;
        *end=10;
        if (ok) {
          if (hit-ids>=2100) goto done;
          MemCpy(hit,p,6);
          hit+=6;
          *hit++=32;
          MemCpy(out,p,n);
          out+=n;
          found++;
        }
      }
    } else if (op==1 || DbId(p)!=key) {
      MemCpy(out,p,n);
      out+=n;
    } else {
      found++;
      if (op==2) {
        MemCpy(out,req+9,len-9);
        out+=len-9;
      }
    }
    p+=n;
  }
  if (!op) {
    if (FileWrite("T:/Home/Linux/Results.TXT",buf,out-buf))
      rc=found;
    goto done;
  }
  if (op==1) {
    if (next_id>=999999) goto done;
    key=next_id;
    MemCpy(out,req+9,len-9);
    MemCpy(out,db+5,6);
    out+=len-9;
    next_id++;
    for (i=10;i>=5;i--) {
      buf[i]=48+next_id%10;
      next_id/=10;
    }
  } else if (found!=1 || (op!=2 && op!=3)) {
    rc=-3;
    goto done;
  }
  if (out-buf>262144) {
    rc=-4;
    goto done;
  }
  if (FileWrite("T:/Home/Linux/TempleDB.TXT",buf,out-buf))
    rc=key;
done:
  // A new challenge for each request prevents reusing an old trace.
  // Only Ticket.TXT activates the Linux device above. Browser requests
  // get a separate ticket so the same engine can report its actual work.
  if (rc>=0 && (FileFind("T:/Home/Linux/Ticket.TXT") ||
                FileFind("T:/Home/Linux/WebTicket.TXT"))) {
    if (FileFind("T:/Home/Linux/WebTicket.TXT"))
      ticket=FileRead("T:/Home/Linux/WebTicket.TXT",&ticket_len);
    else
      ticket=FileRead("T:/Home/Linux/Ticket.TXT",&ticket_len);
    if (ticket && ticket_len==16) {
      trace=CAlloc(2304);
      if (trace) {
        MemCpy(trace,ticket,16);
        StrPrint(trace+16," op=%d scanned=%d",op,scanned);
        StrPrint(trace+StrLen(trace)," return=%d bytes=%d",rc,out-buf);
        if (op) {
          StrPrint(trace+StrLen(trace)," id=%d",key);
        } else {
          StrPrint(trace+StrLen(trace)," ids=");
          MemCpy(trace+StrLen(trace),ids,hit-ids);
        }
        FileWrite("T:/Home/Linux/Trace.TXT",trace,StrLen(trace));
        Free(trace);
      }
    }
    Free(ticket);
  }
  // Publish only after the guest has produced its trace. The device
  // verifies the trace and the previous version before replacing the file.
  if (rc>=0 && sync && (op || sync==3)) {
    if (DbSync(1,0)!=4) {
      if (op) FileWrite("T:/Home/Linux/TempleDB.TXT",db,size);
      rc=-6;
    } else if (op)
      sync=4;
  }
  // Low 32 bits are the original return value. High bits acknowledge I/O.
  if (rc>=0 && sync) rc+=sync<<32;
  Free(buf);
  Free(req);
  Free(db);
  return rc;
}

DbRun();
