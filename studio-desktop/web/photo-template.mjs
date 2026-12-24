// Deterministic photo-to-template illustration. A single cohesive template
// is retargeted BEFORE the existing trace/rig engine runs. No source photo
// pixels are copied onto the illustration; only reviewed material swatches.
import {traceIllustration,decodeLayer} from './chibi-layered.mjs';
import {addIllustratedExpressions} from './photo-chibi.mjs';
export const templateSlots=['skin_tone','hair_base','dress_primary','dress_accent','metal_gold','lip_tone'];
export const templateSliderBounds={head_scale:[.5,2.5],eye_scale:[.5,2],jaw_width:[0,1],torso_length:[.5,1.5],leg_length:[.4,1.5],hair_volume:[0,2],heel_height_cm:[0,20]};
export const defaultSliders={head_scale:1.65,eye_scale:1.35,jaw_width:.5,torso_length:.85,leg_length:.72,hair_volume:1.25,heel_height_cm:10};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const inside=(p,x,y)=>{let hit=false;for(let i=0,j=p.length-1;i<p.length;j=i++){if((p[i][1]>y)!==(p[j][1]>y)&&x<(p[j][0]-p[i][0])*(y-p[i][1])/(p[j][1]-p[i][1])+p[i][0])hit=!hit;}return hit;};
const box=p=>[Math.min(...p.map(x=>x[0])),Math.min(...p.map(x=>x[1])),Math.max(...p.map(x=>x[0])),Math.max(...p.map(x=>x[1]))];
const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
export const decodeSRGB=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
export const encodeSRGB=x=>x<=.0031308?12.92*x:1.055*Math.max(0,x)**(1/2.4)-.055;
// Linear sRGB (D65) → ACES AP1 (D60), chromatically adapted. Explicit
// mathematical fallback only, not an assertion that OpenColorIO ran.
const AP1=[[.6130974,.3395231,.0473795],[.0701937,.9163539,.0134524],[.0206156,.1095698,.8698146]];
const mul=(m,v)=>m.map(row=>row.reduce((a,x,i)=>a+x*v[i],0));
export const linear709ToACEScg=v=>mul(AP1,v);
const L=v=>v[0]*.2126+v[1]*.7152+v[2]*.0722;
const rgbHex=v=>'#'+v.map(x=>Math.round(clamp(x)*255).toString(16).padStart(2,'0')).join('');
const pair=(v,w=1,h=1)=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&v[0]>=0&&v[0]<=w&&v[1]>=0&&v[1]<=h;
function polygon(p,w=1,h=1){if(!Array.isArray(p)||p.length<3||p.length>160||!p.every(v=>pair(v,w,h)))throw Error('Review the outline coordinates.');return p;}
function edgeDistance(p,x,y){let d=Infinity;for(let i=0,j=p.length-1;i<p.length;j=i++){const [a,b]=p[i],[c,e]=p[j],dx=c-a,dy=e-b,t=clamp(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1));d=Math.min(d,Math.hypot(x-a-t*dx,y-b-t*dy));}return d;}
function path(g,p){g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();}
export function validateTemplatePreset(p){
 if(p?.schema_version!=='1.0.0'||typeof p.preset_id!=='string'||!p.preset_id||p.template_rig_id!=='stylized_chibi_v1'||p.color_management?.working_space!=='ACEScg'||!['Linear Rec.709','ACEScg'].includes(p.color_management.swatch_space)||!Array.isArray(p.materialx_bindings?.bindings)||!p.ozz_animation)throw Error('Open a compatible ACEScg photo-to-template preset.');
 const sliders={...defaultSliders,...p.proportion_sliders};for(const [k,v] of Object.entries(sliders)){const b=templateSliderBounds[k];if(!b||!Number.isFinite(v)||v<b[0]||v>b[1])throw Error('Invalid proportion slider: '+k);}
 // Imported paths are descriptive, never read automatically.
 return {...p,proportion_sliders:sliders};
}
export function prepareTemplatePhoto(frame,guide){
 const {width:w,height:h,data}=frame??{};if(!Number.isInteger(w)||!Number.isInteger(h)||w<64||h<64||w>1700||h>1700||data?.length!==w*h*4)throw Error('Choose a 64–1700 px local portrait.');
 const mask=polygon(guide?.silhouette).map(([x,y])=>[x*w,y*h]);
 const [x0,y0,x1,y1]=box(mask).map(Math.round);if(x1-x0<8||y1-y0<8)throw Error('Subject outline is too small.');const cropped=canvas(x1-x0,y1-y0),g=cropped.getContext('2d'),src=canvas(w,h),sg=src.getContext('2d');
 sg.putImageData(frame,0,0);g.save();path(g,mask.map(([x,y])=>[x-x0,y-y0]));g.clip();g.drawImage(src,-x0,-y0);g.restore();
 const chips={};for(const slot of templateSlots){
  const points=guide.samples?.[slot];if(!Array.isArray(points)||!points.length||points.length>20||!points.every(v=>pair(v)))throw Error('Sample '+slot.replaceAll('_',' ')+' on the visible subject.');
  const values=[],rad=Math.max(2,Math.round(Math.min(w,h)*.004));
  for(const [u,v] of points){const cx=Math.round(u*(w-1)),cy=Math.round(v*(h-1));for(let y=Math.max(0,cy-rad);y<=Math.min(h-1,cy+rad);y++)for(let x=Math.max(0,cx-rad);x<=Math.min(w-1,cx+rad);x++)if(inside(mask,x,y)){const i=(y*w+x)*4;if(data[i+3]>240){values.push([0,1,2].map(k=>decodeSRGB(data[i+k]/255)));}}}
  if(values.length<9)throw Error('Sample '+slot+' inside the subject outline.');
  const rec709=[0,1,2].map(i=>median(values.map(v=>v[i]))),aces=linear709ToACEScg(rec709);
  chips[slot]={rec709,acescg:aces,display:rgbHex(rec709.map(encodeSRGB)),sampleCount:values.length};
 }
 src.width=1;return {normalized:cropped.toDataURL('image/png'),crop:[x0,y0,x1-x0,y1-y0],swatches:chips,colorProvider:'Canvas sRGB + explicit IEC transfer and D65-to-D60 AP1 matrix; OCIO not executed'};
}
export function resolveTemplatePreset(preset,intake){
 const p=validateTemplatePreset(preset),swatches=templateSlots.map(slot=>({slot,linear_rgb:intake.swatches[slot].acescg,texture_patch_path:null}));
 const named=new Map(swatches.map(s=>[s.slot,s.linear_rgb]));
 const bindings=p.materialx_bindings.bindings.map(b=>({geom_set:b.target_geom_set,shader:b.shader_node,inputs:Object.fromEntries(Object.entries(b.inputs).map(([k,v])=>{if(v&&typeof v==='object'&&'swatch_slot' in v){const c=named.get(v.swatch_slot),scale=v.scale??1;if(!c||!Number.isFinite(scale)||scale<0||scale>10)throw Error('Unresolved swatch: '+v.swatch_slot);return [k,c.map(x=>x*scale)];}return [k,v];}))}));
 // The imported document and skeleton paths are intentionally not treated
 // as installed providers. Slider overrides are consistent by construction.
 const s=p.proportion_sliders;return {preset:{...p,color_management:{...p.color_management,swatch_space:'ACEScg',ocio_config:intake.ocioConfig??p.color_management.ocio_config},source_intake:{method:intake.colorProvider?.startsWith('OpenImageIO')?'oiio_swatch_sampler':'manual',swatches}},materialx:{working_space:'ACEScg',document:p.materialx_bindings.document_path,look:p.materialx_bindings.look_name,bindings,status:'resolved payload; external MaterialX document not verified'},ozz:{skeleton:p.ozz_animation.skeleton_path,rest_clip:p.ozz_animation.rest_pose_clip,clips:p.ozz_animation.default_clips,morph_weights:p.ozz_animation.blend_weights,bone_scales:{...p.ozz_animation.bone_scale_overrides,head_jnt:[s.head_scale,s.head_scale,s.head_scale],thigh_l_jnt:[1,s.leg_length,1],thigh_r_jnt:[1,s.leg_length,1]},bullet:p.ozz_animation.bullet_physics,status:'resolved configuration only; clips and skeleton not verified'}};
}
export function templateCoverage(p){
 const parts=new Set(p?.trace?.parts?.map(v=>v.name)??[]);
 return p?.coverage==='portrait'||!['leg_l','leg_r','shin_l','shin_r'].every(n=>parts.has(n))?'portrait':'full-body';
}
export function validateTemplateProfile(p){
 const [w,h]=p?.design??[];if(p?.schema!=='lightek.photo-template/1'||typeof p.id!=='string'||!p.id||p.id.length>100||!Number.isInteger(w)||!Number.isInteger(h)||w<64||h<64||w>1700||h>1700||!Array.isArray(p.materials)||p.materials.length>64||!Array.isArray(p.trace?.parts)||p.trace.parts.length<1||p.trace.parts.length>31)throw Error('Choose an authored template profile.');
 polygon(p.silhouette,w,h);if(!Array.isArray(p.holes??[])||(p.holes??[]).length>24)throw Error('Invalid holes.');for(const hole of p.holes??[])polygon(hole,w,h);
 if(p.background){const b=p.background;if(!['redMin','redOverGreen','blueOverGreen','greenMax'].every(k=>Number.isFinite(b[k])&&b[k]>=0)||!Array.isArray(b.seeds)||b.seeds.length>40||!b.seeds.every(v=>pair(v,w,h)))throw Error('Invalid authored backdrop matte.');}
 for(const a of p.materials){polygon(a.polygon,w,h);if(!templateSlots.includes(a.slot)||!pair(a.reference,w,h)||!Number.isFinite(a.strength)||a.strength<0||a.strength>1||![undefined,'bright'].includes(a.select))throw Error('Invalid template material slot.');}
 for(const [v,[lo,hi]] of Object.entries(templateSliderBounds))if(!Number.isFinite(p.baseline?.[v])||p.baseline[v]<lo||p.baseline[v]>hi)throw Error('Template baseline is incomplete or out of range.');
 if(![undefined,'portrait','full-body'].includes(p.coverage)||p.coverage==='full-body'&&templateCoverage(p)!=='full-body')throw Error('Template coverage is incompatible with its joints.');
 const r=p.trace,validName=n=>typeof n==='string'&&/^[A-Za-z0-9_-]{1,48}$/.test(n)&&!['constructor','prototype','__proto__'].includes(n);
 const parts=[...r.parts,{name:r.root,parent:null,pivot:r.root_pivot,z:r.root_z}],names=new Map(parts.map(x=>[x.name,x]));
 if(names.size!==parts.length||!Number.isInteger(r.alpha_floor)||r.alpha_floor<0||r.alpha_floor>32||!Number.isFinite(r.joint_overlap)||r.joint_overlap<0||r.joint_overlap>128||!Number.isInteger(r.seam_overlap??5)||(r.seam_overlap??5)<0||(r.seam_overlap??5)>48||![undefined,true,false].includes(r.support_adjacent))throw Error('Invalid trace settings.');
 for(const part of parts){if(!validName(part.name)||!pair(part.pivot,w,h)||!Number.isFinite(part.z)||Math.abs(part.z)>100||(part.name!==r.root&&!names.has(part.parent)))throw Error('Invalid trace joint: '+part.name);if(part.name!==r.root){polygon(part.polygon,w,h);if(part.polygon.length>128)throw Error('Trace polygon exceeds 128 points.');}
  let n=part;const seen=new Set();while(n){if(seen.has(n.name))throw Error('Cyclic trace hierarchy.');seen.add(n.name);n=names.get(n.parent);}
 }
 for(const k of ['head','eye_l','eye_r','mouth'])if(!names.has(k))throw Error('Illustrated expressions require '+k+'.');
 return p;
}
export const faceMorphBounds={mouth_size:[.75,1.25],nose_size:[.75,1.25]};
export function validateFaceMorphs(morphs={}){
 const values={mouth_size:1,nose_size:1,...morphs};for(const [k,v] of Object.entries(values)){const b=faceMorphBounds[k];if(!b||!Number.isFinite(v)||v<b[0]||v>b[1])throw Error('Invalid face morph: '+k);}return values;
}
// Compact-support, invertible elliptical warp. Both the actual artwork and
// the trace landmarks use this mapping. Outside the feature there is no jump.
function featureWarp(cx,cy,rx,ry,gain){
 const map=(x,y,inverse)=>{const u=(x-cx)/rx,v=(y-cy)/ry;if(Math.abs(u)>=1||Math.abs(v)>=1)return [x,y];const r=Math.hypot(u,v);if(r>=1||r<1e-8)return [x,y];
  let t=r;if(inverse){for(let i=0;i<6;i++){const m=1-t;t=clamp(t-(t*(1+gain*m*m)-r)/(1+gain*m*(1-3*t)));}}else t=r*(1+gain*(1-r)**2);
  const k=t/r;return [cx+(x-cx)*k,cy+(y-cy)*k];};
 return {move:([x,y])=>map(x,y,false),source:([x,y])=>map(x,y,true)};
}
export function templateDeformation(profile,sliders,faceMorphs={}){
 const [w,h]=profile.design,b=profile.baseline,c=w/2,m=validateFaceMorphs(faceMorphs);const ratio=k=>sliders[k]/Math.max(.1,b[k]);
 const isPortrait=templateCoverage(profile)==='portrait';
 const anchors=[0,.34*h,.55*h,h],factors=[clamp(ratio('head_scale'),.86,1.16),isPortrait?1:clamp(ratio('torso_length'),.84,1.16),isPortrait?1:clamp(ratio('leg_length'),.82,1.17)];
 const values=[0];for(let i=0;i<3;i++)values.push(values[i]+(anchors[i+1]-anchors[i])*factors[i]);const fit=h/values[3];for(let i=0;i<4;i++)values[i]*=fit;
 const interp=(n,a,v)=>{let i=0;while(i<2&&n>a[i+1])i++;return lerp(v[i],v[i+1],(n-a[i])/(a[i+1]-a[i]));};
 const xscale=y=>{const head=clamp(ratio('head_scale')*(1+(sliders.hair_volume-b.hair_volume)*.09),.86,1.14);return lerp(head,1,clamp((y/h-.28)/.15));};
 const warps=[],parts=profile.trace.parts, applied=['head_scale','hair_volume'],unsupported=['heel_height_cm'];
 if(isPortrait)unsupported.push('torso_length','leg_length');else applied.push('torso_length','leg_length');
 const feature=(name,gain,factor=2.1)=>{const p=parts.find(v=>v.name===name);if(!p)return false;
  const [x,y,X,Y]=box(p.polygon);if(Math.abs(gain)>1e-7)warps.push(featureWarp((x+X)/2,(y+Y)/2,Math.max(3,(X-x)*factor/2),Math.max(3,(Y-y)*factor/2),clamp(gain,-.48,.48)));return true;};
 feature('eye_l',(ratio('eye_scale')-1)*1.35);feature('eye_r',(ratio('eye_scale')-1)*1.35);applied.push('eye_scale');
 const head=parts.find(p=>p.name==='head'),[hx,hy,HX,HY]=box(head.polygon);const jawGain=1.2*(sliders.jaw_width-b.jaw_width);
 if(Math.abs(jawGain)>1e-7)warps.push(featureWarp((hx+HX)/2,lerp(hy,HY,.78),(HX-hx)*.7,(HY-hy)*.43,clamp(jawGain,-.48,.48)));applied.push('jaw_width');
 if(feature('mouth',(m.mouth_size-1)*1.6))applied.push('mouth_size');
 if(feature('nose',(m.nose_size-1)*1.6))applied.push('nose_size');else unsupported.push('nose_size');
 return {move:p=>{for(const f of warps)p=f.move(p);const [x,y]=p;return [c+(x-c)*xscale(y),interp(y,anchors,values)];},
 source:([x,y])=>{const yy=interp(y,values,anchors);let p=[c+(x-c)/xscale(yy),yy];for(let i=warps.length-1;i>=0;i--)p=warps[i].source(p);return p;},applied,unsupported};
}
// Palette retargeting and geometry are two independent opt-in operations.
export function validateTemplateAdaptation(value={}){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['geometry','palette'].includes(k))||Object.values(value).some(v=>typeof v!=='boolean'))throw Error('Invalid template adaptation options.');
 return {geometry:false,palette:false,...value};
}
export async function renderTemplateIllustration(templateArt,profile,preset,intake,faceMorphs={},adaptation={}){
 validateTemplateProfile(profile);adaptation=validateTemplateAdaptation(adaptation);
 const p=validateTemplatePreset(preset);
 const effective=adaptation.geometry?p:{...p,proportion_sliders:{...profile.baseline}};
 faceMorphs=adaptation.geometry?validateFaceMorphs(faceMorphs):validateFaceMorphs();
 if(adaptation.palette&&!intake)throw Error('Sample a source photograph before adapting the palette.');
 const resolved=adaptation.palette?resolveTemplatePreset(effective,intake):{preset:effective,materialx:null,ozz:null};
 const s=resolved.preset.proportion_sliders,[dw,dh]=profile.design,im=await decodeLayer(templateArt),w=im.naturalWidth,h=im.naturalHeight;
 if(Math.abs(w/h-dw/dh)>.025)throw Error('Template art and profile aspect ratios do not match.');
 const src=canvas(w,h),g=src.getContext('2d');g.drawImage(im,0,0);const original=g.getImageData(0,0,w,h),image=g.createImageData(w,h),maps=adaptation.palette?profile.materials.map(m=>({...m,bounds:box(m.polygon),color:intake.swatches[m.slot].rec709})):[];
 const matrix=adaptation.geometry?templateDeformation(profile,s,faceMorphs):{move:v=>v,source:v=>v,applied:[],unsupported:['heel_height_cm',...(templateCoverage(profile)==='portrait'?['torso_length','leg_length']:[])]};
 const counts={},convert=p=>{const [x,y]=matrix.move(p);return [clamp(Math.round(x*w/dw),0,w-1),clamp(Math.round(y*h/dh),0,h-1)];};
 const morphPolygon=p=>!adaptation.geometry?p.map(convert):p.flatMap((v,i)=>{const next=p[(i+1)%p.length],steps=Math.min(Math.floor(128/p.length),Math.max(1,Math.ceil(Math.hypot(next[0]-v[0],next[1]-v[1])/(dw*.025))));return Array.from({length:steps},(_,j)=>convert([lerp(v[0],next[0],j/steps),lerp(v[1],next[1],j/steps)]));});
 const trace={...profile.trace,preserve_visible:true,root_pivot:convert(profile.trace.root_pivot),joint_overlap:Math.min(128,Math.round(profile.trace.joint_overlap*w/dw)),seam_overlap:Math.min(48,Math.round((profile.trace.seam_overlap??5)*w/dw)),parts:profile.trace.parts.map(p=>({...p,pivot:convert(p.pivot),polygon:morphPolygon(p.polygon)}))};
 const receipt={schema:'photo-template-illustration/1',template:profile.id,materialPixels:counts,originalPhotoPixelsCopied:0,templateArtUsed:true,faceMorphs,adaptation,appliedMorphs:matrix.applied,unsupportedMorphs:matrix.unsupported,provider:'local deterministic Canvas template renderer',colorProvider:adaptation.palette?intake.colorProvider:'authored colors preserved',artistic:'requires human review'};
 // For a completed transparent illustration there is no rendering work to
 // do: keep its original PNG exactly, including antialiased hair and makeup.
 let transparent=0;for(let i=3;i<original.data.length;i+=4)if(original.data[i]===0)transparent++;
 const authoredAlpha=!profile.background&&transparent>0;
 if(!adaptation.geometry&&!adaptation.palette&&authoredAlpha)return {art:templateArt,trace,resolved,receipt:{...receipt,sourceArtworkUnchanged:true,matteBackgroundPixels:0,antialiasedEdgePixels:0,removedTinyIslands:0,sampling:'none; original PNG retained'}};
 const pick=(x,y)=>{const i=(clamp(Math.round(y*h/dh),0,h-1)*w+clamp(Math.round(x*w/dw),0,w-1))*4;return [0,1,2].map(k=>decodeSRGB(original.data[i+k]/255));};
 const skinBase=maps.find(m=>m.slot==='skin_tone');for(const m of maps)m.base=pick(...(m.slot==='skin_tone'&&skinBase?skinBase.reference:m.reference));
 // Optional authored studio-backdrop chroma key. Flood only matching
 // pixels connected to the outline exterior or explicitly reviewed holes.
 // This cannot silently erase a disconnected matching garment area.
 const matte=new Uint8Array(w*h),queue=new Int32Array(w*h);let read=0,tail=0;
 if(profile.background){
  const b=profile.background,match=i=>{const z=i*4,R=original.data[z],G=original.data[z+1],B=original.data[z+2];return R>=b.redMin&&G<=b.greenMax&&R>=G*b.redOverGreen&&B>=G*b.blueOverGreen;};
  const push=i=>{if(i>=0&&i<w*h&&!matte[i]&&match(i)){matte[i]=1;queue[tail++]=i;}};
  for(let x=0;x<w;x++){push(x);push((h-1)*w+x);}for(let y=0;y<h;y++){push(y*w);push(y*w+w-1);}
  for(const [x,y] of b.seeds??[])push(clamp(Math.round(y*h/dh),0,h-1)*w+clamp(Math.round(x*w/dw),0,w-1));
  while(read<tail){const i=queue[read++],x=i%w;if(x>0)push(i-1);if(x<w-1)push(i+1);push(i-w);push(i+w);}
 }
 // Each source-coordinate row is transformed as a whole. Art remains one
 // composition, preserving the template's lighting and detailed textures.
 const linear=Array.from({length:256},(_,i)=>decodeSRGB(i/255)),enc=x=>Math.round(clamp(encodeSRGB(x))*255);
 // Rasterize the authored matte once with antialiased polygon boundaries.
 const mask=canvas(w,h),mg=mask.getContext('2d');mg.scale(w/dw,h/dh);mg.fillStyle='#fff';path(mg,profile.silhouette);mg.fill();mg.globalCompositeOperation='destination-out';for(const hole of profile.holes??[]){path(mg,hole);mg.fill();}
 const coverage=mg.getImageData(0,0,w,h).data,alpha=new Float32Array(w*h);
 for(let i=0;i<alpha.length;i++)alpha[i]=matte[i]?0:original.data[i*4+3]*(authoredAlpha?255:coverage[i*4+3])/65025;
 let edgePixels=0,removedTinyIslands=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const [px,py]=matrix.source([(x+.5)*dw/w,(y+.5)*dh/h]),sx=px*w/dw-.5,sy=py*h/dh-.5,u=Math.floor(sx),v=Math.floor(sy),dx=sx-u,dy=sy-v;
  if(sx< -1||sy< -1||sx>w||sy>h)continue;
  // Premultiplied scene-linear bilinear interpolation: transparent pixels
  // cannot bleed backdrop RGB into the subject when morphing hair or skin.
  const old=[0,0,0];let a=0;
  for(let j=0;j<2;j++)for(let k=0;k<2;k++){const X=u+k,Y=v+j;if(X<0||Y<0||X>=w||Y>=h)continue;const t=Y*w+X,q=alpha[t]*(k?dx:1-dx)*(j?dy:1-dy);a+=q;for(let ch=0;ch<3;ch++)old[ch]+=q*linear[original.data[t*4+ch]];}
  if(a<=1/255)continue;for(let k=0;k<3;k++)old[k]/=a;
  const l=L(old),o=(y*w+x)*4;if(a>.04&&a<.96)edgePixels++;
  const material=maps.find(m=>px>=m.bounds[0]&&px<=m.bounds[2]&&py>=m.bounds[1]&&py<=m.bounds[3]&&inside(m.polygon,px,py)&&(!m.select||m.select==='bright'&&l>.145));
  if(material){
    // Preserve perceived template detail/shadows, not original color cast.
    // A bounded luminance ratio is evaluated in scene-linear Rec.709.
    const gain=clamp(l/Math.max(.025,L(material.base)),.10,3.5),rawTarget=material.color.map(v=>v*gain),limit=material.slot==='dress_primary'?1:clamp(L(rawTarget)/Math.max(.004,l),.45,1.65)/(L(rawTarget)/Math.max(.004,l)||1),target=rawTarget.map(v=>v*limit),a=material.strength;
    // Dark makeup and specular glints stay coherent with the template.
    const feather=clamp(edgeDistance(material.polygon,px,py)/Math.max(4,dw*.009));const blend=a*feather*(l<.035&&material.slot!=='dress_primary'?.15:l>.7?.65:1);
    for(let k=0;k<3;k++)image.data[o+k]=enc(lerp(old[k],target[k],blend));
    counts[material.slot]=(counts[material.slot]??0)+1;
  }else for(let k=0;k<3;k++)image.data[o+k]=enc(old[k]);
  image.data[o+3]=Math.round(clamp(a)*255);
 }
 if(profile.background){
  // Remove tiny isolated chroma-key remnants without erasing independently
  // connected earrings, shoes or hair. This only applies to an authored
  // backdrop profile, never to arbitrary transparent illustrations.
  const seen=new Uint8Array(w*h),q=new Int32Array(w*h);
  for(let i=0;i<w*h;i++)if(!seen[i]&&image.data[i*4+3]>8){
   let a=0,b=1;q[0]=i;seen[i]=1;
   const add=j=>{if(j>=0&&j<w*h&&!seen[j]&&image.data[j*4+3]>8){seen[j]=1;q[b++]=j;}};
   while(a<b){const j=q[a++],x=j%w;if(x>0)add(j-1);if(x<w-1)add(j+1);add(j-w);add(j+w);}
   if(b<36){removedTinyIslands++;for(let k=0;k<b;k++)image.data.fill(0,q[k]*4,q[k]*4+4);}
  }
 }
 g.putImageData(image,0,0);
 return {art:src.toDataURL('image/png'),trace,resolved,receipt:{...receipt,sourceArtworkUnchanged:false,matteBackgroundPixels:tail,antialiasedEdgePixels:edgePixels,removedTinyIslands,sampling:'premultiplied linear bilinear'}};

}
export async function rigTemplateIllustration(illustration){
 // Only the flattened composition and transformed semantic guide enter
 // the existing separation/rigging path. No pre-layered compiler shortcut.
 const result=await addIllustratedExpressions(illustration.art,await traceIllustration(illustration.art,illustration.trace),illustration.trace,{preserveNeutral:true});
 result.rig.meta={...result.rig.meta,templateIllustration:illustration.receipt,templatePreset:illustration.resolved.preset};
 return {...result,receipt:{...result.receipt,...illustration.receipt,parts:result.rig.parts.length,bones:result.rig.bones.length,expressionVariants:result.receipt.expressionVariants}};
}
