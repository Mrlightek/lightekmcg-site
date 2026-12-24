import {traceIllustration,samplePhotoPalette} from './chibi-layered.mjs';
import {portraitFile} from './characters.mjs';
import {addIllustratedExpressions} from './photo-chibi.mjs';
import {drawChibi,chibiArtSources} from './chibi-rig.mjs';

const definitions=[
 ['head','torso',30,[.5,.286]],['arm_l','torso',20,[.33,.326]],['arm_r','torso',20,[.67,.326]],
 ['leg_l','torso',5,[.40,.72]],['leg_r','torso',5,[.56,.72]]
];
const detailed=[
 ['eye_l','head',38,[.44,.17]],['eye_r','head',38,[.55,.17]],['brow_l','head',39,[.44,.14]],['brow_r','head',39,[.55,.14]],['nose','head',37,[.5,.20]],['mouth','head',40,[.5,.24]],
 ['hair_curl','hair_front',46,[.34,.26]],['hair_front','head',45,[.45,.10]],['hair_back','head',44,[.66,.15]],
 ['earring_l','head',47,[.39,.20]],['earring_r','head',47,[.65,.20]],['head','torso',30,[.5,.286]],
 ['hand_l','forearm_l',22,[.26,.58]],['hand_r','forearm_r',22,[.74,.58]],['forearm_l','arm_l',21,[.30,.45]],['forearm_r','arm_r',21,[.70,.45]],['arm_l','torso',20,[.33,.326]],['arm_r','torso',20,[.67,.326]],
 ['foot_l','shin_l',9,[.39,.89]],['foot_r','shin_r',9,[.57,.89]],['shin_l','leg_l',7,[.4,.78]],['shin_r','leg_r',7,[.56,.78]],['leg_l','torso',5,[.4,.72]],['leg_r','torso',5,[.56,.72]],['dress_bodice','torso',12,[.5,.47]],['dress_skirt','torso',13,[.5,.59]]
];
const accessories=[['earring_l','head',47,[.39,.20]],['earring_r','head',47,[.65,.20]],['shoe_l','foot_l',11,[.39,.92]],['shoe_r','foot_r',11,[.57,.92]]];
const colorNames=['skin','hair','lips','outfit'];
const readImage=async art=>{const im=new Image();im.src=art;await im.decode();return im;};
const newProfile=(w,h,advanced=false)=>({root:'torso',root_z:10,root_pivot:[Math.round(w*.5),Math.round(h*.59)],alpha_floor:8,joint_overlap:advanced?18:28,seam_overlap:advanced?28:20,support_adjacent:advanced,
 parts:(advanced?detailed:definitions).map(([name,parent,z,pivot])=>({name,parent,z,pivot:pivot.map((v,i)=>Math.round(v*(i?h:w))),polygon:[]}))});
const saveJSON=(data,name)=>{const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
export function openTraceWorkshop({install,initialArt=null,initialName="Traced character"}){
 const root=document.createElement('section');root.className='production-library-modal';root.setAttribute('role','dialog');root.setAttribute('aria-label','Trace character artwork');
 root.innerHTML='<div class="production-library-pane" style="width:min(1100px,100%);height:min(900px,95vh);overflow:auto;background:#151f2e;padding:18px;border-radius:12px"><div class="actions"><h2>Trace character artwork</h2><button data-close>Close</button></div><p>Trace transparent, finished artwork to jointed layers. For complete hidden surfaces and separable hair, import the original painted PNG layer folder instead.</p>'+
 '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:18px"><div><label>Transparent character PNG<input type="file" data-art accept="image/png"></label><canvas data-trace style="width:100%;max-height:520px;object-fit:contain;cursor:crosshair;background:#344156;display:block"></canvas>'+
 '<div class="actions"><button data-undo>Undo point</button><button data-clear>Clear selected trace</button><button data-detailed>Start detailed chibi profile</button><button data-propose>Propose visible regions</button><button data-remove-part>Remove optional leaf</button></div><label>Add visible accessory<select data-add-accessory><option value="">Choose accessory</option><option value="earring_l">Left earring</option><option value="earring_r">Right earring</option><option value="shoe_l">Left shoe</option><option value="shoe_r">Right shoe</option></select></label><button type="button" data-add-part>Add accessory to trace</button></div><div>'+
 '<label>Character name<input data-name value="Traced character" maxlength="55"></label><label>Part<select data-part></select></label><label>Click action<select data-tool><option value="polygon">Outline vertex</option><option value="pivot">Joint pivot</option></select></label>'+
 '<label>Joint overlap (px)<input data-overlap type="number" min="0" max="128" value="28"></label>'+
 '<label>Seam support (px)<input data-seam type="number" min="0" max="48" value="20"></label><p data-progress></p><label>Load trace profile (JSON)<input data-profile type="file" accept=".json,application/json"></label><button data-save-profile>Save trace profile</button>'+
 '<hr><label>Optional color reference photograph<input data-photo type="file" accept="image/jpeg,image/png,image/webp"></label><label>Sample color<select data-color>'+colorNames.map(n=>'<option>'+n+'</option>').join('')+'</select></label><canvas data-sample style="width:100%;max-height:250px;object-fit:contain;cursor:crosshair;display:block"></canvas><div data-colors></div><button data-save-palette>Save measured palette</button>'+
 '<hr><button class="accent" data-build>Build and inspect rig</button><canvas data-result style="width:100%;max-height:360px;object-fit:contain;background:#344156;display:none"></canvas><label>Motion preview<input type="range" data-motion min="0" max="3" step=".05" value="0" disabled></label><p data-status role="status"></p><button data-install disabled>Install editable actor</button></div></div></div>';
 document.body.append(root);const q=s=>root.querySelector(s),trace=q('[data-trace]'),sample=q('[data-sample]'),preview=q('[data-result]');
 // Display canvas with matching bounding box rather than letterboxing clicks.
 [trace,sample,preview].forEach(c=>{c.width=1;c.height=1;c.style.width='auto';c.style.maxWidth='100%';c.style.height='auto';});
 let art,im,profile,photo,colors={},result,images,busy=false,closed=false;
 const status=t=>q('[data-status]').textContent=t;
 const run=async f=>{if(busy||closed)return;busy=true;try{await f();}catch(e){status(e.message);}finally{busy=false;}};
 function invalidate(){result=null;images=null;q('[data-motion]').disabled=true;q('[data-install]').disabled=true;preview.style.display='none';}
 function selectParts(){
  const sel=q('[data-part]');sel.replaceChildren();for(const p of [...profile.parts,{name:profile.root}]){
   const opt=document.createElement('option');opt.value=p.name;opt.textContent=p.name.replaceAll('_',' ');sel.append(opt);
  }q('[data-overlap]').value=profile.joint_overlap;q('[data-seam]').value=profile.seam_overlap??Math.min(24,Math.round(profile.joint_overlap*.7));
 }
 function selected(){return profile?.parts.find(p=>p.name===q('[data-part]').value);}
 function redraw(){
  if(!im)return;const g=trace.getContext('2d');g.clearRect(0,0,trace.width,trace.height);g.drawImage(im,0,0);
  g.lineWidth=3;for(const p of profile.parts){if(!Array.isArray(p.polygon)||!p.polygon.length)continue;
   g.beginPath();p.polygon.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));if(p.polygon.length>2)g.closePath();
   g.strokeStyle=p===selected()?'#00e7ff':'#e7bb65';g.stroke();
   if(p===selected())for(const [x,y] of p.polygon){g.beginPath();g.arc(x,y,4,0,Math.PI*2);g.fillStyle='#00e7ff';g.fill();}
  }
  const p=selected(),pivot=p?.pivot??profile.root_pivot;g.strokeStyle='#fff';g.beginPath();g.arc(...pivot,10,0,Math.PI*2);g.stroke();
  q('[data-progress]').textContent=profile.parts.map(p=>p.name+': '+p.polygon.length+' vertices').join(' · ');
 }
 const point=(c,e)=>{const b=c.getBoundingClientRect();return [Math.max(0,Math.min(c.width-1,Math.round((e.clientX-b.left)/b.width*c.width))),Math.max(0,Math.min(c.height-1,Math.round((e.clientY-b.top)/b.height*c.height)))];};
 q('[data-art]').onchange=()=>run(async()=>{const file=q('[data-art]').files[0];if(!file)return;if(file.type!=='image/png')throw Error('Choose transparent PNG artwork.');art=await portraitFile(file);im=await readImage(art);trace.width=im.naturalWidth;trace.height=im.naturalHeight;profile=newProfile(trace.width,trace.height);selectParts();invalidate();redraw();status('Trace each visible part; use the torso entry to place the root joint.');});
 async function propose(){if(!im)throw Error('Choose a transparent cutout.');const {inspectWishSource}=await import('./semantic-artwork.mjs');const {guide}=await inspectWishSource(art);
  const map={eye_R:'eye_l',eye_L:'eye_r',brow_R:'brow_l',brow_L:'brow_r',nose:'nose',hair_curl:'hair_curl',hair_front:'hair_front',hair_back:'hair_back',head:'head',hand_R:'hand_l',hand_L:'hand_r',forearm_R:'forearm_l',forearm_L:'forearm_r',upper_arm_R:'arm_l',upper_arm_L:'arm_r',foot_R:'foot_l',foot_L:'foot_r',shin_R:'shin_l',shin_L:'shin_r',thigh_R:'leg_l',thigh_L:'leg_r',garment_bodice:'dress_bodice',garment_skirt:'dress_skirt',earring_R:'earring_l',earring_L:'earring_r',shoe_R:'shoe_l',shoe_L:'shoe_r'};
  profile=newProfile(trace.width,trace.height,true);for(const [name,parent,z,pivot] of accessories)if(!profile.parts.some(p=>p.name===name))profile.parts.unshift({name,parent,z,pivot:pivot.map((v,i)=>Math.round(v*(i?trace.height:trace.width))),polygon:[]});const px=p=>p.map((v,i)=>Math.max(0,Math.min((i?trace.height:trace.width)-1,Math.round(v*(i?trace.height:trace.width)))));const byRole=new Map(guide.regions.map(r=>[r.role,r]));const names=new Map(Object.entries(map).map(([role,name])=>[name,role]));profile.parts=profile.parts.filter(p=>p.name==='mouth'||byRole.has(names.get(p.name)));
  for(const p of profile.parts){const r=byRole.get(names.get(p.name));if(r){p.polygon=r.polygon.map(px);p.pivot=px(r.pivot);}else{const lips=[byRole.get('upper_lip'),byRole.get('lower_lip')].filter(Boolean);if(!lips.length)continue;const vertices=lips.flatMap(r=>r.polygon.map(px)),xs=vertices.map(v=>v[0]),ys=vertices.map(v=>v[1]);p.polygon=[[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)],[Math.min(...xs),Math.max(...ys)]];p.pivot=px(lips[0].pivot);}}
  profile.parts=profile.parts.filter(p=>p.polygon.length>=3);const back=profile.parts.findIndex(p=>p.name==='hair_back'),head=profile.parts.findIndex(p=>p.name==='head');if(back>=0&&head>back){const [layer]=profile.parts.splice(back,1);profile.parts.splice(head,0,layer);}const valid=new Set([profile.root,...profile.parts.map(p=>p.name)]);for(const p of profile.parts)if(!valid.has(p.parent))p.parent=profile.root;selectParts();invalidate();redraw();status('Geometric proposals, not detected landmarks. Review every region and pivot; remove optional leaves that are absent.');}
 q('[data-propose]').onclick=()=>run(propose);
 q('[data-add-part]').onclick=()=>{if(!profile||busy)return;const def=accessories.find(a=>a[0]===q('[data-add-accessory]').value);if(!def){status('Choose a visible accessory.');return;}const [name,parent,z,pivot]=def;if(profile.parts.some(p=>p.name===name)){q('[data-part]').value=name;redraw();return;}if(!profile.parts.some(p=>p.name===parent)){status('Trace the attachment part first.');return;}if(profile.parts.length>=31){status('The rig supports up to 32 parts including the root.');return;}profile.parts.unshift({name,parent,z,pivot:pivot.map((v,i)=>Math.round(v*(i?trace.height:trace.width))),polygon:[]});selectParts();q('[data-part]').value=name;invalidate();redraw();status('Trace the visible accessory outline and its attachment pivot.');};
 q('[data-remove-part]').onclick=()=>{if(!profile||busy)return;const p=selected();if(!p||profile.parts.some(v=>v.parent===p.name)){status('Choose a leaf part. Keep joint parents intact.');return;}profile.parts=profile.parts.filter(v=>v!==p);selectParts();invalidate();redraw();};
 q('[data-detailed]').onclick=()=>{if(!im||busy)return;profile=newProfile(trace.width,trace.height,true);selectParts();invalidate();redraw();status('Outline detailed facial, hair, clothing and limb components; review all joint pivots.');};
 q('[data-part]').onchange=redraw;
 trace.onclick=e=>{if(!profile||busy)return;const p=selected(),v=point(trace,e);if(q('[data-tool]').value==='pivot'){if(p)p.pivot=v;else profile.root_pivot=v;}else if(p&&p.polygon.length<128)p.polygon.push(v);invalidate();redraw();};
 q('[data-undo]').onclick=()=>{selected()?.polygon.pop();invalidate();redraw();};
 q('[data-clear]').onclick=()=>{const p=selected();if(p)p.polygon=[];invalidate();redraw();};
 q('[data-overlap]').onchange=()=>{if(profile)profile.joint_overlap=+q('[data-overlap]').value;invalidate();};
 q('[data-seam]').onchange=()=>{if(profile)profile.seam_overlap=+q('[data-seam]').value;invalidate();};
 q('[data-profile]').onchange=()=>run(async()=>{const f=q('[data-profile]').files[0];if(!f||!im)throw Error('Load artwork first.');if(f.size>150000)throw Error('Profile exceeds the import budget.');const value=JSON.parse(await f.text()),candidate=value.rig??value;if(value.canvas&&(value.canvas[0]!==trace.width||value.canvas[1]!==trace.height))throw Error('The profile canvas does not match the illustration.');
  // Run actual validation before installing a supplied trace.
  await traceIllustration(art,candidate);profile=candidate;selectParts();invalidate();redraw();status('Profile loaded. Review outlines and pivots before building.');});
 q('[data-save-profile]').onclick=()=>{if(profile)saveJSON({canvas:[trace.width,trace.height],rig:profile},'trace-profile.json');};
 q('[data-photo]').onchange=()=>run(async()=>{const f=q('[data-photo]').files[0];if(!f)return;photo=await readImage(await portraitFile(f));sample.width=photo.naturalWidth;sample.height=photo.naturalHeight;sample.getContext('2d').drawImage(photo,0,0);colors={};q('[data-colors]').textContent='';invalidate();});
 sample.onclick=e=>{if(!photo||busy)return;try{const name=q('[data-color]').value,frame=sample.getContext('2d').getImageData(0,0,sample.width,sample.height);Object.assign(colors,samplePhotoPalette(frame,{[name]:point(sample,e)}));q('[data-colors]').replaceChildren();
  for(const [k,v] of Object.entries(colors)){const p=document.createElement('p');p.textContent=k+' '+v;const sw=document.createElement('span');sw.style.cssText='display:inline-block;width:1em;height:1em;margin-left:8px;border:1px solid white';sw.style.background=v;p.append(sw);q('[data-colors]').append(p);}invalidate();
 }catch(e){status(e.message);}};
 q('[data-save-palette]').onclick=()=>saveJSON({schema:'chibi-palette/1',colors},'photo-palette.json');
 q('[data-build]').onclick=()=>run(async()=>{if(!profile)throw Error('Choose artwork first.');invalidate();status('Building independent layers…');result=await addIllustratedExpressions(art,await traceIllustration(art,profile,colors),profile);const image=await readImage(result.art);preview.width=image.naturalWidth;preview.height=image.naturalHeight;preview.getContext('2d').drawImage(image,0,0);preview.style.display='block';images=new Map();for(const url of chibiArtSources(result.rig))if(!images.has(url))images.set(url,await readImage(url));q('[data-motion]').value=0;q('[data-motion]').disabled=!result.rig.clips.length;q('[data-install]').disabled=false;status(result.rig.parts.length+' parts · '+result.receipt.underlapPixels.toLocaleString()+' copied joint pixels plus '+result.receipt.seamSupportPixels.toLocaleString()+' seam-support pixels. Concealed surfaces are not reconstructed.');});
 q('[data-motion]').oninput=()=>{if(!result||!images)return;const g=preview.getContext('2d');g.clearRect(0,0,preview.width,preview.height);drawChibi(g,result.rig,images,preview.width,preview.height,+q('[data-motion]').value);};
 q('[data-install]').onclick=()=>run(async()=>{if(!result)return;await install(result,q('[data-name]').value.trim()||'Traced character');close();});
 function close(){closed=true;root.remove();}
 q('[data-close]').onclick=()=>{if(!busy)close();};
 if(initialArt)run(async()=>{art=initialArt;im=await readImage(art);trace.width=im.naturalWidth;trace.height=im.naturalHeight;q('[data-name]').value=initialName.slice(0,55);profile=newProfile(trace.width,trace.height,true);selectParts();invalidate();redraw();await propose();});
}
