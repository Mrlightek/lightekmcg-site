// Deterministic, editable timed graphics and atmosphere overlays. Recipes
// are sampled in normalized frame space by preview, Metal passes and export.
const f=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
const clip=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t);
const noise=(seed,i)=>{let n=Math.imul(seed+Math.imul(i+1,374761393),1597334677);n=Math.imul(n^(n>>>13),1274126177);return (n>>>0)/4294967296;};
export const effectTypes={
 energy:{label:'Electric energy',color:'#64a8ff',duration:3.5,scale:.27,count:9,speed:.65},
 shockwave:{label:'Shockwave rings',color:'#80c7ff',duration:2.8,scale:.66,count:4,speed:.85},
 strike:{label:'Lightning strike',color:'#a8caff',duration:1.8,scale:.46,count:6,speed:.75},
 glow:{label:'Pulsating aura',color:'#44a8ff',duration:4,scale:.32,count:3,speed:.5},
 embers:{label:'Floating embers / fireflies',color:'#ffb66c',duration:8,scale:.75,count:62,speed:.42},
 mist:{label:'Atmospheric mist',color:'#9bb7d3',duration:10,scale:.9,count:24,speed:.23},
 streak:{label:'Cinematic light streak',color:'#7ab9ff',duration:3,scale:.83,count:5,speed:.55},
 title:{label:'Cinematic title reveal',color:'#89bfff',duration:4,scale:.45,count:4,speed:.55}
};
export const effectChannels={x:[0,1],y:[0,1],scale:[.02,2],opacity:[0,1],intensity:[0,2],rotation:[-360,360]};
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(v);
export function newSceneEffect(kind,id='effect'){
 const p=effectTypes[kind];if(!p)throw Error('Choose an effect.');
 return {id,kind,name:p.label,start:0,duration:p.duration,color:p.color,seed:812,count:p.count,speed:p.speed,text:kind==='title'?'LIGHTEK':'',tracks:{x:[[0,.5]],y:[[0,.5]],scale:[[0,p.scale]],opacity:[[0,0],[Math.min(.35,p.duration*.2),1],[p.duration*.78,1],[p.duration,0]],intensity:[[0,.85]],rotation:[[0,0]]}};
}
export function validateSceneEffect(e){
 if(!e||!validId(e.id)||!Object.prototype.hasOwnProperty.call(effectTypes,e.kind)||typeof e.name!=='string'||!e.name.trim()||e.name.length>64||!f(e.start,0,600)||!f(e.duration,.1,120)||
  !/^#[0-9a-f]{6}$/i.test(e.color)||!Number.isInteger(e.seed)||!f(e.seed,0,999999)||!Number.isInteger(e.count)||!f(e.count,1,128)||!f(e.speed,0,3)||typeof e.text!=='string'||e.text.length>80||!e.tracks||typeof e.tracks!=='object')throw Error('Invalid editable effect.');
 if(Object.keys(e.tracks).length!==Object.keys(effectChannels).length)throw Error('Effect channels are incomplete.');
 for(const [key,[min,max]] of Object.entries(effectChannels)){
  const rows=e.tracks[key];if(!Array.isArray(rows)||!rows.length||rows.length>128||rows.some((r,i)=>!Array.isArray(r)||r.length!==2||!f(r[0],0,e.duration)||!f(r[1],min,max)||(i&&r[0]<=rows[i-1][0])))throw Error('Invalid '+key+' effect keyframes.');
 }
 return e;
}
export function validateSceneEffects(list){
 if(!Array.isArray(list)||list.length>32||new Set(list.map(e=>e?.id)).size!==list.length)throw Error('Invalid effect stack.');
 list.forEach(validateSceneEffect);return list;
}
export function sampleEffect(rows,t){
 if(t<=rows[0][0])return rows[0][1];for(let i=1;i<rows.length;i++)if(t<=rows[i][0]){const a=rows[i-1],b=rows[i];return mix(a[1],b[1],ease((t-a[0])/(b[0]-a[0])));}return rows[rows.length-1][1];
}
export function setEffectKey(e,channel,t,value){
 if(!Object.prototype.hasOwnProperty.call(effectChannels,channel))throw Error('Unknown effect channel.');
 const next=JSON.parse(JSON.stringify(e)),rows=next.tracks[channel];next.tracks[channel]=[...rows.filter(r=>Math.abs(r[0]-t)>.0005),[t,value]].sort((a,b)=>a[0]-b[0]);return validateSceneEffect(next);
}
export const effectRecipe=e=>({format:'lightek.effect',version:1,name:e.name,effect:{...JSON.parse(JSON.stringify(validateSceneEffect(e))),id:'effect',start:0}});
export function readSceneEffect(doc){if(doc?.format!=='lightek.effect'||doc.version!==1)throw Error('Choose a Lightek effect recipe.');return JSON.parse(JSON.stringify(validateSceneEffect(doc.effect)));}
function rgba(hex,a){return hex+Math.round(clip(a)*255).toString(16).padStart(2,'0');}
function radial(c,x,y,r,color,opacity){
 const g=c.createRadialGradient(x,y,0,x,y,Math.max(1,r));g.addColorStop(0,rgba(color,opacity));g.addColorStop(.38,rgba(color,opacity*.33));g.addColorStop(1,rgba(color,0));c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
}
function bolt(c,pts,color,width,opacity){
 c.lineJoin='round';c.lineCap='round';
 for(const [w,a,col] of [[width*8,opacity*.08,color],[width*3.6,opacity*.23,color],[width,opacity*.92,'#d9eaff']]){
  c.strokeStyle=rgba(col,a);c.lineWidth=w;c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke();
 }
}
export function paintSceneEffect(c,e,time,w=1280,h=720){
 const t=time-e.start;if(t<0||t>e.duration)return;
 const q=t/e.duration,v=Object.fromEntries(Object.entries(e.tracks).map(([k,rows])=>[k,sampleEffect(rows,t)]));if(v.opacity<=0)return;
 const u=Math.min(w,h),r=v.scale*u/2,pulse=.82+.18*Math.sin(t*e.speed*2*Math.PI),a=clip(v.intensity),phase=t*e.speed;
 c.save();c.globalAlpha*=v.opacity;c.translate(v.x*w,v.y*h);c.rotate(v.rotation*Math.PI/180);
 if(e.kind==='energy'||e.kind==='glow'){
  radial(c,0,0,r*1.65,e.color,a*.52*pulse);radial(c,0,0,r*.68,'#d5edff',a*.48*pulse);
  if(e.kind==='energy')for(let i=0;i<Math.min(e.count,18);i++){
   const theta=i/Math.min(e.count,18)*Math.PI*2+phase*.6,pts=[];
   for(let j=0;j<=12;j++){const d=r*(.13+.97*j/12),angle=theta+Math.sin(theta*4+j*2.7+phase*4)*(.11+.16*j/12)+(.5-noise(e.seed,i*23+j))*.23;pts.push([Math.cos(angle)*d,Math.sin(angle)*d]);}
   bolt(c,pts,e.color,Math.max(.7,r*.007),a*(.56+.32*noise(e.seed,i)));
  }
 }else if(e.kind==='shockwave'){
  for(let j=0;j<Math.min(e.count,8);j++){const p=clip(q*(1+.35*e.speed)-j*.12);if(p<=0||p>=1)continue;const rr=r*(.08+p*1.3),fade=(1-p)**1.3;
   c.strokeStyle=rgba(e.color,a*fade*.16);c.lineWidth=Math.max(2,r*.055*(1-p));c.beginPath();c.ellipse(0,0,rr,rr*.42,0,0,Math.PI*2);c.stroke();
   c.strokeStyle=rgba('#dcecff',a*fade*.73);c.lineWidth=Math.max(.6,r*.006);c.stroke();radial(c,0,0,rr,e.color,a*.09*fade);
  }
 }else if(e.kind==='strike'){
  const env=Math.min(1,q*12)*Math.exp(-q*5),pts=[];for(let j=0;j<=18;j++){const p=j/18,x=(noise(e.seed,j)-.5)*r*.32*Math.sin(p*Math.PI);pts.push([x,-h*.93*(1-p)]);}
  radial(c,0,0,r*1.4,e.color,env*a*.64);bolt(c,pts,e.color,Math.max(1,r*.021),a*env);
  for(let i=1;i<Math.min(7,e.count);i++){const j=2+i*2,[x,y]=pts[j],sign=i%2?1:-1;bolt(c,[[x,y],[x+sign*r*.22,y+r*.14],[x+sign*r*.38,y+r*.32]],e.color,r*.007,a*env*.75);}
 }else if(e.kind==='embers'||e.kind==='mist'){
  for(let i=0;i<e.count;i++){
   const n=noise(e.seed,i*5),m=noise(e.seed,i*5+1),speed=.12+noise(e.seed,i*5+2)*.28;
   const x=r*2*(n-.5)+Math.sin(i+phase)*r*.1,y=r*1.2*((m-phase*speed)%1+1)% (r*1.2)-r*.6;
   if(e.kind==='mist'){radial(c,x,y,r*(.14+noise(e.seed,i*5+3)*.2),e.color,a*.11);}
   else{const b=(.3+.7*Math.sin(i+phase*2)**2)*a,rr=1+noise(e.seed,i*5+3)*4;r<5||radial(c,x,y,rr*4,e.color,b*.38);c.fillStyle=rgba(e.color,b);c.beginPath();c.arc(x,y,rr*.55,0,Math.PI*2);c.fill();}
  }
 }else if(e.kind==='streak'){
  const span=r*2,gr=c.createLinearGradient(-span,0,span,0);
  gr.addColorStop(0,rgba(e.color,0));gr.addColorStop(.43,rgba(e.color,a*.17));gr.addColorStop(.5,rgba('#e3efff',a*pulse));gr.addColorStop(.57,rgba(e.color,a*.17));gr.addColorStop(1,rgba(e.color,0));c.fillStyle=gr;c.fillRect(-span,-r*.013,span*2,r*.026);radial(c,0,0,r*.25,e.color,a*.44);
 }else if(e.kind==='title'){
  const reveal=ease(clip(q*3)),font=Math.max(16,r*.34),text=e.text||e.name;c.save();c.globalAlpha*=reveal;
  c.font='800 '+font+'px Arial';c.textAlign='center';c.textBaseline='middle';
  const gr=c.createLinearGradient(0,-font*.55,0,font*.6);gr.addColorStop(0,'#f1f7ff');gr.addColorStop(.34,e.color);gr.addColorStop(.58,'#d8e9fb');gr.addColorStop(1,'#27425b');
  c.shadowColor='#02050a';c.shadowBlur=font*.22;c.shadowOffsetY=font*.12;c.fillStyle=gr;c.fillText(text,0,(1-reveal)*font*.6,w*.94);c.shadowBlur=0;c.shadowOffsetY=0;
  c.strokeStyle=rgba(e.color,a*.53);c.lineWidth=1.5;c.strokeText(text,0,(1-reveal)*font*.6,w*.94);c.restore();
 }
 c.restore();
}
export function paintSceneEffects(c,project,time,w=1280,h=720){for(const e of project.effects??[])paintSceneEffect(c,e,time,w,h);}
