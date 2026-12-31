// Execute the real production volume provider through a native Canvas adapter.
// Input is an exported semantic actor (private photos are never needed by CI).
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {prepareLocalCharacterVolume} from '../web/nevaeh.mjs';
import {validateRig,poseRigForObject,solveRigPose,resolveFacialGaze} from '../web/stage3d-assets.mjs';
import {readProject} from '../web/project.mjs';
import {syncJoinedSurface,validateJoinedSurfaces,setVertexWeight,setGazeAxis} from '../web/rig-authoring.mjs';
const require=createRequire(import.meta.url),{createCanvas,Image}=require('@napi-rs/canvas');
globalThis.document={createElement:tag=>{assert.equal(tag,'canvas');return createCanvas(1,1);}};
globalThis.Image=Image;
const [input,output,hairProfile='sculpted',fixtureMode]=process.argv.slice(2);
const actor=JSON.parse(readFileSync(input)).character;
await assert.rejects(prepareLocalCharacterVolume({actor:{},id:'unmeasured'}),/reviewed semantic character rig/);
if(fixtureMode==='public-ears'){
 // Synthetic bilateral visible-ear measurements on the public illustration
 // exercise the same assembly provider, never the user's private material.
 const [w,h]=actor.modelGuide.sourceSize;
 const head=actor.modelGuide.guide.regions.find(r=>r.role==='head').polygon;
 const l=Math.min(...head.map(p=>p[0])),r=Math.max(...head.map(p=>p[0])),t=Math.min(...head.map(p=>p[1])),b=Math.max(...head.map(p=>p[1]));
 for(const [side,sign,edge] of [['L',1,r],['R',-1,l]]){
  const role='ear_'+side,cx=edge-sign*(r-l)*.015,cy=t+(b-t)*.48,rx=(r-l)*.075,ry=(b-t)*.115;
  const polygon=Array.from({length:20},(_,i)=>[cx+rx*Math.cos(i*Math.PI/10),cy+ry*Math.sin(i*Math.PI/10)]);
  const c=createCanvas(w,h),g=c.getContext('2d');g.fillStyle='#ae7253';g.beginPath();polygon.forEach(([x,y],i)=>i?g.lineTo(x*w,y*h):g.moveTo(x*w,y*h));g.closePath();g.fill();
  actor.layers[role]={...structuredClone(actor.layers.head),art:c.toDataURL('image/png'),joint:{pivot:[cx,cy],rotation:0}};
  actor.modelGuide.guide.regions.push({role,pivot:[cx,cy],polygon});
  actor.modelGuide.visible.push(role);
 }
}

const doc=await prepareLocalCharacterVolume({actor,id:'wish-volume',name:actor.name,options:{hairProfile}}),{reconstruction}=doc,rig=doc.stage3d.objects[0].rig;
assert.ok(actor.modelGuide.visible.every(role=>rig.parts.some(p=>p.name===role)), "Every measured region remains editable");
if(reconstruction.facialAnatomy?.mouthConstruction)assert.ok(["mouth_interior","teeth_upper","teeth_lower","tongue"].every(role=>rig.parts.some(p=>p.name===role)));
assert.equal(reconstruction.approval,'pending');
assert.deepEqual(reconstruction.missingViews,['profile','back','occluded surfaces']);
const triangles=validateRig(rig),stats=[],fullGlobe=reconstruction.facialAnatomy?.gazeConstruction?.schema==='wish-ocular-globe/1';
let multi=0,morphs=0;
const groups=new Map(),seams=new Map();
for(const part of rig.parts){
 assert.ok(part.weights.every(row=>Math.abs(row.reduce((a,b)=>a+b,0)-1)<1e-6));
 multi+=part.weights.filter(row=>row.filter(n=>n>0).length>1).length;
 morphs+=part.morphs?.length??0;
 // Weld an entire continuous surface, including the shared borders of its
 // editable semantic sections. A section is intentionally open at a join.
 const group=part.surfaceGroup??part.name;
 if(!groups.has(group))groups.set(group,{edge:new Map(),oriented:new Map(),volume:0,triangles:0,parts:[]});
 const gate=groups.get(group),{edge,oriented}=gate,p=part.points.map(v=>v.join(','));
 for(let j=0;j<p.length;j++){
  const key=group+'|'+p[j],prior=seams.get(key),f={part:part.name,normal:part.normals[j],uv:part.uv[j],joints:part.joints[j],weights:part.weights[j]};
  if(prior&&prior.part!==part.name){
   assert.deepEqual(f.normal,prior.normal,key+' normal split');
   assert.ok(Math.abs(f.uv[1]-prior.uv[1])<1e-8&&(Math.abs(f.uv[0]-prior.uv[0])<1e-8||Math.abs(Math.abs(f.uv[0]-prior.uv[0])-1)<1e-8),key+' texture split');
   assert.deepEqual(f.joints,prior.joints,key+' joint split');
   assert.deepEqual(f.weights,prior.weights,key+' weight split');
  }
  if(!prior)seams.set(key,f);
 }
 for(let i=0;i<part.indices.length;i+=3){
  const face=part.indices.slice(i,i+3),[a,b,c]=face.map(k=>p[k]);
  assert.equal(new Set([a,b,c]).size,3,part.name+' degenerate face');
  const [x,y,z]=face.map(k=>part.points[k]);gate.volume+=(x[0]*(y[1]*z[2]-y[2]*z[1])+x[1]*(y[2]*z[0]-y[0]*z[2])+x[2]*(y[0]*z[1]-y[1]*z[0]))/6;
  for(let j=0;j<3;j++){
   const a=face[j],b=face[(j+1)%3],key=[p[a],p[b]].sort().join('|');
   edge.set(key,(edge.get(key)??0)+1);oriented.set(key,(oriented.get(key)??0)+(p[a]<p[b]?1:-1));
  }
 }
 gate.triangles+=part.indices.length/3;gate.parts.push(part.name);
}
for(const [name,g] of groups){
 assert.ok([...g.edge.values()].every(n=>n===2),name+' open/nonmanifold edge');
 assert.ok([...g.oriented.values()].every(n=>n===0),name+' inconsistent winding');
 assert.ok(g.volume>0,name+' nonpositive enclosed volume '+g.volume);
 stats.push({role:name,parts:g.parts,triangles:g.triangles,volume:g.volume});
}
// Anatomy prerequisites: closed shell, head-to-torso cross-weighting,
// closed hollow metal loops and the actual attachment pivot are testable.
if(reconstruction.facialAnatomy?.neckConstruction){
 const group=stats.find(g=>g.role==='head+facial-anatomy+neck+trunk');
 assert.ok(group?.parts.includes('head')&&group.parts.includes('neck')&&group.parts.includes('torso'));
 const neck=rig.parts.find(p=>p.name==='neck'),head=rig.nodes.findIndex(n=>n.name==='head'),torso=rig.nodes.findIndex(n=>n.name==='torso');
 assert.ok(neck.weights.some((row,i)=>neck.joints[i][0]===head&&neck.joints[i][1]===torso&&row[0]>.1&&row[1]>.1),'Neck must interpolate actual head and torso joint motion');
}
const complexionEvidence={};
if(reconstruction.facialAnatomy?.complexion){
 const e=reconstruction.facialAnatomy.complexion,head=rig.parts.find(p=>p.name==='head'),material=rig.materials[head.material];
 assert.ok(e.headAccepted>100&&e.featurePixels>0&&material.surfaceType==='complexion');
 const im=new Image();im.src=material.baseMap;await im.decode();
 assert.deepEqual([im.width,im.height],e.atlas);
 const c=createCanvas(im.width,im.height),g=c.getContext('2d');g.drawImage(im,0,0);
 const pixels=g.getImageData(0,0,im.width,im.height).data;
 const at=(x,y)=>Array.from(pixels.slice((y*im.width+x)*4,(y*im.width+x)*4+3));
 const chroma=a=>a.map(v=>v/Math.max(1,a.reduce((s,n)=>s+n,0))),seed=chroma(e.seed);
 let samples=0,maxChromaDelta=0,maxNeckStep=0;
 for(let y=4;y<im.height-4;y+=4)for(const x of [Math.floor(im.width*.12),Math.floor(im.width*.88)]){
  const rgb=at(x,y),distance=Math.hypot(...chroma(rgb).map((v,i)=>v-seed[i]));samples++;maxChromaDelta=Math.max(maxChromaDelta,distance);
  if(y/im.height>=e.neckStart-.02&&y/im.height<=e.neckEnd+.02)maxNeckStep=Math.max(maxNeckStep,Math.hypot(...rgb.map((v,i)=>v-at(x,y-4)[i])));
 }
 assert.ok(maxChromaDelta<.14&&maxNeckStep<14,'Inferred skin has foreign pigment or a hard neck stripe '+JSON.stringify({maxChromaDelta,maxNeckStep}));
 Object.assign(complexionEvidence,{samples,maxChromaDelta,maxNeckStep});
}
// Production optical acceptance: check actual mapped pixel channels, source
// coverage, and semantic material independence after geometry assembly.
const opticEvidence={};
if(reconstruction.facialAnatomy?.opticalSurface?.schema==='wish-ocular-surface/1'){
 const e=reconstruction.facialAnatomy.opticalSurface,iris=rig.parts.find(p=>p.name==='iris_R'),skin=rig.materials[rig.parts.find(p=>p.name==='head').material],eye=rig.materials[iris.material];
 assert.equal(eye.physicalSurface,'ocular/1');assert.equal(skin.physicalSurface,'skin/1');
 const original=skin.normalMap;delete skin.normalMap;assert.throws(()=>validateRig(rig),/requires its embedded optical maps/);skin.normalMap=original;
 assert.notEqual(iris.material,rig.parts.find(p=>p.name==='head').material);
 assert.ok((fullGlobe?['eye_R','iris_R']:['eye_R','eye_L','iris_R','iris_L']).every(r=>rig.parts.find(p=>p.name===r).material===iris.material));
 if(fullGlobe)assert.notEqual(rig.parts.find(p=>p.name==='iris_L').material,iris.material);
 assert.ok(e.eyes.every(x=>x.measuredSamples>20&&x.mappedPixels>100));
 for(const a of e.eyes)if(a.sourceHighlightSamples)assert.ok(a.mappedHighlightPixels>0);
 const decoded=async url=>{const im=new Image();im.src=url;await im.decode();const g=createCanvas(im.width,im.height).getContext('2d');g.drawImage(im,0,0);return {w:im.width,h:im.height,p:g.getImageData(0,0,im.width,im.height).data};};
 const sr=await decoded(skin.surfaceMap),nm=await decoded(skin.normalMap),er=await decoded(eye.surfaceMap),ep=await decoded(eye.baseMap);
 assert.deepEqual([sr.w,sr.h],reconstruction.facialAnatomy.skinMicrostructure.atlas);
 assert.deepEqual([ep.w,ep.h],fullGlobe?e.globeAtlas:e.atlas);
 let lo=255,hi=0,nonflat=0,wet=0,matte=0;
 for(let i=0;i<sr.p.length;i+=4){lo=Math.min(lo,sr.p[i+1]);hi=Math.max(hi,sr.p[i+1]);assert.equal(sr.p[i+2],0);if(Math.abs(nm.p[i]-128)>4||Math.abs(nm.p[i+1]-128)>4)nonflat++;}
 for(let i=0;i<er.p.length;i+=4){if(er.p[i+1]<65)wet++;if(er.p[i+1]>140)matte++;}
 assert.ok(lo<112&&hi>135&&nonflat>1000&&wet>100&&(fullGlobe||matte>1000));
 Object.assign(opticEvidence,{roughnessByteRange:[lo,hi],nonflatNormals:nonflat,wetTexels:wet,matteTexels:matte,source:e.eyes});
}
const earEvidence={};
for(const [role,e] of Object.entries(reconstruction.facialAnatomy?.earConstruction??{})){
 const p=rig.parts.find(p=>p.name===role),head=rig.parts.find(p=>p.name==='head'),i=rig.parts.indexOf(p),j=rig.nodes.findIndex(n=>n.name===role);
 const root=p.surfaceLinks.filter(k=>head.surfaceLinks.includes(k));
 assert.equal(root.length,e.rootLinks,'Ear boundary must share real skull vertices');
 assert.deepEqual(p.points[p.surfaceLinks.indexOf(e.lobeLink)],e.lobe);
 const rest=poseRigForObject({rig,clip:-1},0),turned=poseRigForObject({rig,clip:-1,jointRolls:{[j]:20}},0);
 let maxMotion=0,rootGap=0;
 for(const [k,v] of p.indices.entries()){
  const gap=Math.hypot(...rest[i].positions.slice(k*3,k*3+3).map((x,a)=>x-turned[i].positions[k*3+a]));
  if(root.includes(p.surfaceLinks[v]))rootGap=Math.max(rootGap,gap);else maxMotion=Math.max(maxMotion,gap);
 }
 assert.ok(rootGap<1e-7&&maxMotion>.001,'Ear must move independently without opening skull seam');
 const hoop=rig.nodes.findIndex(n=>n.name==='earring_'+role.slice(-1));
 if(hoop>=0&&reconstruction.accessoryAnatomy?.['earring_'+role.slice(-1)]){
  assert.equal(rig.nodes[hoop].parent,j);
  assert.ok(Math.hypot(...rig.nodes[hoop].translation)<1e-6,'Hoop pivot must coincide with lobe');
 }
 earEvidence[role]={sharedRoots:root.length,rootGap,maxMotion,hoopAttached:hoop>=0};
}
if(fixtureMode==='public-ears')assert.deepEqual(Object.keys(earEvidence).sort(),['ear_L','ear_R']);
const accessoryEvidence={};
for(const [role,construction] of Object.entries(reconstruction.accessoryAnatomy??{})){
 const p=rig.parts.find(p=>p.name===role),g=groups.get(role);
 assert.ok(p&&g&&g.volume>0);
 const vertices=new Set(p.points.map(v=>v.join(','))).size,euler=vertices-g.edge.size+g.triangles;
 assert.equal(euler,role.startsWith('ear_')?2:0,role+' topology');
 if(role.startsWith('earring_')){
  const node=rig.nodes.findIndex(n=>n.name===role),a=rig.skins[0].bind[node].slice(12,15).map(v=>-v);
  const min=Math.min(...p.points.map(v=>Math.hypot(...v.map((x,i)=>x-a[i]))));
  assert.ok(min<.006,'Hoop pivot must lie at its top attachment');
 }
 accessoryEvidence[role]={construction,closedVolume:g.volume,euler,triangles:g.triangles};
}
assert.ok(stats.some(g=>g.parts.length>1),'Expected continuous multi-section anatomy');
assert.ok(multi>0&&morphs>0);
doc.duration=8;
const camera=a=>({azimuth:a,elevation:0,distance:5.2,targetX:0,targetY:.9,targetZ:0});
doc.shots=[0,45,90,180].map((a,i)=>({id:'view-'+i,name:['Front','Three-quarter','Profile','Rear'][i],start:i*2,focal:40,target:'both',camera3d:camera(a)}));
readProject(doc);
const restored=readProject(JSON.parse(JSON.stringify(doc))),o=restored.stage3d.objects[0];
const rest=poseRigForObject(o,0),motion=poseRigForObject({...o,clip:0},1);
// Verify all gaze directions act only on the chosen eye, maintain the
// opening's orientation, cancel opposing commands, and cannot reopen a blink.
const detailEvidence={};
if(reconstruction.facialAnatomy?.gazeConstruction?.controls?.length){
 const neutral=poseRigForObject({...o,clip:-1},0),idx=name=>rig.parts.findIndex(p=>p.name===name);
 const pose=weights=>poseRigForObject({...o,clip:-1,morphWeights:weights},0);
 const gap=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
 const eyelid=side=>rig.parts.map((p,i)=>({p,i})).filter(({p})=>['eye_'+side,'iris_'+side].includes(p.name));
 let minAreaRatio=1,irisMotion={},lashRootGap=0,maxRigidEdgeError=0;
 for(const side of ['R','L']){
  const other=side==='R'?'L':'R',i=idx('iris_'+side);
  if(i<0)continue;
  const prefix='Gaze '+side+' ';
  const combos=[...['left','right','up','down'].map(d=>[d]),...['left','right'].flatMap(x=>['up','down'].map(y=>[x,y]))];
  for(const dirs of combos){
   const posed=pose(Object.fromEntries(dirs.map(d=>[prefix+d,1]))),delta=gap(posed[i].positions,neutral[i].positions);
   assert.ok(delta>.001,side+' gaze did not move iris-bearing vertices');irisMotion[side+' '+dirs.join('+')]=delta;
   assert.equal(gap(posed[idx('iris_'+other)].positions,neutral[idx('iris_'+other)].positions),0,'Gaze affected opposite eye');
   for(const {i} of eyelid(side))for(let k=0;k<neutral[i].positions.length;k+=9){
    if(fullGlobe){
     const edge=(p,a,b)=>Math.hypot(...[0,1,2].map(j=>p[k+a*3+j]-p[k+b*3+j]));
     for(const [a,b] of [[0,1],[1,2],[2,0]])maxRigidEdgeError=Math.max(maxRigidEdgeError,Math.abs(edge(neutral[i].positions,a,b)-edge(posed[i].positions,a,b)));
     continue;
    }
    const area=a=>(a[k+3]-a[k])*(a[k+7]-a[k+1])-(a[k+4]-a[k+1])*(a[k+6]-a[k]);
    const a=area(neutral[i].positions),b=area(posed[i].positions);
    if(Math.abs(a)>1e-8){assert.ok(a*b>0,'Gaze inverted an anterior surface triangle');minAreaRatio=Math.min(minAreaRatio,b/a);}
   }
  }
  const closed=pose({['Blink '+side]:1}),closedGaze=pose({['Blink '+side]:1,[prefix+'right']:1,[prefix+'up']:1});
  for(const {i} of eyelid(side))assert.equal(gap(closed[i].positions,closedGaze[i].positions),0,'Gaze reopened a fully closed lid');
  const cancel=pose({[prefix+'left']:1,[prefix+'right']:1});
  assert.equal(gap(cancel[i].positions,neutral[i].positions),0,'Opposing gaze commands do not cancel');
 }
 if(fullGlobe){
  assert.ok(maxRigidEdgeError<1e-8,'Globe deformed rather than rotated');
  for(const g of rig.nodes.filter(n=>n.gaze)){
   assert.equal(g.parent,rig.nodes.findIndex(n=>n.name==='head'));
   const key='ocular-globe-'+g.gaze.side,mesh=groups.get(key);
   assert.equal(new Set(rig.parts.filter(p=>p.surfaceGroup===key).flatMap(p=>p.points.map(v=>v.join(',')))).size-mesh.edge.size+mesh.triangles,2);
  }
  const broken=structuredClone(rig);broken.nodes.find(n=>n.gaze).gaze.center[0]+=.01;
  assert.throws(()=>validateRig(broken),/ocular globe or lid contact/);
 }
 // The actual lash root (centroid of its first triangular section) must
 // remain at its measured canonical lid vertex under combined expression.
 for(const [side,e] of Object.entries(reconstruction.facialAnatomy.lashConstruction??{})){
  const fi=idx('eyelash_fibers_'+side),fiber=rig.parts[fi],poseVectors=pose({'Jaw open':.6,'Lip round':.5,'Brow R':.4,'Brow L':.7,['Blink '+side]:.85});
  const at=(part,index,posed)=>{const k=part.indices.indexOf(index);assert.ok(k>=0);return posed.positions.slice(k*3,k*3+3);};
  for(const root of e.roots){
   const host=rig.parts.findIndex(p=>p.surfaceLinks?.includes(root.lidLink)),hp=rig.parts[host];
   const k=hp.surfaceLinks.indexOf(root.lidLink);
   const mean=[0,1,2].map(axis=>root.rootVertices.reduce((sum,v)=>sum+at(fiber,v,poseVectors[fi])[axis],0)/3),target=at(hp,k,poseVectors[host]);
   lashRootGap=Math.max(lashRootGap,Math.hypot(...mean.map((v,i)=>v-target[i])));
  }
  assert.ok(e.fibers>=4&&gap(poseVectors[fi].positions,neutral[fi].positions)>.001);
 }
 assert.ok(lashRootGap<3e-6,'Lash strands detached from the skinned upper lid: '+lashRootGap);
 const lips=rig.parts.filter(p=>['upper_lip','lower_lip'].includes(p.name));
 assert.ok(lips.every(p=>rig.materials[p.material].physicalSurface==='lip/1'));
 // Exercise actual rig editor transaction: moving a lid vertex moves the
 // whole dependent fiber; weight and morph edits do not detach the root.
 const draft=structuredClone(rig),fi=draft.parts.findIndex(p=>p.lidAttachments);
 if(fi>=0){
  const fiber=draft.parts[fi],root=fiber.lidAttachments.roots[0],pi=draft.parts.findIndex(p=>p.surfaceGroup===fiber.lidAttachments.surfaceGroup&&p.surfaceLinks.includes(root.lidLink)),host=draft.parts[pi],vi=host.surfaceLinks.indexOf(root.lidLink),before=structuredClone(draft);
  host.points[vi][2]+=.0008;
  setVertexWeight(host,vi,0,.92);
  const m=host.morphs.find(m=>m.name==='Blink '+fiber.name.at(-1));m.deltas[vi][1]+=.0004;
  assert.throws(()=>validateJoinedSurfaces(draft));
  syncJoinedSurface(draft,before,pi);validateJoinedSurfaces(draft);
  assert.ok(Math.abs(fiber.points[root.tipVertex][2]-before.parts[fi].points[root.tipVertex][2]-.0008)<1e-8);
  const missing=structuredClone(draft);missing.parts[fi].lidAttachments.roots[0].lidLink=90001;
  assert.throws(()=>validateJoinedSurfaces(missing),/requires its measured lid/);
 }
 const axisObject={rig,morphWeights:{}};setGazeAxis(axisObject,'R','x',-.8);setGazeAxis(axisObject,'L','y',.5);
 assert.equal(axisObject.morphWeights['Gaze R left'],.8);assert.equal(axisObject.morphWeights['Gaze R right'],0);assert.equal(axisObject.morphWeights['Gaze L up'],.5);
 if(fullGlobe){
  const joints=rig.nodes.flatMap((n,i)=>n.gaze?[i]:[]);
  detailEvidence.gazeParity=[{'Gaze R left':.75,'Gaze L up':.8},{'Gaze R up':.5,'Gaze R right':.9,'Blink R':.4},{'Gaze L left':1,'Gaze L right':1}].map(weights=>({weights,joints,matrices:solveRigPose(rig,-1,0,undefined,undefined,[],undefined,undefined,undefined,resolveFacialGaze(weights)).filter((_,i)=>joints.includes(i))}));
 }
 Object.assign(detailEvidence,{irisMotion,minAreaRatio:fullGlobe?null:minAreaRatio,maxRigidEdgeError,lashRootGap,lashFibers:Object.values(reconstruction.facialAnatomy.lashConstruction??{}).reduce((n,v)=>n+v.fibers,0),blinkGaze:'pass',opposingGaze:'pass',lipProfile:'lip/1',linkedLidEdit:'pass',directGazeControls:'pass'});
}
// Pose the actual rig, then measure the distance along duplicated section
// border vertices instead of merely asserting that some positions moved.
let seamVertices=0,maxPosedGap=0;
for(const time of [.5,1,2.5,3]){
 const posed=poseRigForObject({...o,clip:0},time),seen=new Map();
 for(const [i,p] of rig.parts.entries())if(p.surfaceGroup){
  for(const [k,j] of p.indices.entries()){
   const key=p.surfaceGroup+'|'+p.points[j].join(','),v=posed[i].positions.slice(k*3,k*3+3),prior=seen.get(key);
   if(prior&&prior.part!==p.name){seamVertices++;maxPosedGap=Math.max(maxPosedGap,Math.hypot(...v.map((n,j)=>n-prior.v[j])));}
   else if(!prior)seen.set(key,{part:p.name,v});
  }
 }
}
assert.ok(seamVertices>0&&maxPosedGap<1e-7,'Joined anatomy separated under motion: '+maxPosedGap);
// Exercise the same transactional update used by the production rig inspector.
const editRig=structuredClone(rig);
const [partIndex,border]=(()=>{for(const [i,p] of rig.parts.entries())if(p.surfaceLinks){
 for(const [j,link] of p.surfaceLinks.entries())if(rig.parts.some((q,k)=>k!==i&&q.surfaceGroup===p.surfaceGroup&&q.surfaceLinks.includes(link)))return [i,j];
}throw Error('No editable shared border');})();
const editPart=editRig.parts[partIndex],link=editPart.surfaceLinks[border],before=structuredClone(editRig);
editPart.points[border][2]+=.002;
setVertexWeight(editPart,border,0,.73);
editPart.morphs??=[];
editPart.morphs.push({name:'Border study',deltas:editPart.points.map(()=>[0,0,0])});
editPart.morphs.at(-1).deltas[border]=[0,.003,0];
assert.throws(()=>validateJoinedSurfaces(editRig),/Joined surface/);
syncJoinedSurface(editRig,before,partIndex);validateJoinedSurfaces(editRig);
const moved=poseRigForObject({...o,rig:editRig,clip:0,morphWeights:{'Border study':1}},1);
const linked=[];
for(const [i,p] of editRig.parts.entries())if(p.surfaceGroup===editPart.surfaceGroup){
 for(const [k,j] of p.indices.entries())if(p.surfaceLinks[j]===link)linked.push({position:moved[i].positions.slice(k*3,k*3+3),normal:moved[i].normals.slice(k*3,k*3+3)});
}
assert.ok(linked.length>2&&linked.every(x=>JSON.stringify(x)===JSON.stringify(linked[0])),'Inspector edit/morph opened a seam');
const alteredTopology=structuredClone(editRig);alteredTopology.parts[partIndex].indices.pop();
assert.throws(()=>syncJoinedSurface(alteredTopology,editRig,partIndex),/group remesh/);

// WDD groom gate: actual closed fiber components, editable lock hierarchy,
 // measured pigment, UV/material direction and secondary motion relative
 // to a head-matched rigid control, not simply hair moving with the head.
let hairEvidence=null;
if(reconstruction.hairGroom){
 const groom=reconstruction.hairGroom,byName=new Map(rig.parts.map((p,i)=>[p.name,{p,i}]));
 assert.ok(byName.has('hair_scalp')&&groom.crownLocks>=8&&groom.locks.length>=4);
 assert.ok(groom.fiberCount>=groom.locks.length);
 const moving=new Set(groom.locks.flatMap(l=>[l.bendJoint,l.tipJoint])),rigidRig=structuredClone(rig);
 delete rigidRig.hairDynamics;
 assert.equal(rig.hairDynamics.schema,'ls-live-hair/1');
 const bend=poseRigForObject({...o,clip:0},.9),rigid=poseRigForObject({...o,rig:rigidRig,clip:0},.9);
 let rootMax=0,tipMax=0,animatedLocks=0,components=0;
 for(const lock of groom.locks){
  const {p,i}=byName.get(lock.part),g=groups.get(lock.part),m=rig.materials[p.material];
  assert.ok(m.surfaceType==='hair'&&m.metallic===0&&m.baseMap&&m.normalMap,'Hair must have local strand material maps');
  assert.equal(rig.nodes[lock.bendJoint].parent,lock.rootJoint);assert.equal(rig.nodes[lock.tipJoint].parent,lock.bendJoint);
  assert.equal(rig.clips[0].channels.filter(c=>[lock.bendJoint,lock.tipJoint].includes(c.node)).length,0);
  const euler=new Set(p.points.map(v=>v.join(','))).size-g.edge.size+g.triangles;
  assert.equal(euler,2*(1+lock.fiberCount),lock.part+' closed strand components');components+=1+lock.fiberCount;
  let tip=0;
  for(let k=0;k<p.indices.length;k++){
   const j=p.indices[k],v=p.uv[j][1],gap=Math.hypot(...bend[i].positions.slice(k*3,k*3+3).map((x,a)=>x-rigid[i].positions[k*3+a]));
   if(v<=.20)rootMax=Math.max(rootMax,gap);
   if(v>=.75)tip=Math.max(tip,gap);
  }
  if(tip>.00015)animatedLocks++;
  tipMax=Math.max(tipMax,tip);
 }
 assert.ok(rootMax<1e-7,'Hair root slid under secondary motion');
 assert.ok(animatedLocks>=Math.ceil(groom.locks.length*.7)&&tipMax>.001,'No independently deformed hair');
 // Independent authored head motion: no bend tracks, distinct axis and
 // timing. Replay out of order and compare against a rigid control.
 const head=rig.hairDynamics.driver,torso=rig.nodes.findIndex(n=>n.name==='torso'),custom=structuredClone(rig);
 const q=a=>[Math.sin(a/2),0,0,Math.cos(a/2)];
 custom.clips=[{name:'Independent head nod and torso sway',channels:[{node:head,path:'rotation',mode:'LINEAR',times:[0,.35,.7,1.2,2,4],values:[0,.24,-.14,.18,0,0].map(q)},{node:torso,path:'translation',mode:'LINEAR',times:[0,.7,1.4,4],values:[0,.045,-.025,0].map(x=>(rig.nodes[torso].translation??[0,0,0]).map((v,i)=>v+(i===0?x:0)))}]}];
 const staticCustom=structuredClone(custom);delete staticCustom.hairDynamics;
 const sampleCustom=t=>poseRigForObject({...o,rig:custom,clip:0},t);
 const first=sampleCustom(.55);sampleCustom(1.5);const replay=sampleCustom(.55),control=poseRigForObject({...o,rig:staticCustom,clip:0},.55);
 let newMotion=0;for(const l of groom.locks){const {i}=byName.get(l.part); assert.deepEqual(first[i].positions,replay[i].positions);newMotion=Math.max(newMotion,...first[i].positions.map((v,j)=>Math.abs(v-control[i].positions[j])));}
 assert.ok(newMotion>.001,'Independent clip did not drive live hair');
 // Persist independent clip to exercise native skin/render from same data.
 rig.clips.push(custom.clips[0]);
 const joints=custom.hairDynamics.locks.flatMap(l=>[l.mid,l.tip]);
 const parity=[.15,.55,.9,1.5,2.5,3.9].map(time=>({time,matrices:solveRigPose(custom,0,time).filter((_,i)=>joints.includes(i))}));
 hairEvidence={independentClipDisplacement:newMotion,liveRandomAccess:'pass',parity,parityJoints:joints.slice().sort((a,b)=>a-b),locks:groom.locks.length,crownLocks:groom.crownLocks,closedFiberComponents:components,animatedLocks,rootMaxGap:rootMax,tipMaxDisplacement:tipMax,triangleBudget:triangles};
}
const changed=rest.filter((r,i)=>r.positions.some((v,j)=>Math.abs(v-motion[i].positions[j])>1e-5)).length;
assert.ok(changed>=3,'3D animation must deform multiple meshes');
const expression=poseRigForObject({...o,morphWeights:{'Jaw open':1,'Blink R':1,'Blink L':1}},0);
const altered=rest.filter((r,i)=>r.positions.some((v,j)=>Math.abs(v-expression[i].positions[j])>1e-5)).length;
assert.ok(altered>=5,'facial morphs must deform actual geometry');
mkdirSync(output,{recursive:true});
writeFileSync(output+'/volume.ltkstudio',JSON.stringify(restored));
const performance=structuredClone(restored);performance.duration=4;performance.shots=[{...performance.shots[0],camera3d:camera(18)}];
performance.stage3d.objects[0].clip=0;
performance.stage3d.objects[0].filmExpressions={'Jaw open':[{time:0,value:0},{time:1,value:1},{time:2,value:0},{time:3,value:.8},{time:4,value:0}]};
readProject(performance);
writeFileSync(output+'/articulation.ltkstudio',JSON.stringify(performance));
if(reconstruction.facialAnatomy?.mouthConstruction){
 const facial=rig.parts.filter(p=>p.surfaceGroup?.startsWith('head+facial-anatomy')&&!['neck','torso','hips'].includes(p.name));
 const positions=facial.flatMap(p=>p.points),lo=[0,1,2].map(k=>Math.min(...positions.map(p=>p[k]))),hi=[0,1,2].map(k=>Math.max(...positions.map(p=>p[k]))),o=restored.stage3d.objects[0];
 const center=lo.map((v,i)=>(v+hi[i])/2);
 const close=a=>({azimuth:a,elevation:0,distance:Math.max(1.45,(hi[1]-lo[1])*o.height*4.0),targetX:center[0]*o.width,targetY:(center[1]-rig.fit.bottom)*o.height,targetZ:hi[2]*o.depth*.35});
 const portrait=structuredClone(restored);portrait.duration=6;
 portrait.shots=[0,38,90].map((a,i)=>({...portrait.shots[0],id:'face-'+i,name:['Front','Three-quarter','Profile'][i],start:i*2,focal:55,camera3d:close(a)}));
 readProject(portrait);writeFileSync(output+'/face-views.ltkstudio',JSON.stringify(portrait));
 const expressions=structuredClone(portrait);expressions.duration=4;expressions.shots=[{...expressions.shots[0],id:'expressions',name:'Facial performance',start:0,camera3d:close(0)}];
 const keys=values=>values.map(([time,value])=>({time,value}));
 expressions.stage3d.objects[0].filmExpressions={
  'Jaw open':keys([[0,0],[.45,0],[1,1],[1.6,0],[2.4,0],[3,.65],[3.6,0],[4,0]]),
  'Blink R':keys([[0,0],[1.65,0],[2,1],[2.25,0],[4,0]]),
  'Blink L':keys([[0,0],[1.65,0],[2,1],[2.25,0],[4,0]]),
  'Lip round':keys([[0,0],[2.4,0],[3,.75],[3.6,0],[4,0]]),
  'Brow R':keys([[0,0],[2.25,0],[3,.45],[4,0]]),
  'Brow L':keys([[0,0],[2.25,0],[3,.45],[4,0]])};
 readProject(expressions);writeFileSync(output+'/face-performance.ltkstudio',JSON.stringify(expressions));
 if(reconstruction.facialAnatomy?.gazeConstruction?.controls?.length){
  const gaze=structuredClone(portrait);gaze.duration=6;gaze.shots=[{...portrait.shots[0],id:'gaze',name:'Independent eye and lash performance',start:0,camera3d:close(0)}];
  gaze.stage3d.objects[0].filmExpressions={
   'Gaze R left':keys([[0,0],[1,1],[2,0],[3,1],[4,1],[5,0],[6,0]]),
   'Gaze L right':keys([[0,0],[1,0],[2,1],[3,0],[4,0],[5,0],[6,0]]),
   'Gaze L left':keys([[0,0],[2,0],[3,1],[4,1],[5,0],[6,0]]),
   'Blink R':keys([[0,0],[3.5,0],[4,1],[4.35,0],[6,0]]),
   'Blink L':keys([[0,0],[3.5,0],[4,1],[4.35,0],[6,0]])};
  readProject(gaze);writeFileSync(output+'/gaze-performance.ltkstudio',JSON.stringify(gaze));
 }

 // Confirm the real viewport can pull the oral rim apart and close exposed
 // eye lenses without changing the canonical link identity.
 const faceObject=expressions.stage3d.objects[0],keySet=new Map(rig.parts.map((p,i)=>[p.name,{p,i}]));
 function uniquePose(name,t){
  const {p,i}=keySet.get(name),arr=poseRigForObject(faceObject,t)[i].positions,seen=new Map();
  p.indices.forEach((n,k)=>{if(!seen.has(p.surfaceLinks[n]))seen.set(p.surfaceLinks[n],arr.slice(k*3,k*3+3));});return seen;
 }
 const mouthLinks=new Set(keySet.get('mouth_interior').p.surfaceLinks);
 function gap(t){
  const a=uniquePose('upper_lip',t),b=uniquePose('lower_lip',t);
  const upper=[...a].filter(([id])=>mouthLinks.has(id)&&!b.has(id)),lower=[...b].filter(([id])=>mouthLinks.has(id)&&!a.has(id));
  assert.ok(upper.length>3&&lower.length>3);
  const mean=items=>items.reduce((s,[,p])=>s+p[1],0)/items.length;
  return mean(upper)-mean(lower);
 }
 assert.ok(gap(1)-gap(0)>.002,'Viewport lip rim did not open');
}

if(reconstruction.hairGroom){
 const guide=rig.parts.filter(p=>p.name.startsWith('hair_')).flatMap(p=>p.points);
 const lo=[0,1,2].map(k=>Math.min(...guide.map(p=>p[k]))),hi=[0,1,2].map(k=>Math.max(...guide.map(p=>p[k]))),object=restored.stage3d.objects[0];
 const targetY=((lo[1]+hi[1])/2-rig.fit.bottom)*object.height;
 const distance=Math.max(2.65,(hi[1]-lo[1])*object.height*3.4);
 const angles=[0,45,90,135,180,-135,-90,-45,0];
 const hairViews=structuredClone(restored);hairViews.duration=18;
 hairViews.shots=angles.map((angle,i)=>({...restored.shots[0],id:'groom-'+i,name:i===8?'Crown':`Hair orbit ${angle}°`,start:i*2,focal:45,camera3d:{azimuth:angle,elevation:i===8?65:0,distance,targetX:(lo[0]+hi[0])/2*object.width,targetY,targetZ:0}}));
 readProject(hairViews);writeFileSync(output+'/hair-views.ltkstudio',JSON.stringify(hairViews));
 const hairMotion=structuredClone(performance);hairMotion.stage3d.objects[0].rig.clips.push(rig.clips.at(-1));hairMotion.stage3d.objects[0].clip=hairMotion.stage3d.objects[0].rig.clips.length-1;hairMotion.shots=[{...hairViews.shots[1],id:'groom-motion',name:'Groom inertia',start:0}];
 readProject(hairMotion);writeFileSync(output+'/hair-motion.ltkstudio',JSON.stringify(hairMotion));
}
writeFileSync(output+'/receipt.json',JSON.stringify({reconstruction,triangles,multiInfluenceVertices:multi,morphTargets:morphs,animatedParts:changed,expressionParts:altered,seamVertices,maxPosedGap,linkedEdit:'position/weight/morph/normal pass',accessoryEvidence,complexionEvidence,opticEvidence,detailEvidence,earEvidence,hairEvidence,surfaces:stats},null,2));
console.log('PASS',JSON.stringify({triangles,multi,morphs,changed,altered,seamVertices,maxPosedGap,parts:rig.parts.length}));

