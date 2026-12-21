// Local Studio drawing in 640 × 360 design units. No image or film input.
import {validateChibiRig} from './chibi-rig.mjs';
import {surface} from './human-cinematic-face.mjs';
import {foundation} from './empire-cast.mjs';
export function crownStudio(recipe,rigged=false){
 const {key,rim,curl,gold,lip,seed,skin}=recipe;
 const graph=foundation('Crown');
 const field=type=>graph.nodes.find(n=>n.type===type).params;
 const skull=surface(field('face'),.08);
 let state=seed,random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
 const S=2,W=640*S,H=360*S;
 const canvas=()=>Object.assign(document.createElement('canvas'),{width:W,height:H});
 const frame=canvas(),composite=frame.getContext('2d'),actor=canvas(),flat=actor.getContext('2d');
 const bones=[{name:'root',parent:null,pivot:[640,700]}],parts=[];
 let c;
 function layer(name,parent,pivot,draw){
  const plate=canvas();c=plate.getContext('2d');c.scale(S,S);c.lineCap='round';c.lineJoin='round';
  const x=recipe[name+'X']??0,y=recipe[name+'Y']??0,scale=recipe[name+'Size']??1;
  if(x||y||scale!==1){
   c.translate(pivot[0]+x,pivot[1]+y);c.scale(scale,scale);c.translate(-pivot[0],-pivot[1]);
  }
  draw();composite.drawImage(plate,0,0);
  if(parent===null)return;
  flat.drawImage(plate,0,0);
  if(rigged){
   bones.push({name,parent,pivot:[(pivot[0]+x)*S,(pivot[1]+y)*S]});
   const data=c.getImageData(0,0,W,H).data;
   let left=W,top=H,right=0,bottom=0;
   for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(data[4*(W*y+x)+3]){
    left=Math.min(x,left);right=Math.max(x,right);top=Math.min(y,top);bottom=Math.max(y,bottom);
   }
   const crop=document.createElement('canvas');crop.width=right-left+1;crop.height=bottom-top+1;
   crop.getContext('2d').drawImage(plate,-left,-top);
   parts.push({name,bone:name,depth:.25+parts.length*.035,x:left,y:top,w:crop.width,h:crop.height,z:parts.length,art:crop.toDataURL()});
  }
 }
 const grad=(g,colors)=>{colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;};
 const lin=(x,y,u,v,...colors)=>grad(c.createLinearGradient(x,y,u,v),colors);
 const rad=(x,y,r,...colors)=>grad(c.createRadialGradient(x,y,0,x,y,r),colors);
 function path(d,color,w=0){const p=new Path2D(d);if(w){c.strokeStyle=color;c.lineWidth=w;c.stroke(p);}else{c.fillStyle=color;c.fill(p);}}
 function oval(x,y,a,b,color,t=0){c.beginPath();c.ellipse(x,y,a,b,t,0,Math.PI*2);c.fillStyle=color;c.fill();}
 function glow(x,y,a,b,color,t=0){c.save();c.translate(x,y);c.rotate(t);c.scale(a,b);oval(0,0,1,1,rad(0,0,1,color,color.slice(0,7)+'00'));c.restore();}
 function clip(d,fn){c.save();c.clip(new Path2D(d));fn();c.restore();}
 function dust(n,x,y,w,h,opacity){
  for(let i=0;i<n;i++){const a=x+random()*w,b=y+random()*h;c.globalAlpha=random()*opacity;c.fillStyle=random()<.5?'#fff5ce':'#13080b';c.fillRect(a,b,.65,.55);}
  c.globalAlpha=1;
 }
 const metal=linGold=>lin(...linGold,'#67370f',gold,'#fff6ba','#ab6427','#f7d58c','#693510');
 layer('arcade',null,[],()=>{
  c.fillStyle=rad(312,24,410,'#fffef4','#ffe1a2','#b57538','#542e1b','#24130e');c.fillRect(0,0,640,360);
  // Recessed vaults and the luminous central opening.
  for(const flip of [0,1]){
   c.save();if(flip){c.translate(640,0);c.scale(-1,1);}
   path('M0 0H264Q183 75 194 170H0Z',lin(0,0,245,0,'#24100cbb','#5c331ccc','#9c642e88','#8a59304d'));
   path('M75 140Q81 55 114 0H142Q101 60 94 162Z',lin(80,0,132,0,'#663919','#fad697','#66391f'));
   path('M0 102L87 147V168L0 132Z','#c1864c');
   path('M78 92L106 100L97 111L75 105Z','#d29c5a');
   for(let k=0;k<4;k++){
    path('M'+(77+k*4)+' 100l-5 50','#e4ac65',1.8);
    path('M'+(75-k*3)+' 87l26 8','#e6b875',2);
   }
   path('M121 141Q130 40 198 -15M148 141Q158 55 222 -7','#ffe09d75',3);
   c.restore();
  }
  glow(317,34,79,203,'#ffffffff');
  for(let row=0;row<3;row++)for(let i=0;i<28;i++){
   const x=32+i*21+random()*7,y=111+random()*21+row*9;
   const color=lin(x-7,y,x+7,y,'#62371eb0','#ebbc75','#ffe8ae','#9d5d30');
   oval(x,y,3,5,color);
   path('M'+(x-7)+' '+(y+34)+'q0 -32 7 -30q6 0 7 30Z',color);
  }
  for(let i=0;i<32;i++){
   const x=122+i*12.3,y=115+random()*19;
   oval(x,y,3,4,'#95582d');oval(x+2,y-1,1.7,3,'#ffe5b4');
   oval(x,y+19,6,17,lin(x-6,y,x+6,y,'#98562a','#ffdd95','#fde8b6','#b07136'));
  }
  for(const flip of [false,true]){
   c.save();if(flip){c.translate(640,0);c.scale(-1,1);}
   for(let i=0;i<2;i++){
    const x=-8+i*116,y=-25+i*15;
    c.save();c.translate(x,y);c.scale(1-i*.1,1-i*.1);
    const arch='M0 205L0 105Q0 30 42 0Q87 34 87 105V210Z';
    path(arch,lin(0,0,70,0,'#38211a9e','#311e1677','#bd864c77'));
    path(arch,'#ecbd7499',7);path(arch,'#77451da0',2);
    if(!i){
     path('M13 138V106Q13 92 20 89Q28 95 28 106V138Z','#fff0d7');
     path('M14 111H28M20 92V137','#8c694e',2);
    }
    for(let j=0;j<6;j++)oval(14+j*8,99+random()*16,1.7,4,'#fff3c5dd');
    c.restore();
   }
   path('M0 111L204 168L210 203L0 167Z',lin(0,110,0,192,'#482516','#82502b','#3c2115','#cf8c4f'));
   for(let j=0;j<18;j++){
    const x=j*11,y=98+x*.26-random()*14;
    oval(x,y,4,6,lin(x-4,y,x+4,y,'#45220d','#805032','#f9bd70'));
    oval(x,y+18,8,14,lin(x-8,y,x+8,y,'#462611','#f6c687','#996032'));
   }
   path('M0 113L211 168','#5e3217',12);
   for(let i=0;i<38;i++){
    const x=i*5.3,y=112+x*.28;
    path('M'+x+' '+y+'v30','#eeb45d70',2.3);
   }
   for(let i=0;i<6;i++)path('M0 '+(112+i*10)+'L218 '+(171+i*7),'#f6c68177',1.3);
   path('M0 192L178 215L147 308L0 310Z','#59291362');
   path('M0 202L232 245','#ffca7299',2);
   path('M0 191L224 228','#ffe4a73d',5);
   for(let i=0;i<4;i++){
    const y=310+i*10;
    c.fillStyle=lin(0,y,0,y+16,'#daa262','#562d19','#20120e');c.fillRect(0,y,181-i*33,16);
    c.fillStyle=lin(174-i*33,0,185-i*33,0,'#9f6934','#46220f');c.fillRect(174-i*33,y,11,67);
   }
   c.restore();
  }
  for(let i=0;i<22;i++){
   c.save();c.translate(311,0);c.rotate((random()-.5)*2.5);
   path('M-12 0L-65 425H68L8 0Z',lin(0,0,0,415,'#fff4b936','#fff6b400'));c.restore();
  }
  glow(313,29,216,220,'#fff1ba92');glow(312,19,104,136,'#fffffff7');
  c.fillStyle=lin(0,192,0,360,'#1b0d0700','#210e08bd');c.fillRect(0,186,640,174);
  for(let i=0;i<5;i++){
   for(const flip of [0,1]){
    c.save();if(flip){c.translate(640,0);c.scale(-1,1);}
    const x=144-i*36,y=317+i*7;
    path('M0 '+y+'H'+x+'v45H0Z',lin(0,y,0,y+30,'#e2ac68','#673518','#2a120d','#1a0b08'));
    path('M'+x+' '+y+'v40','#a46431',4);
    path('M0 '+(y+5)+'H'+x,'#3b1e10',2);
    c.restore();
   }
  }
  glow(306,20,66,146,'#fffffff9');
  const soft=canvas().getContext('2d');soft.filter='blur(1.35px)';soft.drawImage(c.canvas,0,0);c.drawImage(soft.canvas,0,0,640,360);
  for(let i=0;i<255;i++){const x=random()*640,y=random()*340,r=random()**3*1.5+.3;glow(x,y,4*r,4*r,'#ffbd5055');oval(x,y,r,r*.84,'#fff2bcbb');}
  for(const flip of [0,1]){
   c.save();if(flip){c.translate(640,0);c.scale(-1,1);}
   path('M0 133L108 170L97 197Q35 209 34 262L27 316H0Z',lin(0,185,88,210,'#2d180fc2','#542e1878','#3e2115bd'));
   path('M0 158L106 188Q59 196 11 186Z','#482414');
   path('M0 120L110 163L104 187L0 154Z',lin(0,114,0,173,'#b48148','#522912','#cf9551','#63341a'));
   path('M0 121L110 166M0 156L102 189','#ffc6769e',2);
   for(let j=0;j<10;j++){
    let x=6+j*10,y=128+4*j;
    path('M'+x+' '+y+'l-1 20','#553219',5);oval(x,y+4,2,4,'#dca162');
   }
   path('M0 161L102 193L76 196L0 177Z','#673514bf');
   c.restore();
  }
  dust(65000,0,0,640,360,.1);
 });
 function coils(x,y,a,b,count){
  oval(x,y,a*.91,b*.91,rad(x-10,y-20,b,'#301910','#100a09','#24100a'));
  const groups=Array.from({length:count},()=>{const t=random()*6.283,r=Math.sqrt(random());return [x+a*r*Math.cos(t),y+b*r*Math.sin(t),r];}).sort((m,n)=>n[2]-m[2]);
  for(const [u,v,r] of groups){
   const size=(2+random()*6)*curl;
   const lit=Math.min(1,Math.max(0,(y-v)/b*.78+r*.35));
   oval(u,v,size,size*.92,rad(u-2,v-3,size*1.4,lit>.72?'#613820':lit>.4?'#382016':'#201310','#140d0b','#100909cc'));
   for(let i=0;i<21;i++){
    const t=random()*6.28,d=size*random(),h=1+random()*2.8;
    c.beginPath();c.ellipse(u+Math.cos(t)*d,v+Math.sin(t)*d,h,h*.68,t,.2,5.3);
    c.lineWidth=.19+random()*.46;c.strokeStyle=random()<.45?'#09050799':lit>.74?'#fcb86949':'#a16c4c24';c.stroke();
   }
  }
 }
 layer('coils','head',[348,109],()=>{coils(381,133,49,63,510);coils(291,154,28,41,105);coils(330,57,31,27,167);
   for(let i=0;i<140;i++){
    const t=random()*6.28,u=382+(45+5*Math.sin(14*t))*Math.cos(t),v=134+(57+5*Math.sin(13*t))*Math.sin(t);
    glow(u,v,6,5,'#1f110ccc');
   }
   for(let i=0;i<1250;i++){
    const t=random()*6.28,r=.94+random()*.14+.056*Math.sin(15*t),u=383+46*r*Math.cos(t),v=132+60*r*Math.sin(t);
    c.beginPath();c.arc(u,v,.4+random()*2,0,5);c.lineWidth=.42;c.strokeStyle=v<93?'#66361880':'#24140c74';c.stroke();
   }
   glow(386,126,53,69,'#130c098a');
   for(let k=0;k<7;k++){
    const x=388+12*Math.sin(k*2);
    glow(x,84+k*14,26,6,'#96644145',.41);
   }
   for(let k=0;k<21;k++){
    const t=2*Math.PI*k/21;
    coils(382+45*Math.cos(t),134+58*Math.sin(t),6,7,10);
   }
   for(let i=0;i<320;i++){
    const u=327+random()*60,v=80+random()*46;
    if(v>100&&u<359)continue;
    oval(u,v,random()*3+1,random()*3+1,rad(u-1,v-1,5,'#40251a','#120b09ad'));
   }
   glow(329,32,39,8,'#f6b45c66');
  });
 layer('neck','root',[321,231],()=>{
  path('M282 151Q297 205 275 222L369 243Q347 195 360 132Z',lin(284,175,357,175,'#462119','#140b09','#28120f','#512417'));
  glow(338,181,15,49,'#c465314b',.28);
 });
 layer('regalia','root',[322,280],()=>{
  const coat='M197 360Q209 312 220 270L222 245Q223 238 232 236L279 219L286 183Q328 211 377 181L383 215L427 230Q462 250 476 360Z';
  path(coat,lin(202,0,466,0,'#09080b','#37291f','#100e10','#272125','#191519','#403432','#0e0d11'));
  clip(coat,()=>{
   for(let i=0;i<17;i++){
    let x=205+i*16;glow(x,280+random()*76,4+random()*12,78,i%2?'#000000bc':'#b5a4934b',random()-.5);
   }
   path('M215 232L292 209L314 251L222 277Z',lin(238,224,269,262,'#98836b','#181417','#39291e','#080809'));
   path('M345 234L380 212L440 225L419 277Z',lin(401,215,375,259,'#493a2f','#bba389','#3b3431','#18161a','#4d4037'));
   path('M230 249Q303 214 316 226L279 201L224 224Z','#211b1a');
   path('M339 229Q367 207 436 236L425 224L359 197Z','#2c2422');
   path('M227 242L252 277L234 359M413 233L398 264L449 359M263 218L281 242L217 298M361 214L423 273L457 341','#09080ad9',5);
   const collar='M277 183Q315 231 378 181L381 218L348 243L306 263L273 223Z';
   path(collar,lin(271,207,385,207,'#4a3626','#171315','#08080b','#231d1c','#0f0c10','#493426'));
   path('M279 186L293 196L300 203L295 229L280 219Z','#241d19');
   path('M280 186Q317 231 378 184L381 219M277 225L302 245M342 240L376 214',metal([278,206,378,211]),1.65);
   path('M319 207L306 360','#09080a',8);path('M322 206L309 360','#957559',.95);
   for(let i=0;i<5;i++){
    const x=326+i*5;
    path('M'+x+' 355l6 -70 10 -18 2 -13 24 -18',i%2?gold:'#875626',i%2?1.5:.65);
    path('M'+(294-i*5)+' 356l5 -79 -9 -12 2 -12 -23 -18',metal([270,248,310,323]),1.15);
   }
   for(let i=0;i<3;i++)path('M'+(351+5*i)+' 231l-1 -18 10 -6 1 -5 16 -10',gold,1.2);
   path('M370 240L437 322M269 227L214 275M360 219L363 211L375 206M382 218L427 231L414 263M419 272L435 248L468 331',metal([245,200,451,310]),2);
   for(let i=0;i<15;i++)oval(319-i*.86,240+i*8,1.2,1.9,metal([316-i*.86,0,322-i*.86,0]));
   path('M319 246L326 206L320 205L315 246Z','#463222');
   for(let i=0;i<4;i++)path('M319 '+(213+i*6)+'l5 1','#c69552',1.3);
   path('M237 288L246 270L261 281L257 346L241 365M349 354L357 304L378 279L393 282L383 295L373 295L367 345L351 364',metal([236,299,402,337]),1.2);
   for(const [x,y] of [[368,305],[389,293],[285,330],[335,318],[261,313],[290,284]]){
     glow(x,y,7,8,'#ffbf57ae');oval(x,y,2.2,3.3,'#ffe39b',-.4);
   }
   path('M226 242L277 222M383 218L438 234L419 270M227 245L233 268L210 314M445 260L459 318L435 298L469 343',metal([214,263,435,290]),1.3);
   path('M380 225L413 234L406 257L385 244Z',lin(386,230,405,245,'#efe2c580','#19161855','#bbb29c66'));
   glow(378,303,44,78,'#f7e8cf48',.34);glow(281,304,39,86,'#100a0c54');
   path('M219 241L257 227L283 224L289 238L227 277Z',lin(223,241,236,270,'#917760','#332b26','#181617','#27201d','#0c0907'));
   path('M222 244L276 220M247 231L252 255M230 240L238 267','#c9ad837c',1);
   path('M357 232L381 213L442 232L423 274Z',lin(403,216,389,265,'#c1ad95','#302822','#534a41','#181718','#07070a'));
   path('M358 232L418 273L439 233L381 214Z','#170f0e',2.1);
   path('M362 232L419 269M380 215L437 233L421 270M414 225L400 253M431 230L416 262','#f4d8ac88',1.15);
   glow(408,231,26,4,'#fff4dca6',.32);glow(424,244,3,17,'#ffe7d2c9',.43);
   path('M415 275Q401 292 409 348L426 359L431 295Z','#090708a0');
   path('M235 280L238 319Q240 286 252 271M442 253L451 316L431 289','#0a0706cf',4);
   path('M438 260L448 309L428 288M435 328L462 351M223 264L211 308L230 293',metal([222,270,453,341]),1.06);
   dust(38000,193,180,290,180,.22);
   c.globalAlpha=rim;glow(438,232,7,88,'#ffbc6be0',-.39);glow(221,255,3,54,'#ffc670cc',.24);c.globalAlpha=1;
  });
  path(coat,'#eaa04f99',1.4);
 });
 layer('head','neck',[326,174],()=>{
  const face='M310 72C285 72 272 92 274 109Q277 119 271 135C269 146 278 155 280 163C284 181 293 186 307 185Q340 183 355 158C365 149 369 126 366 111Q353 61 310 72Z';
  path(face,lin(273,126,366,126,'#bd7643','#532413','#2b100c',skin,'#703623','#47231c','#180e0d'));
  clip(face,()=>{
   c.globalAlpha=key;
   glow(322,98,44,39,'#ec9d65bc');glow(323,94,16,13,'#ffdeb777',.55);
   glow(348,121,29,52,'#b75c3e99');glow(331,136,29,24,'#de8255c9',-.24);
   glow(327,135,16,8,'#ffd39f91',-.72);glow(331,132,12,4,'#fff9dedb',-.75);
   glow(282,160,6,20,'#ffb555ff',-.19);glow(303,174,22,14,'#ce784adb');glow(295,174,11,4,'#edaf8665');
   glow(277,131,9,20,'#ffba6d9e');c.globalAlpha=1;
   glow(310,166,20,5,'#1a0908be');glow(333,152,20,8,'#24100d7d',-.52);
   glow(345,146,16,28,'#28100890',.42);
   glow(322,114,23,16,'#2a0c0bbd');glow(285,115,14,15,'#1e0b08cf');
   glow(302,114,9,21,'#d59d71be');
   glow(286,108,15,16,'#190b08b9');glow(310,105,14,9,'#29100aba');
   glow(342,111,6,17,'#fcc79a86',-.47);
   glow(321,94,12,9,'#fff2c954');
   glow(343,158,23,9,'#1d0b085c',-.79);
   dust(9800,275,69,95,119,.085);
   for(let i=0;i<114;i++)oval(313+random()*27,133+random()*9,random()*.42,.25,'#ffe6bf65');
  });
  // Register cinematic nose, eye sockets and cheek planes to the raised chin.
  const block=c.getImageData(270*S,67*S,100*S,122*S),pixels=block.data;
  const Z=new Float32Array(block.width*block.height);
  for(let j=0;j<block.height;j++)for(let i=0;i<block.width;i++){
   const x=270+i/S,y=67+j/S,u=(x-298)*(x<298?3.0:1.53);
   Z[j*block.width+i]=skull(372+u,157+(y-119+.07*(x-298))*(y<119?1.84:1.48));
  }
  const stride=block.width;
  for(let n=stride+1;n<Z.length-stride-1;n++){
   if(!pixels[n*4+3])continue;
   const x=n%stride/S+270,y=Math.floor(n/stride)/S+67;
   const dx=(Z[n+1]-Z[n-1])*.46,dy=(Z[n+stride]-Z[n-stride])*.52;
   const d=(.67-.64*dx+.44*dy)/Math.hypot(1,dx,dy);
   const w=Math.min(1,Math.max(0,(x-278)/11),Math.max(0,(354-x)/16),Math.max(0,(y-80)/15),Math.max(0,(182-y)/10));
   const spec=Math.pow(Math.max(0,(.91-.35*dx+.21*dy)/Math.hypot(1,dx,dy)),22);
   for(let k=0;k<3;k++){
    const intensity=pixels[4*n+k];
    pixels[4*n+k]=intensity*(1+w*(d-.52)*.28)+w*key*spec*14;
   }
  }
  c.putImageData(block,270*S,67*S);
  oval(363,137,8,14,lin(355,132,370,134,'#1c0b09','#ad5f38','#44251d'),.3);
  path('M358 134C371 117 370 139 360 142Q365 133 358 134','#31130f');
  path('M356 132Q362 118 369 125Q375 135 363 146Q373 132 367 128Q362 125 356 132','#d99461');
  path('M357 138Q362 130 365 136L363 141Q361 134 357 138','#bc7052');
  for(let i=0;i<3;i++)oval(359+i*2.7,148-i,1.65,1.9,rad(359+i*2.7,147-i,2,'#fffde7',gold,'#452311'));
  glow(361,147,5,5,'#fff2d2c5');
 });
 layer('brows','head',[313,105],()=>{
  path('M302 105Q325 91 340 107Q327 97 305 110Z','#31190fce');
  path('M274 103Q284 99 294 107L291 109Q282 103 274 106Z','#24100b99');
  for(let i=0;i<24;i++){let x=307+i*.95,y=106-6*Math.sin(i/25*Math.PI);path('M'+x+' '+y+'l3 -3','#32160c88',.55);}
 });
 layer('lids','head',[310,119],()=>{
  for(const [x,y,w,t] of [[319,117,1,-.12],[285,120,.57,.12]]){
   c.save();c.translate(x,y);c.rotate(t);c.scale(w,1);
   glow(0,-2,16,9,'#ad68458a');glow(3,-4,7,7,'#ffedcfcd');
   path('M-12 0Q0 -13 13 -5Q1 -11 -12 0','#431c1639');
   path('M-13 2Q0 4 17 -2Q3 9 -13 2','#150b0b');
   path('M-10 4Q1 10 11 4','#f5b68021',.65);
   for(let i=0;i<22;i++){
    const u=i-7,v=3-.017*(u+3)**2;
    path('M'+u+' '+v+'q3 1 '+(2+random()*3)+' '+(-random()*2),'#190e0a',.56);
   }
   c.restore();
  }
 });
 layer('nose','head',[299,140],()=>{
  glow(306,132,6,16,'#33120ece',-.28);glow(296,129,6,17,'#ed935fa1',.28);
  glow(296,140,13,6,'#1a0908d5');
  glow(298,136,14,8,'#ca7044ef');glow(294,135,6,3,'#ffe3b4ef');
  glow(306,138,6,5,'#d48256b0');
  path('M287 139Q293 138 295 142Q290 142 287 139M300 142Q305 136 309 140Q306 142 300 142','#260b08');
  path('M304 143Q314 141 310 135','#351713a8',.75);
 });
 layer('mouth','head',[300,155],()=>{
  const color=lin(294,148,295,165,'#492017',lip,'#7b3e34','#471e1b');
  glow(301,156,23,10,'#311010cc');
  path('M282 154Q289 146 296 149Q299 149 303 148Q311 148 319 151Q308 158 302 159Q289 162 282 154',color);
  path('M282 154C294 151 304 156 319 151Q305 157 282 154','#270e0c');
  glow(300,156.5,10,2.4,'#f6a284b6');glow(302,156,4,1.1,'#fff2d8bd');
  path('M287 152Q292 149 296 151','#ffd1a885',.74);glow(319,153,4,4,'#1c0907a8');
  glow(318,150,6,3,'#d57e5759',.8);
  path('M309 154Q316 152 319 150Q317 154 311 155','#2b100dab');
  glow(316,146,3,12,'#2b0b0897',-.69);glow(312,145,7,3,'#ffc387bd',.68);
 });
 layer('braids','head',[337,85],()=>{
  path('M285 86Q289 68 313 64L334 75Q303 69 285 86','#291309');
  for(let i=0;i<64;i++){
   const f=random()*8;
   path('M'+(291+random()*12)+' 78Q310 '+(53+f)+' 350 '+(80+f),'#c7925166',.42);
  }
  for(let k=0;k<5;k++){
   const d='M'+(288+12*k)+' '+(79-8*Math.sin(k*.79)+1.3*k)+'Q'+(321+4*k)+' '+(57+8*k)+' '+(358+2*k)+' '+(83+9*k);
   path(d,'#180e09c7',6);path(d,lin(304,72,369,91,'#79442b','#261615','#643921','#120c0d'),5);
   for(let j=0;j<11;j++){c.save();c.translate(0,random()*5-2.5);path(d,j%3?'#10090560':'#edb87847',.47);c.restore();}
  }
 });
 layer('diadem','head',[310,72],()=>{
  for(let i=0;i<85;i++){
   const y=73+random()*24;
   path('M'+(311+random()*28)+' '+(y-5)+'Q347 '+(y+9)+' 365 '+(y+8+random()*13),i%5?'#1009065e':'#fcc58149',.45);
  }
  for(let i=0;i<7;i++)oval(314+i*.88,49-i*3,1.25,2.1,metal([312,0,321,0]),.22);
  glow(332,54,9,5,'#ffe5b064');
  
  const d='M305 64Q304 37 333 50L335 61Q320 54 305 64';
  path(d,metal([305,44,335,60]));path(d,'#ffda91',.85);
  for(let i=0;i<6;i++){
   oval(310+4*i,54+.1*(i-3)**2,1.7,3.9,'#572c12',-.3);
   oval(310+4*i,53+.1*(i-3)**2,1,1.9,i%2?'#fff6cd':gold);
  }
  path('M285 79Q292 80 311 67M298 80Q321 56 337 62',metal([285,70,326,73]),2);
  for(let i=0;i<11;i++)oval(287+i*3,78-i*.99,1.3,1.7,i%3?'#e2af5e':'#fff8c8');
  path('M295 73L300 79L295 91L290 80Z',metal([290,76,300,87]));
  oval(295,81,1.5,3,'#fff9ce');glow(332,53,13,13,'#ffdd8366');
 });
 layer('atmosphere',null,[],()=>{
  c.fillStyle=lin(0,0,640,0,'#3d1d1133','#ffd7a009','#fffbe300','#ffda9e0d','#32150d26');c.fillRect(0,0,640,360);
  glow(313,3,48,82,'#fffed9b3');
  c.globalAlpha=rim;
  glow(436,139,43,94,'#ffbf5244');glow(273,130,12,96,'#fdbc614f',.18);
  glow(310,27,78,55,'#fff3b547');
  glow(274,94,10,56,'#ffaf4b81',.19);glow(307,21,38,37,'#fff0ca96');
  glow(317,19,109,80,'#ffce816a');glow(266,105,20,81,'#ffc26373',.21);c.globalAlpha=1;
  glow(266,139,7,40,'#ffc16099',.12);
  glow(289,167,11,4,'#ffb65c66',1.1);
  dust(120000,0,0,640,360,.115);
  c.fillStyle='#090507';c.fillRect(0,0,W/S,1);c.fillRect(0,359,640,1);
 });
 return {frame,art:rigged?actor.toDataURL():null,rig:rigged?validateChibiRig({format:'chibirig',version:1,mode:'authored',canvas:{w:W,h:H},bones,parts,clips:[],animations:{},meta:{tool:'LMMI Crown',portrait:recipe}}):null};
}
