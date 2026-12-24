import {portraitFile} from './characters.mjs';
import {decodeLayer} from './chibi-layered.mjs';
import {templateSlots,prepareTemplatePhoto,renderTemplateIllustration,rigTemplateIllustration,validateTemplatePreset} from './photo-template.mjs';
import {shellyTemplateProfile} from './photo-template-profile.mjs';
import {drawChibi,chibiArtSources} from './chibi-rig.mjs';
export function openPhotoTemplateWorkshop({install,installVolume,nativeIntake}){
 const root=document.createElement('section');root.className='production-library-modal';root.setAttribute('role','dialog');root.setAttribute('aria-label','Photo-to-template illustration');
 root.innerHTML=`<div style="width:min(1180px,100%);max-height:95vh;overflow:auto;background:#151f2e;padding:18px;border-radius:12px">
 <div class="actions"><h2>Photo-to-template illustration</h2><button data-close>Close</button></div>
 <p>Use a reviewed photograph to recolor and morph complete reusable artwork before separating it into editable layers. The template defines the wardrobe and character features; this is not automatic likeness reconstruction.</p>
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(255px,1fr));gap:16px">
 <div><label>Source photo<input data-photo type="file" accept="image/png,image/jpeg,image/webp"></label>
 <label>Mark<select data-mark><option value="outline">Subject outline</option>${templateSlots.map(s=>'<option value="'+s+'">'+s.replaceAll('_',' ')+'</option>').join('')}</select></label>
 <canvas data-source style="width:100%;height:auto;background:#263343;cursor:crosshair"></canvas>
 <div class="actions"><button data-undo>Undo point</button><button data-clear>Clear selected marks</button></div>
 <label>Reviewed intake guide<input data-guide type="file" accept=".json,application/json"></label><button data-save-guide>Save intake guide</button><p data-progress></p></div>
 <div><label>Template<select data-template><option value="shelly">Shelly — illustrated fashion outfit</option><option value="custom">Custom illustration with authored profile</option></select></label>
 <label>Custom illustration<input data-art type="file" accept="image/png,image/webp,image/jpeg"></label>
 <label>Custom profile<input data-profile type="file" accept=".json,application/json"></label>
 <label>Character preset<input data-preset type="file" accept=".json,application/json"></label>
 <label><input type="checkbox" data-fallback> Use local mathematical color fallback (does not run OpenImageIO or OCIO)</label>
 <button data-intake class="accent">Isolate and sample photo</button><canvas data-normalized style="width:100%;max-height:200px;object-fit:contain"></canvas><div data-chips></div>
 <button data-render disabled>Render complete illustration</button>
 <button data-rig disabled>Separate layers and rig</button>
 <button data-volume disabled>Create native 3D evening-dress study</button><p>3D study uses a separate LS mesh rig; actual film renderer must be verified in the 3D workspace.</p><p role="status" data-status></p></div>
 <div><label>Finished illustration / performance</label><canvas data-preview style="width:100%;height:auto;background:#263343"></canvas>
 <label>Motion<input data-time type="range" min="0" max="3" step=".05" value="0" disabled></label>
 <label>Name<input data-name value="Photo template character" maxlength="55"></label><button data-install class="accent" disabled>Install editable actor</button></div></div></div>`;
 document.body.append(root);const q=s=>root.querySelector(s),src=q('[data-source]'),preview=q('[data-preview]'),norm=q('[data-normalized]');
 let photo,frame,guide={silhouette:[],samples:{}},preset,customArt,customProfile,intake,illustration,result,images,busy=false,closed=false;
 const show=t=>q('[data-status]').textContent=t;
 const run=async f=>{if(busy||closed)return;busy=true;const active=[...root.querySelectorAll('button,input,select')].filter(el=>!el.disabled);active.forEach(el=>el.disabled=true);try{await f();}catch(e){show(e.message);}finally{busy=false;active.forEach(el=>el.disabled=false);state();}};
 const state=()=>{q('[data-render]').disabled=!intake;q('[data-rig]').disabled=!illustration;q('[data-volume]').disabled=!intake||!installVolume;q('[data-install]').disabled=!result;q('[data-time]').disabled=!result;q('[data-progress]').textContent=guide.silhouette.length+' outline points · '+templateSlots.map(k=>k.replaceAll('_',' ')+': '+(guide.samples[k]?.length??0)).join(' · ');};
 function invalidate(fromPhoto=true){if(fromPhoto){intake=null;q('[data-chips]').replaceChildren();norm.width=1;}illustration=result=images=null;preview.width=1;state();}
 const getPreset=async()=>preset??validateTemplatePreset(await fetch('./assets/production/photo-template-preset.json').then(r=>{if(!r.ok)throw Error('Built-in preset not available.');return r.json();}));
 const showImage=async(c,art)=>{const im=await decodeLayer(art);c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext('2d').drawImage(im,0,0);};
 function redraw(){if(!frame)return;src.width=frame.width;src.height=frame.height;const g=src.getContext('2d');g.putImageData(frame,0,0);g.strokeStyle='#66e4ff';g.lineWidth=3;g.beginPath();guide.silhouette.forEach(([x,y],i)=>i?g.lineTo(x*src.width,y*src.height):g.moveTo(x*src.width,y*src.height));if(guide.silhouette.length>2)g.closePath();g.stroke();for(const [slot,pts] of Object.entries(guide.samples))for(const [x,y] of pts){g.beginPath();g.fillStyle=slot===q('[data-mark]').value?'#ffe49b':'#5fe4ff';g.arc(x*src.width,y*src.height,6,0,Math.PI*2);g.fill();}state();}
 const readJSON=async f=>{if(!f||f.size>250000)throw Error('Choose a JSON profile under 250 KB.');return JSON.parse(await f.text());};
 q('[data-photo]').onchange=()=>run(async()=>{photo=await portraitFile(q('[data-photo]').files[0]);const im=await decodeLayer(photo);src.width=im.naturalWidth;src.height=im.naturalHeight;src.getContext('2d').drawImage(im,0,0);frame=src.getContext('2d').getImageData(0,0,src.width,src.height);guide={silhouette:[],samples:{}};invalidate();redraw();show('Outline the subject, then mark one or more points on each material.');});
 q('[data-mark]').onchange=redraw;
 const marks=()=>q('[data-mark]').value==='outline'?guide.silhouette:(guide.samples[q('[data-mark]').value]??=[]);
 src.onclick=e=>{if(busy||!frame)return;const b=src.getBoundingClientRect(),a=marks();if(a.length>=(q('[data-mark]').value==='outline'?160:20))return;const p=[Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)),Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))];a.push(p);invalidate();redraw();};
 q('[data-undo]').onclick=()=>{if(!busy){marks().pop();invalidate();redraw();}};q('[data-clear]').onclick=()=>{if(!busy){marks().length=0;invalidate();redraw();}};
 q('[data-guide]').onchange=()=>run(async()=>{const v=await readJSON(q('[data-guide]').files[0]);if(!Array.isArray(v.silhouette)||!v.samples)throw Error('Invalid intake guide.');guide=v;invalidate();redraw();});
 q('[data-save-guide]').onclick=()=>{const u=URL.createObjectURL(new Blob([JSON.stringify(guide,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='photo-template-guide.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
 q('[data-template]').onchange=()=>invalidate(false);q('[data-fallback]').onchange=()=>invalidate();
 q('[data-art]').onchange=()=>run(async()=>{customArt=await portraitFile(q('[data-art]').files[0]);invalidate(false);});
 q('[data-profile]').onchange=()=>run(async()=>{customProfile=await readJSON(q('[data-profile]').files[0]);invalidate(false);});
 q('[data-preset]').onchange=()=>run(async()=>{preset=validateTemplatePreset(await readJSON(q('[data-preset]').files[0]));invalidate(false);});
 q('[data-intake]').onclick=()=>run(async()=>{if(!frame)throw Error('Choose a source portrait.');invalidate();show('Isolating and converting the source portrait locally…');if(q('[data-fallback]').checked)intake=prepareTemplatePhoto(frame,guide);else{if(!nativeIntake)throw Error('Native film runtime unavailable. Install it or explicitly select mathematical fallback.');intake=await nativeIntake(photo,guide);}await showImage(norm,intake.normalized);q('[data-chips]').replaceChildren();for(const [name,v] of Object.entries(intake.swatches)){const el=document.createElement('p'),chip=document.createElement('span');chip.style.cssText='display:inline-block;width:24px;height:18px;margin-right:8px;vertical-align:middle';chip.style.background=v.display;el.append(chip,document.createTextNode(name.replaceAll('_',' ')+' '+v.display));q('[data-chips]').append(el);}show(intake.colorProvider);});
 q('[data-render]').onclick=()=>run(async()=>{invalidate(false);show('Rendering a complete illustration before separation…');let art,profile;if(q('[data-template]').value==='custom'){art=customArt;profile=customProfile;if(!art||!profile)throw Error('Choose a custom illustration and matching profile.');}else{const im=new Image();im.src='./assets/production/shelly.webp';await im.decode();const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext('2d').drawImage(im,0,0);art=c.toDataURL('image/png');profile=shellyTemplateProfile;}illustration=await renderTemplateIllustration(art,profile,await getPreset(),intake);await showImage(preview,illustration.art);show('Complete illustration rendered. Review likeness and wardrobe before separating.');});
 q('[data-rig]').onclick=()=>run(async()=>{show('Separating the flattened illustration and building expressions…');result=await rigTemplateIllustration(illustration);images=new Map();for(const a of chibiArtSources(result.rig))if(!images.has(a))images.set(a,await decodeLayer(a));q('[data-time]').value=0;await showImage(preview,result.art);show(result.rig.parts.length+' editable parts. Concealed surfaces are inferred or not reconstructed.');});
 q('[data-time]').oninput=()=>{if(!result||!images)return;const g=preview.getContext('2d');g.clearRect(0,0,preview.width,preview.height);drawChibi(g,result.rig,images,preview.width,preview.height,+q('[data-time]').value);};
 q('[data-install]').onclick=()=>run(async()=>{await install(result,q('[data-name]').value.trim()||'Photo template character');closed=true;root.remove();});
 q('[data-volume]').onclick=()=>run(async()=>{show('Building the native editable evening-dress mesh…');const {compileTemplateVolume}=await import('./photo-template-volume.mjs');const project=await compileTemplateVolume(await getPreset(),intake,'template-volume',q('[data-name]').value.trim()||'Photo template volume');await installVolume(project);closed=true;root.remove();});
 q('[data-close]').onclick=()=>{if(!busy){closed=true;root.remove();}};state();
}
