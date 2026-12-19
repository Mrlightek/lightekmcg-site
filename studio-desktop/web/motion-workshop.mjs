import {chibiArtSources,drawChibi,sampleTrack,sampleShape,validateChibiRig,installMotion} from './chibi-rig.mjs';
import {mouthShapes,motionLabels} from './performance-library.mjs';
import {userLibrary,saveLibraryEntry,removeLibraryEntry,refreshProductionLibrary} from './local-production-library.mjs';
const clone=v=>JSON.parse(JSON.stringify(v));
const esc=v=>String(v).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const num=(label,id,value,min,max,step)=>'<label>'+label+'<input id="'+id+'" type="number" value="'+value+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
const btn=(t,k)=>'<button type="button" data-motion="'+k+'">'+t+'</button>';
const option=(v,n)=>'<option value="'+esc(v)+'">'+esc(n)+'</option>';
export function mountMotionWorkshop({download,status}){
 const root=document.createElement('section');root.className='production-library-modal';root.id='motion-workshop';root.hidden=true;document.body.append(root);
 let source,rig,images,doc,commit,opener,frame=0,at=0,bone='head',closeup=false,active=false,token=0;
 const $=id=>root.querySelector('#'+id),message=t=>{$('motion-message').textContent=t;};
 function stop(){cancelAnimationFrame(frame);frame=0;if($('motion-play'))$('motion-play').textContent='Play';}
 function close(){token++;stop();root.hidden=true;root.replaceChildren();opener?.focus();active=false;}
 function keys(){return doc.animation.tracks[bone]??{};}
 function refreshLibrary(){
   const entries=userLibrary('motion');$('motion-source').innerHTML='<optgroup label="Actor motions">'+Object.keys(source.animations).map(k=>option('actor:'+k,motionLabels[k]??k)).join('')+'</optgroup><optgroup label="My motions">'+entries.map((d,i)=>option('saved:'+i,d.name)).join('')+'</optgroup>';
 }
 function prepare(candidate){
  const test={...source,animations:{preview:clone(candidate.animation)},clips:[{name:'preview',start:0,duration:candidate.animation.duration+.001}],manual:{}};
  // Clip duration can exceed animation duration and is held by the native player.
  return validateChibiRig(test);
 }
 function update(){const c=$('motion-canvas'),ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);
  const head=rig.bones.find(b=>b.name==='head')?.pivot,sy=closeup&&head?Math.min(c.width/(rig.canvas.w*.40),c.height/(rig.canvas.h*.32)):Math.min(c.width/rig.canvas.w,c.height/rig.canvas.h);
  ctx.save();if(closeup&&head)ctx.translate(c.width/2-head[0]*sy,c.height*.68-head[1]*sy);else ctx.translate((c.width-rig.canvas.w*sy)/2,(c.height-rig.canvas.h*sy)/2);
  drawChibi(ctx,rig,images,rig.canvas.w*sy,rig.canvas.h*sy,at,{guides:$('motion-guides').checked});ctx.restore();
  $('motion-scrub').value=at;$('motion-time').value=at.toFixed(2);
  $('motion-clock').textContent=at.toFixed(2)+' / '+doc.animation.duration.toFixed(2)+' s';
 }
 function inspector(){
  const t=keys(),v=sampleTrack(t.translate,at,[0,0]),s=sampleTrack(t.scale,at,[1,1]),r=sampleTrack(t.rotate,at,[0])[0];
  $('motion-key-fields').innerHTML=num('Rotation (°)','motion-rotate',r.toFixed(2),-180,180,1)+'<div class="production-library-grid">'+num('X (px)','motion-x',v[0].toFixed(2),-400,400,1)+num('Y (px)','motion-y',v[1].toFixed(2),-400,400,1)+num('Scale X','motion-sx',s[0].toFixed(2),.04,3,.01)+num('Scale Y','motion-sy',s[1].toFixed(2),.04,3,.01)+'</div>'+
   (bone==='mouth'&&source.parts.some(p=>p.name==='mouth'&&p.variants)?'<label>Mouth shape<select id="motion-shape">'+mouthShapes.map((v,i)=>option(i,v)).join('')+'</select></label>':'');
  if($('motion-shape'))$('motion-shape').value=sampleShape(t.shape,at);
  $('motion-key-list').innerHTML=Object.entries(t).flatMap(([type,rows])=>rows.map(row=>'<button data-motion="seek-key" data-time="'+row[0]+'">'+esc(type)+' '+row[0].toFixed(2)+'s</button>')).join('');
 }
 function load(d){
  const a=clone(d);
  if(a.referenceHeight&&a.referenceHeight!==source.canvas.h){
    const f=source.canvas.h/a.referenceHeight;for(const v of Object.values(a.animation.tracks))if(v.translate)v.translate=v.translate.map(([t,x,y])=>[t,x*f,y*f]);
  }
  a.referenceHeight=source.canvas.h;rig=prepare(a);doc=a;at=0;stop();
  $('motion-name').value=doc.name;$('motion-duration').value=doc.animation.duration;$('motion-loop').checked=doc.animation.loop;
  $('motion-scrub').max=doc.animation.duration;$('motion-time').max=doc.animation.duration;update();inspector();
 }
 const fresh=()=>({format:'lightek.motion',version:1,name:'my-motion',referenceHeight:source.canvas.h,animation:{duration:2,loop:false,tracks:{}}});
 async function open(options){
  if(active)throw Error('Finish the open motion workshop.');source=validateChibiRig(options.rig);commit=options.commit;opener=document.activeElement;images=new Map();active=true;const generation=++token;
  root.hidden=false;root.innerHTML='<div class="production-library-shell" role="dialog" aria-modal="true" aria-label="Motion workshop"><header><div><h2>Motion workshop</h2><small>'+esc(options.name)+'</small></div>'+btn('Close','close')+'</header><div class="production-library-main"><aside class="production-library-list"><h3>Motion & expression library</h3><label>Choose performance<select id="motion-source"></select></label>'+btn('Load performance','load')+btn('New motion','new')+'<label>Name<input id="motion-name" maxlength="48"></label>'+num('Duration (seconds)','motion-duration',2,.1,120,.05)+'<label class="inline"><input id="motion-loop" type="checkbox"> Loop motion</label>'+btn('Save to my library','save')+btn('Export motion file','export')+btn('Import motion file','import')+btn('Remove saved motion','remove')+'<input id="motion-file" type="file" accept=".ltkmotion,application/json" hidden></aside><article class="production-library-preview"><div class="production-library-stage"><canvas id="motion-canvas" width="640" height="720" aria-label="Animated character"></canvas></div><div class="production-library-transport"><div class="row">'+btn('Play','play').replace('data-motion="play"','id="motion-play" data-motion="play"')+btn('Full body / face','view')+'<label><input type="checkbox" id="motion-guides"> Bones</label><output id="motion-clock"></output></div><input type="range" id="motion-scrub" min="0" max="2" value="0" step=".01" aria-label="Motion timeline"><div id="motion-key-list" class="production-library-keys"></div></div></article><aside class="production-library-controls"><h3>Pose keys</h3><label>Bone<select id="motion-bone">'+source.bones.map(b=>option(b.name,b.name.replace(/_/g,' '))).join('')+'</select></label>'+num('Key time (s)','motion-time',0,0,2,.01)+'<div id="motion-key-fields"></div>'+btn('Set pose key','key')+btn('Delete keys at time','delete-key')+'<p>Scrub, choose a bone, set its pose and add a key. Mouth shapes are actual alternate artwork. Motions can be reused across compatible rigs.</p></aside></div><footer><output id="motion-message">Preparing character…</output><label><input type="checkbox" id="motion-place" checked> Place at playhead</label><button data-motion="apply" class="accent">Apply motion</button></footer></div>';
  try{await Promise.all(chibiArtSources(source).map(async art=>{const img=new Image();img.src=art;await img.decode();images.set(art,img);}));
    if(generation!==token)return;bone=source.bones.some(b=>b.name==='head')?'head':source.bones[0].name;$('motion-bone').value=bone;closeup=false;refreshLibrary();load(fresh());refreshProductionLibrary('motion').then(()=>{if(active&&generation===token)refreshLibrary();}).catch(e=>{if(active&&generation===token)message('Local library unavailable: '+e.message);});message('Choose a motion, or create your own from pose keys.');
  }catch(e){message(e.message);}
 }
 function sync(){doc.name=$('motion-name').value.trim();if(!/^[A-Za-z0-9_-]{1,48}$/.test(doc.name))throw Error('Use a motion name with letters, numbers, dashes or underscores.');
  doc.animation.loop=$('motion-loop').checked;
  const duration=Number($('motion-duration').value);
  if(!Number.isFinite(duration)||duration<.1||duration>120)throw Error('Duration must be 0.1–120 seconds.');
  if(duration!==doc.animation.duration){
   const ratio=duration/doc.animation.duration;for(const tr of Object.values(doc.animation.tracks))for(const rows of Object.values(tr))for(const row of rows)row[0]*=ratio;
   doc.animation.duration=duration;at=Math.min(duration,at);$('motion-scrub').max=duration;$('motion-time').max=duration;
  }
  rig=prepare(doc);
 }
 root.addEventListener('click',async e=>{
  const action=e.target.closest('[data-motion]')?.dataset.motion;if(!action)return;
  try{
   if(action==='close'){close();return;}if(!doc)return;
   if(action==='play'){if(frame){stop();inspector();return;}sync();if(at>=doc.animation.duration)at=0;$('motion-play').textContent='Pause';
    const begin=performance.now()-at*1000;const tick=now=>{const raw=(now-begin)/1000;at=doc.animation.loop?raw%doc.animation.duration:Math.min(raw,doc.animation.duration);update();if(!doc.animation.loop&&at>=doc.animation.duration){stop();inspector();}else frame=requestAnimationFrame(tick);};frame=requestAnimationFrame(tick);return;}
   stop();
   if(action==='new')load(fresh());
   else if(action==='load'){const v=$('motion-source').value;if(v.startsWith('actor:')){const name=v.slice(6);load({format:'lightek.motion',version:1,name,referenceHeight:source.canvas.h,animation:source.animations[name]});}
    else {const d=userLibrary('motion')[Number(v.slice(6))];if(!d)throw Error('Select a saved motion.');load(d);}}
   else if(action==='view'){closeup=!closeup;update();}
   else if(action==='seek-key'){at=Number(e.target.dataset.time);update();inspector();}
   else if(action==='key'){
     sync();at=Math.max(0,Math.min(doc.animation.duration,Number($('motion-time').value)));
     const draft=clone(doc);const target=draft.animation.tracks[bone]??={};
     const fields={rotate:[Number($('motion-rotate').value)],translate:[Number($('motion-x').value),Number($('motion-y').value)],scale:[Number($('motion-sx').value),Number($('motion-sy').value)]};
     if($('motion-shape'))fields.shape=[Number($('motion-shape').value)];
     for(const [kind,v] of Object.entries(fields)){
       const rows=target[kind]??=[],neutral=kind==='scale'?[1,1]:kind==='translate'?[0,0]:[0];
       if(!rows.length&&at>0)rows.push([0,...neutral]);target[kind]=[...rows.filter(r=>Math.abs(r[0]-at)>.0005),[at,...v]].sort((a,b)=>a[0]-b[0]);
     }
     rig=prepare(draft);doc=draft;update();inspector();message('Pose key set at '+at.toFixed(2)+' seconds.');
   }
   else if(action==='delete-key'){for(const [kind,rows] of Object.entries(keys())){const next=rows.filter(r=>Math.abs(r[0]-at)>.005);if(next.length)keys()[kind]=next;else delete keys()[kind];}if(!Object.keys(keys()).length)delete doc.animation.tracks[bone];rig=prepare(doc);update();inspector();}
   else if(action==='remove'){const v=$('motion-source').value;if(!v.startsWith('saved:'))throw Error('Select a saved motion.');const d=userLibrary('motion')[Number(v.slice(6))];await removeLibraryEntry('motion',d.name);refreshLibrary();}
   else if(action==='import')$('motion-file').click();
   else if(['save','export','apply'].includes(action)){sync();if(!Object.keys(doc.animation.tracks).length)throw Error('Add a pose key or load a performance first.');
      if(action==='save'){await saveLibraryEntry('motion',doc);refreshLibrary();message('Motion saved locally.');}
      else if(action==='export')await download(new Blob([JSON.stringify(doc)],{type:'application/json'}),doc.name+'.ltkmotion');
      else {await commit(clone(doc),$('motion-place').checked);close();status('Motion installed on the actor.');}
   }
  }catch(err){message(err.message);}
 });
 root.addEventListener('input',e=>{if(!doc)return;if(e.target.id==='motion-scrub'||e.target.id==='motion-time'){stop();at=Math.max(0,Math.min(doc.animation.duration,Number(e.target.value)));update();inspector();}});
 root.addEventListener('change',async e=>{if(!doc)return;try{
   if(e.target.id==='motion-bone'){bone=e.target.value;inspector();}
   if(e.target.id==='motion-guides')update();
   if(e.target.id==='motion-duration'){sync();update();inspector();}
   if(e.target.id==='motion-file'){const f=e.target.files[0];if(!f)return;if(f.size>2e6)throw Error('Motion file too large.');const data=JSON.parse(await f.text());if(data.format!=='lightek.motion'||data.version!==1)throw Error('Choose a motion file.');load(data);}
 }catch(err){message(err.message);}});
 root.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();close();}});
 return {open,isOpen:()=>active,close};
}
