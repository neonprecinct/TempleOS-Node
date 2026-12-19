"use strict";
// An original, deterministic low-resolution landscape. Each row is drawn
// at an integer pixel, including the stepped roof and the mountain ridges.
function landscape() {
  const el=document.querySelector("#panorama");
  const H=148, W=Math.round(el.clientWidth*H/el.clientHeight);
  if(!W||!Number.isFinite(W))return;
  el.height=H; el.width=W;
  const ctx=el.getContext("2d");
  let seed=2746;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const int=n=>Math.floor(rand()*n);
  function r(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
  function line(x,y,X,Y,c,width=1){
    const steps=Math.max(Math.abs(X-x),Math.abs(Y-y),1);
    for(let i=0;i<=steps;i++)r(x+(X-x)*i/steps,y+(Y-y)*i/steps,width,width,c);
  }
  function ellipse(x,y,rx,ry,c){
    for(let j=-ry;j<=ry;j++){
      const n=Math.round(rx*Math.sqrt(1-(j/ry)**2));
      r(x-n,y+j,2*n+1,1,c);
    }
  }
  function poly(p,c) {
    const ys=p.map(v=>v[1]);
    for(let y=Math.min(...ys);y<Math.max(...ys);y++) {
      const xs=[];
      for (let i=0;i<p.length;i++){
        const [a,b]=p[i], [u,v]=p[(i+1)%p.length];
        if ((b<=y && v>y)||(v<=y && b>y)) xs.push(Math.round(a+(u-a)*(y-b)/(v-b)));
      }
      xs.sort((a,b)=>a-b);
      for(let i=0;i<xs.length;i+=2)r(xs[i],y,xs[i+1]-xs[i],1,c);
    }
  }
  const mobile=W<370;
  const cx=Math.round(W*(mobile ? .775 : .79));
  const sky=ctx.createLinearGradient(0,0,0,110);
  for(const [at,col] of [[0,"#60affc"],[.45,"#94d5ff"],[.83,"#d0ebfc"],[1,"#fff6d8"]])sky.addColorStop(at,col);
  r(0,0,W,H,sky);
  const haze=ctx.createLinearGradient(0,0,W,0);
  haze.addColorStop(0,"#a9ddffb5");haze.addColorStop(.38,"#b3dfff95");haze.addColorStop(.72,"#97ccff03");
  r(0,0,W,H,haze);
  const sunX=cx-(mobile?61:83);
  ellipse(sunX,61,33,33,"#fff6c530");ellipse(sunX,61,29,29,"#fff6cb52");
  ellipse(sunX,61,25,25,"#fff8cf");ellipse(sunX,61,23,23,"#ffe496");
  r(sunX-34,70,60,1,"#fff5c6");r(sunX-20,76,50,2,"#fff5d6");
  function cloud(x,y,k){
    const p=[[-36,1,10,4],[-26,-3,10,7],[-18,-2,13,6],[-9,-10,11,12],[1,-12,11,14],[10,-8,9,10],[19,-5,9,7],[29,0,11,4]];
    for(const [dx,dy,a,b] of p)ellipse(x+dx*k,y+dy*k,Math.round(a*k),Math.max(1,Math.round(b*k)),"#fffdf1");
    for(const [dx,dy,a,b] of p)ellipse(x+(dx+4)*k,y+(dy*.6+3)*k,Math.round(a*k),Math.max(1,Math.round(b*.55*k)),"#dcf1ff");
    r(x-48*k,y+4*k,98*k,2*k,"#eff8ff"); r(x-27*k,y+8*k,43*k,1,"#edfaff");
    for(let i=0;i<12;i++)r(x+(int(105)-60)*k,y+int(11)*k,2+int(18)*k,1,"#f7fbff");
  }
  cloud(cx+97,40,1.42);cloud(cx+55,55,.81);cloud(cx-142,50,.93);cloud(cx-184,58,.52);
  cloud(cx-69,85,1.2);cloud(cx-218,96,1.3);cloud(-12,63,1.04);cloud(81,87,.69);
  for(let x=cx+153;x<W+55;x+=98)cloud(x,68+int(25),1.12);
  for(let i=0;i<W/9;i++) {
    const x=int(W),y=int(85);
    if(x>W*.47 || y<17) {
      r(x,y,1,1,"#fbffff");
      if(i%6===0){r(x-1,y,3,1,"#def7ff");r(x,y-2,1,5,"#fff");}
    }
  }
  function bird(x,y,k){
    line(x-4*k,y-k,x-2*k,y-k,"#254378");line(x-2*k,y-k,x,y+k,"#254378");
    line(x,y+k,x+2*k,y-2*k,"#254378");line(x+2*k,y-2*k,x+4*k,y-2*k,"#254378");
  }
  if(!mobile){bird(cx-129,23,1);bird(cx-118,31,.75);bird(cx-145,29,.55);bird(cx+78,18,.7);}
  for(let layer=0;layer<3;layer++){
    let drift=0;
    const base=[100,109,119][layer];
    const cols=["#9cc5ef","#699ee0","#4678b8"];
    for(let x=0;x<W;x++){
      const u=x+40*layer;
      drift=(drift+rand()*1.78-.89)*.93;
      const y=Math.round(base+Math.sin(u/26)*6+Math.sin(u/9)*3+Math.sin(x/64)*3+drift);
      r(x,y,1,128-y,cols[layer]);
      if(layer===0 && x%3 && Math.sin(u/9)<.2)r(x,y,1,1+int(3),"#c2ddff");
      if(layer===2 && int(4)===0)r(x,y-1-int(3),1,4,cols[layer]);
    }
  }
  const water=ctx.createLinearGradient(0,121,0,148);
  water.addColorStop(0,"#abebff");water.addColorStop(1,"#4595de");r(0,122,W,30,water);
  for(let i=0;i<W*1.7;i++) {
    const x=int(W),y=122+int(27);
    r(x,y,int(14)+1,1,Math.abs(x-sunX)<8+int(32)?"#fff4c0":["#cbf7ff","#a0e6ff","#448ad5","#639eda"][int(4)]);
  }
  function pine(x,y,h){
    r(x-1,y-h,2,h,"#193153");
    for(let a=0;a<h-3;a++) {
      const w=Math.max(0,Math.round((1-(a/h-.63)**2*1.6)*h/8+rand()*1.9-1));
      const l=x-w;
      r(l,y-h+a,2*w+1,1,"#183563");r(l,y-h+a,w+1,1,int(4)?"#206176":"#225077");
      if(int(3))r(l,y-h+a,1+int(2),1,"#449880");
    }
  }
  function bush(x,y,k) {
    ellipse(x,y,k,Math.ceil(k*.7),"#153760");
    for(let i=0;i<k*2;i++) {
      const dx=int(2*k)-k, dy=-Math.round(Math.sqrt(k*k-dx*dx)*rand()*.78);
      const shade=dy<-.38*k&&dx<.52*k;
      r(x+dx,y+dy,2+int(4),1+int(3),shade?["#b4ce5a","#84b94d","#529e57"][int(3)]:["#287562","#265b67","#193e60"][int(3)]);
    }
  }
  for(const [x,y,h] of [[-65,94,29],[-58,95,43],[-51,95,21],[63,98,43],[70,96,52],[80,99,27],[90,102,18]])pine(cx+x,y,h);
  // Broken sandstone bluff and strips of turf.
  for(let x=-128;x<=W-cx;x++){
    const h=Math.round(94+Math.max(0,(-x-50)*.65)+Math.max(0,x-63)*.36+Math.sin(x/5)*2+rand()*3);
    const u=Math.floor(x/4);
    const col=["#293b65","#46598c","#7188ab","#53729a","#28456b","#35517c"][Math.abs((u*31+Math.floor(u/6)*5)%6)];
    r(cx+x,h,1,155-h,col);
    r(cx+x,h,1,6+int(11),"#b9afb0");
    r(cx+x,h-4,1,8+int(5),"#3e8767");r(cx+x,h-5,1,3+int(2),"#b7cb60");
    for(let j=0;j<4;j++)r(cx+x,h+5+int(41),1+int(4),1,"#242e5a64");
  }
  function temple(x,y) {
    const shade="#344b88", edge="#223763", stone="#f8e7bc", lit="#fff8de", mid="#cfb68e",gold="#fbc664",blue="#7483ab";
    r(x-43,y+25,99,44,edge);r(x-38,y+27,75,38,shade);
    for(let i=-38;i<42;i+=7){r(x+i,y+30,2,34,"#6678a9");r(x+i+1,y+32,2,31,"#40568b");}
    // Side colonnade
    for(let i=0;i<3;i++){
      const a=x+36+i*8;
      r(a,y+30,6,34,blue);r(a,y+31,2,31,"#a8a7b7");r(a-1,y+30,8,3,shade);
      r(a-1,y+62,8,3,blue);
    }
    for(let i=0;i<6;i++){
      const a=x-43+i*15;
      r(a,y+29,10,37,edge);r(a+1,y+33,8,30,stone);r(a+1,y+33,2,29,lit);
      r(a+7,y+32,2,31,mid);r(a+4,y+33,1,29,"#e0c393");r(a+2,y+33,7,3,"#b29784");
      for (let j=0;j<4;j++)r(a+1+int(6),y+37+int(22),2,1,mid);
      for(const yy of [y+29,y+62]){
        r(a-1,yy,12,4,mid);r(a-1,yy,10,2,lit);r(a,yy+2,9,1,stone);
      }
      r(a-2,y+29,14,1,edge);r(a-2,y+65,14,1,lit);
    }
    r(x-46,y+22,91,7,stone);r(x-46,y+24,91,2,mid);r(x-46,y+28,91,1,edge);
    for(let i=-44;i<=41;i+=5)r(x+i,y+25,2,2,"#907e77");
    r(x+44,y+20,15,10,blue);r(x+44,y+24,15,2,shade);
    poly([[x-5,y],[x+10,y+1],[x+61,y+21],[x+43,y+22]],edge);
    poly([[x-2,y+2],[x+9,y+3],[x+56,y+20],[x+42,y+20]],"#5471b0");
    line(x+6,y+2,x+54,y+21,"#97a2bb");
    poly([[x-51,y+23],[x-4,y-2],[x+47,y+23]],edge);
    poly([[x-48,y+22],[x-4,y],[x+44,y+22]],lit);
    poly([[x-39,y+20],[x-4,y+4],[x+35,y+20]],mid);
    poly([[x-33,y+19],[x-4,y+6],[x+29,y+19]],"#57638e");
    line(x-32,y+19,x-4,y+6,shade);line(x-4,y+6,x+28,y+19,shade);
    for(let i=-22;i<=22;i+=5) {
      const a=x-4+i;r(a,y+18-Math.floor((22-Math.abs(i))/6),2,2,mid);
    }
    ellipse(x-4,y+14,5,5,edge);ellipse(x-4,y+14,4,4,gold);
    r(x-5,y+11,2,5,lit);r(x-7,y+13,6,1,lit);
    r(x-50,y+21,97,2,lit);r(x-50,y+23,97,1,gold);
    r(x+47,y+20,15,2,blue);r(x+47,y+22,15,2,edge);
    for(let i=0;i<3;i++) {
      r(x-47-i*3,y+66+i*3,107+i*6,3,blue);r(x-47-i*3,y+66+i*3,91+i*4,2,lit);
      r(x-47-i*3,y+68+i*3,91+i*4,1,mid);
    }
  }
  temple(cx,19);
  for(let i=0;i<22;i++){
    const yy=94+i*3,xx=cx-44-i*3+Math.floor(Math.sin(i*.4)*4);
    r(xx,yy,34+i,3,"#797492");r(xx,yy,31+i,2,i%3?"#e7d0ad":"#fff0c7");
    r(xx+2+int(25),yy,4,1,"#c5aa97");
  }
  for(const [x,y,h] of [[-77,108,27],[51,107,28],[56,107,20],[90,117,39],[99,118,29]])pine(cx+x,y,h);
  for(let i=0;i<60;i++){
    const x=int(219)-114,y=96+Math.ceil(Math.max(0,-x-48)*.67+Math.max(0,x-58)*.32)+int(16);
    if(x< -55 || x> -7)bush(cx+x,y,4+int(9));
  }
  for(let x=cx-14;x<=W+10;x+=6)bush(x,139+Math.round(Math.sin(x/18)*6)+int(11),10+int(13));
  for(let x=cx-168;x<cx-95;x+=6)bush(x,151+Math.round(Math.sin(x/22)*5)+int(5),8+int(8));
  for(let x=-4;x<W*.3;x+=6)bush(x,139+Math.round(Math.sin(x/14)*5)+x*.12+int(7),6+int(9));
  if(!mobile){pine(1,139,36);pine(10,141,26);}
}
landscape();
window.addEventListener('resize',landscape);

// Hand-drawn record icons. Coordinates are on a 24-pixel grid.
function sprite(index){
  const el=document.createElement("canvas");
  el.width=el.height=24;el.setAttribute("aria-hidden","true");el.className="pixel";
  const g=el.getContext('2d'), ink="#1b2647", w="#fffbee", r="#ed414b", red="#a52655", y="#ffcc4d", o="#eb8b32", b="#4089ef", d="#2951ab", a="#85e1ff", l="#a2accc", grey="#62759c", green="#38965d", lime="#8ada52",pine="#186255",p="#9762ee",v="#5b36ad";
  function box(x,t,z,h,c=ink){g.fillStyle=c;g.fillRect(x,t,z,h);}
  function frame(x,t,z,h,c){box(x,t,z,h);box(x+1,t+1,z-2,h-2,c);}
  function dot(x,t,c){box(x,t,1,1,c);}
  function orb(x,t,z,c){for(let j=-z;j<=z;j++){let n=Math.round(Math.sqrt(z*z-j*j));box(x-n,t+j,1+2*n,1,c);}}
  function flag(x,t){box(x,t,1,6);box(x+1,t,5,4);box(x+1,t+1,4,2,r);dot(x+5,t+2,r);}
  if(index===0){
    frame(1,4,21,18,pine);box(2,5,19,15,"#fae38e");
    function hedge(x,t,z,h){box(x,t+1,z,h,pine);box(x,t,z,h,green);box(x,t,z,1,lime);}
    hedge(2,4,19,2);hedge(2,5,2,14);hedge(19,6,2,13);
    hedge(2,18,7,2);hedge(12,18,9,2);hedge(6,8,2,7);hedge(7,13,5,2);hedge(10,5,2,4);
    hedge(11,9,5,2);hedge(14,10,2,5);hedge(15,14,4,2);hedge(10,15,2,3);
    box(9,19,3,3,y);box(9,21,3,1,ink);flag(16,1);
  }else if(index===1){
    box(6,5,3,13);box(18,3,3,13);
    for(let i=0;i<13;i++){let t=5-Math.floor(i/4);box(7+i,t,2,6);box(7+i,t+1,2,3,p);box(7+i,t+1,2,1,"#e4b2ff");}
    box(7,8,1,10,p);box(19,5,1,11,p);
    for(const [x,t] of [[5,18],[17,15]]){orb(x,t,3,ink);box(x-2,t-3,6,5);box(x-2,t-2,5,4,v);box(x-2,t-2,4,2,p);box(x-1,t-2,2,1,w);}
    box(1,7,3,1,o);box(2,6,1,3,y);box(11,12,3,1,p);box(12,11,1,3,p);
  }else if(index===2){
    flag(11,0);frame(7,10,11,12,grey);
    for(const [x,t] of [[8,5],[1,9],[15,9]]){
      frame(x+1,t+2,6,17-t+5,l);box(x+2,t+3,2,18-t,w);box(x+5,t+4,1,17-t,grey);
      box(x,t,8,5);box(x+1,t+1,6,3,l);box(x+1,t+1,5,1,w);
      for(let j=0;j<3;j++){box(x+3*j,t-1,2,3);dot(x+3*j,t,l);}
      box(x+3,t+6,2,3);dot(x+3,t+6,y);box(x+2,t+10,2,1,grey);
    }
    box(8,14,8,7,l);box(9,16,6,6);box(10,15,4,7);box(11,17,2,4,o);box(2,21,20,1);box(1,22,22,1,pine);
  }else if(index===3){
    orb(10,13,9,ink);orb(10,13,8,y);orb(10,12,7,"#ffdc8a");orb(13,16,2,ink);orb(13,16,1,w);
    for(const [x,t,c] of [[5,13,b],[8,8,r],[7,17,green],[12,9,p]]){orb(x,t,2,c);dot(x-1,t-1,w);}
    for(let i=0;i<10;i++){box(19-i,1+i,4,4);box(20-i,2+i,2,2,i>5?l:o);}
    box(9,11,5,4);box(8,13,5,3);box(9,13,3,2,d);box(11,12,2,1,a);
  }else if(index===4){
    frame(1,5,22,16,red);box(10,20,4,2);
    for(let x of [2,12]){
      frame(x,4,10,15,y);box(x+1,5,8,12,w);box(x+2,3,6,2);box(x+2,4,6,2,w);
      box(x+2,7,5,2,x===2?o:d);for(let i=0;i<3;i++)box(x+2,11+i*2,6-i%2,1,"#b99261");
    }
    box(11,6,2,13,o);box(12,6,1,12,y);box(16,4,2,8,r);
  }else if(index===5){
    box(6,7,11,8);box(8,6,7,2);box(4,10,15,5);box(7,8,9,4,r);box(8,8,3,4,a);box(12,8,3,4,a);box(7,10,1,2,w);box(15,10,2,2,d);
    frame(1,12,22,7,r);box(2,14,20,1,"#ff9172");box(2,16,20,2,red);box(18,14,4,2,y);
    for (const x of [6,17]){orb(x,18,3,ink);orb(x,18,1,l);dot(x,17,w);}
    box(2,10,4,1,r);box(1,9,2,3);box(10,13,3,3,w);dot(11,14,ink);
  }else if(index===6){
    frame(2,2,20,20,grey);for(let i=0;i<4;i++)for(let j=0;j<4;j++)box(3+i*5,3+j*5,3,3,[b,p,r,y,a,lime,o,p,d,b,green,r,p,y,a,green][i*4+j]);
  }else if(index===7){
    orb(12,12,10,ink);orb(12,12,9,b);orb(12,12,7,w);
    box(11,6,2,7);box(12,12,5,2);dot(12,12,r);
  }else if(index===8){
    frame(2,2,20,20,d);box(3,3,17,2,b);frame(5,2,12,8,l);box(12,3,3,5);frame(5,12,14,10,w);box(6,13,12,2,b);box(7,17,10,1,l);box(7,19,10,1,l);
  }else if(index===9){
    orb(11,13,9,o);orb(11,13,8,y);orb(15,10,8,ink);orb(16,9,8,p);orb(18,7,6,v);
    box(15,5,1,7,w);box(12,8,7,1,w);
  }else if(index===10){
    box(10,16,4,7,o);box(11,15,2,6,y);frame(4,12,16,7,r);frame(7,6,10,12,l);frame(9,3,6,5,r);box(11,1,2,4);
    box(8,7,6,9,w);orb(12,10,3,ink);orb(12,10,2,b);dot(11,9,a);
  }else{
    frame(4,1,16,22,green);frame(6,3,12,6,"#c6efbe");box(14,5,2,2);for(let i=0;i<3;i++)for(let j=0;j<3;j++)frame(6+i*4,10+j*4,4,4,i===2?y:w);
  }
  return el;
}
