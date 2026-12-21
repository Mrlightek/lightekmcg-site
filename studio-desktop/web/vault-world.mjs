// Native painted clean plates for Vault to Horizon. Architecture, fences,
// practical lights and foreground elements remain separate objects.
const W=640,H=1138,T=Math.PI*2;
const cv=(w=W,h=H)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const rnd=(i,j=0)=>{const x=Math.sin(i*91.137+j*17.34+3.79)*43758.5453;return x-Math.floor(x)};
const clamp=v=>Math.max(0,Math.min(1,v)),mix=(a,b,t)=>a+(b-a)*t;
const rgb=(r,g,b,a=1)=>'rgba('+[r|0,g|0,b|0,a].join(',')+')';
const art=(c,q=.9)=>c.toDataURL('image/webp',q);
const stroke=(c,x,y,x1,y1,col,w)=>{c.lineWidth=w;c.strokeStyle=col;c.beginPath();c.moveTo(x,y);c.lineTo(x1,y1);c.stroke()};
function contour(c,points,fill){c.fillStyle=fill;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fill();}
function noise(x,y){const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b,k=u*u*(3-2*u),l=v*v*(3-2*v);return mix(mix(rnd(a,b),rnd(a+1,b),k),mix(rnd(a,b+1),rnd(a+1,b+1),k),l)}
const fractal=(x,y)=>.54*noise(x,y)+.28*noise(x*2.03,y*2.03)+.12*noise(x*4.07,y*4.07)+.06*noise(x*8.13,y*8.13);
const pal={
 cold:{top:[15,24,43],base:[74,79,84],sun:[172,163,143],hill:[43,51,56],earth:[46,43,45]},
 gold:{top:[45,65,92],base:[246,184,113],sun:[255,238,185],hill:[104,97,62],earth:[123,87,52]},
 road:{top:[53,81,103],base:[243,178,111],sun:[255,221,156],hill:[84,105,81],earth:[124,89,57]},
 storm:{top:[10,19,37],base:[131,123,110],sun:[255,210,146],hill:[42,52,54],earth:[44,44,43]},
 ridge:{top:[46,54,80],base:[228,147,82],sun:[255,217,151],hill:[76,75,64],earth:[89,65,49]},
 dusk:{top:[8,15,39],base:[81,44,53],sun:[248,144,80],hill:[35,40,55],earth:[28,32,44]}
};
export function horizon(look,{sunX=.68,horizonY=.53,cloudiness=1}={}){
 const p=pal[look],canvas=cv(),c=canvas.getContext('2d'),small=cv(360,640),s=small.getContext('2d'),im=s.createImageData(360,640);
 for(let y=0;y<640;y++)for(let x=0;x<360;x++){
  const u=x/360,v=y/640,h=clamp(v/horizonY),sun=Math.exp(-((u-sunX)**2/.042+(v-horizonY+.045)**2/(look==='dusk'?.001:.012)));
  const f=fractal(u*5.2+7,v*14+3),detail=fractal(u*21+5,v*41),cloud=clamp((f-.43)*4.1)*clamp((horizonY+.10-v)*6)*cloudiness;
  const goldEdge=clamp((f-.51)*9)*(1-cloud*.73),i=(y*360+x)*4;
  for(let k=0;k<3;k++){const base=mix(p.top[k],p.base[k],h**1.55),lum=mix(base,p.sun[k],sun*.87),shade=(look==='storm'?.32:.54)*lum;
   im.data[i+k]=clamp((mix(lum,shade+detail*25,cloud*.85)+p.sun[k]*(goldEdge*.08+sun*.045)+(rnd(x,y)-.5)*4)/255)*255;}im.data[i+3]=255;
 }
 s.putImageData(im,0,0);c.drawImage(small,0,0,W,H);
 const hy=H*horizonY;
 if(look!=='storm'&&look!=='dusk'){const sun=c.createRadialGradient(W*sunX,hy-32,4,W*sunX,hy-32,95);sun.addColorStop(0,'#fff4c8ca');sun.addColorStop(.24,'#ffd7a269');sun.addColorStop(1,'#e8a26c00');c.fillStyle=sun;c.fillRect(0,0,W,H);}
 if(look==='dusk'){const g=c.createLinearGradient(0,hy-12,0,hy+18);g.addColorStop(0,'#ffb56800');g.addColorStop(.55,'#e8a05c91');g.addColorStop(1,'#ffb56800');c.fillStyle=g;c.fillRect(0,hy-12,W,30);}
 // Multiple ridgelines and small tree canopies, atmospheric depth.
 for(let j=0;j<4;j++){
   const ridge=[];const ybase=hy+j*8,amp=19+j*11;
   for(let x=0;x<=W;x+=3)ridge.push([x,ybase-amp*fractal(x/128+j*15,7+j)]);
   contour(c,[[0,H],...ridge,[W,H]],rgb(...p.hill,j===0?.50:.36+j*.14));
   if(j>1)for(let i=0;i<75;i++){const x=rnd(i,j)*W,y=ybase-amp*fractal(x/128+j*15,7+j),sz=3+rnd(i,76)*7;c.fillStyle=rgb(p.hill[0]*.73,p.hill[1]*.76,p.hill[2]*.84,.82);c.beginPath();c.ellipse(x,y-2,sz,sz*.66,0,0,T);c.fill();}
 }
 return canvas.toDataURL('image/jpeg',.91);
}
export function prairie(look,{horizonY=.53,road=false,ridge=false}={}){
 const p=pal[look],canvas=cv(),c=canvas.getContext('2d'),hy=H*horizonY;
 const base=c.createLinearGradient(0,hy,0,H);base.addColorStop(0,rgb(...p.hill));base.addColorStop(.24,rgb(...p.earth));base.addColorStop(1,rgb(...p.earth.map(v=>v*.28)));
 c.fillStyle=base;c.beginPath();c.moveTo(0,H);
 for(let x=0;x<=W;x+=3)c.lineTo(x,hy+10-fractal(x/117,5)*26-(ridge?Math.sin(x/W*Math.PI)*38:0));c.lineTo(W,H);c.fill();
 // Directional brush texture and individual dry grass tufts strengthen depth.
 for(let i=0;i<29000;i++){const d=rnd(i,1)**1.8,x=rnd(i,3)*W,y=hy+18+(H-hy-18)*d,s=.4+d*d*4,a=.10+.29*(1-d),lit=rnd(i,4)>.42;
   c.fillStyle=lit?rgb(p.earth[0]*1.5+20,p.earth[1]*1.35+14,p.earth[2]*1.02+4,a):rgb(13,19,20,a*.83);
   c.fillRect(x,y,s*(2+rnd(i,5)*4),.28+s*.32);}
 for(let i=0;i<4600;i++){const d=rnd(i,10)**2,y=hy+35+(H-hy-35)*d,x=rnd(i,11)*W,len=1.1+17*d*d*rnd(i,14);
   stroke(c,x,y,x+(rnd(i,12)-.35)*len*.7,y-len,rnd(i,15)>.6?rgb(...p.earth.map(v=>v*1.55),.49):rgb(24,27,25,.42),.4+d*.6);}
 if(road){
   const x=W*.56;
   c.save();c.beginPath();c.moveTo(x-3,hy+1);c.bezierCurveTo(x+8,hy+84,W*.39,hy+164,-W*.16,H);c.lineTo(W*1.18,H);c.bezierCurveTo(W*.71,hy+238,x+4,hy+80,x+4,hy+1);c.closePath();c.clip();
   const g=c.createLinearGradient(0,hy,0,H);g.addColorStop(0,'#b9a48c');g.addColorStop(.35,'#706259');g.addColorStop(1,'#212a33');c.fillStyle=g;c.fillRect(0,hy,W,H-hy);
   for(let i=0;i<16000;i++){const x=rnd(i,30)*W,y=hy+rnd(i,31)*(H-hy),size=.6+2.8*((y-hy)/(H-hy))**2;c.fillStyle=i%4===0?'#d1b99b49':'#101a1e2d';c.fillRect(x,y,size*2,size*.7);}
   c.strokeStyle='#c9ad80a3';c.lineWidth=3;c.beginPath();c.moveTo(x,hy+4);c.bezierCurveTo(x+4,hy+150,W*.37,hy+330,W*.32,H);c.stroke();c.restore();
 }
 return art(canvas);
}
export function fence({side='left',horizonY=.53,cold=false,split=true}={}){
 const canvas=cv(),c=canvas.getContext('2d'),hy=H*horizonY;
 if(side==='right'){c.translate(W,0);c.scale(-1,1);}
 const posts=[];for(let i=1;i<12;i++){const d=(i/11)**2,y=hy+25+(H-hy-25)*d,x=W*(.42-.50*d),height=9+132*d,width=2+15*d;posts.push({x,y,height,width});}
 for(let j=0;j<2;j++){for(let i=1;i<posts.length;i++){const a=posts[i-1],b=posts[i],ya=a.y-a.height*(.75-j*.31),yb=b.y-b.height*(.75-j*.31);
   stroke(c,a.x,ya,b.x,yb,cold?'#19212d':'#413329',Math.max(1,b.width*(split?.69:.18)));stroke(c,a.x,ya-b.width*.2,b.x,yb-b.width*.2,cold?'#65737d55':'#b48a5a7d',Math.max(.5,b.width*.13));}}
 for(const p of posts){const {x,y,height:h,width:w}=p;contour(c,[[x-w*.53,y],[x-w*.4,y-h],[x+w*.12,y-h-3],[x+w*.56,y-h+4],[x+w*.45,y]],cold?'#242d39':'#3b312b');
 stroke(c,x-w*.24,y-h+2,x-w*.36,y,cold?'#899aa365':'#b18b61aa',Math.max(.6,w*.19));
 for(let k=0;k<6;k++)stroke(c,x+(rnd(k,y)-.5)*w,y-h*rnd(k,34),x+(rnd(k,y)-.5)*w+.9,y-h*.14,cold?'#0f192450':'#18181269',.7);}
 return art(canvas);
}
export function weeds({cold=false,wire=false,full=false}={}){
 const v=cv(),c=v.getContext('2d');for(let i=0;i<520;i++){
   const side=rnd(i,1)<.5,x=full?rnd(i,2)*W:(side?rnd(i,2)*W*.31:W*(.68+rnd(i,2)*.32)),y=H*(.87+rnd(i,3)*.17),len=27+210*rnd(i,5)**2,bend=(rnd(i,6)-.42)*len*.38;
   c.strokeStyle=cold?rgb(6+i%9,14+i%12,25+i%20,.9):rgb(19+i%32,18+i%25,15+i%19,.93);c.lineWidth=.65+rnd(i,7)*2.8;c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+bend*.18,y-len*.6,x+bend,y-len);c.stroke();
   if(i%7===0){c.fillStyle=cold?'#465466':'#98744e';for(let k=0;k<8;k++){c.beginPath();c.ellipse(x+bend+(k%2?1.6:-1.8),y-len+k*3,1.4,4,.7,0,T);c.fill();}}
 }
 if(wire)for(let j=0;j<3;j++){const y=H*(.71+j*.087);c.strokeStyle='#101820';c.lineWidth=4;c.beginPath();c.moveTo(-20,y+15);c.bezierCurveTo(W*.14,y-25,W*.20,y+32,W*.39,y+60);c.stroke();for(let i=0;i<8;i++){const x=W*(.03+i*.041),yy=y+Math.sin(i*.34)*24;stroke(c,x-5,yy-8,x+5,yy+8,'#1c2b3c',1.8);stroke(c,x-5,yy+7,x+5,yy-7,'#101820',1.7);}}
 return art(v);
}
export function wetFloor(){
 const v=cv(),c=v.getContext('2d'),hy=H*.62,g=c.createLinearGradient(0,hy,0,H);g.addColorStop(0,'#182c4188');g.addColorStop(.25,'#111f2dcc');g.addColorStop(1,'#03070d');c.fillStyle=g;c.fillRect(0,hy,W,H-hy);
 for(let i=0;i<13000;i++){const d=rnd(i,0),x=rnd(i,1)*W,y=hy+d*(H-hy),sz=.6+9*d*d;c.fillStyle=i%5===0?'#abc8df16':'#060d187a';c.fillRect(x,y,sz*2,.35+sz*.1);}
 for(let j=1;j<9;j++){const y=hy+(H-hy)*(j/9)**2;stroke(c,0,y,W,y,'#02070ca0',1+j*.34);}
 for(let j=-5;j<6;j++)stroke(c,W*.5+j*8,hy,W*.5+j*160,H,'#020608b6',2);
 return art(v);
}
export function stoneWings(){
 const v=cv(),c=v.getContext('2d');for(let side=0;side<2;side++){
 c.save();if(side){c.translate(W,0);c.scale(-1,1);}const g=c.createLinearGradient(0,0,W*.28,0);g.addColorStop(0,'#040911');g.addColorStop(.50,'#16212c');g.addColorStop(.85,'#334354');g.addColorStop(1,'#587481');
 const shape=[[0,0],[W*.35,0],[W*.223,H*.17],[W*.187,H*.74],[W*.27,H],[0,H]];
 contour(c,shape,g);c.save();c.clip();for(let i=0;i<16000;i++){const x=rnd(i,40)*W*.34,y=rnd(i,41)*H;c.fillStyle=i%4===0?'#afbcca21':'#01040936';c.fillRect(x,y,2+rnd(i,42)*8,1+rnd(i,43)*1.2);}
 for(let j=0;j<12;j++){const y=j*102;stroke(c,0,y,W*.36,y-10,'#060a0f',4);stroke(c,0,y+3,W*.36,y-7,'#879bad29',1);}
 c.restore();c.restore();}
 return art(v);
}
export function lantern(){
 const v=cv(125,178),c=v.getContext('2d');const glass=c.createRadialGradient(63,93,1,63,93,53);glass.addColorStop(0,'#fffad3');glass.addColorStop(.22,'#ffd08a');glass.addColorStop(.60,'#80512e');glass.addColorStop(1,'#25212200');c.fillStyle=glass;c.fillRect(0,25,125,133);
 c.strokeStyle='#2b231c';c.lineWidth=6;c.beginPath();c.ellipse(62,25,26,20,0,Math.PI,0);c.stroke();contour(c,[[33,47],[90,47],[99,61],[24,61]],'#28262a');contour(c,[[31,61],[93,61],[87,144],[37,144]],'#88613b60');
 for(let x of [32,91])stroke(c,x,61,x+(x<50?5:-5),144,'#211b19',5);stroke(c,36,142,88,142,'#332c25',7);contour(c,[[33,145],[92,145],[103,156],[21,156]],'#1b1d20');return art(v);
}
export function ridgePeople({bank=0}={}){
 const v=cv(),c=v.getContext('2d'),n=bank?8:12;
 for(let i=0;i<n;i++){
   const x=W*(.08+i*.84/(n-1)+(.5-rnd(i,bank))*0.03),y=H*(.55+bank*.063+rnd(i,44)*.023),h=bank?47+rnd(i,11)*29:25+rnd(i,11)*21,sz=.78+rnd(i,7)*.31,dir=rnd(i,2)>.5?1:-1;
   c.save();c.translate(x,y);c.scale(dir*sz,1);const col=bank?'#171d2a':'#41454a';c.fillStyle=col;
   c.beginPath();c.ellipse(0,-h*.88,h*.095,h*.12,0,0,T);c.fill();
   // Individual neck, shoulders, sleeves, coat, separated limbs; varied poses.
   contour(c,[[-h*.06,-h*.78],[-h*.18,-h*.68],[-h*.20,-h*.34],[-h*.09,-h*.35],[-h*.055,-h*.60],[h*.07,-h*.60],[h*.17,-h*.34],[h*.23,-h*.38],[h*.19,-h*.67],[h*.055,-h*.78]],col);
   contour(c,[[-h*.10,-h*.69],[h*.10,-h*.69],[h*.14,-h*.32],[h*.060,-h*.30],[h*.065,-h*.04],[h*.12,0],[0,0],[-h*.02,-h*.29],[-h*.07,-h*.04],[-h*.14,0],[-h*.17,0],[-h*.12,-h*.31]],col);
   if(i%3===0)contour(c,[[-h*.13,-h*.72],[-h*.21,-h*.17],[h*.22,-h*.19],[h*.14,-h*.72]],col);
   stroke(c,-h*.075,-h*.97,-h*.13,-h*.74,'#d6b4806a',.65);c.restore();
 }
 return art(v);
}
