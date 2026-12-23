import {mountLocalImages} from './lii.mjs';
// Provider-independent brief. Exporting this text never sends reference bytes.
export function illustrationBrief(direction,identity='photo'){
 const brief=String(direction||'').trim().slice(0,1200);
 return [
 'Create one polished, full-length illustrated 2.5D character for a feature animation production. Transparent background, vertical 2:3 composition. Exactly one person from crown to soles, with breathing room above hair and below shoes. No scenery, typography, frame, platform, floor or shadow on the ground.',
 'Image 1 is the subject. Preserve the specific person, facial structure, age, complexion, hairstyle, expression and clothing cues.',
 identity==='alternate'?'Image 2 is the approved drawing of this SAME character. Retain her illustrated identity and proportions, using the new hair and outfit from image 1.':'Image 2 is an unrelated visual finish reference ONLY. Do not transfer that face, age, body, clothes or accessories onto the subject.',
 'Match the exquisite polished stylized chibi rendering of image 2. Head with hair about one third of total height. Elegant expressive almond eyes with moist catchlights, richly modeled skin matching the subject’s complexion with luminous warm highlights, dimensional soft cheeks, defined eyebrows, sculpted glossy hair with many fine strand groups, natural lip texture, refined fingers and detailed garment folds. Dramatic golden rim light from upper left, warm key, subtle cool fill. High-end cinematic painted illustration with dimensional volume, precise silhouette and immaculate texture detail. Avoid flat vector graphics, waxy dolls, thick ink outlines and photo filters.',
 'Keep the character centered in an upright relaxed pose, arms slightly separated from waist, legs uncrossed, feet apart, ready for animation cutout. Both hands visible. Natural anatomy, five fingers on each hand.',
 brief
 ].filter(Boolean).join('\n');
}

import {createCharacter} from './characters.mjs';
import {artworkRoles,orderedLayers} from './artwork.mjs';

// The source is an upright illustration. Estimate horizontal cut positions from
// opaque runs, then split each row exactly once so the rest pose has no seams.
export async function separateIllustration(url,name,id,options={}){
 const img=new Image();img.src=url;await img.decode();
 const w=img.naturalWidth,h=img.naturalHeight;
 if(w<160||h<240||w>2048||h>3072||w>h)throw Error('Choose a portrait PNG up to 2048 × 3072.');
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const c=canvas.getContext('2d',{willReadFrequently:true});c.drawImage(img,0,0);
 const source=c.getImageData(0,0,w,h),pixels=new Uint32Array(source.data.buffer);
 const rows=[];let top=h,bottom=0,opaque=0;
 for(let y=0;y<h;y++){
   const runs=[];let start=-1;
   for(let x=0;x<=w;x++){
     if(x<w&&source.data[(y*w+x)*4+3]>=128){
       opaque++;if(start<0)start=x;
     }else if(start>=0){
       if(x-start>w*.007)runs.push([start,x-1]);start=-1;
     }
   }
   if(runs.length){top=Math.min(y,top);bottom=y;}
   rows.push(runs);
 }
 const H=bottom-top;
 if(opaque>.91*w*h||opaque<.05*w*h||H<h*.65)throw Error('Use a transparent full-body cutout with head and feet visible.');
 const at=t=>rows[Math.max(0,Math.min(h-1,Math.round(top+H*t)))];
 const span=r=>r.length?r[r.length-1][1]-r[0][0]:w;
 const narrow=(a,b,preferred)=>{
   let score=Infinity,best=preferred;
   for(let t=a;t<=b;t+=.002){
     const value=span(at(t))/w+1.25*Math.abs(t-preferred);
     if(value<score){score=value;best=t;}
   }
   return best;
 };
 const neck=options.neck??narrow(.235,.34,.289),waist=options.waist??.51;
 const wrist=options.wrist??.594,ankle=options.ankle??narrow(.868,.951,.92);
 const elbow=(neck+wrist)*.5+.014,knee=(waist+ankle)*.5+.012;
 const hip=waist+.062;
 if(!(neck>.16&&neck<waist&&waist<wrist&&wrist<knee&&ankle<1&&ankle>knee))throw Error('Check the head, waist, wrist and ankle guides.');
 const mid=r=>r.length?(r[0][0]+r[r.length-1][1])/2:w/2;
 const cx=mid(at(waist)),roles=Object.keys(artworkRoles),index=Object.fromEntries(roles.map((v,i)=>[v,i]));
 const owners=new Uint8Array(w*h),bounds=roles.map(()=>[w,h,0,0,0]);
 for(let y=0;y<h;y++){
   const runs=rows[y],t=(y-top)/H,lo=runs[0]?.[0]??0,hi=runs[runs.length-1]?.[1]??w;
   const central=runs.find(([a,b])=>a<=cx&&cx<=b);
   const broad=hi-lo;
   const fraction=t<wrist?.165:.128;
   const left=central&&central[0]>lo+w*.055?central[0]:lo+fraction*broad;
   const right=central&&central[1]<hi-w*.055?central[1]:hi-fraction*broad;
   const split=t>knee&&runs.length===2?(runs[0][1]+runs[1][0])/2:cx;
   for(let x=0;x<w;x++){
     const i=y*w+x;
     if(!source.data[4*i+3])continue;
     const side=x<split?'_R':'_L';
     let role;
     if(t<=neck)role='head';
     else if(t>neck+.035&&t<wrist+.092&&(x<left||x>right))
       role=(t<elbow?'upper_arm':t<wrist?'forearm':'hand')+side;
     else if(t<=waist)role='torso';
     else if(t<=hip)role='hips';
     else role=(t<knee?'thigh':t<ankle?'shin':'foot')+side;
     const k=index[role],b=bounds[k];owners[i]=k;
     b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y);b[4]++;
   }
 }
 const actor=createCharacter(id,name,canvas.toDataURL('image/webp',.975)),layers={};
 const buffer=c.createImageData(w,h),out=new Uint32Array(buffer.data.buffer);
 for(const [k,role] of roles.entries()){
   const [x,y,r,b,count]=bounds[k];
   if(count<.0004*w*h)throw Error('Could not separate '+artworkRoles[role]+'. Check the cut guides.');
   out.fill(0);
   for(let j=y;j<=b;j++)for(let i=j*w+x;i<=j*w+r;i++)if(owners[i]===k)out[i]=pixels[i];
   c.putImageData(buffer,0,0);
   const pivot=[(x+r)/(2*w),(role==='head'||role==='torso'?b:y)/h];
   layers[role]={art:canvas.toDataURL('image/webp',.97),x:0,y:0,opacity:1,
     depth:role==='head'?8:role==='torso'?3:role==='hips'?0:role.endsWith('_L')?2:-2,
     joint:{pivot,rotation:0}};
 }
 return Object.assign(actor,{layers,illustrated:true,layerMode:options.flat?'flat':'depth',
  modelGuide:{schema:'character-guide/1',sourceSize:[w,h],space:'normalized-top-left',
  cuts:{neck,waist,wrist,ankle},standard:'shelly/1',look:options.alternate?'alternate':'original',
  missingViews:['profile','back','occluded surfaces']},
  castIdentity:{schema:'cast-identity/1',role:'Supporting',locks:['features','maturity'],finishReview:{standard:'shelly/1',checks:[]}}});
}

export async function proof(actor,canvas,pan=0){
 const [w,h]=actor.modelGuide.sourceSize;
 canvas.width=w;canvas.height=h;
 const c=canvas.getContext('2d');
 for(const l of orderedLayers(actor.layers)){
   const image=new Image();image.src=l.art;await image.decode();
   c.drawImage(image,actor.layerMode==='depth'?pan*l.depth:0,0,w,h);
 }
}

export function illustrationPanel(host,{studio,photo,name,direction,commit,label,flat}){
 host.innerHTML=`<summary>Shelly standard · Illustrated character</summary>
 <small>Use a transparent full-length painting, or add a reference above to commission one.</small>
 <div class="lc-bar"><label>Identity <select data-id><option value="photo">New character</option><option value="alternate">Shelly · alternate look</option></select></label>
 <button type="button" data-load>Import artwork</button><input type="file" hidden accept="image/png,image/webp"></div>
 <details data-local-images></details>
 <details><summary>Nevaeh · illustration brief</summary>
 <textarea readonly rows="6" aria-label="Illustration brief"></textarea>
 <small>Optional external rendering uses OPENAI_API_KEY and may incur charges. Only the selected reference, Shelly artwork and brief are sent to OpenAI. Importing artwork stays local.</small>
 <button type="button" data-send>Review & send to OpenAI</button></details>
 <div data-proof hidden><canvas style="width:100%;max-height:360px;object-fit:contain;background:#112235" aria-label="Character layer preview"></canvas>
 <small>Cut positions · percent of figure height</small>
 <div class="lc-grid">${[['neck','Head',19,40],['waist','Waist',41,56],['wrist','Wrists',57,69],['ankle','Ankles',84,97]].map(([key,title,min,max])=>`<label>${title}<input data-cut="${key}" type="range" min="${min}" max="${max}" step=".1"></label>`).join('')}</div>
 <div class="lc-bar"><button type="button" data-fit>Rebuild layers</button><button type="button" data-keep>Add illustrated actor</button></div></div>
 <small role="status"></small>`;
 const q=s=>host.querySelector(s),inputs=[...host.querySelectorAll('[data-cut]')],view=q('[data-proof] canvas');
 const status=t=>{q('small[role]').textContent=t;label(t);};
 const brief=()=>illustrationBrief(direction(),q('[data-id]').value);
 let source,actor,busy=false;
 function refresh(){q('textarea[readonly]').value=brief();}
 host.ontoggle=refresh;q('textarea[readonly]').closest('details').ontoggle=refresh;
 q('[data-id]').onchange=()=>{refresh();if(actor)actor.modelGuide.look=q('[data-id]').value==='alternate'?'alternate':'original';};
 async function run(fn){
   if(busy)return;
   busy=true;host.querySelectorAll('button,select,input').forEach(b=>b.disabled=true);
   try{await fn();}catch(e){status(e.message);}finally{busy=false;host.querySelectorAll('button,select,input').forEach(b=>b.disabled=false);}
 }
 function drawGuides(){
   if(!source)return;
   const c=view.getContext('2d');c.clearRect(0,0,view.width,view.height);
   c.drawImage(source,0,0);
   const data=c.getImageData(0,0,view.width,view.height).data;
   let i=3,j=data.length-1;
   while(i<data.length&&data[i]<128)i+=4;
   while(j>=0&&data[j]<128)j-=4;
   const top=Math.floor(i/4/view.width),bottom=Math.floor(j/4/view.width);
   c.fillStyle='#62eaff';for(const f of inputs)c.fillRect(0,top+(bottom-top)*Number(f.value)/100,view.width,3);
 }
 for(const field of inputs)field.oninput=()=>{actor=null;drawGuides();status('Rebuild layers to apply the guides.');};
 async function build(url){
   actor=null;status('Separating the artwork…');
   const options=url?{}:Object.fromEntries(inputs.map(f=>[f.dataset.cut,+f.value/100]));
   if(url){
     source=new Image();source.src=url;await source.decode();
     view.width=source.width;view.height=source.height;
   }
   actor=await separateIllustration(source.src,name()||'Character',studio.id(),{...options,flat:flat(),alternate:q('[data-id]').value==='alternate'});
   for(const f of inputs)f.value=actor.modelGuide.cuts[f.dataset.cut]*100;
   q('[data-proof]').hidden=false;drawGuides();status('15 layers ready · inspect the cuts before casting.');
 }
 mountLocalImages(q('[data-local-images]'),{studio,photo,direction,run,build,status});
 q('[data-load]').onclick=()=>q('input[type=file]').click();
 q('input[type=file]').onchange=e=>run(async()=>{
   const f=e.target.files[0];e.target.value='';
   if(!f||f.size>12000000||!['image/png','image/webp'].includes(f.type))throw Error('Choose a transparent PNG or WebP under 12 MB.');
   const url=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Cannot load artwork.'));r.readAsDataURL(f);});
   await build(url);
 });
 q('[data-fit]').onclick=()=>run(()=>build());
 q('[data-send]').onclick=()=>run(async()=>{
   if(!photo())throw Error('Add a reference first.');
   refresh();
   if(!confirm('Send the selected reference, Shelly style artwork and this brief to OpenAI for one paid illustration?'))return;
   status('Waiting for the illustration…');
   const result=await studio.illustrateCast({prompt:brief(),reference:photo(),consent:'send-one-edit'});
   await build(result.art);
 });
 q('[data-keep]').onclick=()=>run(async()=>{
   if(!actor||!name())throw Error('Enter a name and rebuild the layers first.');
   actor.name=name();await commit(actor);actor=null;source=null;view.width=1;q('[data-proof]').hidden=true;
 });
}
