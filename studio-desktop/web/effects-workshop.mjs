import {effectTypes,effectChannels,newSceneEffect,validateSceneEffect,sampleEffect,effectRecipe,readSceneEffect,setEffectKey,paintSceneEffect} from './scene-effects-library.mjs';
import {userLibrary,saveLibraryEntry,removeLibraryEntry,refreshProductionLibrary} from './local-production-library.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const clone=v=>JSON.parse(JSON.stringify(v));
const opt=(v,n)=>'<option value="'+esc(v)+'">'+esc(n)+'</option>';
const btn=(t,k)=>'<button type="button" data-effect="'+k+'">'+t+'</button>';
const num=(label,id,val,min,max,step)=>'<label>'+label+'<input id="'+id+'" type="number" value="'+val+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
export function mountEffectsWorkshop({download,status}){
 const root=document.createElement('section');root.id='effects-workshop';root.className='production-library-modal';root.hidden=true;document.body.append(root);
 let effect,at=0,source,commit,opener,background,frame=0,active=false,selectedChannel='x';
 const $=id=>root.querySelector('#'+id),message=t=>$('effect-message').textContent=t;
 function stop(){cancelAnimationFrame(frame);frame=0;if($('effect-play'))$('effect-play').textContent='Play';}
 function close(){stop();active=false;root.hidden=true;root.replaceChildren();opener?.focus();}
 function render(){
  const c=$('effect-preview'),ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);ctx.fillStyle='#111a27';ctx.fillRect(0,0,c.width,c.height);
  if(background)ctx.drawImage(background,0,0,c.width,c.height);
  if(effect)paintSceneEffect(ctx,{...effect,start:0},at,c.width,c.height);
  $('effect-scrub').value=at;$('effect-clock').textContent=at.toFixed(2)+' / '+effect.duration.toFixed(2)+' s';
 }
 function refreshLibrary(){
  $('effect-source').innerHTML='<optgroup label="Studio effects">'+Object.entries(effectTypes).map(([k,v])=>opt('built:'+k,v.label)).join('')+'</optgroup><optgroup label="My effects">'+userLibrary('effect').map((d,i)=>opt('saved:'+i,d.name)).join('')+'</optgroup><optgroup label="Effects on this scene">'+source.effects.map((d,i)=>opt('scene:'+i,d.name+' · '+d.start.toFixed(2)+'s')).join('')+'</optgroup>';
 }
 function controls(){
  $('effect-key-fields').innerHTML=Object.entries(effectChannels).map(([k,[min,max]])=>num(k[0].toUpperCase()+k.slice(1),'effect-key-'+k,sampleEffect(effect.tracks[k],at).toFixed(3),min,max,k==='rotation'?1:.01)).join('');
  $('effect-key-list').innerHTML=effect.tracks[selectedChannel].map(r=>'<button data-effect="seek-key" data-time="'+r[0]+'">'+r[0].toFixed(2)+'s · '+r[1].toFixed(2)+'</button>').join('');
 }
 function load(v){
  stop();effect=validateSceneEffect(clone(v));at=0;$('effect-name').value=effect.name;$('effect-start').value=effect.start;$('effect-duration').value=effect.duration;$('effect-color').value=effect.color;$('effect-count').value=effect.count;$('effect-speed').value=effect.speed;$('effect-seed').value=effect.seed;$('effect-text').value=effect.text;$('effect-scrub').max=effect.duration;render();controls();
 }
 function sync(){
  const next=clone(effect),duration=Number($('effect-duration').value);
  if(duration!==effect.duration){for(const rows of Object.values(next.tracks))for(const row of rows)row[0]*=duration/effect.duration;next.duration=duration;}
  Object.assign(next,{name:$('effect-name').value.trim(),start:Number($('effect-start').value),color:$('effect-color').value,count:Number($('effect-count').value),speed:Number($('effect-speed').value),seed:Number($('effect-seed').value),text:$('effect-text').value});
  effect=validateSceneEffect(next);at=Math.min(effect.duration,at);$('effect-scrub').max=effect.duration;
 }
 function open(options){
   if(active)throw Error('Finish the open effects workshop.');source={...options,effects:clone(options.effects??[])};commit=options.commit;opener=document.activeElement;background=options.background;active=true;root.hidden=false;
   root.innerHTML='<div class="production-library-shell" role="dialog" aria-modal="true" aria-label="Graphics and effects workshop"><header><div><h2>Graphics & effects workshop</h2><small>'+esc(options.name)+'</small></div>'+btn('Close','close')+'</header><div class="production-library-main"><aside class="production-library-list"><h3>Effects library</h3><label>Recipe<select id="effect-source"></select></label>'+btn('Load effect','load')+btn('New effect','new')+'<label>Name<input id="effect-name" maxlength="64"></label>'+num('Start in scene (s)','effect-start',options.start,0,600,.05)+num('Duration (s)','effect-duration',3,.1,120,.05)+'<label>Colour<input type="color" id="effect-color"></label>'+num('Particle / strand count','effect-count',9,1,128,1)+num('Motion speed','effect-speed',.65,0,3,.05)+num('Seed','effect-seed',812,0,999999,1)+'<label>Title text<input id="effect-text" maxlength="80"></label>'+btn('Save to my library','save')+btn('Export effect file','export')+btn('Import effect file','import')+btn('Remove saved effect','remove-saved')+'<input type="file" id="effect-file" accept=".ltkeffect,application/json" hidden></aside><article class="production-library-preview"><div class="production-library-stage"><canvas id="effect-preview" width="960" height="540" aria-label="Scene effect preview"></canvas></div><div class="production-library-transport"><div class="row">'+btn('Play','play').replace('data-effect="play"','id="effect-play" data-effect="play"')+'<output id="effect-clock"></output><label>Track <select id="effect-channel">'+Object.keys(effectChannels).map(k=>opt(k,k)).join('')+'</select></label></div><input id="effect-scrub" type="range" min="0" max="3" step=".01" value="0" aria-label="Effect timeline"><div id="effect-key-list" class="production-library-keys"></div></div></article><aside class="production-library-controls"><h3>Motion keyframes</h3><p>Drag the effect on its preview to set an X/Y key, or edit the properties at the current frame.</p><div id="effect-key-fields" class="production-library-grid"></div>'+btn('Set keys at playhead','key')+btn('Delete track key at playhead','delete-key')+'<p>Position, scale, opacity, intensity and rotation interpolate between real keys. Create a stack of effects by adding multiple recipes to the scene.</p>'+btn('Remove effect from scene','remove-scene')+'</aside></div><footer><output id="effect-message">Choose a recipe and customize its motion.</output><button data-effect="apply" class="accent">Apply to scene</button></footer></div>';
   refreshProductionLibrary('effect').then(()=>{if(active)refreshLibrary();}).catch(e=>{if(active)message('Local library unavailable: '+e.message);});
   refreshLibrary();load(source.effects.find(e=>e.id===options.editId)??{...newSceneEffect('energy',options.id()),start:options.start});
 }
 root.addEventListener('click',async e=>{
  const action=e.target.closest('[data-effect]')?.dataset.effect;if(!action||!active)return;
  try{
    if(action==='close'){close();return;}
    if(action==='play'){if(frame){stop();controls();return;}sync();if(at>=effect.duration)at=0;const started=performance.now()-at*1000;$('effect-play').textContent='Pause';const animate=now=>{at=Math.min(effect.duration,(now-started)/1000);render();if(at>=effect.duration){stop();controls();}else frame=requestAnimationFrame(animate);};frame=requestAnimationFrame(animate);return;}
    stop();
    if(action==='new'||action==='load'){const v=$('effect-source').value;
      if(action==='new'||v.startsWith('built:'))load({...newSceneEffect(v.startsWith('built:')?v.slice(6):effect.kind,source.id()),start:source.start});
      else if(v.startsWith('saved:'))load({...readSceneEffect(userLibrary('effect')[Number(v.slice(6))]),id:source.id(),start:source.start});
      else load(source.effects[Number(v.slice(6))]);
    }else if(action==='seek-key'){at=Number(e.target.dataset.time);render();controls();}
    else if(action==='key'){sync();let next=effect;for(const channel of Object.keys(effectChannels))next=setEffectKey(next,channel,at,Number($('effect-key-'+channel).value));effect=next;render();controls();message('Effect keys set at '+at.toFixed(2)+'s.');}
    else if(action==='delete-key'){const next=clone(effect),rows=next.tracks[selectedChannel].filter(r=>Math.abs(r[0]-at)>.005);if(!rows.length)throw Error('Keep at least one key on a track.');next.tracks[selectedChannel]=rows;effect=validateSceneEffect(next);render();controls();}
    else if(action==='import')$('effect-file').click();
    else if(action==='remove-saved'){const v=$('effect-source').value;if(!v.startsWith('saved:'))throw Error('Choose a saved effect.');await removeLibraryEntry('effect',userLibrary('effect')[Number(v.slice(6))].name);refreshLibrary();}
    else if(action==='remove-scene'){if(!source.effects.some(d=>d.id===effect.id))throw Error('Load an effect from this scene first.');await commit(effect,true);close();status('Effect removed from scene.');}
    else if(['save','export','apply'].includes(action)){sync();const doc=effectRecipe(effect);if(action==='save'){await saveLibraryEntry('effect',doc);refreshLibrary();message('Custom effect saved locally.');}else if(action==='export')await download(new Blob([JSON.stringify(doc)],{type:'application/json'}),effect.name.replace(/[^a-zA-Z0-9_-]/g,'-')+'.ltkeffect');else{await commit(effect,false);close();status('Editable effect applied to scene.');}}
  }catch(err){message(err.message);}
 });
 root.addEventListener('input',e=>{if(!active)return;if(e.target.id==='effect-scrub'){stop();at=Number(e.target.value);render();controls();}});
 root.addEventListener('change',async e=>{if(!active)return;try{
  if(e.target.id==='effect-channel'){selectedChannel=e.target.value;controls();}
  else if(e.target.id==='effect-file'){const f=e.target.files[0];if(!f)return;if(f.size>1e6)throw Error('Effect file too large.');load({...readSceneEffect(JSON.parse(await f.text())),id:source.id(),start:source.start});}
  else if(['effect-duration','effect-color','effect-count','effect-speed','effect-seed','effect-text'].includes(e.target.id)){sync();render();controls();}
 }catch(err){message(err.message);}});
 // Direct placement writes real keyed coordinates. Object-fit letterboxing
 // is accounted for even when the window is narrow.
 let drag=null;
 function place(e,c){const r=c.getBoundingClientRect(),s=Math.min(r.width/c.width,r.height/c.height);const x=(e.clientX-r.x-(r.width-c.width*s)/2)/(c.width*s),y=(e.clientY-r.y-(r.height-c.height*s)/2)/(c.height*s);if(x<0||x>1||y<0||y>1)return;effect=setEffectKey(setEffectKey(effect,'x',at,x),'y',at,y);render();controls();}
 root.addEventListener('pointerdown',e=>{if(e.target.id!=='effect-preview'||e.button!==0||!active)return;stop();drag=e.pointerId;e.target.setPointerCapture?.(drag);place(e,e.target);});
 root.addEventListener('pointermove',e=>{if(drag===e.pointerId&&active&&e.target.id==='effect-preview')place(e,e.target);});
 root.addEventListener('pointerup',()=>{drag=null;});root.addEventListener('pointercancel',()=>{drag=null;});
 root.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();close();}});
 return {open,isOpen:()=>active,close};
}
