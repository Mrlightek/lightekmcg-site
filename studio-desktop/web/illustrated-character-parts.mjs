// Illustration-first character construction. Preserve the reviewed source
// pixels, attachment coordinates and expression alternatives; no procedural
// face substitution and no reconstruction of concealed skin.
import {validateChibiRig,chibiArtSources,drawChibi} from './chibi-rig.mjs';
import {decodeLayer} from './chibi-layered.mjs';
export const illustratedCategories=['body','face','hair','clothes','shoes','jewelry','context'];
const clone=v=>JSON.parse(JSON.stringify(v));
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const validName=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,48}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const title=n=>n.split('_').map(w=>w[0].toUpperCase()+w.slice(1)).join(' ');
const contains=(polygon,x,y)=>{let inside=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const [a,b]=polygon[i],[c,d]=polygon[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;}return inside;};
const shapes=(p)=>[['art',p],...['expressionBase','motionSupport'].filter(k=>p[k]).map(k=>[k,p[k]]),...Object.entries(p.variants??{}).map(([k,v])=>['variant:'+k,v])];
function place(p,key,value){if(key==='art')Object.assign(p,value);else if(key.startsWith('variant:'))p.variants[key.slice(8)]=value;else p[key]=value;}
function semantic(name){
 if(/^(eye|brow|nose|mouth|head)(_|$)/.test(name))return 'face';
 if(name.startsWith('hair_'))return 'hair';
 if(name.startsWith('earring_'))return 'jewelry';
 if(name==='torso'||name.endsWith('_context'))return 'context';
 if(/^dress_|^sleeve_/.test(name)||['arm_r','forearm_r'].includes(name))return 'clothes';
 if(name.startsWith('shoe_'))return 'shoes';
 return 'body';
}
const kindLabel={body:'Visible skin / anatomy',face:'Face and expression plates',hair:'Hair with source overlap',clothes:'Visible wardrobe',shoes:'Visible shoe / strap',jewelry:'Visible accessory',context:'Source seam / overlap'};
// Reviewed masks specific to the 1024x1536 evening-glamour benchmark.
// Assign every source pixel to exactly one owner. Hard ownership avoids
// double alpha; preserving exact rest pixels takes precedence over a false
// claim of completed occluded anatomy.
export const benchmarkFootwearMasks={
 l:[
 [[320,1345],[389,1345],[391,1367],[384,1372],[322,1374]],
 [[386,1365],[404,1383],[405,1406],[397,1430],[390,1451],[389,1501],[379,1503],[379,1433],[390,1415],[394,1401],[393,1385]],
 [[300,1484],[306,1476],[320,1471],[342,1469],[360,1471],[373,1477],[380,1486],[383,1501],[375,1503],[373,1490],[368,1483],[358,1479],[342,1478],[326,1478],[314,1481],[306,1487],[302,1495]],
 [[298,1499],[310,1504],[339,1507],[366,1505],[382,1499],[384,1512],[298,1522]]
 ],
 r:[
 [[551,1342],[632,1344],[632,1374],[611,1373],[552,1366]],
 [[550,1362],[563,1366],[555,1384],[552,1400],[556,1414],[568,1432],[570,1499],[557,1500],[552,1443],[542,1424],[537,1406],[538,1388]],
 [[571,1485],[581,1476],[597,1470],[615,1469],[631,1472],[642,1480],[646,1497],[639,1498],[636,1487],[627,1481],[615,1479],[599,1479],[587,1483],[579,1490],[575,1498]],
 [[570,1499],[580,1505],[607,1507],[637,1504],[650,1499],[653,1518],[572,1520]]
 ]
};
async function splitShape(src,polygons){
 const art=await decodeLayer(src.art),c=canvas(art.naturalWidth,art.naturalHeight),g=c.getContext('2d');g.drawImage(art,0,0);
 const d=g.getImageData(0,0,c.width,c.height),a=g.createImageData(c.width,c.height),b=g.createImageData(c.width,c.height);
 let selected=0,remaining=0;
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
  const i=(y*c.width+x)*4;if(!d.data[i+3])continue;
  const gx=src.x+(x+.5)*src.w/c.width,gy=src.y+(y+.5)*src.h/c.height;
  const hit=polygons.some(p=>contains(p,gx,gy));(hit?b:a).data.set(d.data.subarray(i,i+4),i);if(hit)selected++;else remaining++;
 }
 const encode=image=>{g.putImageData(image,0,0);return {art:c.toDataURL('image/png'),x:src.x,y:src.y,w:src.w,h:src.h};};
 return [remaining?encode(a):null,selected?encode(b):null];
}
const benchmarkGarmentMasks={
 dress_bodice:[[[452,543],[487,530],[523,516],[567,489],[608,452],[662,446],[735,459],[741,756],[428,758],[432,725],[422,696],[420,661],[410,639],[404,614],[408,591],[426,564]]],
 dress_skirt:[[[438,692],[705,691],[727,1122],[300,1122],[304,771],[328,747],[352,756],[372,788],[395,794],[405,777],[409,750],[429,728]]]
};
async function splitVisible(p,mask,name){
 const [a,b]=await splitShape(p,mask);if(!a||!b)return [clone(p)];
 const body={...clone(p),...a},shoe={name,bone:p.bone,z:p.z,depth:p.depth,...b};
 for(const k of ['expressionBase','motionSupport'])if(p[k]){
  const [one,two]=await splitShape(p[k],mask);
  if(one)body[k]=one;else delete body[k];
  if(two)shoe[k]=two;
 }
 // Shoes attach to the same original ankle or shin joint; no invented bones.
 return [body,shoe];
}
export function validateIllustratedPack(pack){
 if(pack?.schema!=='lightek.illustrated-baseline/1'||!validName(pack.family)||typeof pack.name!=='string'||!pack.name.trim()||pack.name.length>100||!['full-body','portrait'].includes(pack.coverage)||!Array.isArray(pack.parts)||!pack.parts.length||pack.parts.length>48||!pack.rig||'parts' in pack.rig)throw Error('Invalid illustration baseline.');
 const slots=new Set();
 for(const a of pack.parts){
  if(a?.schema!=='lightek.illustrated-part/1'||a.family!==pack.family||!illustratedCategories.includes(a.category)||!validName(a.slot)||slots.has(a.slot)||a.part?.name!==a.slot||typeof a.name!=='string'||a.name.length>100||!Array.isArray(a.keywords)||a.keywords.length>20||a.keywords.some(v=>typeof v!=='string'||v.length>60)||typeof a.coverage!=='string'||a.coverage.length>180)throw Error('Invalid reusable illustration part.');
  slots.add(a.slot);
 }
 validateChibiRig({...pack.rig,parts:pack.parts.map(a=>a.part)});
 return pack;
}
export async function illustratedPackFromActor(document,{family,name,benchmark=false}){
 const actor=document?.format==='lightek.actor'?document.character:document;
 const r=validateChibiRig(actor?.chibiRig);if(!validName(family)||typeof name!=='string')throw Error('Choose an illustration baseline name and ID.');
 if(benchmark&&(r.canvas.w!==1024||r.canvas.h!==1536||r.meta?.templateIllustration?.template!=='user-benchmark-calibration'))throw Error('Only the reviewed benchmark rig can use these footwear masks.');
 const parts=[];
 for(const p of r.parts){
  let list=benchmark&&/^(foot|shin)_[lr]$/.test(p.name)?await splitVisible(p,benchmarkFootwearMasks[p.name.slice(-1)],'shoe_'+(p.name.startsWith('shin')?'ankle_':'')+p.name.slice(-1)):[clone(p)];
  if(benchmark&&benchmarkGarmentMasks[p.name]){
   list=await splitVisible(p,benchmarkGarmentMasks[p.name],p.name+'_fabric');
   if(list.length===2){list[0].name=p.name+'_context';list[1].name=p.name;}
  }
  for(const part of list){
   const category=benchmark?semantic(part.name):(/^arm_|^forearm_/.test(part.name)?'context':semantic(part.name));
   const coverage=category==='shoes'?'Reviewed visible footwear only; hidden foot is not reconstructed.':category==='face'?'Exact source feature plate; compatible face footprint only.':category==='clothes'?'Visible wardrobe, may retain original neckline or hair overlap.':category==='context'?'Source-specific seam coverage; cannot be removed safely.':'Visible source pixels; concealed surfaces are not reconstructed.';
   parts.push({schema:'lightek.illustrated-part/1',family,slot:part.name,name:title(part.name),category,keywords:[family,category,kindLabel[category],part.name.replaceAll('_',' ')],coverage,part});
  }
 }
 const rig={format:r.format,version:r.version,mode:r.mode,canvas:clone(r.canvas),bones:clone(r.bones),animations:clone(r.animations),clips:clone(r.clips),...(r.ik?{ik:clone(r.ik)}:{}),...(r.manual?{manual:clone(r.manual)}:{}),
  meta:{layerWorkflow:'illustration-derived-reusable-components',concealedSurfaces:'Not reconstructed. Exact visible source plates and reviewed expression/support artwork.',sideConvention:r.meta?.sideConvention??'viewer',neutralVisiblePlates:true,illustratedBaseline:{family,coverage:benchmark?'full-body':r.bones.some(b=>b.name==='foot_l')?'full-body':'portrait'}}};
 return validateIllustratedPack({schema:'lightek.illustrated-baseline/1',family,name:name.trim(),coverage:rig.meta.illustratedBaseline.coverage,rig,parts});
}
export function selectIllustratedParts(pack,replacements={}){
 validateIllustratedPack(pack);
 const parts=pack.parts.map(a=>{
  const v=replacements[a.slot];if(!v)return a;
  if(v.schema!==a.schema||v.family!==a.family||v.slot!==a.slot||v.category!==a.category||v.part.name!==a.part.name||v.part.bone!==a.part.bone||v.part.z!==a.part.z)throw Error('Part is incompatible with this source attachment.');
  const entries=shapes(a.part),next=new Map(shapes(v.part));
  if(entries.length!==next.size)throw Error('Part must retain expression and support coverage.');
  for(const [key,src] of entries){const t=next.get(key);if(!t||t.w<src.w*.95-.001||t.w>src.w*1.05+.001||t.h<src.h*.95-.001||t.h>src.h*1.05+.001||Math.abs(t.x+t.w/2-src.x-src.w/2)>20+src.w*.025+.001||Math.abs(t.y+t.h/2-src.y-src.h/2)>20+src.h*.025+.001)throw Error('Part exceeds the source attachment footprint.');}
  return clone(v);
 });
 return validateIllustratedPack({...pack,parts});
}
export async function renderIllustratedPack(pack,replacements={}){
 const selected=selectIllustratedParts(pack,replacements),rig=validateChibiRig({...clone(selected.rig),parts:selected.parts.map(a=>clone(a.part))});
 const images=new Map();for(const art of new Set(chibiArtSources(rig)))images.set(art,await decodeLayer(art));
 const c=canvas(rig.canvas.w,rig.canvas.h);drawChibi(c.getContext('2d'),rig,images,c.width,c.height,0,{rest:true});
 return {art:c.toDataURL('image/png'),rig,images,pack:selected};
}
// Colorway edit on existing approved illustration pixels, not a redraw.
// Recolor only gold highlights on expressly selected wardrobe/shoe components.
export async function silverColorway(asset){
 if(!['clothes','shoes','jewelry'].includes(asset.category))throw Error('Choose a visible wardrobe, shoe or jewelry component.');
 const edited=clone(asset),part=edited.part;
 for(const [key,src] of shapes(part)){
  const im=await decodeLayer(src.art),c=canvas(im.naturalWidth,im.naturalHeight),g=c.getContext('2d');g.drawImage(im,0,0);const d=g.getImageData(0,0,c.width,c.height);
  for(let i=0;i<d.data.length;i+=4){const [r,green,blue]=[d.data[i],d.data[i+1],d.data[i+2]];
   if(!d.data[i+3]||r<85||r-green<0||green-blue<12||r-blue<25)continue;
   // Only warm metallic highlights. Preserve source luminance and opacity.
   const y=Math.round(.213*r+.715*green+.072*blue);d.data[i]=y;d.data[i+1]=y;d.data[i+2]=Math.min(255,y+4);
  }
  g.putImageData(d,0,0);place(part,key,{art:c.toDataURL('image/png'),x:src.x,y:src.y,w:src.w,h:src.h});
 }
 edited.name=asset.name+' · silver detail';edited.keywords=[...asset.keywords,'silver detail'].slice(0,20);return edited;
}
// Explicit, bounded placement edit. Preserve the source image bytes; the
// parent pivot remains the anatomical attachment. Review seam alignment.
export function adjustIllustratedPart(asset,{dx=0,dy=0,scale=1}){
 if(![dx,dy,scale].every(Number.isFinite)||Math.abs(dx)>20||Math.abs(dy)>20||scale<.95||scale>1.05)throw Error('Placement outside reviewed adjustment range.');
 const edited=clone(asset),part=edited.part,cx=part.x+part.w/2,cy=part.y+part.h/2;
 for(const [key,src] of shapes(part))place(part,key,{art:src.art,x:cx+(src.x-cx)*scale+dx,y:cy+(src.y-cy)*scale+dy,w:src.w*scale,h:src.h*scale});
 edited.name=asset.name+' · adjusted';return edited;
}
