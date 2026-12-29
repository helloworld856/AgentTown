import { presentation, watchCodex } from './codex.js';
import { aliasEditor } from './aliases.js';
import { replyReminders } from './reminders.js';
import { Neighborhood, directory } from './neighborhood.js';

let live = presentation({state:'connecting'});
const root=document.getElementById('leafpost'),get=s=>root.querySelector(s);
const cvs=get('canvas'),ctx=cvs.getContext('2d',{alpha:false}),worldBtn=get('.world');
const {sin,cos,PI,abs,min,max,floor,round,ceil,sqrt,hypot}=Math;
let W=352,extra=0,lots=[];
const H=272,MW=624,MH=384,OX=64,OY=48,clip=(v,l=0,h=1)=>max(l,min(h,v));
let image=ctx.createImageData(W,H),display=new Uint32Array(image.data.buffer);
const map=new Uint32Array(MW*MH),work=new Uint32Array(MW*MH),zorder=new Int16Array(MW*MH).fill(-300);
let pixels=map,depth=-300,writing=false;
let seed=108,dxArt=0,dyArt=0;
function offset(x,y,draw){dxArt=x;dyArt=y;draw();dxArt=dyArt=0}
const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return floor(seed*n/4294967296)};
const pick=a=>a[rand(a.length)];
const lut=new Map();
function col(value){
  if(typeof value==='number')return value;
  let v=lut.get(value);
  if(v===undefined){const n=parseInt(value,16);v=(0xff000000|((n&255)<<16)|(n&65280)|(n>>>16))>>>0;lut.set(value,v)}
  return v
}
function blend(a,b,f){
  a=col(a);b=col(b);
  return (0xff000000|(round((a&255)*(1-f)+(b&255)*f))|(round(((a>>8)&255)*(1-f)+((b>>8)&255)*f)<<8)|(round(((a>>16)&255)*(1-f)+((b>>16)&255)*f)<<16))>>>0
}
function dot(x,y,c){
  x=round(x)+OX+dxArt;y=round(y)+OY+dyArt;if(x<0||y<0||x>=MW||y>=MH)return;
  const k=y*MW+x;
  if(depth>=zorder[k]){pixels[k]=col(c);if(writing)zorder[k]=depth}
}
function box(x,y,w,h,c){
  x=round(x)+OX+dxArt;y=round(y)+OY+dyArt;
  const left=max(0,x),right=min(MW,x+round(w)),end=min(MH,y+round(h));
  if(right<=left||end<=0||y>=MH)return;
  c=col(c);
  for(let j=max(0,y);j<end;j++){
    const k=j*MW;
    if(writing||depth===500){
      pixels.fill(c,k+left,k+right);
      if(writing)zorder.fill(depth,k+left,k+right)
    }else for(let i=k+left;i<k+right;i++)if(depth>=zorder[i])pixels[i]=c
  }
}
function line(x,y,xx,yy,c){
  const steps=max(abs(xx-x),abs(yy-y),1);
  for(let k=0;k<=steps;k++)dot(x+(xx-x)*k/steps,y+(yy-y)*k/steps,c)
}
function egg(x,y,w,h,c){
  for(let i=-h;i<=h;i++){const f=round(w*sqrt(max(0,1-i*i/((h+.22)**2))));box(x-f,y+i,f*2+1,1,c)}
}
function shade(x,y,w,h,f=.29){
  for(let i=-h;i<=h;i++){
    const l=round(w*sqrt(max(0,1-i*i/((h+.2)**2))));
    for(let j=-l;j<=l;j++){
      const xx=x+j+OX+dxArt,yy=y+i+OY+dyArt,k=yy*MW+xx;
      if(xx>=0&&yy>=0&&xx<MW&&yy<MH&&depth>=zorder[k])pixels[k]=blend(pixels[k],'213753',f)
    }
  }
}
function rr(x,y,w,h,c,r=1){box(x+r,y,w-2*r,h,c);box(x,y+r,w,h-2*r,c);if(r>1)box(x+1,y+1,w-2,h-2,c)}
function sprite(x,y,rows,pal,flip=false){
  for(let j=0;j<rows.length;j++){
    const row=rows[j];
    for(let i=0;i<row.length;i++){const c=pal[row[i]];if(c)dot(flip?x+row.length-1-i:x+i,y+j,c)}
  }
}
const edge='35384a',deep='244449',soil='996447',dark='62424a',wood='ae6946',side='d48b53',oak='f2b96b',sun='ffdf8b',milk='fff6ca',white='fffdeb',navy='24476a';
const grass='8bd960',lightGrass='a8e860',sea='38a9dc';
const structures=[],blocks=[],sparkles=[],grassTufts=[];
function prop(y,paint,bound){structures.push([y,paint]);if(bound)blocks.push(bound)}
function stone(x,y,w=4){
  egg(x,y,w,2,'b49f70');box(x-w+1,y-1,w*2-1,2,'f5dcaa');box(x-w+2,y-2,w*2-3,1,milk)
}
function bloom(x,y,c){
  box(x-2,y,5,2,'419749');box(x-1,y-2,3,3,'5cb533');dot(x+2,y-2,'397c45');
  box(x-2,y-3,5,2,c);box(x-1,y-4,3,4,c);dot(x,y-2,'f6a82c');dot(x-1,y-3,white);dot(x+1,y-1,'ed7839')
}
function flowerPatch(x,y,w,h,c){
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const a=x+i*7+(j%2)*3+rand(2),b=y+j*6+rand(2);
    bloom(a,b,rand(5)===0?milk:c)
  }
}
function ground(){
  depth=-300;writing=true;seed=6081;map.fill(col(grass));
  for(let y=-44;y<337;y+=8)for(let x=-58;x<418+extra;x+=8){
    const a=x+rand(5),b=y+rand(5);
    const c=pick(['81d45a','80d15a','a4e662','77c958','94de60']);
    if(rand(4)>0){box(a,b,1+rand(3),1,c);box(a+3,b-1,2,1,c);dot(a+5,b-2,c)}
    else{line(a,b-2,a+2,b,'65b955');line(a+2,b,a+4,b-3,'71c447');dot(a+1,b-2,lightGrass)}
  }
  for(let i=0;i<188;i++){
    const x=-64+rand(MW),y=-48+rand(MH);
    box(x,y,3,1,'b7ed6f');box(x+1,y-1,1,3,'ace56a')
  }
  const roads=[[-68,138,427+extra,162],[154,-52,182,282],[71,95,94,146],[232+extra,94,258+extra,147],[-72,250,428+extra,278],[368+extra,56,388+extra,151],[-35,146,-16,263],[99,263,121,340]];
  if(extra)roads.push([224,96,248,149],[303,97,322,265]);
  const inRoad=(x,y,margin)=>roads.some(r=>x>=r[0]-margin&&x<=r[2]+margin&&y>=r[1]-margin&&y<=r[3]+margin);
  for(let y=-48;y<336;y++){
    for(let x=-64;x<416+extra;x++){
      if(inRoad(x,y,0)){
        const v=rand(400);
        const rim=!inRoad(x,y,-1);
        dot(x,y,rim?(v<202?'e6c081':'e9c979'):(v<8?'f0ce81':v<18?'ffe6a0':'f8db91'))
      }else if(inRoad(x,y,2)){
        dot(x,y,rand(4)===0?'c5d669':'b5d963');
        if(inRoad(x,y,1))dot(x,y,rand(4)?'e5ce73':'c9dc68')
      }else if(inRoad(x,y,4)&&rand(6)===0)dot(x,y,'ebd981')
    }
  }
  for(let i=0;i<1670;i++){
    const x=-64+rand(MW),y=-48+rand(MH);if(!inRoad(x,y,-2))continue;
    const c=pick(['e5b76f','f3c77b','fff1af','ffea9e']);
    box(x,y,1+rand(4),1,c);
    if(rand(3)===0){box(x+3,y-2,2,1,c);dot(x+4,y+1,c)}
  }
  for(const [x,y] of [[72,136],[94,136],[152,136],[184,136],[230+extra,136],[259+extra,136],[152,164],[184,164],[152,248],[184,248]]){
    for(let j=0;j<4;j++)box(x-2+j%2,y-1+j,5-j,1,j===0?'e2cf74':'f7d990')
  }
  for(let j=0;j<4;j++)for(const x of (extra?[82,236,389]:[82,245]))stone(x+(j%2?2:-3),115+j*6,4+j%2);
  cliff();waterway()
}
function cliff(){
  for(const [x,w] of [[-70,224],[182,116+extra]]){
    box(x,16,w,21,'754c43');box(x,17,w,18,'b47050');box(x,34,w,2,'936047');
    for(let j=x;j<x+w;j+=9){
      const h=6+rand(6);
      box(j,22,7,h,'d88e57');box(j,24,1,h-1,'966041');box(j+1,24,2,h-1,'bc7447');
      box(j+4,21,2,h,'edaf63');dot(j+6,28,'ae6248');box(j+4,33,4,1,'eb9b61')
    }
    box(x,17,w,5,'775041');box(x,16,w,4,'338344');box(x,15,w,3,'73bd3e');box(x,14,w,2,'b1eb55');
    for(let i=x;i<x+w-2;i+=4){
      const s=rand(4);box(i,17,3,s,'5eb743');box(i,15,3,s,'97da4b');
      box(i,35+rand(2),2,2,'75cc4f');dot(i+1,34,'468c4a')
    }
  }
  box(151,13,34,25,'755044');
  for(let j=0;j<6;j++){
    box(153,14+4*j,30,3,'cf935d');box(153,14+4*j,29,1,'ffda8c');box(154+rand(18),15+4*j,6,1,'eeb674')
  }
  for(const x of [150,182]){
    box(x,13,5,24,'795245');box(x+1,13,3,23,'dba15d');
    for(const y of [13,34]){rr(x-1,y-1,7,6,'83543b');box(x,y-1,5,3,'ffdc8b')}
  }
  blocks.push([-64,11,151,40],[185,11,299+extra,40])
}
function banks(y){
  const s=clip((y-161)/43),u=clip((y-211)/43);
  return [302+extra+round(3*sin(y*.071))*2-2*round(s*(1-u)*32),345+extra+round(3*sin(y*.06+1))*2+round(7*s*(1-u))*2]
}
function waterway(){
  for(let y=-48;y<336;y++){
    const [a,b]=banks(y);
    for(let x=a-6;x<=b+5;x++){
      const d=min(x-a,b-x);
      let c;
      if(d<-4)c='a6e561';
      else if(d<-2)c='61b44c';
      else if(d===-2)c='3f8248';
      else if(d===-1)c='886044';
      else if(d<2)c=(y%9<5?'daa562':'b18055');
      else if(d<4)c='926048';
      else if(d===4)c='296b77';
      else if(d<=6)c='74dfda';
      else if(d<=9)c='46c8d2';
      else c=d>14?'36a8df':'39b5df';
      dot(x,y,c)
    }
    if(y%3===0){
      const x=a+9+rand(max(b-a-21,1));
      box(x,y,2+rand(6),1,pick(['67d5f2','3cbfe5','269bdb','42c0e2']));
      if(rand(2))sparkles.push([x,y,rand(60)])
    }
  }
  dxArt=extra;
  for(const [x,y] of [[325,60],[320,75],[330,177],[288,198],[279,208],[315,221],[320,293]]){
    egg(x,y+1,6,3,'267e8c');egg(x,y,6,3,'419e52');egg(x-1,y-1,5,2,'8dd854');
    box(x+1,y,6,1,sea);line(x+2,y,x+4,y+2,sea);box(x-4,y-2,3,1,'c1ed70');
    if(y%2===0)bloom(x,y-1,'ffacc2')
  }
  for(const [x,y,w] of [[312,102,7],[339,112,4],[301,170,6],[266,209,8],[269,216,5],[323,42,6]]){
    egg(x,y+1,w+2,3,'8de2ed');egg(x,y-2,w,5,'415779');egg(x,y-3,w-1,4,'6e93a1');
    egg(x-2,y-5,w-3,2,'a8b7b5');box(x+1,y-1,w-2,2,'486782')
  }
  for(let x=289;x<356;x+=7){
    box(x,138,7,27,'694a3e');box(x+1,139,6,23,'d99352');box(x+1,139,1,23,'ffd076');
    box(x+3,142+rand(6),1,7,'c37944');box(x+1,162,6,2,'955634')
  }
  for(const y of [137,162,250,277]){
    if(y===250)for(let x=285;x<360;x+=7){
      box(x,y,7,28,'80482e');box(x+1,y,6,28,'e6ab64');box(x+2,y,1,28,'f4c077')
    }
    const pad=y>190?4:0;
    box(288-pad,y-3,70+pad*2,6,'654339');box(288-pad,y-2,70+pad*2,3,'b46a42');box(288-pad,y-3,70+pad*2,1,'ffcf77');
    for(let i=0;i<5;i++){
      const x=289-pad+i*(16+pad/2);
      rr(x,y-6,6,11,dark);box(x+1,y-4,4,8,'b46b3f');box(x+1,y-5,4,3,'ffe08b');box(x+1,y-1,1,5,'fdb970')
    }
  }
  dxArt=0
}
const canopies=[
  ['235046','227450','2e9650','50b947','84d83e','b9ee55','e2fb8a'],
  ['234c46','19674d','278858','36a34b','61c447','91de4b','c9f47c'],
  ['2a5143','307443','469941','74bd3a','9ed934','d1ec59','f8ff90']
];
function leaves(x,y,pal,n){
  const p=pal;
  box(x-3,y-5,7,8,p[n]);box(x-6,y-3,11,6,p[n]);
  box(x-7,y-1,14,3,p[n]);
  box(x-5,y+2,4,2,p[n]);box(x+1,y+1,4,3,p[n]);
  box(x-2,y+3,4,2,p[n-1]);box(x+4,y+2,2,2,p[n-1]);box(x+5,y+1,3,1,p[n-1]);
  box(x-3,y-5,5,2,p[n+1]);box(x-5,y-4,4,2,p[n+1]);
  box(x-6,y-2,3,2,p[n+1]);box(x-1,y-2,3,2,p[n+1]);
  box(x+2,y-3,2,1,p[n+1]);box(x-4,y,3,2,p[n+1]);
  dot(x-2,y-5,p[min(6,n+2)]);box(x-5,y-3,2,1,p[min(6,n+2)])
}
function tree(x,y,kind){
  const p=canopies[kind];
  shade(x+2,y,15,4,.35);
  rr(x-6,y-15,13,16,p[0],2);box(x-4,y-9,8,9,'774932');box(x-2,y-9,3,9,'b9783d');
  box(x-5,y-4,3,4,'a9693e');box(x-7,y-1,15,2,'385d36');box(x-5,y,4,1,'956539');
  for(const side of [-1,1]){line(x+4*side,y-7,x+8*side,y-1,'5b4632');dot(x+8*side,y,'448038')}
  const shape=[5,8,10,11,12,12,13,13,14,15,14,15,16,15,13,9,5];
  for(let i=0;i<shape.length;i++){
    const a=shape[i];
    box(x-a,y-40+i*2,2*a+1,2,p[0]);
    if(i>0&&i<16)box(x-a+1,y-40+i*2,2*a-1,2,p[1])
  }
  for(const [u,v,q] of [[-9,-15,2],[8,-15,2],[0,-12,2],[-8,-22,3],[8,-22,2],[0,-19,3],[-6,-29,3],[6,-29,3],[0,-26,3],[0,-34,4]])leaves(x+u,y+v,p,q);
  box(x-3,y-39,7,2,p[5]);box(x-4,y-37,4,1,p[6]);dot(x+4,y-33,p[5]);
  for(let j=0;j<7;j++){
    const a=x-11+(j*29+10)%23,b=y-29+(j*11)%17;
    box(a,b,2,1,p[4]);dot(a+2,b-1,p[5])
  }
}
function forest(x,y,k=0){prop(y,()=>tree(x,y,k),[x-15,y-29,x+15,y+3])}
function shrub(x,y,k=0){
  const p=canopies[k];
  shade(x+1,y,9,3,.3);egg(x,y-5,9,6,p[0]);egg(x,y-6,8,5,p[1]);leaves(x-1,y-7,p,3);
  box(x+4,y-5,3,2,p[2]);box(x+5,y-7,3,1,p[3]);box(x-6,y-4,2,1,p[4])
}
function fence(x,y,n){
  prop(y,()=>{
    const l=12*n;
    box(x,y-8,l+1,5,'89553e');box(x,y-8,l,1,'fff0aa');box(x,y-7,l,2,'ecad62');
    box(x,y+1,l+3,2,'69b94c');
    for(let i=0;i<=n;i++){
      const xx=x+12*i;
      rr(xx-3,y-13,7,15,'855035',1);box(xx-2,y-12,5,12,'e8ac5d');box(xx-2,y-12,2,12,'ffdf8e');
      box(xx-3,y-12,7,3,'b97741');box(xx-2,y-13,5,3,'fff3bc');dot(xx,y-7,'a16338');
      box(xx-3,y,7,1,'7f5535');box(xx+3,y+1,2,1,'3f974f')
    }
  },[x-5,y-10,x+n*12+5,y+3])
}
function longPatch(x,y,n,m){
  for(let j=0;j<m;j++)for(let i=0;i<n;i++){
    const a=x+i*11+(j%2)*4,b=y+j*8;
    const tuft=['...a...a...','..baa.aa..a','a.bbaaaba.a','abbbcbcbaab','bbcbccbccba','.ccdccdcdb.','..bdddddb..'];
    sprite(a,b,tuft,{a:'9ada42',b:'52b844',c:'329949',d:'22804a'});
    grassTufts.push([a+5,b+3,rand(10)])
  }
}
function signPost(x,y,glyph='arrow'){
  prop(y,()=>{
    shade(x+1,y,8,2,.27);box(x-2,y-12,5,13,'674031');box(x-1,y-10,3,10,'d68f54');box(x-1,y-8,1,7,'f3b96b');
    rr(x-10,y-19,21,14,dark,2);box(x-9,y-18,19,11,oak);box(x-9,y-18,19,2,sun);box(x-8,y-8,17,2,wood);
    if(glyph==='arrow'){
      box(x-5,y-14,10,3,'a65f34');box(x,y-16,2,7,'a65f34');box(x+2,y-15,2,5,'a65f34')
    }else{
      box(x-5,y-16,11,7,navy);box(x-4,y-15,9,3,'a7eaf4');box(x-1,y-15,1,3,navy);
      box(x-4,y-9,2,2,dark);box(x+3,y-9,2,2,dark)
    }
    dot(x-7,y-13,wood);dot(x+7,y-13,wood)
  },[x-9,y-12,x+9,y+2])
}
function woods(){
  for(let j=0;j<3;j++)for(let i=0;i<(extra?21:16);i++){
    const x=-60+i*30+(j%2)*12;
    if(x>292+extra&&x<363+extra||j>0&&abs(x-168)<28)continue;
    forest(x,-24+j*20,j===2?(i%5===1?2:0):1)
  }
  for(let j=0;j<15;j++)for(let i=0;i<3;i++){
    const y=33+22*j,x=-55+29*i;
    if(abs(y-154)<27||abs(y-268)<22||j>11)continue;
    forest(x,y,i%2?1:0)
  }
  for(let j=0;j<15;j++)forest(410+extra,14+23*j,j%3?0:1);
  for(const [x,y,k] of [[24,47,0],[27,75,1],[18,104,0],[132,41,0],[203,38,0],[369,46,0],[375,188,0],[389,211,1],[367,232,0],[38,214,0],[13,229,1],[243,303,0],[268,315,1],[41,309,0],[67,313,0]])forest(x>190?x+extra:x,y,k);
  for(let y=320;y<378;y+=23)for(let i=-48;i<431+extra;i+=29)if(abs(i-109)>19&&(i<290+extra||i>357+extra))forest(i,y,1);
  for(const [base,y,k] of [[26,119,0],[130,52,0],[142,47,1],[205,56,0],[31,83,0],[129,108,0],[10,125,2],[278,178,0],[262,181,2],[208,190,0],[210,210,1],[106,236,0],[92,235,0],[56,230,2],[340,309,1],[49,319,0],[364,52,1],[392,81,0],[219,304,1]]){
    const x=base>190?base+extra:base;
    prop(y,()=>shrub(x,y,k),[x-8,y-8,x+8,y+1])
  }
  for(const [x,y,n] of [[26,131,3],[114,130,2],[191,129,2],[268,130,2],[35,191,6],[109,191,2],[193,223,3],[29,235,4],[62,294,3],[126,294,5],[-20,298,3],[355,99,1],[391,99,1],[202,244,4]])fence(x>190?x+extra:x,y,n);
  for(const p of [[40,172,9,2,'ff7283'],[116,172,3,2,'ffdf58'],[201,176,7,2,'fff487'],[132,72,2,4,'ffb064'],[35,115,3,2,'ff8695'],[276,116,3,2,'ff8c8a'],[190,107,2,3,'fff780'],[366,117,3,2,'ff98ae'],[38,237,3,1,'fff5b4'],[355,241,4,1,'ff7686'],[64,289,4,1,'ffd976'],[129,289,7,1,'ffaf9a'],[97,7,4,1,'ff99ae']]){if(p[0]>180)p[0]+=extra;flowerPatch(...p)}
  longPatch(57,199,5,3);longPatch(111,203,1,3);
  longPatch(-32,118,5,2);longPatch(185+extra,62,2,3);longPatch(367+extra,61,2,3);longPatch(41,3,6,2);
  if(extra){
    fence(196,131,2);fence(258,131,3);fence(224,192,5);
    flowerPatch(196,115,3,2,milk);flowerPatch(260,116,5,2,'ffac7c');
    flowerPatch(227,174,9,2,'ffa4bf');longPatch(237,202,4,4);
    for(const x of [210,288])forest(x,219,x===210?0:2);
    forest(300,74,0);forest(328,85,1);forest(321,48,2);forest(311,109,1);
    for(const x of [215,241,268,294])forest(x,319,1);
    signPost(298,123)
  }
  signPost(137,105);signPost(128,242,'bus');
  prop(236,()=>{
    for(const x of [160,180])box(x,231,4,6,dark);
    for(const y of [222,226,231]){box(152,y,40,4,'754430');box(152,y,40,2,'e49151');box(153,y,38,1,'f9c474')}
    for(const x of [154,186]){box(x,221,3,12,edge);box(x+1,222,1,10,'699294')}
  },[150,219,194,238]);
  prop(216,()=>{
    box(199,189,3,28,edge);box(200,193,1,22,'578688');box(197,212,7,5,deep);
    box(196,184,9,11,'374653');box(197,186,7,7,sun);box(198,186,3,6,milk);
    box(195,182,11,3,deep);box(197,180,7,3,'4a7887');box(199,178,3,2,gold)
  },[196,201,205,218])
}
const gold='f8ba3e';
const blueTile=['243d65','2b5488','3474af','469ade','77c9ef','ade5f9'];
const redTile=['763a41','aa4141','d45140','ed7943','ffa35b','ffcd72'];
function roof(x,y,w,h,p){
  box(x+1,y+h-1,w-2,6,p[0]);box(x+3,y+h+2,w-6,4,'89503e');box(x+2,y+h+1,w-4,2,sun);
  for(let j=0;j<h;j++){
    const s=floor((h-j)*.35),a=x+s,b=x+w-s-1,r=j%6;
    box(a-1,y+j,b-a+3,1,p[0]);box(a+1,y+j,b-a-1,1,p[1]);
    box(a+3,y+j,b-a-5,1,p[[4,3,3,3,2,1][r]]);
    for(let k=a+4;k<b-3;k++)if((k-x+floor(j/6)*4)%9===0&&r<5){
      box(k,y+j,1,1,p[r<2?3:2]);if(r<4)dot(k+1,y+j,p[r<1?5:4])
    }
    box(a,y+j,2,1,p[4]);dot(a+1,y+j,p[5]);box(b-2,y+j,2,1,p[2])
  }
  rr(x+floor(h*.35)-3,y-4,w-2*floor(h*.35)+6,8,p[0],2);
  const fx=x+floor(h*.35)-2,fw=w-2*floor(h*.35)+4;
  box(fx,y-3,fw,5,p[3]);box(fx+1,y-3,fw-2,2,p[4]);box(fx+2,y-3,fw-4,1,p[5]);
  for(let i=fx+2;i<fx+fw-2;i+=9){box(i,y-3,1,5,p[2]);dot(i+1,y-2,p[5])}
  box(x-1,y+h-2,w+2,3,p[0]);box(x,y+h-2,w,1,p[2])
}
function gable(x,y,w,h,p,inner){
  for(let i=0;i<h;i++){
    const d=round(w*i/(h-1));
    box(x-d,y+i,2*d+1,5,p[0]);box(x-d,y+i+1,2*d+1,3,p[3]);
    if(i>2)box(x-d+4,y+i+3,2*d-7,2,inner)
  }
  for(let i=-w;i<=w;i++){
    const v=round(abs(i)*(h-1)/w);
    box(x+i,y+v,1,2,p[0]);box(x+i,y+v+2,1,2,p[4]);
    box(x+i,y+v+4,1,1,p[2]);box(x+i,y+v+5,1,2,milk);box(x+i,y+v+7,1,1,side)
  }
  box(x-w+4,y+h+3,w*2-7,4,inner)
}
function wall(x,y,w,h,beams){
  shade(x+w/2+2,y+h-2,w/2+5,6,.28);
  box(x+2,y+3,w,h,beams);box(x,y,w,h,dark);box(x+2,y,w-4,h-2,'e4a467');box(x+4,y,w-9,h-6,'ffda91');
  box(x+3,y,w-7,h-8,'ffe7aa');
  for(let j=0;j<5;j++)box(x+3,y+6+j*7,w-7,1,'f1c483');
  box(x+1,y+h-7,w-2,6,'a27057');box(x+1,y+h-7,w-2,1,'784c44');
  for(let j=0;j<2;j++)for(let k=x+2-j*2;k<x+w-3;k+=9)box(k,y+h-6+j*3,7,2,'d39765');
  for(const i of [x+2,x+w-7]){
    box(i,y,5,h-5,beams);box(i+1,y,2,h-6,side);box(i+1,y,1,h-8,oak)
  }
  box(x,y,w,6,'aa6950');box(x+2,y+5,w-4,2,'cc844d')
}
function windowPane(x,y,w,h,arch=false){
  rr(x-2,y-2,w+4,h+4,'ad6442',2);rr(x-1,y-1,w+2,h+2,milk);box(x,y,w,h,navy);
  box(x+2,y+2,w-4,h-4,'437fa8');box(x+2,y+6,w-4,h-7,'66bdda');box(x+2,y+h-5,w-4,3,'9be7ee');
  for(let j=0;j<w-7;j+=6){line(x+2+j,y+8,x+6+j,y+4,'b5eff5');line(x+4+j,y+h-4,x+6+j,y+h-6,milk)}
  box(x+floor(w/2)-1,y+1,2,h-2,'fce3ae');box(x+1,y+floor(h*.45),w-2,2,milk);
  if(arch){
    for(let j=0;j<4;j++){const w0=[5,3,2,1][j];for(const a of [x,x+w-w0])box(a,y+j,w0,1,milk)}
    box(x+2,y-2,w-4,2,sun);box(x+w/2-2,y-4,4,4,milk)
  }
  rr(x-3,y+h,w+6,4,'8b5542');box(x-2,y+h,w+4,2,milk)
}
function door(x,y,w,h,c,hi){
  const a=x-w/2;
  rr(a-3,y-3,w+6,h+5,dark,2);box(a-2,y-2,w+4,h+3,oak);box(a-1,y-1,w+2,h+2,'5b4846');
  box(a+1,y+1,w-2,h-1,c);box(a+2,y+1,2,h-2,hi);box(a+2,y+1,w-4,1,hi);
  box(a+3,y+3,w-6,9,edge);box(a+4,y+4,w-8,6,'68bbd6');box(a+4,y+4,w-8,2,'4584a9');
  box(x-1,y+3,2,9,sun);line(a+4,y+8,a+7,y+5,'bef1e0');
  for(const k of [a+3,x+1]){box(k,y+15,w/2-4,h-17,hi);box(k+1,y+16,w/2-6,h-18,c)}
  box(a+w-5,y+13,3,3,dark);box(a+w-5,y+13,2,2,sun);
  box(a-5,y+h+1,w+10,5,'a7775c');box(a-4,y+h+1,w+8,3,'e9bc89');box(a-3,y+h+1,w+6,1,milk)
}
function parcel(x,y){
  box(x,y,12,11,dark);box(x+1,y+1,10,9,'c07833');box(x+1,y+1,9,3,gold);box(x+2,y+5,7,4,'e59940');
  box(x+4,y+1,3,9,'ffcf64');box(x+4,y+1,3,3,milk);box(x+1,y+4,10,1,'a5602d');box(x+8,y+6,2,2,milk)
}
function postOffice(){
  wall(40,62,84,44,'925138');
  box(53,20,14,23,dark);box(54,22,12,22,'bb6750');
  for(let i=0;i<5;i++){box(55,24+4*i,10,1,'e59a68');box(57+5*(i%2),24+4*i,1,4,'854437')}
  rr(51,19,18,7,edge);box(52,20,16,3,'edb080');box(54,20,11,2,dark);
  roof(33,34,98,30,blueTile);
  windowPane(49,77,16,17);windowPane(100,77,16,17);
  for(const x of [46,97]){
    for(let j=0;j<5;j++){
      const u=x+j*5;
      box(u,69,5,8,j%2?'faf2bc':'16999c');box(u,68,5,2,j%2?white:'5bd5c3');
      rr(u,75,5,4,j%2?'f5c885':'1e747b')
    }
    box(x,95,24,5,'864d3c');box(x+1,96,22,3,'cf7647');
    for(let j=0;j<5;j++)bloom(x+2+j*5,96,j%2?'ff8381':'ffcf41')
  }
  for(const a of [71,91]){box(a,65,4,39,'8b533c');box(a+1,65,2,39,oak)}
  door(82,78,16,27,'287597','4ab6ba');
  gable(82,37,20,21,blueTile,'ffda8f');
  box(66,63,33,4,side);box(66,63,33,2,milk);
  egg(82,57,10,10,'a16137');egg(82,56,9,9,milk);egg(82,56,8,8,'31738e');
  parcel(77,51);
  box(68,72,29,4,dark);box(69,70,27,4,'2586ac');box(70,69,25,2,'89def0');
  for(const i of [41,119]){box(i,69,4,8,dark);box(i+1,70,2,5,gold)}
  parcel(115,101);parcel(123,104);parcel(120,94);
  shade(59,18,6,1,.15)
}
function gallery(){
  wall(204,62,86,43,'9a5542');
  roof(197,36,100,30,redTile);
  for(const a of [212,270]){
    windowPane(a,75,12,18,true);
    box(a-1,97,14,3,oak);
    for(const k of [0,4,8])bloom(a+k+2,98,'ff9677')
  }
  box(228,56,37,46,'da8852');box(229,63,35,37,'ffd587');
  door(246,74,20,26,'176f69','3da67f');
  for(const x of [225,257]){
    rr(x,65,10,36,dark);box(x+1,66,8,34,'d79957');box(x+1,66,5,34,milk);box(x+2,66,2,32,white);
    for(const y of [66,96]){box(x-1,y,12,5,'a26547');box(x,y,10,4,'ffedac');box(x+1,y+1,8,1,white)}
  }
  box(223,101,46,8,'865243');box(224,101,44,2,milk);box(223,104,46,2,'eabe83');box(220,107,52,3,'a76c4b');box(221,107,50,2,'ffdc9f');
  box(234,22,25,25,'8a4740');box(236,24,21,23,'ffdb81');
  rr(232,20,29,6,'984840',1);box(233,21,27,2,oak);
  for(let j=0;j<10;j++){
    const w=2+j;box(246-w,11+j,2*w+1,1,'7f4345');box(248-w,11+j,2*w-3,1,j%3?'e95839':'ff9b45')
  }
  box(246,3,1,10,'734a3a');box(247,4,10,5,'f85643');box(247,4,7,1,'ffad4a');dot(246,3,gold);
  gable(246,28,26,25,redTile,'ffdb87');
  box(221,58,51,6,'a05a42');box(222,58,49,3,milk);box(227,64,39,2,'c68a56');
  egg(246,47,11,11,'7c4841');egg(246,47,10,10,gold);egg(246,47,8,8,'8f5548');egg(246,47,7,7,milk);
  for(let i=0;i<12;i++)dot(246+sin(i*PI/6)*6,47+cos(i*PI/6)*6,wood);
  line(246,47,246,42,deep);line(246,47,250,49,deep);box(245,46,2,2,edge);
  for(const a of [204,285]){box(a,70,5,14,'ae4543');box(a,69,5,2,gold);dot(a+2,74,milk);box(a+1,77,3,2,gold)}
}
const jadeTile=['244851','23626a','208479','33ad89','76d594','c5f4ad'];
function conservatory(){
  wall(195,63,82,42,'966040');
  roof(188,35,96,30,jadeTile);
  for(const x of [201,255]){
    windowPane(x,74,15,18,true);
    rr(x-3,94,21,6,wood);box(x-2,94,19,2,sun);
    for(let j=0;j<5;j++)bloom(x-2+j*4,94,j%2?'ff9ba2':milk)
  }
  door(236,77,18,27,'3a8a72','80c668');
  for(const x of [220,248]){
    rr(x,66,5,38,'874e3f');box(x+1,67,3,36,oak);box(x+1,67,1,35,milk);
    box(x-1,101,7,3,soil);box(x-1,100,7,2,sun)
  }
  gable(236,28,21,24,jadeTile,'f6cd85');
  for(let j=0;j<7;j++){
    const a=218+5*j;
    box(a,64,6,9,j%2?'fff3c1':'ffa94b');rr(a,71,6,5,j%2?'ffe4a3':'e57834',2);
    box(a,64,5,2,j%2?white:'ffc761')
  }
  egg(236,52,11,11,'a46838');egg(236,51,10,10,milk);egg(236,51,8,8,'276659');
  sprite(230,46,[
    '........ggg.','.......hggg.','.hhgg.gggd..','.gggd.gdd...','..dddgg.....',
    '.....g......','.....g......','...ooooo....','....rrr.....','....rrr.....'
  ],{g:'8de461',h:'ddfa85',d:'47ac57',o:'ffb95d',r:'f5834a'});
  for(const x of [193,271]){
    box(x,66,5,12,soil);box(x+1,68,3,6,gold);box(x+1,68,2,4,milk)
  }
  for(const x of [202,266]){
    box(x-3,23,8,12,wood);box(x-2,23,6,10,'c1804a');box(x-1,23,3,9,sun);
    rr(x-5,21,12,6,dark);box(x-4,22,10,3,'65bd92');box(x-3,22,8,1,milk)
  }
}
function garden(x){
  // An unoccupied lot is a park, never an invented project.
  for(const dx of [-38,35])forest(x+dx,70,2);
  for(const dx of [-42,22])flowerPatch(x+dx,91,4,3,'ff88a0');
  prop(106,()=>{
    for(const [y,a,b,c] of [[94,27,13,'75615a'],[91,27,13,'e9b881'],[89,26,12,milk],
      [89,23,10,navy],[90,22,9,'42accf'],[89,20,7,'7cdede']])egg(x,y,a,b,c);
    for(let k=-16;k<=16;k+=8)box(x+k,90+round(3*cos(k)),5,1,milk);
    rr(x-4,70,9,21,'aa755c');box(x-2,70,5,20,milk);
    egg(x,72,14,7,wood);egg(x,70,14,6,sun);egg(x,69,13,6,milk);egg(x,69,11,4,'54cddf');
    for(const s of [-1,1])for(let j=0;j<=12;j++){
      const y=round(60+(j-5)**2*.29);
      box(x+s*j,y,2,3,'59d9f3');dot(x+s*j,y,white)
    }
    box(x-1,54,3,16,white);egg(x,53,2,3,'abf5ff')
  },[x-27,78,x+27,106]);
}
function mailbox(){
  shade(61,122,7,2,.35);box(59,109,4,14,dark);box(60,111,2,11,oak);
  rr(54,102,14,13,dark,2);rr(55,103,12,10,'c8423e',2);box(57,103,8,2,'ff8b59');
  box(56,106,10,2,'783b37');box(58,109,6,2,milk);box(60,109,2,1,coral);
  box(67,100,2,10,dark);box(68,100,4,3,'ff5d36')
}
const models=[
  {draw:postOffice,origin:82,color:'blue'},
  {draw:conservatory,origin:236,color:'jade'},
  {draw:gallery,origin:246,color:'red'}
];
function model(house){
  return models[(Number(house.key.slice(1))-1)%models.length]
}
let chimney=null;
function houses(){
  chimney=null;
  for(const [i,center] of (extra?[82,236,390]:[82,246]).entries()){
    if(!lots[i]){garden(center);continue}
    const {draw,origin}=model(lots[i]);
    const shift=center-origin;
    prop(111,()=>offset(shift,0,draw),[center-48,30,center+48,112]);
    if(draw===postOffice)chimney=center-23;
    if(draw===gallery)for(const x of [center-39,center+39])prop(114,()=>{
      shade(x,113,7,2,.22);rr(x-5,104,11,10,dark);box(x-4,105,9,8,'cd6742');box(x-4,106,9,2,oak);
      for(const [y,w] of [[101,7],[96,6],[91,4]]){egg(x,y,w,6,'23704d');egg(x-1,y-1,w-2,5,'67b638');box(x-2,y-4,3,2,'acd938')}
    },[x-6,103,x+6,115])
  }
  prop(185,()=>offset(0,63,mailbox),[53,172,69,187])
}
const coral='e25d47';
function makeMap(){
  pixels=map;zorder.fill(-300);free.fill(0);
  structures.length=blocks.length=sparkles.length=grassTufts.length=0;
  ground();woods();houses();
  structures.sort((a,b)=>a[0]-b[0]);
  for(const [y,paint] of structures){depth=y;paint()}
  pixels=work;writing=false;depth=500
}
const faceInk='2d2b3d';
const courierPalette={'#':faceInk,b:'593736',a:'955040',u:'115d60',t:'0c9f86',l:'49d49e',g:'b4e660',h:'fff792',f:'ffda9a',s:'eb925f',p:'fa8870',w:milk,o:'e57923',k:'ffbf34',d:'384664'};
const heroFront=[
  '..........gg..g....',
  '.......###uggg.....',
  '.....##llluu##.....',
  '....#llttttttt#....',
  '...#llttttttttu#...',
  '..#lltttttttttuu#..',
  '..#ttttttttttuuu#..',
  '..#utttttttuuuuu#..',
  '.#buutuuuuuuuuaab#.',
  '.#bbaaabaaaaaaabb#.',
  '.#baabssbssbfsbab#.',
  '..#bbf##ffff##fbb#.',
  '..#bsp##ffff##psb#.',
  '...##pffffffffp##..',
  '....#bsffbbffsb#...',
  '.....##sffffs##....',
  '.......######......'
];
const heroBack=[
  '......g..gg........',
  '......gggu###......',
  '.....##lulll##.....',
  '....#llttttttt#....',
  '...#llttttttttu#...',
  '..#lltttttttttuu#..',
  '..#tttttttttttuu#..',
  '..#utttttttttuuu#..',
  '..#uutttttttuuuu#..',
  '.#bauuuuuuuuuuubb#.',
  '.#baaabaaaabaaabb#.',
  '..#baabbaaabbbab#..',
  '..#baababbaaabbb#..',
  '...#bbbaabbbbba#...',
  '....##bbbbbbbb##...',
  '......########.....'
];
const heroSide=[
  '.........gg..g.....',
  '.......###ggg......',
  '.....##lllgu##.....',
  '...##llttttttt#....',
  '..#lllttttttttu#...',
  '.#tlltttttttttu#...',
  '.#tttttttttttuu#...',
  '.#uttttttttuuuu#...',
  '.#buuuuuuuuuaaab#..',
  '.#baaabaaaaaabab#..',
  '.#baabbbbbbsfsb#...',
  '..#bbbsfbbfff#f#...',
  '..#babsssbffp#ff#..',
  '...#bbbsbffffff#...',
  '....#bbbbffsffb#...',
  '.....#bbbsffff#....',
  '......########.....'
];
function boots(x,y,m,c,side=false){
  const k=m>0?2:m<0?-2:0;
  for(const f of [-1,1]){
    const u=side?x+f*(m?4:1):x+f*3,v=y+(side?0:f*k*.5);
    rr(u-3,v-5,6,6,faceInk);box(u-2,v-4,4,3,c);box(u-2,v-2,4,1,'946350')
  }
}
function courier(x,y,dir,m,t){
  const side=dir==='e'||dir==='w',back=dir==='n',k=dir==='w'?-1:1;
  boots(x,y,m,'354668',side);
  if(m)y--;
  if(side){
    rr(x-5,y-12,11,10,faceInk,2);box(x-3,y-10,7,7,'e98a22');box(x-2,y-7,4,2,sun);
    rr(x-3-5*k,y-12,7,10,faceInk,2);box(x-2-5*k,y-10,5,6,'955439');box(x-1-5*k,y-10,4,3,'d38039');
    const u=x+m*k*3;
    rr(u-2,y-10,5,7,faceInk);box(u-1,y-9,3,4,'ffcc54');box(u-1,y-6,3,2,'ffc384')
  }else{
    sprite(x-8,y-13,[
      '...###########...',
      '..#ookwwwwwkoo#..',
      '.#kkokkgkgkookk#.',
      '#hkkokkkkkkkokkk#',
      '#kk#ookk#kkko#kk#',
      '#oo#kookkkook#oo#',
      '#ff#kkkoookkk#ff#',
      '.###ddddddddd###.',
      '....#########....'
    ],courierPalette);
    if(back){
      rr(x-6,y-12,13,10,faceInk,2);box(x-5,y-11,11,8,'a85f39');box(x-5,y-9,11,3,'cd7d3a');
      box(x-3,y-8,7,1,'ecac5f');box(x-1,y-8,3,3,edge);box(x,y-8,1,2,gold)
    }
  }
  sprite(x-9,y-27,side?heroSide:back?heroBack:heroFront,courierPalette,dir==='w');
  if(!side&&!back&&t%4.3>4.15)for(const a of [-3,3])box(x+a,y-16,2,1,'ffda9a');
  if(side)box(x+5*k-1,y-11,4,2,'fb8a35');
  else if(!back){box(x-3,y-11,7,2,'f67635');box(x+2,y-10,3,3,'f67635');dot(x+3,y-8,gold)}
}
// Shared by the map, the project directory and the passengers on the bus.
const uniforms = [
  ['28618b','32c6c9','bfe7e7','799cbf','91fff3','ff7b28'],
  ['833e43','f58259','ffdec0','da7966','ffde70','ffb433'],
  ['4b427e','9b81e2','e0ddff','9889c2','dfc9ff','ef7089'],
  ['22675d','5fcc71','c7eabb','689d8f','9bfa92','ffb839'],
  ['855238','eab13c','ffe69a','d9a156','ffe88d','f67540'],
  ['90426e','e577a2','ffdfec','ca78a6','ffaada','ec4d71']
];
function colors(task){
  const i=Number(task?.key.slice(1))||1;
  return uniforms[(i-1)%uniforms.length]
}
function portrait(canvas,task){
  // Use a scratch area outside the viewport; paint() restores the tile map.
  const g=canvas.getContext('2d'),w=24,h=32;
  canvas.width=w;canvas.height=h;
  const data=g.createImageData(w,h),dst=new Uint32Array(data.data.buffer);
  for(let y=0;y<h;y++)work.fill(0,y*MW,y*MW+w);
  depth=500;
  bot(12-OX,29-OY,0,1,true,task);
  for(let y=0;y<h;y++)dst.set(work.subarray(y*MW,y*MW+w),y*w);
  g.putImageData(data,0,0)
}
function bot(x,y,m,t,walking,task){
  const [darkC,cuff,shell,trim,eyes,antenna]=colors(task);
  const activity=task?.view||live;
  boots(x,y,m,'46799b');if(m)y--;
  rr(x-6,y-12,13,10,edge,2);box(x-5,y-11,11,7,darkC);box(x-4,y-9,9,3,cuff);
  sprite(x-10,y-28,[
    '..........o..........',
    '.........oho.........',
    '..........#..........',
    '......#########......',
    '....##wwwwwwwcc##....',
    '...#wwwwwwwwwcccs#...',
    '..#wwwwwwwwwwwcccs#..',
    '..#wwwcccccccccccs#..',
    '.#swc###########csu#.',
    '#uu##########bbb#su#.',
    '#tu#bbbbbbbbbbbbb#ut#',
    '#tu#bbbggbbbggbbb#ut#',
    '#tu#bbbggbbbggbbb#ut#',
    '.#u#bbbttbbbttbbb#u#.',
    '..#sc###########cs#..',
    '...#scwwwwwwwwwcs#...',
    '....##sscccccss##....',
    '......#########......'
  ],{'#':'243851',w:'fffef2',c:shell,s:trim,u:darkC,t:cuff,b:navy,g:eyes,o:antenna,h:milk});
  if(darkC!==uniforms[0][0]){box(x-6,y-23,13,2,cuff);box(x-2,y-24,5,3,trim);dot(x,y-23,milk)}
  if(t%4.7>4.49)box(x-4,y-17,9,2,navy);
  if(!walking && activity.busy){
    const beat=round(sin(t*14));
    rr(x-7,y-11,15,10,edge);box(x-6,y-10,13,7,'537892');
    box(x-2,y-8,5,2,'98fff6');box(x-8,y-3,17,2,edge);box(x-7,y-3,15,1,'bde0eb');
    m=beat
  }else if(!walking && activity.ready)parcel(x-5,y-12);
  else{box(x-5,y-10,11,3,darkC);box(x-2,y-7,5,3,cuff)}
  for(const i of [-1,1]){
    const b=x+6*i,v=y-8+i*m;
    rr(b-2,v,5,5,edge);box(b-1,v+1,3,3,'b2e2ea');box(b-1,v+1,3,1,milk)
  }
}
function fox(x,y,m,t,walking){
  const tail=round(sin(t*3.7));
  sprite(x+3,y-13+tail,[
    '......###..','.....#ww#..','....#www#..','....#wwo#..','...#oooo#..',
    '..#orrr#...','.oorrro#...','#roooo#....','#oooo#.....','#####......'
  ],{'#':faceInk,w:milk,r:'e05c27',o:'ff9a39'});
  boots(x,y,m,'9b4a30');if(m)y--;
  rr(x-6,y-12,13,10,faceInk,2);rr(x-5,y-11,11,8,'e65c2d');box(x-2,y-10,5,7,milk);
  sprite(x-10,y-28,[
    '..##.............##..',
    '..#o#...........#o#..',
    '..#yo##.......##oy#..',
    '..#ysso#######ossy#..',
    '..#ospoyyyyyyyopso#..',
    '..#osoyyyyyyyyyoos#..',
    '...#ooyyyyooyyyoo#...',
    '..#roooyooyooyooor#..',
    '..#ooooyoooooyoooo#..',
    '..#oowwooooooowwoo#..',
    '.#ooow##yoooy##wooo#.',
    '.#owsw##ooooo##wswo#.',
    '..#wwwsswwwwwsswww#..',
    '..#wwwwww###wwwwww#..',
    '...#cwwwww#wwwwww#...',
    '....##cccwwwccc##....',
    '......#########......'
  ],{'#':faceInk,o:'fa852d',y:'ffad40',w:'fff1ca',r:'cd4629',c:'ffcb88',s:'d76334',p:'603749'});
  if((t+.57)%4.09>3.84)for(const u of [-4,3]){box(x+u,y-18,2,1,'ffebbd');box(x+u,y-17,2,1,edge)}
  box(x-6,y-12,13,3,'285587');box(x-5,y-12,11,2,'47b5c9');box(x+1,y-11,3,5,'27849f');dot(x+2,y-7,'55efd3');
  for(const i of [-1,1]){const b=x+6*i,v=y-8+i*m;rr(b-2,v,5,5,faceInk);box(b-1,v+1,3,3,'feaa43');box(b-1,v+2,3,2,milk)}
  if(!walking){box(x-6,y-8,10,7,'9c6643');box(x-5,y-7,8,5,milk);box(x-3,y-6,4,1,'dfb47a');box(x-1,y-5,3,2,'f86945')}
}
function bubble(x,y,question=false){
  rr(x-8,y-9,17,17,edge,3);rr(x-7,y-10,15,19,edge,3);
  rr(x-7,y-8,15,15,white,3);rr(x-6,y-9,13,17,white,3);
  box(x-3,y+7,7,2,edge);box(x-2,y+9,5,2,edge);box(x-1,y+11,2,1,edge);
  box(x-2,y+7,5,1,white);box(x-1,y+8,3,2,white);
  if(question){
    sprite(x-3,y-6,['.#####.','#######','##...##','.....##','...###.','..###..','..##...','.......','..##...','..##...'],{'#':'b85d1a'})
  }else{
    box(x-1,y-6,3,7,'e34a35');box(x-1,y+3,3,3,'e34a35');box(x,y-5,1,2,'fe9461')
  }
}
function workSign(x,y,t,live){
  const busy=live.busy;
  if(live.ready){
    rr(x-7,y-7,15,14,deep,3);rr(x-6,y-6,13,12,milk,2);
    for(let k=0;k<2;k++){line(x-4,y+k,x-1,y+3+k,'288759');line(x-1,y+3+k,x+4,y-3+k,'288759')}
    return
  }
  if(!busy && live.tone!=='warn')return;
  if(live.state==='question'){bubble(x,y,true);return}
  rr(x-11,y-7,23,15,edge,3);rr(x-10,y-6,21,13,white,3);
  box(x-2,y+7,5,2,edge);box(x-1,y+8,3,2,edge);box(x-1,y+6,3,2,white);
  if(!busy){
    box(x-4,y-3,3,7,'db7743');box(x+2,y-3,3,7,'db7743');
    return
  }
  if(live.state==='working'){
    for(let j=0;j<3;j++)box(x-6+j*5,y-round(2*max(0,sin(t*6-j*2))),3,3,navy)
  }else{
    for(let s of [-1,1]){
      line(x+s*4,y-3,x+s*7,y,navy);line(x+s*4,y+3,x+s*7,y,navy)
    }
    line(x-1,y+4,x+1,y-4,live.state==='edit'?coral:'16918b')
  }
}
function tinyDuck(x,y,t){
  const f=t%14>7;
  box(x-8,y,16,1,'9ae8ec');box(x-6,y+1,13,1,'248bbc');box(x-3,y+2,7,1,'96edea');
  sprite(x-7,y-11,[
    '...aaa.........','..aywwa........','.awwwwwa.......','.aw#wwwa.......',
    'ooywwwwa.....a.','oooywwwa....aw.','..aywwwahhhhwa.','..ahwwwwwwwwwa.',
    '..awwwhhhhwwha.','...ahwwwwwwha..','....ahhhhhha...'
  ],{a:'996148',w:white,y:gold,o:'e37625',h:'ffdf91','#':edge},f)
}
function wing(x,y,t,color){
  box(x-1,y+5,3,1,'60ab52');const k=round(1+sin(t*12));
  box(x,y,1,3,edge);for(const d of [-1,1]){box(x+d*(1+k),y-k,2,3,color);box(x+d,y,1,2,white)}
}
function ambient(t){
  depth=-50;
  for(const [x,y,p] of sparkles){
    const v=(t*14+p)%54;
    if(v<19){
      const xx=x+round(v*.18);
      box(xx,y,1+round(sin(v/19*PI)*4),1,v>4&&v<14?'a6eff5':'71ddec');
      if(v>=6&&v<11){box(xx+2,y-1,1,3,white);box(xx+1,y,3,1,white)}
    }
  }
  for(const [x,y,k] of grassTufts)if(sin(t*2+x*.06+y*.01+k*.05)>.844)line(x-1,y+2,x+3,y-1,'aee850');
  tinyDuck(304+extra+round(12*cos(t*PI/7)),207+round(3*sin(t*2)),t);
  depth=500;
  wing(65+round(17*sin(t*.72)),172+round(6*sin(t*1.55)),t,'fff6a0');
  wing(268+extra+round(9*sin(t*.94)),117+round(4*cos(t*1.7)),t+.8,'ff9ca1');
  if(chimney===null)return;
  for(let i=0;i<3;i++){
    const k=(t*.28+i/3)%1,x=round(chimney+sin(k*6)*2+k*10),y=round(19-k*27),r=1+round(k*3);
    for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++)if(a*a+b*b<=r*r+1){
      const u=(y+b+OY)*MW+x+a+OX;
      work[u]=blend(work[u],milk,(1-k)*.64)
    }
  }
}
function van(x,y,t,guests,stamp,driving){
  x=round(x);y=round(y);depth=280;shade(x+2,y+2,46,4,.37);
  const bob=driving?round(.55*sin(t*22)):0;
  y+=bob;
  rr(x-43,y-33,86,31,edge,4);rr(x-41,y-35,80,34,edge,3);
  rr(x-42,y-32,84,28,'f19733',3);rr(x-40,y-34,78,29,'ffc452',2);
  box(x-41,y-28,81,16,'ffd890');box(x-40,y-31,78,3,milk);box(x-38,y-33,74,3,milk);
  box(x-42,y-14,84,9,'e88b2c');box(x-42,y-13,84,3,'ffbc39');box(x-42,y-8,84,2,'cd5827');
  box(x-32,y-36,21,3,edge);box(x-31,y-36,19,1,'b8a99d');
  for(const off of [-38,-21,-5,11,27]){
    const w=off===27?12:14;
    rr(x+off,y-27,w,14,edge);box(x+off+1,y-26,w-2,11,'3b789a');box(x+off+1,y-19,w-2,4,'53a6bc');
    line(x+off+2,y-21,x+off+6,y-25,'a3dbdb');line(x+off+5,y-21,x+off+8,y-24,'a3dbdb')
  }
  if(guests>1){
    rr(x-20,y-24,12,10,edge);rr(x-19,y-24,10,10,colors(town.current)[2],2);rr(x-19,y-21,10,5,navy);
    box(x-17,y-20,2,3,colors(town.current)[4]);box(x-13,y-20,2,3,'6afaf6')
  }
  if(guests>0){
    sprite(x-4,y-25,['.r........r.','.or......ro.','.oorroorroo.','.roooooooor.','.oooooooooo.','roowoooowoor','ro#woooow#or','rowwwwwwwwor','.www##wwwww.','..wwwwwwww..'],{r:'b65028',o:'ff9737',w:milk,'#':faceInk});
    dot(x+1,y-17,edge)
  }
  if(stamp){
    egg(x+18,y-8,6,5,oak);egg(x+18,y-9,5,5,milk);
    if(stamp==='paw'){
      egg(x+18,y-8,2,2,coral);box(x+15,y-11,2,2,coral);box(x+18,y-12,1,2,coral);box(x+20,y-11,2,2,coral)
    }else{egg(x+18,y-9,3,3,navy);egg(x+19,y-10,2,2,milk)}
  }
  rr(x-44,y-7,8,4,edge);rr(x+37,y-7,8,4,edge);box(x-44,y-6,7,1,'a1b3bc');box(x+38,y-6,6,1,'a1b3bc');
  for(const i of [-26,28]){
    egg(x+i,y-3,6,6,'302f40');egg(x+i,y-3,4,4,'566070');egg(x+i,y-3,3,3,'e4dabe');egg(x+i,y-3,1,1,'7d8890');
    if(driving)dot(x+i+2*sin(t*19),y-3+2*cos(t*19),white)
  }
  box(x+38,y-12,4,4,milk);box(x-42,y-11,3,4,'c6433b');
  box(x+41,y-24,3,2,edge);rr(x+43,y-26,4,6,edge);box(x+44,y-25,2,3,'97d4dd');
  if(driving){
    for(let j=0;j<3;j++){
      const q=(t*1.55+j/3)%1;
      egg(x-47-q*15,y-3-q*4,round(1+q*4),round(1+q*2),'f8eabd')
    }
  }
}
function badge(x,y,k){
  egg(x,y,9,9,dark);egg(x,y,8,8,gold);egg(x,y,7,7,milk);
  if(k==='paw'){
    egg(x,y+2,4,3,'dc633d');for(const f of [-1,0,1])egg(x+f*4,y-4+abs(f),1,1,'e4623d')
  }else{egg(x-1,y,4,5,navy);egg(x+1,y-2,4,4,milk);dot(x+4,y,gold)}
}
const step=4,cols=MW/step,rows=MH/step,total=cols*rows,free=new Uint8Array(total);
const index=(x,y)=>round((y+OY)/step)*cols+round((x+OX)/step);
const px=k=>k%cols*step-OX,py=k=>floor(k/cols)*step-OY;
const town=new Neighborhood();
let data={state:'connecting'}, streetKey='', residents=[], plates=[], lastPlate='';
const contacts={
  fox:{x:132,y:216,go:[144,204]},
  post:{x:61,y:182,go:[60,160]},
  stop:{x:128,y:242,go:[144,244],name:'青芽镇南站',say:'选一位已收工的伙伴，找小狐狸盖章，就可以一起发车。'},
  sign:{x:137,y:105,go:[144,116],name:'路牌',say:'点门牌看项目，点门前的小人看任务。需要你回复时，小人头顶会冒出问号。'}
};
const plateLayer=get('.nameplates'),streets=get('.streets'),pageText=get('.page');
const book=get('#book'),editor=get('#alias-editor'),rename=get('.rename');
const aliases=aliasEditor(editor,portrait,()=>applyStatus(data));
const ledger=directory(town,book,portrait,openTask,aliases.open);
const reminders=replyReminders(root,()=>{
  if(!editor.open)showBook('replies')
});
function showBook(mode){
  if(dialogue)dismiss();
  if(stage==='town'&&path.length){
    player.x=px(path[0]);player.y=py(path[0]);
    clearTravel();findNear();update()
  }
  held='';
  ledger.open(mode,data)
}
function openTask(key){
  if(!town.select(key))return;
  live=town.current.view;
  if(stage!=='town')resetTown();
  layout();
  const slot=residents.find(r=>r.key===key);
  if(slot){
    clearTravel();player.x=slot.go[0];player.y=slot.go[1];
    player.dir='n';focusPlayer()
  }
  report('bot')
}
function newPlate(house,x){
  const button=document.createElement('button');
  button.type='button';button.className='nameplate';
  button.dataset.roof=model(house).color;
  button.setAttribute('aria-haspopup','dialog');
  button.setAttribute('aria-controls','book');
  const name=document.createElement('span');
  name.textContent=house.name;
  const count=document.createElement('b');
  button.append(name,count);
  button.addEventListener('click',()=>showBook(house.key));
  plateLayer.append(button);
  return {button,count,x}
}
function placeSigns(){
  const id=[stage,camera.x,camera.y].join('/');
  if(id===lastPlate)return;
  lastPlate=id;
  plateLayer.hidden=stage!=='town';
  for(const {button,x} of plates){
    const y=-14-camera.y;
    button.hidden=y<10;
    button.style.left=(x-camera.x)*100/W+'%';
    button.style.top=y*100/H+'%'
  }
}
function layout(){
  lots=town.visible;
  const wide=town.capacity===3 && town.houses.length>2;
  const centers=wide?[82,236,390]:[82,246];
  const key=(wide?'3/':'2/')+lots.map(p=>p.key).join(',');
  const rebuild=streetKey!==key;
  if(rebuild){
    streetKey=key;
    extra=wide?144:0;W=352+extra;
    cvs.width=W;cvs.height=H;
    image=ctx.createImageData(W,H);display=new Uint32Array(image.data.buffer);
    plateLayer.replaceChildren();
    plates=lots.map((house,i)=>newPlate(house,centers[i]));
    lastPlate='';
    makeMap();navigation()
  }
  streets.hidden=town.pages<=1;
  pageText.textContent=(town.page+1)+' / '+town.pages;
  residents=[];
  for(const [i,house] of lots.entries()){
    const {button,count}=plates[i];
    const total=house.residents.length;
    if(count.textContent!==String(total)){
      count.textContent=String(total);
      button.title=house.name+' · '+total+' 个任务';
      button.setAttribute('aria-label',button.title)
    }
    const front=town.front(house);
    for(const [j,r] of front.entries()){
      const x=centers[i]+(2*j-front.length+1)*15;
      residents.push({x,y:139,key:r.key,task:r,go:[round(x/4)*4,168]})
    }
  }
  if(rebuild && stage==='town')resetTown();
  placeSigns()
}
function street(step){
  if(stage!=='town')resetTown();
  const page=(town.page+step+town.pages)%town.pages;
  const key=town.houses[page*town.capacity]?.residents[0]?.key;
  town.page=page;
  town.selected=key;
  live=town.current?.view||presentation({state:'idle'});
  layout();worldBtn.focus({preventScroll:true});
  notice.textContent='第 '+(town.page+1)+' 街区'
}
function closestTask(){
  return residents.find(r=>r.key===town.selected)||residents[0]
}
function contact(id){
  return contacts[id]||residents.find(r=>r.key===id)
}
function navigation(){
  for(let k=0;k<total;k++){
    const x=px(k),y=py(k);
    if(x<-52||x>404+extra||y< -16||y>324)continue;
    const [l,r]=banks(y);
    if(x>=l-7&&x<=r+6&&!(y>=144&&y<=156||y>=256&&y<=272))continue;
    if(blocks.some(([a,b,c,d])=>x>=a-2&&x<=c+2&&y>=b-1&&y<=d+2))continue;
    if(abs(x-132)<12&&abs(y-216)<9)continue;
    free[k]=1
  }
}
const player={x:168,y:156,dir:'s'},camera={x:0,y:0};
const keyMap={ArrowUp:'n',ArrowDown:'s',ArrowRight:'e',ArrowLeft:'w',w:'n',s:'s',d:'e',a:'w'};
const shifts={n:-cols,s:cols,w:-1,e:1};
let path=[],travelGoal='',held='',near='',dialogue='',stage='town',stamp='',elapsed=0,time=0,stampScene=0;
const queue=new Int32Array(total),prev=new Int32Array(total);
function pathfind(tx,ty){
  const origin=index(player.x,player.y);let head=0,tail=1,best=origin,dist=1e12;
  prev.fill(-1);queue[0]=origin;prev[origin]=origin;
  const offsets=[-1,1,-cols,cols];
  if(ty<player.y){offsets[2]=cols;offsets[3]=-cols}
  if(abs(ty-player.y)>abs(tx-player.x))offsets.reverse();
  while(head<tail){
    const cell=queue[head++],d=(px(cell)-tx)**2+(py(cell)-ty)**2;
    if(d<dist){dist=d;best=cell;if(d<=4)break}
    for(const off of offsets){
      const next=cell+off;
      if(free[next]&&prev[next]===-1){prev[next]=cell;queue[tail++]=next}
    }
  }
  const dest=[];
  for(let i=best;i!==origin;i=prev[i])dest.push(i);
  return dest.reverse()
}
const popup=get('.talk'),cmd=get('.command'),nameEl=get('.speaker'),say=get('.line'),paw=get('.paw'),moon=get('.moon'),leave=get('.leave'),notice=get('.assistive');
const signal=get('#signal'),statusName=get('#state'),counts=get('#counts'),mail=get('.mail'),ticket=get('.ticket');
const less=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches===true;
const smooth=x=>(x=clip(x),x*x*(3-2*x));
const snapCamera=(v,low,high)=>round(clip(v,low,high));
function focusPlayer(){
  camera.x=snapCamera(player.x-clip(player.x,54,W-54),-64,64);
  camera.y=snapCamera(player.y-clip(player.y,85,dialogue&&worldBtn.clientWidth<505?105:190)-32,-48,MH-OY-H);
  placeSigns()
}
function update(){
  popup.hidden=!dialogue;
  if(dialogue){
    const text=live[dialogue]||contacts[dialogue];
    if(nameEl.textContent!==text.name)nameEl.textContent=text.name;
    if(say.textContent!==text.say)say.textContent=text.say;
    rename.hidden=dialogue!=='bot'||!town.current?.aliasKey;
    if(!rename.hidden)rename.textContent=town.current.alias?'修改别名':'设置别名';
    paw.hidden=moon.hidden=dialogue!=='fox'||!live.ready;
    ticket.hidden=dialogue!=='bot'||!live.ready
  }
  const k=dialogue?'':stage==='stop'?'发车':stage==='home'?'再逛一圈':
    stage==='town'&&near&&!path.length?(near==='fox'||town.members.has(near)?'对话':'查看'):'';
  cmd.hidden=!k;
  if(cmd.textContent!==k)cmd.textContent=k;
  if(stage==='town')focusPlayer();
  else placeSigns()
}
function findNear(){
  let distance=35,key='';
  for(const [id,n] of [...Object.entries(contacts),...residents.map(r=>[r.key,r])]){
    const d=hypot(n.x-player.x,n.y-player.y);
    if(d<distance){distance=d;key=id}
  }
  near=key
}
function clearTravel(){path=[];held='';dialogue='';near='';travelGoal=''}
function resetTown(){
  clearTravel();stamp='';stage='town';
  player.x=168;player.y=156;player.dir='s';
  elapsed=0;camera.x=0;camera.y=-32;
  update();paint()
}
function lookAt(id){
  const c=contact(id);
  if(!c){clearTravel();update();return}
  if(id==='post'){clearTravel();update();showBook('post');return}
  if(c.task){
    town.select(id);
    live=c.task.view
  }
  if(id==='fox'&&!live.ready){
    const done=residents.find(r=>r.task.view.ready);
    if(done){town.select(done.key);live=done.task.view}
  }
  const dx=c.x-player.x,dy=c.y-player.y;
  player.dir=abs(dx)>abs(dy)?dx>0?'e':'w':dy>0?'s':'n';
  held='';path=[];dialogue=c.task?'bot':id;travelGoal='';near=id;update();
  if(id==='fox'&&live.ready)paw.focus({preventScroll:true});else leave.focus({preventScroll:true})
}
function doneWalking(){
  if(travelGoal)lookAt(travelGoal);
  else{findNear();update()}
}
function go(x,y,id=''){
  if(stage!=='town')return;
  if(dialogue){dismiss();return}
  held='';
  const old=path[0],moving=old!==undefined&&(player.x%4!==0||player.y%4!==0);
  const a=player.x,b=player.y;
  if(moving){player.x=px(old);player.y=py(old)}
  travelGoal=id;near='';
  path=id&&contact(id)?pathfind(...contact(id).go):pathfind(x,y);
  if(moving){player.x=a;player.y=b;path.unshift(old)}
  if(less&&path.length){
    const cell=path.at(-1);player.x=px(cell);player.y=py(cell);path=[]
  }
  if(!path.length)doneWalking();else update()
}
function walk(dt){
  let distance=dt*(travelGoal?max(100,path.length*3):83);
  while(distance>.001){
    if(!path.length){
      if(!held)break;
      const next=index(player.x,player.y)+shifts[held];player.dir=held;
      if(!free[next]){held='';doneWalking();break}
      path.push(next);near='';cmd.hidden=true
    }
    const k=path[0],dx=px(k)-player.x,dy=py(k)-player.y,len=hypot(dx,dy);
    if(len>.001)player.dir=abs(dx)>abs(dy)?dx>0?'e':'w':dy>0?'s':'n';
    if(len<=distance+.001){
      player.x=px(k);player.y=py(k);distance-=len;path.shift();
      if(!path.length&&!held){doneWalking();break}
    }else{player.x+=dx*distance/len;player.y+=dy*distance/len;distance=0}
  }
  focusPlayer()
}
function dismiss(){
  dialogue='';findNear();update();worldBtn.focus({preventScroll:true})
}
function choose(k){
  if(!live.ready||stage!=='town'||dialogue!=='fox')return;
  passengerX=closestTask()?.x||82;
  stamp=k;stampScene=camera.y;clearTravel();stage=less?'stop':'boarding';elapsed=0;
  notice.textContent='Codex 收工了，和小狐狸一起前往车站。';update();worldBtn.focus({preventScroll:true})
}
function depart(){
  if(stage==='stop'){
    stage=less?'home':'ride';elapsed=0;update();worldBtn.focus({preventScroll:true});
  }else if(stage==='home'){
    resetTown();worldBtn.focus({preventScroll:true})
  }else if(near)lookAt(near)
}
function advance(dt){
  if(stage==='town'){if(!dialogue&&(path.length||held))walk(dt);return}
  if(stage==='boarding'||stage==='ride'){
    elapsed+=dt;
    if(stage==='boarding'&&elapsed>=5.93){
      stage='stop';notice.textContent='乘客已上车。';update()
    }else if(stage==='ride'&&elapsed>=3.54){
      stage='home';notice.textContent='末班车已驶出青芽镇。';update()
    }
  }
}
function sequence(route,t){
  for(let i=1;i<route.length;i++){
    const [ta,x,y]=route[i-1],[tb,a,b]=route[i];
    if(t<=tb){
      const u=clip((t-ta)/(tb-ta));
      return [round(x+(a-x)*u),round(y+(b-y)*u),a===x?(b>y?'s':'n'):(a>x?'e':'w'),t>ta&&(a!==x||b!==y)]
    }
  }
  const [end,x,y]=route.at(-1);return [x,y,'s',false]
}
let passengerX=82;
function boardingPath(){
  return [[.15,passengerX,139],[.52,passengerX,152],[3.15,168,152],[4.15,168,202],[4.46,144,212],[5.17,144,256]]
}
const foxPath=[[2.13,132,216],[2.62,144,216],[3.44,144,256]];
const myPath=[[.14,144,204],[.77,168,204],[1.5,168,184]];
function actor(x,y,k,dir,m,t,walking,task){
  depth=y;shade(x+1,y,9,3,.34);
  if(k==='me')courier(x,y,dir,m,t);
  else if(k==='bot')bot(x,y,m,t,walking,task);else fox(x,y,m,t,walking)
}
function scene(t){
  const nearby=residents.filter(r=>stage==='town'||r.key!==town.selected);
  const actors=nearby.map(r=>[r.x,r.y,'bot','s',0,t+Number(r.key.slice(1))*.63,false,r.task]);
  if(stage==='town'){
    actors.push([132,216,'fox','s',0,t,false],[round(player.x),round(player.y),'me',player.dir,path.length?[0,1,0,-1][floor(time*13)%4]:0,t,false]);
    actors.sort((a,b)=>a[1]-b[1]);for(const p of actors)actor(...p);
    depth=500;
    for(const r of residents){
      const phase=t+Number(r.key.slice(1))*.85;
      if(dialogue==='bot'&&r.key===town.selected){
        const y=r.y-39+round(sin(phase*4));
        for(let i=0;i<6;i++)box(r.x-5+i,y+i,11-2*i,1,edge);
        for(let i=0;i<3;i++)box(r.x-2+i,y+1+i,5-2*i,1,gold)
      }else workSign(r.x,r.y-39+round(sin(phase*3.45)),phase,r.task.view)
    }
    if(!dialogue&&live.ready&&residents.some(r=>r.key===town.selected))bubble(132,175+round(sin(t*3.45)));
    if(path.length&&!travelGoal&&!held){
      const g=path.at(-1),x=px(g),y=py(g);
      for(const s of [-1,1])for(const u of [-1,1]){
        box(x+s*6-1,y+u*3,3,1,white);box(x+s*7,y+u*2,1,2,white)
      }
    }
    return 0
  }
  const sec=stage==='boarding'?elapsed:6;
  camera.y=round(stampScene+(MH-OY-H-stampScene)*smooth((sec-.58)/3.35));
  camera.x=stage==='ride'?round(64*smooth((elapsed-.45)/1.65)*(1-smooth((elapsed-2.65)/.89))):0;
  for(const [id,steps,end] of [['me',myPath,999],['fox',foxPath,3.44],['bot',boardingPath(),5.17]]){
    if(sec>=end)continue;
    const [x,y,d,m]=sequence(steps,sec);actors.push([x,y,id,d,m?[0,1,0,-1][floor(t*14)%4]:0,t,m,town.current])
  }
  actors.sort((a,b)=>a[1]-b[1]);for(const p of actors)actor(...p);
  depth=500;
  if(sec<1.36)badge(132,176-round(7*sec),stamp);
  if(stage!=='home'){
    const boarding=stage==='boarding',u=clip((sec-1.03)/1.99);
    const bx=boarding?168-237*(1-u)**2:stage==='ride'?168+(W-84)*clip(elapsed/2.8)**1.7:168;
    if(bx>-55&&bx<W+110)van(bx,272,t,(sec>=3.44?1:0)+(sec>=5.17?1:0),stamp,(boarding&&u<1)||stage==='ride')
  }
  return stage==='home'?1:stage==='ride'?.38+.62*smooth(elapsed/2.6):.38*smooth(sec/5.92)
}
function paint(){
  work.set(map);
  const t=less?1.11:time;
  ambient(t);const dusk=scene(t);
  for(let y=0;y<H;y++){
    const k=(y+OY+camera.y)*MW+OX+camera.x;
    display.set(work.subarray(k,k+W),y*W)
  }
  if(dusk>.001){
    for(let i=0;i<display.length;i++){
      const p=display[i],r=p&255,g=(p>>8)&255,b=(p>>16)&255;
      display[i]=0xff000000|(min(255,round(b*(1-.05*dusk)+22*dusk))<<16)|(min(255,round(g*(1-.27*dusk)+1*dusk))<<8)|min(255,round(r*(1-.09*dusk)+18*dusk))
    }
  }
  ctx.putImageData(image,0,0)
}
function goalAt(x,y){
  if(abs(x-132)<16&&y>162&&y<220)return 'fox';
  if(abs(x-61)<12&&y>160&&y<191)return 'post';
  if(abs(x-128)<14&&y>220&&y<247)return 'stop';
  if(abs(x-137)<12&&y>81&&y<109)return 'sign';
  for(const r of residents)if(abs(x-r.x)<15&&y>89&&y<144)return r.key;
  return ''
}
function interact(){
  if(dialogue){dismiss();return}
  if(stage==='stop'||stage==='home'){depart();return}
  if(stage!=='town')return;
  const target=near||(live.ready&&closestTask()?.key===town.selected?'fox':closestTask()?.key);
  if(target)go(0,0,target);else showBook('all')
}
worldBtn.addEventListener('click',e=>{
  if(e.detail===0){interact();return}
  const bounds=cvs.getBoundingClientRect();
  const x=(e.clientX-bounds.left)*W/bounds.width+camera.x,y=(e.clientY-bounds.top)*H/bounds.height+camera.y;
  const id=goalAt(x,y);
  if(!id&&!dialogue&&stage==='town'&&y>=18&&y<=112){
    const home=plates.find(p=>abs(x-p.x)<=51);
    if(home){home.button.click();return}
  }
  go(x,y,id)
});
cmd.addEventListener('click',interact);
paw.addEventListener('click',()=>choose('paw'));
moon.addEventListener('click',()=>choose('moon'));
leave.addEventListener('click',dismiss);
rename.addEventListener('click',()=>aliases.open(town.current));
window.addEventListener('keydown',e=>{
  if(book.open||editor.open)return;
  if(e.key==='Escape'&&dialogue){e.preventDefault();dismiss();return}
  if(stage!=='town'||dialogue||e.altKey||e.ctrlKey||e.metaKey)return;
  const d=keyMap[e.key]||keyMap[e.key.toLowerCase()];
  if(!d)return;
  e.preventDefault();if(e.repeat)return;
  worldBtn.focus({preventScroll:true});
  travelGoal='';near='';held=d;cmd.hidden=true;
  if(path.length>1)path=path.slice(0,1);
  if(!path.length){
    player.dir=d;
    const k=index(player.x,player.y)+shifts[d];
    if(free[k])path=[k]
  }
});
window.addEventListener('keyup',e=>{
  if(!held)return;
  if((keyMap[e.key]||keyMap[e.key.toLowerCase()])===held){held='';if(!path.length)doneWalking()}
});
window.addEventListener('blur',()=>{held=''});
function report(id){
  clearTravel();dialogue=id;update();leave.focus({preventScroll:true})
}
signal.addEventListener('click',()=>showBook('all'));
mail.addEventListener('click',()=>showBook('post'));
get('.prev').addEventListener('click',()=>street(-1));
get('.next').addEventListener('click',()=>street(1));
ticket.addEventListener('click',()=>{
  if(!live.ready)return;
  dismiss();go(0,0,'fox')
});
function applyStatus(next){
  data=next;
  const prev=town.selected;
  const capacity=worldBtn.clientWidth && worldBtn.clientWidth<540 ? 2 : 3;
  town.update(next,capacity,aliases.get);
  const current=town.current?.view||presentation(town.members.size?{state:'idle'}:next);
  const changed=prev!==town.selected||live.state!==current.state||live.start!==current.start;
  const expire=changed&&(stage!=='town'||(live.ready&&(dialogue==='fox'||travelGoal==='fox'))||
    (prev!==town.selected&&dialogue==='bot'));
  live=current;
  if(expire){
    const restore=document.activeElement===cmd||dialogue;
    resetTown();
    if(restore&&!book.open&&!editor.open)worldBtn.focus({preventScroll:true})
  }
  layout();
  if(travelGoal&&!contact(travelGoal)){clearTravel();update()}
  if(near&&!contact(near)){near='';update()}
  const {counts:summary,status,tone}=town.summary(next);
  signal.dataset.tone=tone;
  if(statusName.textContent!==status||counts.textContent!==summary){
    statusName.textContent=status;counts.textContent=summary;
    document.title='青芽镇 · '+status;
    notice.textContent=summary+'，'+status
  }
  if(dialogue)update();
  reminders.update(next,town.waiting);
  ledger.render(data)
}
window.addEventListener('resize',()=>applyStatus(data));
let last=-1;
function tick(ms){
  const active=path.length||held||stage==='boarding'||stage==='ride';
  if(!document.hidden&&(last<0||ms-last>=(active?26:90))){
    const dt=last<0?0:min(.115,(ms-last)/1000);last=ms;
    time+=dt;advance(dt);paint()
  }
  requestAnimationFrame(tick)
}
applyStatus(data);watchCodex(applyStatus);requestAnimationFrame(tick);
