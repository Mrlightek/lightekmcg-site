import fs from 'node:fs';
import {ff,png} from './studio-raster.mjs';
import {validateChibiRig} from '../web/chibi-rig.mjs';
import {cleanPlate,extract} from '../web/rig-stage.mjs';
import {validPortraitTrace,portraitRelief} from '../web/portrait-mesh.mjs';
import {empireRecipe} from '../web/empire-looks.mjs';
const {url,index,actors,recipe}=JSON.parse(fs.readFileSync(0,'utf8'));
const input=Buffer.from(url.split(',')[1],'base64');
const pam=ff(input,['-i','pipe:0','-frames:v','1','-pix_fmt','rgba','-c:v','pam','-f','image2pipe','-']);
const start=pam.indexOf('ENDHDR\n')+7,header=pam.subarray(0,start).toString();
const W=+header.match(/WIDTH (\d+)/)[1],H=+header.match(/HEIGHT (\d+)/)[1];
if(W<64||H<64||W>1700||H>1700||pam.length-start!==W*H*4)throw Error('Use a still with sides from 64 to 1700 pixels');
const src=pam.subarray(start);
let {regions,face}=recipe??empireRecipe(index,actors);
if(recipe?.trace){
  const map=([x,y])=>[x*W,y*H],outline=recipe.trace.outline.map(map);
  const eyes=recipe.trace.eyes.map(map),m=recipe.trace.mouth.map(map),[mx,my]=m[Math.floor(m.length/2)];
  const xs=outline.map(p=>p[0]),ys=outline.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys);
  face={group:'Portrait',box:[x,y,Math.max(...xs)-x,Math.max(...ys)-y],eyes,
    mouth:[mx,my,(m.at(-1)[0]-m[0][0])/2],nose:[mx,(eyes[0][1]+eyes[1][1])*.21+my*.58]};
  regions.push({group:'Portrait',name:'outline',material:'skin',outline});
}
const ellipse=(x,y,a,b,count=24)=>Array.from({length:count},(_,i)=>[x+a*Math.cos(2*Math.PI*i/count),y+b*Math.sin(2*Math.PI*i/count)]);
let trace;
if(face){
  const {group,eyes,mouth:[mx,my,mw],nose:[nx,ny],box:[x,y,w,h]}=face;
  const gap=eyes[1][0]-eyes[0][0];
  const rim=ellipse(x+w*.5,y+h*.5,w*.5,h*.5,32);
  const norm=([u,v])=>[(u-x)/w,(v-y)/h].map(t=>Math.max(0,Math.min(1,t)));
  const lips=Array.from({length:9},(_,i)=>[mx+(i-4)*mw/4,my-(i-4)**2*mw*.007]);
  trace={version:1,center:[.5,.5],outline:rim.map(norm),eyes:eyes.map(norm),
    lids:eyes.map(([u,v])=>ellipse(u,v,gap*.29,gap*.09,12).map(norm)),mouth:lips.map(norm)};
  if(!validPortraitTrace(trace))throw Error('Check eyelid and mouth guides');
  portraitRelief(trace);
  const part=(name,material,outline)=>regions.push({name,group,material,outline});
  part('face','skin',rim);
  eyes.forEach(([u,v],i)=>{
    part('brow_'+i,'hair',ellipse(u,v-gap*.23,gap*.34,gap*.095));
    part('eye_'+i,'eye',ellipse(u,v,gap*.32,gap*.12));
  });
  part('nose','skin',ellipse(nx,ny-gap*.09,gap*.26,gap*.26));
  part('lips','lip',ellipse(mx,my,mw*1.12,mw*.51));
}
const materialKeys=['skin','metal','hair','eye','lip','cloth','gold','emission','stone','sky'];
const valid=s=>typeof s==='string'&&/^[a-zA-Z][a-zA-Z0-9_]{0,20}$/.test(s);
if(!regions.length||regions.length>30)throw Error('Expected 1 to 30 regions');
const owner=new Uint8Array(W*H);
for(const [id,r] of regions.entries()){
  if(!valid(r.group)||!valid(r.name)||!materialKeys.includes(r.material)||r.outline.length<3||r.outline.length>256)throw Error('Invalid look region');
  const outline=r.outline.map(([u,v])=>{
    if(!Number.isFinite(u)||!Number.isFinite(v))throw Error('Invalid guide');
    return [Math.min(W-1,Math.max(0,Math.round(u))),Math.min(H-1,Math.max(0,Math.round(v)))];
  });
  const p=extract({outline},src,new Uint8Array(W*H),W,H);
  for(let y=0;y<p.h;y++)for(let x=0;x<p.w;x++)if(p.data[(y*p.w+x)*4+3]>=128)owner[(y+p.y)*W+p.x+x]=id+1;
}
// Encoded matte bars belong to the frame and never to a costume.
for(const step of [1,-1]){
  for(let y=step>0?0:H-1;y>=0&&y<H;y+=step){
    let dark=0;
    for(let x=0;x<W;x++){
      const k=4*(y*W+x);
      if(src[k]+src[k+1]+src[k+2]<24)dark++;
    }
    if(dark<W*.985)break;
    owner.fill(0,y*W,(y+1)*W);
  }
}
// Remove clear sky behind the rooftop locs and the balcony between arm and waist.
if(!recipe&&index===5)for(let y=68;y<154;y++)for(let x=509;x<555;x++){
  const k=y*W+x;
  if(owner[k]&&regions[owner[k]-1].group==='Rooftop'&&src[k*4+2]>113&&src[k*4]>128)owner[k]=0;
}
if(!recipe&&[2,4,12].includes(index)){
  const offset=index===4?12:index===12?1:0;
  for(let y=204;y<340;y++)for(let x=481+offset;x<542+offset;x++){
    const k=y*W+x;
    if(owner[k]&&regions[owner[k]-1].group==='Soloist'&&src[k*4]>155&&src[k*4+1]>87)owner[k]=0;
  }
}
const holes=owner.map(i=>i?1:0);
const plate=cleanPlate(src,holes,W,H);
for(let i=0;i<owner.length;i++)if(!owner[i])plate.data.set(src.subarray(i*4,i*4+4),i*4);
const bones=[{name:'root',pivot:[W/2,H/2],parent:null}];
const parts=[{name:'background',group:'Set',bone:'root',material:'stone',art:png(plate),x:0,y:0,w:W,h:H,z:0,depth:0}];
for(let i=0;i<regions.length;i++){
  let x=W,y=H,right=-1,bottom=-1;
  for(let j=0;j<owner.length;j++)if(owner[j]===i+1){
    const u=j%W,v=Math.floor(j/W);
    x=Math.min(x,u);y=Math.min(y,v);right=Math.max(right,u);bottom=Math.max(bottom,v);
  }
  if(right<x)continue;
  const {group,name,material}=regions[i],w=right-x+1,h=bottom-y+1;
  const data=Buffer.alloc(w*h*4);
  for(let v=0;v<h;v++)for(let u=0;u<w;u++){
    const q=(v+y)*W+x+u;
    if(owner[q]===i+1)src.copy(data,4*(v*w+u),4*q,4*q+4);
  }
  const id=group+'_'+name;
  const parent=group===face?.group&&['nose','brow_0','brow_1','eye_0','eye_1','lips'].includes(name)?group+'_face':'root';
  bones.push({name:id,parent,pivot:[x+w/2,y+h/2]});
  parts.push({name:id,bone:id,material,group,x,y,w,h,art:png({data,w,h}),z:i+1,depth:group==='Set'?.2:.7});
}
const chibiRig=validateChibiRig({version:1,format:'chibirig',mode:'image',canvas:{w:W,h:H},parts,bones,animations:{},clips:[]});
process.stdout.write(JSON.stringify({chibiRig,face,trace,edits:{},sourceSize:[W,H]}));
