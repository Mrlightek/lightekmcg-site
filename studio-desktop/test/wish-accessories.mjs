// Public synthetic semantic measurements exercise the real geometry provider;
// no private benchmark or photo is required for CI.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildAnatomicalAccessories} from '../web/wish-anatomy-accessories.mjs';
const require=createRequire(import.meta.url),{createCanvas,Image}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Image=Image;
const art=color=>{const c=createCanvas(64,64),g=c.getContext('2d');g.fillStyle=color;g.fillRect(0,0,64,64);return c.toDataURL('image/png');};
const rect=(l,t,r,b)=>[[l,t],[r,t],[r,b],[l,b]];
const shapes=new Map(),ids=new Map(),layers={},regions=[];
function add(role,polygon,color){
 const min=k=>Math.min(...polygon.map(p=>p[k])),max=k=>Math.max(...polygon.map(p=>p[k])),box=[min(0),min(1),max(0),max(1)];
 const slice=y=>{
  const x=[];for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
   const a=polygon[i],b=polygon[j];if((a[1]>y)!==(b[1]>y))x.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]));
  }return x.length?[Math.min(...x),Math.max(...x)]:[box[0],box[2]];
 };
 shapes.set(role,{box,slice,front:()=>.029,radius:()=>.03});
 ids.set(role,ids.size);layers[role]={art:art(color)};regions.push({role,polygon});
}
add('head',rect(.34,.06,.66,.28),'#ad6845');
add('torso',rect(.38,.26,.62,.49),'#ad6845');
add('ear_L',rect(.60,.14,.67,.20),'#ad6845');
// A narrow U-shaped perimeter versus a filled stud.
add('earring_L',[[.62,.19],[.65,.19],[.67,.22],[.67,.26],[.65,.29],[.62,.29],[.60,.26],[.60,.22],[.61,.20],[.61,.23],[.61,.25],[.63,.28],[.64,.28],[.66,.25],[.66,.23],[.64,.20]],'#eac06a');
add('earring_R',rect(.34,.20,.355,.215),'#c8c8c8');
add('necklace',[[.44,.29],[.50,.31],[.56,.29],[.56,.295],[.505,.315],[.505,.324],[.52,.324],[.52,.330],[.505,.330],[.505,.34],[.495,.34],[.495,.330],[.48,.330],[.48,.324],[.495,.324],[.495,.315],[.44,.295]],'#eac06a');
add('forearm_R',rect(.22,.4,.29,.57),'#ad6845');
add('hand_R',rect(.22,.56,.29,.64),'#ad6845');
add('bracelet_R',rect(.217,.55,.292,.57),'#d0d1d2');
const a=await buildAnatomicalAccessories({layers,modelGuide:{guide:{regions}}},shapes,.7,ids);
assert.ok(a.consumed.includes('ear_L')&&a.consumed.includes('earring_L')&&a.consumed.includes('necklace')&&a.consumed.includes('bracelet_R'));
assert.ok(!a.consumed.includes('earring_R'),'Stud must not turn into a hoop');
assert.ok(a.parts.some(({part})=>part.name==='necklace_pendant'),'Measured cross contour must create a separate pendant');
assert.equal(a.parts.find(({part})=>part.name==='bracelet_R').material.name,'Sampled neutral metal');
for(const {part} of a.parts){
 const edges=new Map(),points=part.points.map(v=>v.join(','));let volume=0;
 for(let i=0;i<part.indices.length;i+=3){
  const tri=part.indices.slice(i,i+3),[x,y,z]=tri.map(k=>part.points[k]);
  volume+=(x[0]*(y[1]*z[2]-y[2]*z[1])+x[1]*(y[2]*z[0]-y[0]*z[2])+x[2]*(y[0]*z[1]-y[1]*z[0]))/6;
  for(let j=0;j<3;j++){const key=[points[tri[j]],points[tri[(j+1)%3]]].sort().join('|');edges.set(key,(edges.get(key)??0)+1);}
 }
 assert.ok([...edges.values()].every(x=>x===2),part.name+' mesh not closed');assert.ok(volume>0);
 const euler=new Set(points).size-edges.size+part.indices.length/3;
 assert.equal(euler,part.name.startsWith('ear_')||part.name.endsWith('_pendant')?2:0);
}
console.log('PASS: measured pinna, hoop/stud discrimination, solid cross, bracelet, sampled metal and closed mesh topology');
// Joined lobe mode must produce a smoothly tilted, planar and closed hoop,
// not a per-ring collision offset that introduces a kink in rendered metal.
const lobe=[.095,.30,.02],joined=await buildAnatomicalAccessories({layers,modelGuide:{guide:{regions}}},shapes,.7,ids,new Map([['ear_L',lobe]]));
assert.ok(!joined.consumed.includes('ear_L'));
const hoop=joined.parts.find(({part})=>part.name==='earring_L').part;
assert.deepEqual(joined.anchors.get('earring_L'),lobe);
const centers=Array.from({length:48},(_,i)=>[0,1,2].map(k=>hoop.points.slice(i*10,i*10+10).reduce((a,v)=>a+v[k],0)/10));
const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const x=sub(centers[12],centers[36]),y=sub(centers[0],centers[24]),normal=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];
assert.ok(Math.hypot(...sub(centers[0],lobe))<1e-6);
assert.ok(centers.every(p=>Math.abs(dot(sub(p,lobe),normal))/Math.hypot(...normal)<2e-6),'Hoop centerline is not planar');
const turns=centers.map((p,i)=>{const a=sub(p,centers[(i+47)%48]),b=sub(centers[(i+1)%48],p);return Math.acos(Math.max(-1,Math.min(1,dot(a,b)/(Math.hypot(...a)*Math.hypot(...b)))));});
assert.ok(Math.max(...turns)<.6,'Rigid hoop centerline has a kink');
console.log('PASS: joined lobe, smooth planar metal hoop, peak turn degrees',Math.max(...turns)*180/Math.PI);
