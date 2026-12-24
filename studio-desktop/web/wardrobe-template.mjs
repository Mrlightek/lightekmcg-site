// Reusable geometry, bind contract, and stippled PBR material maps.
// Artwork, pigmentation, and body shape are independent editable inputs.
import {validateTemplatePreset,encodeSRGB,decodeSRGB,linear709ToACEScg} from './photo-template.mjs';
import {validateRig,poseRigForObject,textureURL} from './stage3d-assets.mjs';
export const WARDROBE_SCHEMA='lightek.wardrobe-template/1', FAMILY='stylized_chibi_v1';
export const garmentSlots=['garment_bodice','garment_skirt','sleeve_upper_L','sleeve_lower_L'];
export const shoeSlots=['shoe_L','shoe_R'];
export const bodySlots=['neck','torso','hips',...['L','R'].flatMap(s=>['upper_arm_','forearm_','hand_','thigh_','shin_','foot_'].map(k=>k+s))];
export const bodyShapes={standard:{torso:1,leg:1,width:1,depth:1},curvy:{torso:.98,leg:.95,width:1.22,depth:1.12},compact:{torso:.92,leg:.92,width:1.10,depth:1.06},longline:{torso:1.07,leg:1.12,width:.94,depth:.94}};
const copy=x=>JSON.parse(JSON.stringify(x)),clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const hex=x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x);
const color=v=>[1,3,5].map(i=>decodeSRGB(parseInt(v.slice(i,i+2),16)/255));
const display=v=>'#'+v.map(x=>Math.round(clamp(encodeSRGB(x))*255).toString(16).padStart(2,'0')).join('');
const noise=(x,y,seed)=>{let h=Math.imul(x+1,374761393)^Math.imul(y+1,668265263)^seed;h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;};
const bytes=v=>Math.round(clamp(v)*255);
function insist(ok,message){if(!ok)throw Error(message);}
export function presetPalette(p){
 const preset=validateTemplatePreset(p);
 insist(preset.color_management.swatch_space==='Linear Rec.709','Convert alternate swatches to linear Rec.709 before the LS stage.');
 const swatches={};for(const s of preset.source_intake.swatches){
  insist(typeof s.slot==='string'&&Array.isArray(s.linear_rgb)&&s.linear_rgb.length===3&&s.linear_rgb.every(v=>Number.isFinite(v)&&v>=0&&v<=1),'Invalid swatch.');
  swatches[s.slot]={display:display(s.linear_rgb),rec709:s.linear_rgb.slice(),acescg:linear709ToACEScg(s.linear_rgb)};
 }
 swatches.lip_tone??={display:'#9a4957',rec709:color('#9a4957'),acescg:linear709ToACEScg(color('#9a4957'))};
 for(const key of ['skin_tone','hair_base','dress_primary','dress_accent','metal_gold'])insist(swatches[key],'Missing preset swatch: '+key);
 return swatches;
}
export function newWardrobeRecipe(preset){
 const s=presetPalette(preset);
 return {pattern:'sequin-leaf',primary:s.dress_primary.display,accent:s.dress_accent.display,pigment:s.skin_tone.display,shoe:s.metal_gold.display,seed:20261224,density:1,bodyShape:'curvy',patch:null};
}
export function validateWardrobeRecipe(r){
 insist(r&&['sequin-leaf','woven','satin'].includes(r.pattern)&&['primary','accent','pigment','shoe'].every(k=>hex(r[k]))&&Number.isInteger(r.seed)&&r.seed>=0&&r.seed<=2147483647&&Number.isFinite(r.density)&&r.density>=.65&&r.density<=1.5&&Object.hasOwn(bodyShapes,r.bodyShape),'Invalid wardrobe recipe.');
 insist(r.patch===null||r.patch&&r.patch.reviewed===true&&textureURL(r.patch.art)&&r.patch.art.length<450000,'A custom texture must be a reviewed, bounded local material patch.');
 return r;
}
// A vine mask in periodic UV space. Individual sequin centers sample the
// mask and material color, not raster lighting from the photograph.
function leaf(u,v){
 let x=((u*4+.14*Math.floor(v*4))%1+1)%1-.5,y=((v*4)%1+1)%1-.5;
 const angle=.55;const a=x*Math.cos(angle)-y*Math.sin(angle),b=x*Math.sin(angle)+y*Math.cos(angle);
 let m=Math.abs(a-.055*Math.sin(b*8))<.017&&Math.abs(b)<.47;
 for(let k=0;k<4;k++)for(const sign of [-1,1]){
  const by=-.31+k*.19+(sign===1?.06:0),ax=a-sign*.11,dy=b-by,ang=sign*.92;
  const q=ax*Math.cos(ang)-dy*Math.sin(ang),t=ax*Math.sin(ang)+dy*Math.cos(ang);
  m||=(q/.16)**2+(t/.047)**2<1;
 }
 return m;
}
function mapSet(w){const c=[canvas(w,w),canvas(w,w),canvas(w,w)];return {c,d:c.map(a=>a.getContext('2d').createImageData(w,w)),height:new Float32Array(w*w)};}
function output(m,w){
 const normal=m.d[2].data,h=m.height;
 for(let y=0;y<w;y++)for(let x=0;x<w;x++){const i=y*w+x,k=i*4,dx=(h[y*w+(x+1)%w]-h[y*w+(x+w-1)%w])*1.4,dy=(h[((y+1)%w)*w+x]-h[((y+w-1)%w)*w+x])*1.4,n=Math.hypot(dx,dy,1);normal.set([bytes(.5-dx/n/2),bytes(.5-dy/n/2),bytes(.5+.5/n),255],k);}
 m.c.forEach((c,i)=>c.getContext('2d').putImageData(m.d[i],0,0));
 return {baseMap:m.c[0].toDataURL('image/png'),surfaceMap:m.c[1].toDataURL('image/png'),normalMap:m.c[2].toDataURL('image/png')};
}
async function patchPixels(patch,w){
 if(!patch)return null;const im=new Image();im.src=patch.art;await im.decode();insist(im.naturalWidth<=1024&&im.naturalHeight<=1024,'Reviewed material patch exceeds 1024px.');const c=canvas(w,w),g=c.getContext('2d');g.drawImage(im,0,0,w,w);return g.getImageData(0,0,w,w).data;
}
export async function stippleWardrobe(recipe,w=512){
 const r=validateWardrobeRecipe(recipe);insist([256,512,768].includes(w),'Unsupported material atlas size.');
 const maps=mapSet(w),a=maps.d[0].data,s=maps.d[1].data,H=maps.height,base=color(r.primary),gold=color(r.accent),patch=await patchPixels(r.patch,w);
 const step=Math.max(3,Math.round(w/(128*r.density)));
 for(let y=0;y<w;y++)for(let x=0;x<w;x++){
  const i=y*w+x,k=i*4,cx=Math.floor(x/step),cy=Math.floor(y/step),n=noise(cx,cy,r.seed),nx=(x%step+.5)/step-.5+(n-.5)*.18,ny=(y%step+.5)/step-.5+(noise(cx,cy,r.seed+5)-.5)*.18;
  const radius=.36+.10*n,disc=nx*nx+ny*ny<radius*radius,leafCell=leaf((cx+.5)*step/w,(cy+.5)*step/w),metal=r.pattern==='sequin-leaf'&&leafCell&&disc;
  const yarn=1+(.13*Math.sin(x*Math.PI/2)*Math.sin(y*Math.PI/2)),sequin=r.pattern==='sequin-leaf'&&disc;
  const pigment=patch?[0,1,2].map(c=>decodeSRGB(patch[k+c]/255)):metal?gold:base;
  const f=(metal?.83+.29*n:sequin?.82+.28*n:r.pattern==='woven'?yarn*(.88+.24*n):.94+.12*n);
  const rgb=pigment.map(c=>bytes(encodeSRGB(c*f)));
  a.set([...rgb,255],k);
  s.set([255,bytes(metal?.19+.18*n:sequin?.34+.28*n:r.pattern==='satin'?.36:.73),bytes(metal?.88+.10*n:sequin?.20:.02),255],k);
  H[i]=metal?.17+Math.max(0,1-Math.hypot(nx,ny)/radius)*.19:sequin?.08: r.pattern==='woven'?.018*yarn:0;
 }
 return output(maps,w);
}
// Pigment variation is albedo-only and independent of light and anatomy.
// Keep melanin variation subtle and do not bleach the chosen base tone.
export async function materialScalarMap(surfaceMap,channel){
 insist([1,2].includes(channel),'Choose roughness or metalness.');
 const im=new Image();im.src=surfaceMap;await im.decode();const c=canvas(im.naturalWidth,im.naturalHeight),g=c.getContext('2d');g.drawImage(im,0,0);const d=g.getImageData(0,0,c.width,c.height);
 for(let i=0;i<d.data.length;i+=4){const value=d.data[i+channel];d.data.set([value,value,value,255],i);}
 g.putImageData(d,0,0);return c.toDataURL('image/png');
}
export function stipplePigment(recipe,w=256){
 const r=validateWardrobeRecipe(recipe),m=mapSet(w),a=m.d[0].data,s=m.d[1].data,base=color(r.pigment);
 for(let y=0;y<w;y++)for(let x=0;x<w;x++){
  const i=y*w+x,k=i*4,coarse=noise(x>>3,y>>3,r.seed+13),fine=noise(x,y,r.seed+21),f=.965+.052*coarse+.018*fine;
  a.set([...base.map(v=>bytes(encodeSRGB(v*f))),255],k);s.set([255,bytes(.53+.07*(fine-.5)),0,255],k);m.height[i]=fine*.008;
 }
 return output(m,w);
}
// Exact bind data and rest joint hierarchy form the compatibility contract;
// scales are editable pose overrides, never used to disguise another rig.
export function bindingContract(rig){
 return JSON.stringify({nodes:rig.nodes.map(n=>({name:n.name,parent:n.parent,translation:n.translation,rotation:n.rotation,matrix:n.matrix})),skins:rig.skins});
}
function partCopy(p){const v=copy(p);delete v.material;return v;}
export function extractWardrobe(rig,recipe,name='Evening leaf wardrobe'){
 validateRig(rig);validateWardrobeRecipe(recipe);
 const parts=[...garmentSlots,...shoeSlots].map(slot=>{const matches=rig.parts.filter(p=>p.name===slot);insist(matches.length===1&&matches[0].skin!==undefined&&matches[0].uv,'Missing weighted garment slot: '+slot);return partCopy(matches[0]);});
 return {schema:WARDROBE_SCHEMA,family:FAMILY,name,contract:bindingContract(rig),parts,recipe:copy(recipe)};
}
export function validateWardrobe(asset,rig){
 insist(asset?.schema===WARDROBE_SCHEMA&&asset.family===FAMILY&&typeof asset.name==='string'&&asset.name.trim().length>0&&asset.name.length<=100&&asset.contract===bindingContract(rig),'Wardrobe belongs to a different body attachment family.');
 validateWardrobeRecipe(asset.recipe);const slots=[...garmentSlots,...shoeSlots];
 insist(Array.isArray(asset.parts)&&asset.parts.length===slots.length&&slots.every((s,i)=>asset.parts[i]?.name===s),'Incomplete wardrobe geometry.');
 // Use the canonical validator before installing anything. Stored geometry
 // retains complete UV/weights, not an invented filename or rendered picture.
 const temp={...rig,nodes:rig.nodes.map(({gaze,...n})=>n),materials:[{base:[1,1,1,1],roughness:.5,metallic:0}],parts:asset.parts.map(p=>({...p,material:0}))};validateRig(temp);
 for(const p of asset.parts){insist(p.uv?.every(v=>v.every(x=>x>=0&&x<=1))&&p.skin!==undefined&&p.weights.every(w=>Math.abs(w.reduce((a,b)=>a+b,0)-1)<.002),'Invalid garment binding weights.');}
 return asset;
}
export async function applyWardrobe(object,asset,{pigment=false,shape=false}={}){
 const rig=copy(object.rig);validateWardrobe(asset,rig);const recipe=asset.recipe,cloth=await stippleWardrobe(recipe);
 // Material remap replaces only garment slots, not the face or hair.
 const mat={name:asset.name+' · stippled cloth',base:[1,1,1,1],roughness:.5,metallic:0,...cloth};
 const shoe={name:asset.name+' · footwear',base:[...color(recipe.shoe),1],roughness:.29,metallic:.65};
 const oldSlots=new Set([...garmentSlots,...shoeSlots]),baseParts=rig.parts.filter(p=>!oldSlots.has(p.name));
 // Remove unused material entries so repeated edits never exhaust the cap.
 const used=[...new Set(baseParts.map(p=>p.material))],oldMaterials=rig.materials;rig.materials=used.map(i=>oldMaterials[i]);baseParts.forEach(p=>p.material=used.indexOf(p.material));
 const clothId=rig.materials.push(mat)-1,shoeId=rig.materials.push(shoe)-1;
 rig.parts=[...baseParts,...asset.parts.map(p=>({...copy(p),material:shoeSlots.includes(p.name)?shoeId:clothId}))];
 if(pigment){const skin={name:'Body · stippled pigmentation',base:[1,1,1,1],roughness:.53,metallic:0,physicalSurface:'skin/1',...stipplePigment(recipe)};const idx=rig.materials.push(skin)-1;for(const p of rig.parts)if(bodySlots.includes(p.name))p.material=idx;}
 if(shape){const b=bodyShapes[recipe.bodyShape];for(const [name,scale] of [['hips',[b.width,1,b.depth]],['torso',[1,b.torso,1]],['thigh_L',[1,b.leg,1]],['thigh_R',[1,b.leg,1]]]){const n=rig.nodes.find(n=>n.name===name);insist(n&&!n.matrix,'Incompatible body joint: '+name);n.scale=scale;}}
 validateRig(rig);const updated={...object,rig};const posed=poseRigForObject(updated,0);insist(posed.every(p=>p.positions.every(Number.isFinite)),'Invalid posed wardrobe.');
 // Preserve stage grounding after shape changes.
 if(shape){let min=Infinity;for(const p of posed)for(let i=1;i<p.positions.length;i+=3)min=Math.min(min,p.positions[i]);rig.fit.bottom=(min-rig.fit.center[1])/rig.fit.size;}
 return updated;
}
export async function buildWardrobeBase(preset,read=async name=>{
 const res=await fetch('assets/production/wardrobe-body-v1/'+name);
 if(!res.ok)throw Error('Built-in wardrobe body asset is missing: '+name);
 return res.json();
}){
 presetPalette(preset); // validate the handoff before loading geometry
 const m=await read('manifest.json');
 insist(m?.schema==='lightek.wardrobe-body/1'&&m.family===FAMILY&&Array.isArray(m.geometry)&&m.geometry.length===8&&m.geometry.every((n,i)=>n==='geometry-'+String(i).padStart(2,'0')+'.json'),'Invalid built-in body template manifest.');
 const project=copy(m.project),rig=project.stage3d.objects[0].rig;
 rig.parts=(await Promise.all(m.geometry.map(read))).flat();
 insist(rig.parts.length===bodySlots.length+garmentSlots.length+shoeSlots.length&&[...bodySlots,...garmentSlots,...shoeSlots].every(n=>rig.parts.filter(p=>p.name===n).length===1),'Built-in body or garment geometry is incomplete.');
 validateRig(rig);
 return project;
}
export function wardrobeForm(project){
 const doc=copy(project),o=doc.stage3d.objects[0],r=o.rig;
 const parts=r.parts.filter(p=>bodySlots.includes(p.name)||garmentSlots.includes(p.name)||shoeSlots.includes(p.name));
 insist(bodySlots.every(s=>parts.some(p=>p.name===s)),'Body cage is incomplete.');
 r.parts=parts;delete r.hairDynamics;r.nodes=r.nodes.map(({gaze,...n})=>n);
 // No face or hair is presented as a new likeness acceptance output.
 const used=[...new Set(parts.map(p=>p.material))];r.materials=used.map(i=>r.materials[i]);parts.forEach(p=>p.material=used.indexOf(p.material));
 validateRig(r);o.name='Female wardrobe fitting form';doc.title='Wardrobe template study';
 doc.reconstruction.wardrobe={schema:WARDROBE_SCHEMA,family:FAMILY,coverage:'body-only fitting form',hiddenAnatomy:'inferred native template; not verified against a photograph',physics:'weighted rig motion; no live cloth simulation'};
 for(const shot of doc.shots){shot.camera3d.targetY=o.height*.38;shot.camera3d.distance=3.55;shot.camera3d.elevation=0;shot.focal=48;}
 doc.stage3d.sky='#313a46';doc.stage3d.floor='#252c36';
 return doc;
}
