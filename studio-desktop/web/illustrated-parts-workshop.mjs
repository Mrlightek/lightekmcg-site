import {illustratedPackFromActor,validateIllustratedPack,renderIllustratedPack,selectIllustratedParts,silverColorway,adjustIllustratedPart,illustratedCategories} from './illustrated-character-parts.mjs';
import {drawChibi} from './chibi-rig.mjs';
const labels={body:'Body',face:'Head & face',hair:'Hair',clothes:'Clothes',shoes:'Shoes',jewelry:'Jewelry',context:'Seams'};
const clone=x=>JSON.parse(JSON.stringify(x));
function save(doc,name){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(doc)],{type:'application/json'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function openIllustratedPartsWorkshop({request,install,initialActor=null,bundledPack=null,openWardrobe=null,openCinematic=null}){
 const d=document.createElement('dialog');d.className='modular-character illustrated-parts';d.setAttribute('aria-labelledby','illustrated-parts-title');
 d.innerHTML=`<header><div><h2 id="illustrated-parts-title">Character Creator</h2><small>Build from approved illustrated parts</small></div><div class="actions"><button data-cinematic>Generate cinematic character</button><button data-wardrobe>3D Wardrobe Studio</button><button data-close>Close</button></div></header>
 <div class="illustrated-baseline-bar"><label>Illustration baseline <select data-baseline aria-label="Illustration baseline"><option value="">Choose or import a baseline</option></select></label><label class="modular-upload">Import baseline / layered actor<input data-import type="file" accept=".ltkparts,.ltkactor,.json"></label><button data-from-actor hidden>Use selected layered actor</button></div>
 <div class="modular-character-main"><nav aria-label="Component categories"></nav><section class="modular-preview"><canvas width="512" height="768" aria-label="Actual assembled character preview"></canvas><label>Motion preview <input data-pose type="range" min="0" max="2" step=".05" value="0" disabled></label><p role="status" data-status>Choose the approved female baseline to start.</p></section>
 <section class="modular-controls"><h3 data-category>Head & face</h3><div class="illustrated-parts-grid" data-parts></div><div data-edit></div><details><summary>Photo reference (optional)</summary><label class="modular-upload">Choose photo locally<input data-photo type="file" accept="image/*"></label><img data-photo-preview hidden alt="Local visual reference"><small>Manual reference only. Source pixels are not warped or uploaded.</small></details></section></div>
 <footer><label>Name <input data-name maxlength="55" value="New character"></label><button data-export disabled>Export baseline</button><button data-install class="accent" disabled>Add to cast</button></footer>`;
 document.body.append(d);if(typeof d.showModal==='function')d.showModal();else{d.setAttribute('open','');d.classList.add('modular-fallback');d.setAttribute('aria-modal','true');}
 const q=s=>d.querySelector(s),status=text=>q('[data-status]').textContent=text,preview=q('canvas');
 let loaded=null,base=null,variants=[],category='face',selected=null,replacements={},result=null,busy=false,closed=false,refURL=null;
 function button(text,fn,selected=false){const b=document.createElement('button');b.type='button';b.textContent=text;b.setAttribute('aria-pressed',String(selected));b.onclick=fn;return b;}
 function setBusy(value){busy=value;d.setAttribute('aria-busy',String(value));for(const el of d.querySelectorAll('button,input,select'))el.disabled=value;if(!value){q('[data-pose]').disabled=!result;q('[data-install]').disabled=!result;q('[data-export]').disabled=!base;}}
 async function run(fn){if(busy)return;setBusy(true);try{await fn();}catch(e){status(e.message??String(e));}finally{if(!closed)setBusy(false);}}
 function draw(){if(!result)return;const g=preview.getContext('2d');g.clearRect(0,0,preview.width,preview.height);const c=result.rig.canvas,scale=Math.min(preview.width/c.w,preview.height/c.h);g.save();g.translate((preview.width-c.w*scale)/2,(preview.height-c.h*scale)/2);drawChibi(g,result.rig,result.images,c.w*scale,c.h*scale,+q('[data-pose]').value,{rest:+q('[data-pose]').value===0});g.restore();}
 async function rebuild(next=replacements){const compiled=await renderIllustratedPack(base,next);replacements=next;result=compiled;q('[data-pose]').value=0;draw();status(compiled.rig.parts.length+' source-derived parts · '+compiled.rig.bones.length+' joints · ready');}
 function activePart(slot){return replacements[slot]??base.parts.find(a=>a.slot===slot);}
 function tile(asset,onClick,active){const b=button('',onClick,active),im=document.createElement('img'),label=document.createElement('span');im.src=asset.part.art;im.alt='';label.textContent=asset.name;b.append(im,label);b.className='illustrated-part-tile';return b;}
 function fields(){
  const bar=q('nav'),grid=q('[data-parts]'),edit=q('[data-edit]');bar.replaceChildren();grid.replaceChildren();edit.replaceChildren();q('[data-category]').textContent=labels[category];
  for(const k of illustratedCategories){if(!base?.parts.some(a=>a.category===k))continue;bar.append(button(labels[k],()=>{if(busy)return;category=k;selected=null;fields();},k===category));}
  if(!base){grid.textContent='Import the reviewed illustration parts to begin. No generic character will be generated.';return;}
  for(const a of base.parts.filter(a=>a.category===category))grid.append(tile(activePart(a.slot),()=>{if(busy)return;selected=a.slot;fields();},selected===a.slot));
  if(!selected)return;const original=base.parts.find(a=>a.slot===selected),cur=activePart(selected);
  const h=document.createElement('h4');h.textContent=cur.name;edit.append(h);const desc=document.createElement('small');desc.textContent=cur.coverage;edit.append(desc);edit.append(button('Export this part',()=>save(cur,cur.slot+'.ltkpart')));
  const variantsFor=variants.filter(v=>v.asset.slot===selected);for(const v of variantsFor)edit.append(tile(v.asset,()=>run(async()=>{await rebuild({...replacements,[selected]:v.asset});fields();}),false));
  const picker=document.createElement('label'),file=document.createElement('input');picker.className='modular-upload';picker.textContent='Import compatible part';file.type='file';file.accept='.ltkpart,.json';picker.append(file);edit.append(picker);
  file.onchange=()=>run(async()=>{const f=file.files[0];if(!f)return;if(f.size>2_000_000)throw Error('Part exceeds the local resource budget.');const v=JSON.parse(await f.text());if(v.slot!==selected)throw Error('Choose a part for this exact source slot.');await rebuild({...replacements,[selected]:v});fields();});
  edit.append(button('Restore approved source',()=>run(async()=>{const next={...replacements};delete next[selected];await rebuild(next);fields();})));
  if(['clothes','shoes','jewelry'].includes(original.category))edit.append(button('Silver detail variant',()=>run(async()=>{const asset=await silverColorway(original);await rebuild({...replacements,[selected]:asset});fields();})));
  if(original.category!=='context'){
   const inputs={};for(const [key,name,min,max,step,val] of [['dx','Horizontal offset',-20,20,1,0],['dy','Vertical offset',-20,20,1,0],['scale','Size',.95,1.05,.01,1]]){
    const lab=document.createElement('label'),inp=document.createElement('input');lab.textContent=name;inp.type='range';inp.min=min;inp.max=max;inp.step=step;inp.value=val;inputs[key]=inp;lab.append(inp);edit.append(lab);
   }
   edit.append(button('Apply placement (review seams)',()=>run(async()=>{const asset=adjustIllustratedPart(original,Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,+v.value])));await rebuild({...replacements,[selected]:asset});fields();})));
  }
  if(replacements[selected])edit.append(button('Save this part variant',()=>run(async()=>{await request({action:'savePart',id:loaded,asset:activePart(selected)});const data=await request({action:'get',id:loaded});variants=data.variants;fields();status('Compatible part variant saved to the local LOM library.');})));
 }
 async function list(){const {baselines}=await request({action:'list'}),select=q('[data-baseline]');select.replaceChildren();const empty=document.createElement('option');empty.value='';empty.textContent='Choose or import a baseline';select.append(empty);
  for(const item of baselines){const op=document.createElement('option');op.value=item.id;op.textContent=item.name+' · '+item.coverage;select.append(op);}select.value=loaded??'';return baselines;}
 async function use(id){const data=await request({action:'get',id});const pack=validateIllustratedPack(data.pack);const next={};
  if(initialActor?.chibiRig?.meta?.illustratedBaseline?.family===pack.family){
   for(const a of pack.parts){const current=initialActor.chibiRig.parts.find(p=>p.name===a.slot);if(current&&current.bone===a.part.bone&&current.z===a.part.z&&JSON.stringify(current)!==JSON.stringify(a.part))next[a.slot]={...a,name:a.name+' · actor variant',part:current};}
  }
  const compiled=await renderIllustratedPack(pack,next);loaded=id;base=pack;variants=data.variants;selected=null;replacements=next;result=compiled;q('[data-baseline]').value=id;q('[data-pose]').max=Math.max(2,...Object.values(result.rig.animations).map(a=>a.duration));q('[data-pose]').value=0;draw();fields();status(compiled.rig.parts.length+' source-derived parts · '+compiled.rig.bones.length+' joints · ready');}
 async function importPack(doc){let pack;if(doc?.schema==='lightek.illustrated-baseline/1')pack=validateIllustratedPack(doc);else if(doc?.format==='lightek.actor')pack=await illustratedPackFromActor(doc,{family:'illustrated-'+Date.now(),name:doc.character.name+' · illustrated baseline'});else throw Error('Choose an approved .ltkparts pack or layered .ltkactor.');
  // Verify compilability before any durable library write.
  await renderIllustratedPack(pack);const data=await request({action:'import',pack});loaded=data.baseline.id;await list();await use(loaded);}
 q('[data-from-actor]').hidden=!initialActor?.chibiRig||!initialActor.chibiRig.meta?.neutralVisiblePlates;
 q('[data-from-actor]').onclick=()=>run(()=>importPack({format:'lightek.actor',version:1,character:initialActor}));
 q('[data-import]').onchange=e=>run(async()=>{const f=e.target.files[0];if(!f)return;if(f.size>34_000_000)throw Error('Asset pack exceeds 34 MB.');const doc=JSON.parse(await f.text());await importPack(doc);e.target.value='';});
 q('[data-baseline]').onchange=e=>{if(e.target.value)run(()=>use(e.target.value));};
 q('[data-pose]').oninput=draw;
 q('[data-export]').onclick=()=>{if(base)save(base,base.family+'.ltkparts');};
 q('[data-install]').onclick=()=>run(async()=>{if(!result)return;await install(result,q('[data-name]').value.trim()||base.name);close(true);});
 q('[data-photo]').onchange=e=>{const f=e.target.files[0];if(!f)return;if(refURL)URL.revokeObjectURL(refURL);refURL=URL.createObjectURL(f);q('[data-photo-preview]').src=refURL;q('[data-photo-preview]').hidden=false;};
 function close(force=false){if(busy&&!force)return;closed=true;if(refURL)URL.revokeObjectURL(refURL);d.close?.();d.remove();}
 q('[data-cinematic]').hidden=!openCinematic;q('[data-cinematic]').onclick=()=>{if(!busy&&openCinematic){close();openCinematic();}};
 q('[data-wardrobe]').hidden=!openWardrobe;q('[data-wardrobe]').onclick=()=>{if(!busy&&openWardrobe){close();openWardrobe();}};q('[data-close]').onclick=()=>close();d.oncancel=e=>{e.preventDefault();close();};
 fields();run(async()=>{const baselines=await list(),preferred=baselines.find(b=>b.family==='female-benchmark-v1');if(preferred)await use(preferred.id);else if(bundledPack){const bundled=await bundledPack();if(bundled)await importPack(bundled);else if(baselines.length)await use(baselines[0].id);}else if(baselines.length)await use(baselines[0].id);});
}
