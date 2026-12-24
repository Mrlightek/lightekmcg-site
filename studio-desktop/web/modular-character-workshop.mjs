import {compileGlamCharacter} from './glam-character.mjs';
import {newGlamRecipe,validateGlamRecipe,glamControls} from './glam-schema.mjs';
import {bodyProfiles,outfits,shoes,newComponents,selectBody,componentAsset,applyComponent,componentKinds,faceKeys} from './character-components.mjs';
import {chibiArtSources,drawChibi} from './chibi-rig.mjs';

const clone=x=>JSON.parse(JSON.stringify(x));
const friendly={headWidth:'Head width',eyeSize:'Eye size',eyeSpacing:'Eye spacing',noseWidth:'Nose width',noseY:'Nose position',mouthWidth:'Mouth width',mouthY:'Mouth position',chinLength:'Chin length',bodyWidth:'Body width',hairVolume:'Hair volume',skin:'Skin tone',iris:'Eye color',lip:'Lip color',hairLight:'Highlights',hairDark:'Roots',garment:'Fabric',accent:'Metal / detail',bottomColor:'Trouser color',shoeColor:'Shoe color'};
const title={body:'Body',face:'Face',hair:'Hair',clothes:'Clothes',shoes:'Shoes'};
const initialRecipe=()=>({...newGlamRecipe(),components:newComponents()});
function saveJSON(doc,name){
 const url=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function openModularCharacterWorkshop({initial,install,library=null}){
 const root=document.createElement('dialog');root.className='modular-character';root.setAttribute('aria-labelledby','modular-character-title');
 let recipe=initial?.components?clone(validateGlamRecipe(initial)):initialRecipe(),step='body',result=null,images=null,busy=false,dirty=true,closed=false,reference=null;
 root.innerHTML=`<header><div><h2 id="modular-character-title">Character Creator</h2><small>Design a reusable, rigged 2D character</small></div><button type="button" data-close aria-label="Close character creator">Close</button></header>
 <div class="modular-character-main"><nav aria-label="Character components"></nav><section class="modular-preview"><canvas width="512" height="768" aria-label="Rendered character preview"></canvas><label>Motion preview <input data-pose type="range" min="0" max="3" step=".05" value="0" disabled></label><p data-status role="status">Preparing the character…</p></section>
 <section class="modular-controls"><h3 data-step-name></h3><div data-fields></div><div class="modular-presets"><button data-save-part>Save component file</button><label class="modular-upload">Load component<input data-load-part type="file" accept=".json,.ltkcomponent"></label><div data-library></div></div><details><summary>Optional photo reference</summary><label class="modular-upload">Choose photo<input data-photo type="file" accept="image/*"></label><img data-reference hidden alt="Local photo reference"><small>Compare the photo to the character, then adjust the individual parts. The source photo is not warped or saved in the recipe.</small></details></section></div>
 <footer><label>Name <input data-name maxlength="55" value="New character"></label><label class="modular-upload">Open recipe<input data-recipe type="file" accept=".json"></label><button data-save>Save recipe</button><button data-render class="accent">Update preview</button><button data-install class="accent" disabled>Add to cast</button></footer>`;
 document.body.append(root);if(typeof root.showModal==='function')root.showModal();else{root.setAttribute('open','');root.classList.add('modular-fallback');root.setAttribute('aria-modal','true');}
 const q=s=>root.querySelector(s),nav=q('nav'),fields=q('[data-fields]'),preview=q('canvas'),status=t=>q('[data-status]').textContent=t;
 function invalidate(){dirty=true;q('[data-install]').disabled=true;q('[data-pose]').disabled=true;status('Changes ready. Update preview to render the fitted layers.');}
 function field(label,control){const el=document.createElement('label');el.textContent=label;el.append(control);fields.append(el);return control;}
 function choices(label,items,val,change){const group=document.createElement('div');group.className='modular-choices';const heading=document.createElement('span');heading.textContent=label;group.append(heading);for(const [id,name] of items){const b=document.createElement('button');b.type='button';b.textContent=name;b.setAttribute('aria-pressed',String(val===id));b.onclick=()=>{if(busy)return;change(id);invalidate();drawFields();};group.append(b);}fields.append(group);}
 function slider(key){const el=document.createElement('input');el.type='range';[el.min,el.max]=glamControls[key];el.step='.01';el.value=recipe.controls[key];field(friendly[key],el);el.oninput=()=>{if(busy)return;recipe.controls[key]=+el.value;invalidate();};}
 function colorField(key,obj){const el=document.createElement('input');el.type='color';el.value=obj[key];field(friendly[key],el);el.oninput=()=>{if(busy)return;obj[key]=el.value;invalidate();};}
 function check(label,key){const el=document.createElement('input');el.type='checkbox';el.checked=recipe.components[key];field(label,el);el.onchange=()=>{if(busy)return;recipe.components[key]=el.checked;invalidate();};}
 function drawFields(){
  nav.replaceChildren();for(const k of componentKinds){const b=document.createElement('button');b.type='button';b.textContent=title[k];b.setAttribute('aria-pressed',String(k===step));b.onclick=()=>{if(busy)return;step=k;drawFields();};nav.append(b);}
  fields.replaceChildren();q('[data-step-name]').textContent=title[step];
  const c=recipe.components,p=recipe.palette;
  if(step==='body'){choices('Starting appearance',[['f','Feminine starter'],['m','Masculine starter']],null,v=>{
    recipe=initialRecipe();if(v==='m'){selectBody(recipe,'masculine-athletic');Object.assign(recipe.components,{outfit:'casual',shoes:'sneakers',jewelry:false,lashes:false,faceShape:'angular',shoeColor:'#e5dbce'});recipe.hair='crop';Object.assign(recipe.palette,{garment:'#425f75',hairLight:'#573823',hairDark:'#221814',lip:'#925949'});recipe.controls.eyeSize=.88;recipe.controls.headWidth=1.09;recipe.controls.chinLength=1.10;recipe.finish.makeup=.25;}
   });choices('Body shapes',Object.entries(bodyProfiles).map(([k,v])=>[k,v.label]),c.body,v=>selectBody(recipe,v));slider('bodyWidth');colorField('skin',p);}
  if(step==='face'){choices('Head shape',[['soft','Soft jaw'],['angular','Angular jaw']],c.faceShape,v=>c.faceShape=v);for(const k of faceKeys)slider(k);colorField('skin',p);colorField('iris',p);colorField('lip',p);check('Defined lashes','lashes');}
  if(step==='hair'){choices('Hairstyle',[['side-wave','Long side waves'],['short-wave','Shoulder waves'],['crop','Close crop']],recipe.hair,v=>recipe.hair=v);slider('hairVolume');colorField('hairLight',p);colorField('hairDark',p);}
  if(step==='clothes'){choices('Outfit',Object.entries(outfits),c.outfit,v=>c.outfit=v);colorField('garment',p);colorField('bottomColor',c);colorField('accent',p);check('Jewelry','jewelry');}
  if(step==='shoes'){choices('Footwear',Object.entries(shoes),c.shoes,v=>c.shoes=v);colorField('shoeColor',c);}
  if(library)renderLibrary();
 }
 async function run(fn){if(busy)return;busy=true;root.setAttribute('aria-busy','true');for(const e of root.querySelectorAll('button,input'))e.disabled=true;
  try{await fn();}catch(e){status(e.message??String(e));}finally{busy=false;if(!closed){root.removeAttribute('aria-busy');for(const e of root.querySelectorAll('button,input'))e.disabled=false;q('[data-install]').disabled=!result||dirty;q('[data-pose]').disabled=!result||dirty;}}}
 function draw(){if(!result||!images)return;const g=preview.getContext('2d');g.clearRect(0,0,preview.width,preview.height);drawChibi(g,result.rig,images,preview.width,preview.height,+q('[data-pose]').value);}
 async function render(){await run(async()=>{status('Fitting clothes, painting components and binding motion…');await new Promise(requestAnimationFrame);const compiled=await compileGlamCharacter(validateGlamRecipe(recipe));const map=new Map();for(const art of chibiArtSources(compiled.rig)){const im=new Image();im.src=art;await im.decode();map.set(art,im);}result=compiled;images=map;dirty=false;q('[data-pose]').value=0;draw();status(compiled.receipt.parts+' editable layers · '+compiled.receipt.bones+' rig joints · motion ready');});}
 q('[data-render]').onclick=render;q('[data-pose]').oninput=draw;
 q('[data-install]').onclick=()=>run(async()=>{if(dirty||!result)throw Error('Update preview before installing.');await install(result,q('[data-name]').value.trim()||'New character');closed=true;root.close?.();root.remove();if(reference)URL.revokeObjectURL(reference);});
 q('[data-save]').onclick=()=>saveJSON(validateGlamRecipe(recipe),'character-recipe.json');
 q('[data-save-part]').onclick=()=>saveJSON(componentAsset(recipe,step),step+'.ltkcomponent');
 async function loadFile(input,read){await run(async()=>{const f=input.files[0];if(!f)return;if(f.size>100000)throw Error('Component recipe exceeds 100 KB.');read(JSON.parse(await f.text()));input.value='';invalidate();drawFields();});}
 q('[data-load-part]').onchange=e=>loadFile(e.target,asset=>{recipe=applyComponent(recipe,asset,validateGlamRecipe);step=asset.kind;});
 q('[data-recipe]').onchange=e=>loadFile(e.target,doc=>{validateGlamRecipe(doc);if(!doc.components)throw Error('This is not a modular character recipe.');recipe=clone(doc);});
 q('[data-photo]').onchange=e=>{const f=e.target.files[0];if(!f)return;if(reference)URL.revokeObjectURL(reference);reference=URL.createObjectURL(f);q('[data-reference]').src=reference;q('[data-reference]').hidden=false;};
 function close(){if(busy)return;closed=true;if(reference)URL.revokeObjectURL(reference);root.close?.();root.remove();}
 q('[data-close]').onclick=close;root.oncancel=e=>{e.preventDefault();close();};
 async function renderLibrary(){const node=q('[data-library]');node.replaceChildren();const current=step;
  const save=document.createElement('button');save.textContent='Add component to library';save.onclick=()=>run(async()=>{
   if(dirty||!result)throw Error('Update the preview before saving a fitted component.');
   const asset=componentAsset(recipe,current),groups={body:['body foundation','anatomy'],face:['face plate','expression'],hair:['hair'],clothes:['garment','jewelry'],shoes:['shoe']};
   const plates=result.rig.parts.filter(p=>groups[current].includes(result.rig.meta.coverage[p.name]?.group));
   const x=Math.min(...plates.map(p=>p.x)),y=Math.min(...plates.map(p=>p.y)),w=Math.max(...plates.map(p=>p.x+p.w))-x,h=Math.max(...plates.map(p=>p.y+p.h))-y;
   const thumb=document.createElement('canvas');thumb.width=120;thumb.height=120;const g=thumb.getContext('2d'),scale=Math.min(112/w,112/h);
   for(const p of plates.sort((a,b)=>a.z-b.z))g.drawImage(images.get(p.art),60-w*scale/2+(p.x-x)*scale,60-h*scale/2+(p.y-y)*scale,p.w*scale,p.h*scale);
   asset.preview=thumb.toDataURL('image/png');
   await library({action:'save',asset,name:q('[data-name]').value.trim()+' · '+title[current]});status('Component saved to asset library.');renderLibrary();
  });node.append(save);
  try{const data=await library({action:'list',kind:current});if(closed||step!==current)return;for(const item of data){const b=document.createElement('button');b.textContent='Use '+item.name;if(typeof item.asset.preview==='string'&&item.asset.preview.startsWith('data:image/png;base64,')&&item.asset.preview.length<100000){const im=document.createElement('img');im.src=item.asset.preview;im.alt='';im.width=44;im.height=44;b.prepend(im);b.className='modular-library-item';}b.onclick=()=>run(async()=>{recipe=applyComponent(recipe,item.asset,validateGlamRecipe);invalidate();drawFields();});node.append(b);}}
  catch(e){if(!closed&&step===current){const msg=document.createElement('small');msg.textContent='Library unavailable; component files still work.';node.append(msg);}}
 }
 drawFields();render();
}
