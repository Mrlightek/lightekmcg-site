// Reusable, seeded 2.5D Castara-inspired village set. Painted locally into
// independent depth planes; no photographic plate or external asset.
const W=1920,H=900,OX=-320,OY=-90;
function rng(seed){let n=seed>>>0;return()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);}
const box=(c,x,y,w,h,fill)=>{c.fillStyle=fill;c.fillRect(x,y,w,h);};
const path=(c,points,fill,stroke=null,width=1)=>{c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));if(fill){c.closePath();c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}};
function gradient(c,x,y,x2,y2,stops){const g=c.createLinearGradient(x,y,x2,y2);stops.forEach(([a,b])=>g.addColorStop(a,b));return g;}
function ell(c,x,y,rx,ry,fill,rot=0){c.fillStyle=fill;c.beginPath();c.ellipse(x,y,rx,ry,rot,0,Math.PI*2);c.fill();}
function layer(paint){const a=document.createElement('canvas');a.width=W;a.height=H;const c=a.getContext('2d');c.translate(-OX,-OY);paint(c);return a;}
const canopy=['#203e37','#29473b','#315143','#3b5949','#4c624e','#586b51','#6a7958','#87916a'];
let cached=null;
function build(seed){
 const r=rng(seed+731),sky=layer(c=>{
  box(c,OX,OY,W,H,gradient(c,0,OY,0,540,[[0,'#13283e'],[.25,'#3d5f72'],[.54,'#887b82'],[.77,'#e5a579'],[1,'#ead1a0']]));
  const sun=c.createRadialGradient(834,291,6,834,291,255);sun.addColorStop(0,'#ffe6a4c0');sun.addColorStop(.23,'#f6b57460');sun.addColorStop(1,'#e9ad8b00');box(c,560,10,560,560,sun);
  ell(c,834,291,29,29,'#f9d6a0');
  for(let j=0;j<80;j++){const x=-270+r()*1820,y=45+r()*235,w=35+r()*135,h=2+r()*10;ell(c,x,y,w,h,'rgba(255,204,165,'+(r()*.095)+')',-.04);}
  // Atmospheric streaks and fine atmospheric grain
  for(let j=0;j<11000;j++){c.fillStyle=j%2?'#e3cea60e':'#233c5210';c.fillRect(OX+r()*W,OY+r()*440,1+r()*1.5,1);}
 });
 const hills=layer(c=>{
  const ranges=[
   {base:372,amp:95,phase:0.5,color:'#667775',cols:['#536c6b','#78877a','#8c8c78']},
   {base:400,amp:160,phase:1.9,color:'#314e48',cols:['#3a6050','#476951','#536f55','#6e7c57']},
   {base:431,amp:184,phase:2.9,color:'#1c4239',cols:canopy}
  ];
  for(const [idx,h] of ranges.entries()){
   const y=x=>h.base-h.amp*(.54+.44*Math.sin(x*.0026+h.phase)+.17*Math.sin(x*.0095+idx*4)+.06*Math.sin(x*.0217));
   const edge=[];for(let x=OX-20;x<OX+W+40;x+=7)edge.push([x,y(x)]);
   const shape=new Path2D();edge.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));shape.lineTo(OX+W+40,460);shape.lineTo(OX-20,460);shape.closePath();
   c.fillStyle=gradient(c,0,155,0,450,[[0,h.color],[.65,h.color],[1,idx===2?'#203632':'#6d7770']]);c.fill(shape);c.save();c.clip(shape);
   for(let i=0;i<(idx===2?25500:10000);i++){const x=OX+r()*W,top=y(x),yy=top+r()*(445-top),sz=idx===0?.7+r()*2:1.1+r()*4.2;const band=Math.sin(x*.035+yy*.022)*.2+Math.cos(yy*.09-x*.023)*.2;const hue=h.cols[Math.max(0,Math.min(h.cols.length-1,Math.floor((r()*.52+band+.24)*h.cols.length)))];ell(c,x,yy,sz,sz*(.42+r()*.46),hue+'ab',r()*.7);}
   // shadowed gullies
   for(let i=0;i<22;i++){const x=OX+r()*W,yy=y(x);path(c,[[x,yy+8],[x-20,yy+65],[x+40,430]],null,idx===2?'#17352e46':'#283e3e26',3+r()*8);}
   c.restore();
  }
 });
 const water=layer(c=>{
  const edge=362;box(c,OX,edge,W,330,gradient(c,0,edge,0,680,[[0,'#72898a'],[.32,'#507d81'],[.65,'#275e66'],[1,'#264b52']]));
  for(let i=0;i<2050;i++){const d=r()**1.7,y=edge+d*200,x=OX+r()*W,k=(.5+d)*r()*22,ref=Math.abs(x-834)<30+d*210;box(c,x,y,k,.55+d*1.5,ref?(i%4?'#e6c3964c':'#f2d49b7b'):(i%3?'#b4cdbe1b':'#081f2c2d'));}
  const shore=[[OX,452],[-125,433],[70,420],[220,414],[385,419],[501,442],[547,472],[659,496],[805,516],[1020,527],[1310,488],[1600,469]];
  path(c,[...shore,[OX+W,730],[OX,730]],gradient(c,0,410,0,700,[[0,'#b19b70'],[.45,'#917c57'],[1,'#605c40']]));
  for(let i=0;i<850;i++){const x=OX+r()*W,y=525+r()*193;box(c,x,y,1+r()*4,1+r()*2,i%3?'#c2a27d20':'#322f2b40');}
  path(c,[[452,437],[547,472],[659,496],[805,516],[1020,527],[1310,488]],null,'#d2bf9b9a',2.5);
  // Fishing pirogue with gunwale, oar and draped net on the beach.
  c.save();c.translate(750,520);c.rotate(-.09);ell(c,0,9,104,12,'#23393282');
  path(c,[[-111,-11],[-75,-24],[65,-18],[106,-29],[83,1],[46,14],[-60,10]],gradient(c,0,-20,0,14,[[0,'#786f40'],[.36,'#386a69'],[.78,'#214348'],[1,'#151f28']]));
  path(c,[[-108,-12],[-74,-23],[65,-18],[103,-28],[72,-10],[-66,-8]],'#312922','#dcad70',2.4);
  for(let i=0;i<3;i++)path(c,[[-46+i*44,-8],[-34+i*44,-20]],null,'#b29c73',4);
  path(c,[[-77,-10],[-36,12],[-23,15]],null,'#ad9869',2);for(let i=0;i<6;i++)path(c,[[-76+i*5,-8],[-55+i*5,14]],null,'#c3b08e65',.6);
  c.restore();
 });
 const village=layer(c=>{
  function house(x,y,w,h,wall,roof){
   ell(c,x+w*.45,y+h+9,w*.71,11,'#182f2c70');box(c,x,y,w,h,gradient(c,x,y,x+w,y+h,[[0,wall],[1,'#6a6156']]));
   path(c,[[x-8,y+1],[x+w*.43,y-h*.48],[x+w+9,y],[x+w+6,y+5],[x-9,y+5]],roof);
   for(let i=0;i<18;i++){let t=i/17;path(c,[[x-4+w*t,y+2],[x+w*.43+(x+w*t-(x+w*.43))*.10,y-h*.43]],null,i%3?'#dee1bd42':'#332d2d59',.65);}
   for(let i=0;i<2;i++){box(c,x+w*(.17+i*.48),y+h*.27,w*.18,h*.39,'#3c3f39');box(c,x+w*(.18+i*.48),y+h*.28,w*.15,h*.35,'#d0a573');}
   box(c,x+w*.43,y+h*.41,w*.17,h*.59,'#514a3d');path(c,[[x,y+h],[x+w,y+h]],null,'#4a4037',2);
  }
  for(let i=0;i<11;i++){const x=-70+i*52+r()*32,y=389+i%3*14,w=39+r()*22,h=29+r()*21;house(x,y,w,h,['#ac9272','#acac85','#b37763','#809a86'][i%4],['#895b4d','#a4a39b','#837b6d'][i%3]);}
  for(let i=0;i<37;i++){const x=-80+r()*560,y=403+r()*70,h=7+r()*24;
     path(c,[[x,y+8],[x+2,y-h]],null,'#4a4535',1.15);
     for(let j=0;j<26;j++){const a=r()*Math.PI*2,d=r()*h*.52;ell(c,x+Math.cos(a)*d,y-h+Math.sin(a)*d*.7,1.8+r()*3.1,1.1+r()*2.4,canopy[Math.floor(r()*canopy.length)],a);}
   }
 });
 const deck=layer(c=>{
  // Weathered wood veranda, stairs, posts and zinc eaves at the yard edge.
  const deckTop=[[OX,522],[312,522],[1072,578],[OX+W,548],[OX+W,OY+H],[OX,OY+H]];
  path(c,deckTop,gradient(c,0,520,0,OY+H,[[0,'#a18565'],[.45,'#735e4b'],[1,'#443d39']]));
  c.save();const dp=new Path2D();deckTop.forEach(([x,y],i)=>i?dp.lineTo(x,y):dp.moveTo(x,y));dp.closePath();c.clip(dp);
  for(let i=0;i<24;i++){const x=OX+i*93;path(c,[[640+(x-640)*.54,477],[x,OY+H]],null,'#342b28a0',2.5);path(c,[[640+(x-640)*.54+2,477],[x+3,OY+H]],null,'#b39b7560',1);}
  for(let i=0;i<5000;i++){const x=OX+r()*W,y=535+r()*280;path(c,[[x,y],[x+r()*3,y+2+r()*14]],null,i%5?'#d4b38a19':'#29242230',.5);}
  c.restore();
  // A broad tread below the yard edge with weathered end-grain.
  path(c,[[276,548],[442,555],[458,581],[284,575]],'#77604c','#b8966f',1);
  path(c,[[284,575],[458,581],[458,591],[284,585]],'#443e34');for(let i=0;i<25;i++)path(c,[[289+i*6,577+i*.17],[290+i*6,584+i*.17]],null,'#b1916d30',.7);
  // Low rails on the sides leave the actors and bay clearly visible.
  for(const x of [-60,54,160,1110,1215,1320]){box(c,x,400,13,194,gradient(c,x,400,x+13,400,[[0,'#826852'],[.27,'#af9771'],[1,'#3d3834']]));}
  for(const [a,b] of [[-120,212],[1075,1460]]){path(c,[[a,442],[b,467],[b,482],[a,456]],'#735843','#c6a57c',1);path(c,[[a,525],[b,548],[b,556],[a,535]],'#5b4a3e');}
  // House edge, high raked roof with corrugations on the right.
  box(c,1330,40,340,550,gradient(c,1330,40,1670,40,[[0,'#4b473b'],[.3,'#897257'],[1,'#433b35']]));
  for(let i=0;i<12;i++)path(c,[[1330,60+i*44],[1670,60+i*44]],null,'#2d302878',2);
  path(c,[[1175,39],[1416,-79],[OX+W,-66],[OX+W,118],[1270,117]],'#433b3d');for(let i=0;i<20;i++)path(c,[[1190+i*27,49],[1410+i*13,-76]],null,i%3?'#a89883':'#715d53',2);
  box(c,1254,113,23,605,gradient(c,1254,0,1277,0,[[0,'#514438'],[.38,'#b69b75'],[1,'#4b3d37']]));
  // Breadfruit branches and leaf clusters, painterly silhouette against sky.
  c.lineCap='round';path(c,[[-40,680],[-20,300],[22,170],[88,67]],null,'#3c4032',34);path(c,[[-32,470],[-10,260],[12,159]],null,'#786a48',9);
  for(let k=0;k<13;k++){const x=-100+r()*425,y=-42+r()*248;path(c,[[15,201],[55,129],[x,y]],null,'#374b35',3+r()*6);for(let j=0;j<65;j++){const a=r()*Math.PI*2,d=r()*55,xx=x+Math.cos(a)*d,yy=y+Math.sin(a)*d*.63;ell(c,xx,yy,4+r()*10,2+r()*4,canopy[Math.floor(r()*canopy.length)],a);}}
  // A soft line of creeping shadow touches the foreground planks.
  box(c,OX,680,W,130,gradient(c,0,680,0,810,[[0,'#122c2c00'],[1,'#111c27a0']]));
 });
 return {seed,sky,hills,water,village,deck};
}
export function drawCastaraStage(c,time,pan,seed=26){
 if(!cached||cached.seed!==seed)cached=build(seed);
 // Fill outside the cached layers for unusually wide cameras.
 box(c,-6500,-3500,14300,8000,'#32464a');
 for(const [key,depth] of [['sky',.04],['hills',.09],['water',.16],['village',.28],['deck',.64]])c.drawImage(cached[key],OX+pan*depth,OY);
 // Thin, moving highlit motes are deterministic and subtle.
 for(let i=0;i<11;i++){const x=80+(i*197)%1140+Math.sin(time*.48+i)*10,y=70+(i*79)%350+Math.sin(time*.4+i*3)*9;ell(c,x,y,.6+(i%3)*.25,.54,'#ffe7a933');}
}
