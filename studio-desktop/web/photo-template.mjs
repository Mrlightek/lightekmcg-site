// Deterministic photo-to-template illustration. A single cohesive template
// is retargeted BEFORE the existing trace/rig engine runs. No source photo
// pixels are copied onto the illustration; only reviewed material swatches.
import {traceIllustration,decodeLayer} from './chibi-layered.mjs';
import {addIllustratedExpressions} from './photo-chibi.mjs';
export const templateSlots=['skin_tone','hair_base','dress_primary','dress_accent','metal_gold','lip_tone'];
export const templateSliderBounds={head_scale:[.5,2.5],eye_scale:[.5,2],jaw_width:[0,1],torso_length:[.5,1.5],leg_length:[.4,1.5],hair_volume:[0,2],heel_height_cm:[0,20]};
const defaultSliders={head_scale:1.65,eye_scale:1.35,jaw_width:.5,torso_length:.85,leg_length:.72,hair_volume:1.25,heel_height_cm:10};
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
function validateProfile(p){
 const [w,h]=p?.design??[];if(p?.schema!=='lightek.photo-template/1'||typeof p.id!=='string'||!Number.isFinite(w)||!Number.isFinite(h)||w<64||h<64||w>1700||h>1700||!Array.isArray(p.materials)||p.materials.length>64||!Array.isArray(p.trace?.parts)||p.trace.parts.length<1||p.trace.parts.length>31)throw Error('Choose an authored template profile.');
 polygon(p.silhouette,w,h);for(const hole of p.holes??[])polygon(hole,w,h);
 if(p.background){const b=p.background;if(!['redMin','redOverGreen','blueOverGreen','greenMax'].every(k=>Number.isFinite(b[k])&&b[k]>=0)||!Array.isArray(b.seeds)||b.seeds.length>40||!b.seeds.every(v=>pair(v,w,h)))throw Error('Invalid authored backdrop matte.');}
 for(const a of p.materials){polygon(a.polygon,w,h);if(!templateSlots.includes(a.slot)||!pair(a.reference,w,h)||!Number.isFinite(a.strength)||a.strength<0||a.strength>1)throw Error('Invalid template material slot.');}
 for(const v of Object.keys(templateSliderBounds))if(!Number.isFinite(p.baseline?.[v]))throw Error('Template baseline is incomplete.');
 polygon(p.trace.parts[0]?.polygon,w,h);return p;
}
function deform(profile,sliders){
 const [w,h]=profile.design,b=profile.baseline,c=w/2;const ratio=k=>sliders[k]/Math.max(.1,b[k]);
 // Piecewise vertical morph preserving a single, continuous image surface.
 const anchors=[0,.34*h,.55*h,h],factors=[clamp(ratio('head_scale'),.86,1.16),clamp(ratio('torso_length'),.84,1.16),clamp(ratio('leg_length'),.82,1.17)];
 const values=[0];for(let i=0;i<3;i++)values.push(values[i]+(anchors[i+1]-anchors[i])*factors[i]);const fit=h/values[3];for(let i=0;i<4;i++)values[i]*=fit;
 const interp=(n,a,v)=>{let i=0;while(i<2&&n>a[i+1])i++;return lerp(v[i],v[i+1],(n-a[i])/(a[i+1]-a[i]));};
 const xscale=y=>{const head=clamp(ratio('head_scale')*(1+(sliders.jaw_width-b.jaw_width)*.22)*(1+(sliders.hair_volume-b.hair_volume)*.09),.86,1.14);return lerp(head,1,clamp((y/h-.28)/.15));};
 const move=([x,y])=>[c+(x-c)*xscale(y),interp(y,anchors,values)];
 return {move,source:([x,y])=>{const yy=interp(y,values,anchors);return [c+(x-c)/xscale(yy),yy];},applied:['head_scale','jaw_width','torso_length','leg_length','hair_volume'],unsupported:['eye_scale','heel_height_cm']};
}
export async function renderTemplateIllustration(templateArt,profile,preset,intake){
 validateProfile(profile);const resolved=resolveTemplatePreset(preset,intake),s=resolved.preset.proportion_sliders,[dw,dh]=profile.design,im=await decodeLayer(templateArt),w=im.naturalWidth,h=im.naturalHeight;
 if(Math.abs(w/h-dw/dh)>.025)throw Error('Template art and profile aspect ratios do not match.');
 const src=canvas(w,h),g=src.getContext('2d');g.drawImage(im,0,0);const original=g.getImageData(0,0,w,h),image=g.createImageData(w,h),maps=profile.materials.map(m=>({...m,bounds:box(m.polygon),color:intake.swatches[m.slot].rec709}));
 const pick=(x,y)=>{const i=(clamp(Math.round(y*h/dh),0,h-1)*w+clamp(Math.round(x*w/dw),0,w-1))*4;return [0,1,2].map(k=>decodeSRGB(original.data[i+k]/255));};
 for(const m of maps)m.base=pick(...m.reference);
 const matrix=deform(profile,s),sb=box(profile.silhouette),counts={};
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
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const [px,py]=matrix.source([(x+.5)*dw/w,(y+.5)*dh/h]);
  if(px<sb[0]||px>sb[2]||py<sb[1]||py>sb[3]||!inside(profile.silhouette,px,py)||(profile.holes??[]).some(p=>inside(p,px,py)))continue;
  const sx=clamp(Math.floor(px*w/dw),0,w-1),sy=clamp(Math.floor(py*h/dh),0,h-1),i=(sy*w+sx)*4,o=(y*w+x)*4;if(original.data[i+3]<=8||matte[sy*w+sx])continue;
  const old=[linear[original.data[i]],linear[original.data[i+1]],linear[original.data[i+2]]],l=L(old);
  const material=maps.find(m=>px>=m.bounds[0]&&px<=m.bounds[2]&&py>=m.bounds[1]&&py<=m.bounds[3]&&inside(m.polygon,px,py)&&(!m.select||m.select==='bright'&&l>.145));
  if(material){
    // Preserve perceived template detail/shadows, not original color cast.
    // A bounded luminance ratio is evaluated in scene-linear Rec.709.
    const gain=clamp(l/Math.max(.025,L(material.base)),.10,3.5),target=material.color.map(v=>v*gain),a=material.strength;
    // Dark makeup and specular glints stay coherent with the template.
    const feather=clamp(edgeDistance(material.polygon,px,py)/4);const blend=a*feather*(l<.035&&material.slot!=='dress_primary'?.15:l>.7?.65:1);
    for(let k=0;k<3;k++)image.data[o+k]=enc(lerp(old[k],target[k],blend));
    counts[material.slot]=(counts[material.slot]??0)+1;
  }else for(let k=0;k<3;k++)image.data[o+k]=original.data[i+k];
  image.data[o+3]=original.data[i+3];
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
   if(b<36)for(let k=0;k<b;k++)image.data[q[k]*4+3]=0;
  }
 }
 g.putImageData(image,0,0);
 const convert=p=>{const [x,y]=matrix.move(p);return [clamp(Math.round(x*w/dw),0,w-1),clamp(Math.round(y*h/dh),0,h-1)];};
 const trace={...profile.trace,root_pivot:convert(profile.trace.root_pivot),joint_overlap:Math.min(128,Math.round(profile.trace.joint_overlap*w/dw)),seam_overlap:Math.min(48,Math.round((profile.trace.seam_overlap??5)*w/dw)),parts:profile.trace.parts.map(p=>({...p,pivot:convert(p.pivot),polygon:p.polygon.map(convert)}))};
 return {art:src.toDataURL('image/png'),trace,resolved,receipt:{schema:'photo-template-illustration/1',template:profile.id,materialPixels:counts,originalPhotoPixelsCopied:0,templateArtUsed:true,matteBackgroundPixels:tail,appliedMorphs:matrix.applied,unsupportedMorphs:matrix.unsupported,provider:'local deterministic Canvas template renderer',colorProvider:intake.colorProvider,artistic:'requires human review'}};
}
export async function rigTemplateIllustration(illustration){
 // Only the flattened composition and transformed semantic guide enter
 // the existing separation/rigging path. No pre-layered compiler shortcut.
 const result=await addIllustratedExpressions(illustration.art,await traceIllustration(illustration.art,illustration.trace),illustration.trace);
 result.rig.meta={...result.rig.meta,templateIllustration:illustration.receipt,templatePreset:illustration.resolved.preset};
 return {...result,receipt:{...result.receipt,...illustration.receipt,parts:result.rig.parts.length,bones:result.rig.bones.length,expressionVariants:result.receipt.expressionVariants}};
}
