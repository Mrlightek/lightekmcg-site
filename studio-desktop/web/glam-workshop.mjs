import {validateGlamSculpt} from './glam-sculpt.mjs';
import {compileGlamCharacter,measureGlamPhoto,glamControls,glamLandmarks,glamColors,newGlamRecipe,validateGlamRecipe} from './glam-character.mjs';
import {newGlamFinish,glamFinishControls} from './glam-schema.mjs';
import {portraitFile} from './characters.mjs';
import {drawChibi,chibiArtSources} from './chibi-rig.mjs';
const title=k=>k.replace(/([A-Z])/g,' $1').replace(/^./,s=>s.toUpperCase());
const rgbName=k=>({skin:'Complexion',hairLight:'Hair light',hairDark:'Hair root',lip:'Lip color',iris:'Iris',garment:'Garment',accent:'Metal / sequin'})[k];
const labels={eyeLeft:'Viewer-left pupil',eyeRight:'Viewer-right pupil',cheekLeft:'Viewer-left cheek edge',cheekRight:'Viewer-right cheek edge',nose:'Nose tip',mouthLeft:'Viewer-left mouth corner',mouthRight:'Viewer-right mouth corner',chin:'Bottom of chin'};
const save=(data,name)=>{const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
export function openGlamWorkshop({initial=null,install,installVolume}){
 let recipe=initial?validateGlamRecipe(JSON.parse(JSON.stringify(initial))):newGlamRecipe(),result,closed=false,busy=false,photos={face:null,wardrobe:null},marks={},samples={face:{},wardrobe:{}},images;
 const root=document.createElement('section');root.className='production-library-modal';root.setAttribute('role','dialog');root.setAttribute('aria-label','Original glamour character workshop');
 root.innerHTML=`<div style="width:min(1200px,100%);height:min(920px,95vh);overflow:auto;background:#151f2e;padding:18px;border-radius:12px">
 <div class="actions"><h2>Original glamour character</h2><button data-close>Close</button></div>
 <p>Generate original, separate painted body, face, clothing and hair plates locally. Use reviewed source measurements and material colors; the unseen surfaces are artistic inferences, not 3D scans.</p>
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(275px,1fr));gap:16px"><div>
 <label>Face reference<select data-reference><option value="face">Face photograph</option><option value="wardrobe">Wardrobe photograph</option></select></label>
 <label>Face photograph<input type="file" data-face accept="image/png,image/jpeg,image/webp"></label><label>Wardrobe photograph (optional)<input type="file" data-wardrobe accept="image/png,image/jpeg,image/webp"></label>
 <label>Mark or sample<select data-mark>${glamLandmarks.map(k=>'<option value="m:'+k+'">'+labels[k]+'</option>').join('')}${glamColors.map(k=>'<option value="c:'+k+'">Sample '+rgbName(k)+'</option>').join('')}</select></label>
 <canvas data-photo style="display:block;width:100%;height:auto;max-width:100%;cursor:crosshair;background:#263343"></canvas>
 <p data-mark-status></p><button data-measure>Measure marked photograph</button><button data-reset>Clear marks and samples</button>
 <label>Open saved art recipe<input type="file" data-recipe accept=".json,application/json"></label><button data-save>Save art recipe</button><label>Optional 3D sculpt contour guide<input type="file" data-sculpt accept=".json,application/json"></label><button data-clear-sculpt>Clear 3D guide</button><p data-sculpt-status></p></div>
 <div><label>Character name<input data-name maxlength="55" value="Glamour character"></label>
 <label>Hair<select data-hair><option value="side-wave">Long side-part S-waves</option><option value="short-wave">Shorter waves</option></select></label>
 <label>Wardrobe<select data-wardrobe-style><option value="one-shoulder">One-shoulder sequined gown</option><option value="sleeveless">Sleeveless sequined gown</option></select></label>
 <label>Art finish<select data-finish><option value="relief">Dimensional skin and glamour finish</option><option value="classic">Classic illustration</option></select></label><div data-finish-controls></div><div data-colors></div><div data-controls></div><button data-build class="accent">Paint editable character</button><p data-status role="status"></p></div>
 <div><label>Native character preview</label><canvas data-preview style="width:100%;height:auto;background:#263343;max-width:100%"></canvas>
 <label>Performance pose<input data-pose type="range" min="0" max="3" step=".05" value="0" disabled></label>
 <button data-install class="accent" disabled>Install as editable actor</button><button data-volume class="accent" disabled>Build editable 3D study</button></div></div></div>`;
 document.body.append(root);const q=s=>root.querySelector(s),ref=q('[data-photo]'),preview=q('[data-preview]');ref.width=300;ref.height=300;preview.width=1024;preview.height=1536;
 const status=t=>q('[data-status]').textContent=t;
 const run=async op=>{if(busy||closed)return;busy=true;try{await op();}catch(e){status(e.message);}finally{busy=false;}};
 const invalidate=()=>{result=undefined;images=undefined;q('[data-install]').disabled=true;q('[data-volume]').disabled=true;q('[data-pose]').disabled=true;preview.getContext('2d').clearRect(0,0,preview.width,preview.height);};
 const updateFields=()=>{
  q('[data-sculpt-status]').textContent=recipe.sculpt?'Artist-reviewed 3D contour guide loaded ('+recipe.sculpt.regions.length+' regions). It applies when building the 3D study, not to the painted preview.':'Default 3D contour geometry.';
  q('[data-finish]').value=recipe.finish?'relief':'classic';const finishControl=q('[data-finish-controls]');finishControl.replaceChildren();if(recipe.finish)for(const [k,[a,b]] of Object.entries(glamFinishControls)){const label=document.createElement('label'),input=document.createElement('input'),value=document.createElement('span');label.textContent=title(k)+' ';value.textContent=recipe.finish[k].toFixed(2);input.type='range';input.min=a;input.max=b;input.step=.01;input.value=recipe.finish[k];input.dataset.finishControl=k;input.oninput=()=>{recipe.finish[k]=+input.value;value.textContent=recipe.finish[k].toFixed(2);invalidate();};label.append(value,input);finishControl.append(label);}
  q('[data-hair]').value=recipe.hair;q('[data-wardrobe-style]').value=recipe.wardrobe;
  const colors=q('[data-colors]'),control=q('[data-controls]');colors.replaceChildren();control.replaceChildren();
  for(const k of glamColors){const label=document.createElement('label'),input=document.createElement('input');label.textContent=rgbName(k);input.type='color';input.value=recipe.palette[k];input.dataset.color=k;input.oninput=()=>{recipe.palette[k]=input.value;invalidate();};label.append(input);colors.append(label);}
  for(const [k,[a,b]] of Object.entries(glamControls)){const label=document.createElement('label'),input=document.createElement('input'),value=document.createElement('span');label.textContent=title(k)+' ';value.textContent=recipe.controls[k].toFixed(2);input.type='range';input.min=a;input.max=b;input.step=.01;input.value=recipe.controls[k];input.dataset.control=k;input.oninput=()=>{recipe.controls[k]=+input.value;value.textContent=recipe.controls[k].toFixed(2);invalidate();};label.append(value,input);control.append(label);}
  status(recipe.source==='photo-measured'?'Reviewed photo measurements loaded. Refine the art controls and paint.':'Original-style recipe. Mark a photo to measure its proportions, or paint a character without a photo.');
 };
 const redraw=()=>{
  const type=q('[data-reference]').value,p=photos[type],g=ref.getContext('2d');if(!p){ref.width=300;ref.height=300;g.clearRect(0,0,300,300);return;}
  ref.width=p.width;ref.height=p.height;g.putImageData(p,0,0);
  const scale=Math.max(1,ref.width/300);g.font=(11*scale)+'px sans-serif';
  const tagged=[...(type==='face'?Object.entries(marks).map(([k,v])=>[labels[k],v,'#39eeff']):[]),...Object.entries(samples[type]).map(([k,v])=>[rgbName(k),v,'#f1bf53'])];
  for(const [k,[x,y],col] of tagged){g.beginPath();g.arc(x,y,4*scale,0,Math.PI*2);g.lineWidth=1.6*scale;g.strokeStyle=col;g.stroke();g.fillStyle=col;g.fillText(k,x+6*scale,y-6*scale);}
  q('[data-mark-status]').textContent=Object.keys(marks).length+'/8 facial landmarks · '+new Set([...Object.keys(samples.face),...Object.keys(samples.wardrobe)]).size+'/7 photo colors';
 };
 const choosePhoto=type=>run(async()=>{
  const f=q('[data-'+type+']').files[0];if(!f)return;const url=await portraitFile(f),im=new Image();im.src=url;await im.decode();
  const cv=document.createElement('canvas');cv.width=im.naturalWidth;cv.height=im.naturalHeight;const g=cv.getContext('2d');g.drawImage(im,0,0);photos[type]=g.getImageData(0,0,cv.width,cv.height);
  samples[type]={};if(type==='face')marks={};q('[data-reference]').value=type;invalidate();redraw();
 });
 q('[data-face]').onchange=()=>choosePhoto('face');q('[data-wardrobe]').onchange=()=>choosePhoto('wardrobe');q('[data-reference]').onchange=redraw;
 ref.onclick=e=>{if(busy)return;const type=q('[data-reference]').value,p=photos[type];if(!p)return;const b=ref.getBoundingClientRect(),v=[Math.max(0,Math.min(ref.width-1,Math.round((e.clientX-b.left)/b.width*ref.width))),Math.max(0,Math.min(ref.height-1,Math.round((e.clientY-b.top)/b.height*ref.height)))],mode=q('[data-mark]').value,[kind,name]=mode.split(':');
  if(kind==='m'){if(type!=='face'){status('Facial landmarks belong on the face reference.');return;}marks[name]=v;}else{samples[type][name]=v;delete samples[type==='face'?'wardrobe':'face'][name];}invalidate();redraw();
  const all=[...q('[data-mark]').options];const i=all.findIndex(o=>o.value===mode);if(i>=0&&i+1<all.length)q('[data-mark]').selectedIndex=i+1;
 };
 q('[data-reset]').onclick=()=>{marks={};samples={face:{},wardrobe:{}};redraw();invalidate();};
 q('[data-measure]').onclick=()=>run(async()=>{if(!photos.face)throw Error('Choose a face photograph.');recipe=measureGlamPhoto(photos.face,marks,samples.face,photos.wardrobe??photos.face,samples.wardrobe);invalidate();updateFields();});
 q('[data-recipe]').onchange=()=>run(async()=>{const f=q('[data-recipe]').files[0];if(!f)return;if(f.size>100000)throw Error('Art recipe exceeds size limit.');recipe=validateGlamRecipe(JSON.parse(await f.text()));invalidate();updateFields();});
 q('[data-save]').onclick=()=>save(validateGlamRecipe(recipe),'glamour-art-recipe.json');
 q('[data-sculpt]').onchange=()=>run(async()=>{const f=q('[data-sculpt]').files[0];if(!f)return;if(f.size>100000)throw Error('3D guide exceeds size limit.');recipe.sculpt=validateGlamSculpt(JSON.parse(await f.text()));invalidate();updateFields();});
 q('[data-clear-sculpt]').onclick=()=>{delete recipe.sculpt;invalidate();updateFields();};
 q('[data-finish]').onchange=()=>{if(q('[data-finish]').value==='relief')recipe.finish=newGlamFinish();else delete recipe.finish;invalidate();updateFields();};
 q('[data-hair]').onchange=()=>{recipe.hair=q('[data-hair]').value;invalidate();};q('[data-wardrobe-style]').onchange=()=>{recipe.wardrobe=q('[data-wardrobe-style]').value;invalidate();};
 function draw(){if(!result||!images)return;const g=preview.getContext('2d');g.clearRect(0,0,preview.width,preview.height);drawChibi(g,result.rig,images,preview.width,preview.height,+q('[data-pose]').value);}
 q('[data-build]').onclick=()=>run(async()=>{invalidate();status('Painting independent layers, joints and expression variants…');await new Promise(requestAnimationFrame);const compiled=await compileGlamCharacter(recipe);const decoded=new Map();for(const url of chibiArtSources(compiled.rig)){if(decoded.has(url))continue;const im=new Image();im.src=url;await im.decode();decoded.set(url,im);}
  result=compiled;images=decoded;q('[data-pose]').value=0;q('[data-pose]').disabled=false;q('[data-install]').disabled=false;q('[data-volume]').disabled=!installVolume;draw();status(compiled.receipt.parts+' painted components · '+compiled.receipt.expressionVariants+' expression variants. Review the pose slider before installing.');
 });
 q('[data-pose]').oninput=draw;
 q('[data-install]').onclick=()=>run(async()=>{if(!result)return;await install(result,q('[data-name]').value.trim()||'Glamour character');closed=true;root.remove();});
 q('[data-volume]').onclick=()=>run(async()=>{if(!result||!installVolume)return;status('Building continuous 3D anatomy, hair and skeletal controls…');await new Promise(requestAnimationFrame);await installVolume(result,q('[data-name]').value.trim()||'Glamour character');closed=true;root.remove();});
 q('[data-close]').onclick=()=>{if(!busy){closed=true;root.remove();}};
 updateFields();redraw();
}
