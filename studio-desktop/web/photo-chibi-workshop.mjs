import {blankPhotoChibiGuide,validatePhotoChibiGuide,photoChibiRegions,photoChibiRegionLabels,compilePhotoChibi} from './photo-chibi.mjs';
import {newGlamRecipe} from './glam-character.mjs';
import {portraitFile,detectPortraitLandmarks} from './characters.mjs';
import {draftIllustrationGuide} from './photo-illustration.mjs';
import {prepareLocalPhotoIllustration} from './nevaeh.mjs';
import {newComponents,outfits} from './character-components.mjs';
import {decodeLayer} from './chibi-layered.mjs';
import {drawChibi,chibiArtSources} from './chibi-rig.mjs';
const marks={leftPupil:'Viewer-left pupil',rightPupil:'Viewer-right pupil',chin:'Bottom of chin',crown:'Top of hair'};
const save=(obj,name)=>{const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
export function openPhotoChibiWorkshop({install,openArtwork,openTemplate}){
 let guide=blankPhotoChibiGuide(),recipe=newGlamRecipe(),frame=null,photoArt=null,result=null,images=null,busy=false,closed=false,draft=false;
 const root=document.createElement('section');root.className='production-library-modal';root.setAttribute('role','dialog');root.setAttribute('aria-label','Chibi Creator');
 root.innerHTML=`<div style="width:min(1200px,100%);height:min(930px,95vh);overflow:auto;background:#151f2e;padding:18px;border-radius:12px">
 <div class="actions"><h2>Chibi Creator</h2><button data-close>Close</button></div>
 <p>Create layered illustrations from local photographs, or rig existing artwork. Review the portrait contours and inferred styling before installing.</p>
 <div class="actions"><button data-art>Reuse existing illustrated chibi</button><button data-template>Photo-to-template illustration</button></div>
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:18px">
 <div><label>Source photograph<input data-photo type="file" accept="image/jpeg,image/png,image/webp"></label>
 <div class="actions"><button data-detect>Suggest portrait contours (Mac Vision)</button><button data-review hidden>Accept reviewed outlines</button></div><label>Mark or outline<select data-region>${Object.entries(marks).map(([k,v])=>'<option value="m:'+k+'">'+v+'</option>').join('')}${photoChibiRegions.map(k=>'<option value="r:'+k+'">'+photoChibiRegionLabels[k]+'</option>').join('')}</select></label>
 <canvas data-source style="width:100%;height:auto;background:#263343;cursor:crosshair"></canvas>
 <p data-help>Click each alignment point, then click around each region. Select Next outline when finished.</p>
 <div class="actions"><button data-undo>Undo point</button><button data-clear>Clear region</button><button data-next>Next outline</button></div><p data-progress></p>
 </div><div><label>Character name<input data-name value="Photo chibi" maxlength="55"></label><label>Rendering style<select data-renderer><option value="illustration">Painted illustration</option><option value="texture">Photo-textured prototype</option></select></label>
 <label>Eye exaggeration<input data-eye type="range" min="1" max="1.65" step=".01" value="1.27"></label>
 <label>Head scale<input data-head type="range" min=".85" max="1.2" step=".01" value="1"></label>
 <label>Photo brightness<input data-bright type="range" min=".85" max="1.5" step=".01" value="1.18"></label>
 <label>Painted outfit<select data-outfit><option value="">Classic dress</option>${Object.entries(outfits).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label><label>Trousers color<input data-bottom type="color" value="#333c4d"></label><label>Dress silhouette<select data-wardrobe><option value="one-shoulder">One-shoulder sequined dress</option><option value="sleeveless">Sleeveless sequined dress</option></select></label>
 <label><input data-photo-colors type="checkbox" checked> Estimate wardrobe colors from source photo</label><label>Dress color<input data-dress type="color" value="#201c23"></label><label>Accent color<input data-accent type="color" value="#d5b078"></label>
 <label>Open reviewed guide<input data-guide type="file" accept=".json,application/json"></label><button data-save>Save reviewed guide</button>
 <button data-build class="accent">Create layered photo chibi</button><p data-status role="status"></p>
 <p>Illustration mode paints from measured face geometry and materials. Body, clothing and concealed areas are inferred. The texture prototype reuses visible photo surfaces.</p></div>
 <div><label>Character preview</label><canvas data-preview width="1024" height="1536" style="width:100%;height:auto;background:#263343"></canvas>
 <label>Test motion and expressions<input data-time type="range" min="0" max="3" step=".05" value="0" disabled></label>
 <button data-install class="accent" disabled>Install editable actor</button></div></div></div>`;
 document.body.append(root);const q=s=>root.querySelector(s),source=q('[data-source]'),preview=q('[data-preview]'),selector=q('[data-region]');
 const status=s=>q('[data-status]').textContent=s;
 const run=async op=>{if(busy||closed)return;busy=true;const editing=[...root.querySelectorAll('input,select,button')].filter(el=>!el.disabled);editing.forEach(el=>el.disabled=true);try{await op();}catch(e){status(e.message);}finally{busy=false;editing.forEach(el=>el.disabled=false);q('[data-install]').disabled=!result;q('[data-time]').disabled=!result;}};
 function invalidate(){result=null;images=null;q('[data-install]').disabled=true;q('[data-time]').disabled=true;preview.getContext('2d').clearRect(0,0,preview.width,preview.height);}
 function sync(){q('[data-eye]').value=guide.eyeScale;q('[data-head]').value=guide.headScale;q('[data-bright]').value=guide.brightness;}
 function redraw(){
  if(!frame){source.width=300;source.height=360;return;}source.width=frame.width;source.height=frame.height;const c=source.getContext('2d');c.putImageData(frame,0,0);const scale=source.width/450;
  for(const [k,v] of Object.entries(marks)){const p=guide[k];if(!p)continue;c.fillStyle='#4de4ff';c.beginPath();c.arc(p[0]*source.width,p[1]*source.height,4*scale,0,Math.PI*2);c.fill();}
  for(const [k,p] of Object.entries(guide.regions)){if(!p.length)continue;c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x*source.width,y*source.height):c.moveTo(x*source.width,y*source.height));if(p.length>2)c.closePath();const active=selector.value==='r:'+k;c.lineWidth=(active?2.8:1.2)*scale;c.strokeStyle=active?'#ffe08b':'#60d9fa';c.stroke();if(active){c.fillStyle='#ffe08b';for(const [x,y] of p){c.beginPath();c.arc(x*source.width,y*source.height,2.7*scale,0,Math.PI*2);c.fill();}}}
  q('[data-progress]').textContent=Object.keys(marks).filter(k=>guide[k]).length+'/4 alignment marks · '+photoChibiRegions.filter(k=>(guide.regions[k]?.length??0)>=3).length+'/10 outlined regions';
 }
 function next(){if(selector.selectedIndex<selector.options.length-1)selector.selectedIndex++;redraw();}
 q('[data-photo]').onchange=()=>run(async()=>{const f=q('[data-photo]').files[0];if(!f)return;const art=await portraitFile(f),im=await decodeLayer(art),c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;const g=c.getContext('2d');g.drawImage(im,0,0);frame=g.getImageData(0,0,c.width,c.height);photoArt=art;draft=false;q('[data-review]').hidden=true;guide=blankPhotoChibiGuide();selector.selectedIndex=0;sync();invalidate();redraw();status('Mark both pupils, chin and crown, then outline each visible part.');});
 q('[data-detect]').hidden=!window.webkit?.messageHandlers?.portraitFit;
 q('[data-detect]').onclick=()=>run(async()=>{if(!photoArt||!frame)throw Error('Choose a photo first.');status('Measuring face locally with Vision…');const found=await detectPortraitLandmarks(photoArt);guide=draftIllustrationGuide(found,frame);draft=true;q('[data-review]').hidden=false;sync();invalidate();redraw();status('Draft outline estimated. Review the forehead, hair, brows and other contours before creating the illustration.');});
 q('[data-review]').onclick=()=>run(async()=>{validatePhotoChibiGuide(guide);draft=false;q('[data-review]').hidden=true;status('Reviewed outlines accepted. Create the illustration when ready.');});
 q('[data-renderer]').onchange=invalidate;
 selector.onchange=redraw;source.onclick=e=>{if(busy||!frame)return;const b=source.getBoundingClientRect(),p=[Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)),Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))],[kind,k]=selector.value.split(':');if(kind==='m'){guide[k]=p;next();}else{const pts=guide.regions[k]??=[];if(pts.length>=160)return status('Region has reached the 160-point limit.');pts.push(p);}invalidate();redraw();};
 q('[data-undo]').onclick=()=>{if(busy)return;const [kind,k]=selector.value.split(':');if(kind==='m')guide[k]=null;else guide.regions[k]?.pop();invalidate();redraw();};
 q('[data-clear]').onclick=()=>{if(busy)return;const [kind,k]=selector.value.split(':');if(kind==='m')guide[k]=null;else guide.regions[k]=[];invalidate();redraw();};
 q('[data-next]').onclick=()=>{if(!busy)next();};
 for(const [sel,k] of [['eye','eyeScale'],['head','headScale'],['bright','brightness']])q('[data-'+sel+']').oninput=()=>{guide[k]=+q('[data-'+sel+']').value;invalidate();};
 q('[data-outfit]').onchange=()=>{const outfit=q('[data-outfit]').value;if(outfit){recipe.components={...newComponents(),outfit,bottomColor:q('[data-bottom]').value};}else delete recipe.components;invalidate();};q('[data-bottom]').oninput=()=>{if(recipe.components)recipe.components.bottomColor=q('[data-bottom]').value;invalidate();};q('[data-wardrobe]').onchange=()=>{recipe.wardrobe=q('[data-wardrobe]').value;invalidate();};q('[data-photo-colors]').onchange=invalidate;q('[data-dress]').oninput=()=>{q('[data-photo-colors]').checked=false;recipe.palette.garment=q('[data-dress]').value;invalidate();};q('[data-accent]').oninput=()=>{q('[data-photo-colors]').checked=false;recipe.palette.accent=q('[data-accent]').value;invalidate();};
 q('[data-guide]').onchange=()=>run(async()=>{const f=q('[data-guide]').files[0];if(!f)return;if(f.size>120000)throw Error('Guide exceeds size limit.');guide=validatePhotoChibiGuide(JSON.parse(await f.text()));draft=false;q('[data-review]').hidden=true;sync();invalidate();redraw();status('Reviewed guide loaded. Check its placement against this specific photograph.');});
 q('[data-save]').onclick=()=>run(async()=>save(validatePhotoChibiGuide(guide),'photo-chibi-guide.json'));
 function draw(){if(!result||!images)return;const g=preview.getContext('2d');g.clearRect(0,0,preview.width,preview.height);drawChibi(g,result.rig,images,preview.width,preview.height,+q('[data-time]').value);}
 q('[data-build]').onclick=()=>run(async()=>{if(!frame)throw Error('Choose a photograph first.');const input=JSON.parse(JSON.stringify(validatePhotoChibiGuide(guide))),style=JSON.parse(JSON.stringify(recipe));invalidate();if(draft)throw Error('Review the estimated face and hair outlines, then select Accept reviewed outlines.');const illustrate=q('[data-renderer]').value==='illustration';status(illustrate?'Painting independent photo-measured layers locally…':'Compiling independent photo-derived and painted layers locally…');await new Promise(requestAnimationFrame);const options={sampleWardrobe:q('[data-photo-colors]').checked};if(!illustrate&&style.components)throw Error('Modular outfits require Painted illustration mode.');const built=illustrate?await prepareLocalPhotoIllustration({frame,guide:input,recipe:style,options}):await compilePhotoChibi(frame,input,style,options),decoded=new Map();for(const art of chibiArtSources(built.rig))if(!decoded.has(art))decoded.set(art,await decodeLayer(art));result=built;images=decoded;q('[data-time]').disabled=false;q('[data-time]').value=0;q('[data-install]').disabled=false;draw();status(built.receipt.parts+' editable parts · '+built.receipt.expressionVariants+' expression variants. Review the motion before installing.');});
 q('[data-time]').oninput=draw;q('[data-install]').onclick=()=>run(async()=>{if(!result)return;await install(result,q('[data-name]').value.trim()||'Photo chibi');root.remove();closed=true;});q('[data-close]').onclick=()=>{if(!busy){closed=true;root.remove();}};
 q('[data-template]').onclick=()=>{if(!busy&&openTemplate){closed=true;root.remove();openTemplate();}};
 q('[data-template]').hidden=!openTemplate;
 q('[data-art]').onclick=()=>{if(!busy){closed=true;root.remove();openArtwork();}};
 redraw();sync();
}

