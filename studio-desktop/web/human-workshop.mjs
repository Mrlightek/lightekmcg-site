import {applyCharacterSource,selectedCPUOptions} from './chibi-library.mjs';
import {humanBrushes,humanSurfaceLayers} from './human-surface.mjs';
import {bodies,partOptions} from './anatomy-library.mjs';
import {userLibrary,saveLibraryEntry,removeLibraryEntry,refreshProductionLibrary,characterSourceCatalog,saveCharacterCPURecipe,localCharacterStills,fetchCharacterStill,generateCharacterStill,fetchOriginalCharacterTemplate} from './local-production-library.mjs';
import {motionLabels} from './performance-library.mjs';
// Node-based character authoring workspace; previews are compiled locally
// from the same graph that is committed into the native character asset.
import {newHumanGraph,emptyHumanGraph,humanAppearance,humanSurfaceEdit,humanComponents,humanEdit,humanEditAnatomy,humanSetPart,humanConnect,addHumanVariant,addHumanComponent,removeHumanNode,moveHumanNode,validateHumanGraph} from './human-character-graph.mjs';
import {cloneComposition} from './typed-composition.mjs';
import {anatomyRegions,anatomyCage,deformAnatomyPoint} from './human-anatomy.mjs';
import {previewHuman,compileHuman,humanPreviewAnatomy,humanPreviewFrame,humanSurfacePoint} from './human-character-painter.mjs';
import {drawChibi,validateChibiRig,chibiArtSources} from './chibi-rig.mjs';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={body:'Body',face:'Face',skin:'Skin',hair:'Hair',wardrobe:'Wardrobe',light:'Lighting',motion:'Motion'};
const typed=id=>'human.'+id;
const btn=(label,action,attrs='')=>'<button type="button" data-human="'+action+'" '+attrs+'>'+escape(label)+'</button>';
function fieldMarkup(k,f,v){
 const label=escape(f.label),id='human-field-'+k;
 if(f.kind==='range')return '<label for="'+id+'"><span>'+label+'<output data-human-value="'+k+'">'+v+'</output></span><input id="'+id+'" data-param="'+k+'" type="range" min="'+f.min+'" max="'+f.max+'" step="'+f.step+'" value="'+v+'"></label>';
 if(f.kind==='color')return '<label for="'+id+'"><span>'+label+'<output data-human-value="'+k+'">'+escape(v.toUpperCase())+'</output></span><input id="'+id+'" data-param="'+k+'" type="color" value="'+escape(v)+'"></label>';
 return '<label for="'+id+'"><span>'+label+'</span><select id="'+id+'" data-param="'+k+'">'+f.values.map(([id,title])=>'<option value="'+escape(id)+'" '+(id===v?'selected':'')+'>'+escape(title)+'</option>').join('')+'</select></label>';
}
export function mountHumanWorkshop(root,{download,status=()=>{}}){
 let sourceEntries=[],current=null,undo=[],redo=[],selected='face',closeup=false,previewTask=0,busy=false,animFrame=0,previewGeneration=0,drag=null,zoom=1,anatomyEdit=true,feature=null,cageDrag=null,playing=false,surfaceEdit=false,strokeDrag=null;
 const $=id=>root.querySelector('#'+id),graph=()=>current.graph;
 const title=n=>n.type==='assemble'?'Character output':humanComponents[n.type].title+(n.id===n.type?'':' · '+n.id.split('_').pop());
 function open(options){
  sourceEntries=[];
  if(!root.hidden)throw Error('Finish the open character composition first.');
  current={name:options.name??'New character',graph:cloneComposition(options.graph??newHumanGraph(options.template)),commit:options.commit,rigStill:options.rigStill,rigTemplate:options.rigTemplate,importTemplate:options.importTemplate,editing:!!options.editing,opener:document.activeElement};
  validateHumanGraph(graph(),true);undo=[];redo=[];initial=null;selected='face';closeup=false;anatomyEdit=true;feature=null;cageDrag=null;playing=false;surfaceEdit=false;strokeDrag=null;zoom=window.innerWidth<1170?.8:1;
  root.hidden=false;root.innerHTML='<div class="human-workshop-shell" role="dialog" aria-modal="true" aria-labelledby="human-workshop-title">'+
    '<header class="human-workshop-header"><div><p>Characters / Visual composition</p><h2 id="human-workshop-title">'+escape(current.name)+'</h2></div><label class="human-name">Character name<input id="human-name" maxlength="55" value="'+escape(current.name)+'"></label>'+
    '<div class="human-header-actions">'+btn('Undo','undo')+btn('Redo','redo')+btn('Save recipe','save-recipe')+btn('Open recipe','load-recipe')+
    btn('Cancel','close')+btn(current.editing?'Apply to character':'Add to cast','commit','class="accent"')+'</div></header>'+
    '<div class="human-workshop-main"><section class="human-graph-panel"><header><div><h3>Character composition</h3><small>Connect components to build the character.</small></div><label>Zoom <select id="human-zoom"><option value=".8" '+(zoom===.8?'selected':'')+'>80%</option><option value="1" '+(zoom===1?'selected':'')+'>100%</option><option value="1.2">120%</option></select></label></header>'+
    '<div class="human-foundation"><label>Foundation<select id="human-foundation">'+Object.entries(bodies).map(([key,b])=>'<option value="'+key+'" '+(graph().template===key?'selected':'')+'>'+escape(b.label)+'</option>').join('')+'</select></label>'+btn('Use foundation','foundation')+'</div>'+
    '<div class="human-component-library"><label>Component<select id="human-component-library">'+
    Object.entries(humanComponents).map(([k,v])=>'<option value="'+k+'">'+escape(v.title)+'</option>').join('')+'</select></label>'+
    btn('Add node','add-component')+btn('Start empty','empty')+'</div>'+
    '<details class="human-source-library"><summary>Character source library</summary><div class="human-source-controls"><label>Chibi source library<select id="human-chibi-source" aria-label="Chibi source library"><option value="">Loading local library…</option></select></label>'+btn('Use source','source-apply','disabled')+btn('Save CPU recipe','source-save')+btn('Export CPU recipe','source-export')+(current.rigTemplate?btn('Use original Chibi rig','source-template','hidden')+btn('Import original Chibi ZIP','source-import')+'<input id="human-source-zip" type="file" accept=".zip,application/zip" hidden>':'')+(current.rigStill?btn('Generate & rig locally','source-generate')+'<label>Existing local still<select id="human-local-still"><option value="">Choose a saved artwork…</option></select></label>'+btn('Rig saved artwork','source-rig','disabled'):'')+'<small id="human-chibi-note" role="status"></small></div></details>'+
    '<div id="human-graph-scroll" tabindex="0" aria-label="Character composition graph"><div id="human-graph-space"><svg id="human-wires" aria-hidden="true"></svg><div id="human-nodes"></div></div></div>'+
    '<footer><span class="human-port-key"></span> Typed component connection <span id="human-graph-status"></span></footer></section>'+
    '<section class="human-preview-panel"><header><div><h3>Character preview</h3><small id="human-preview-state">Local render</small></div><div>'+btn('Full body','full','aria-pressed="true"')+btn('Close-up','closeup','aria-pressed="false"')+btn('Edit anatomy','anatomy','aria-pressed="true"')+btn('Paint details','surface','aria-pressed="false"')+btn('Remove skin map','remove-map','hidden')+btn('Cinematic artwork','appearance','aria-pressed="'+String(graph().appearance==='cinematic')+'"')+'</div></header>'+
    '<div class="human-preview-stage"><canvas id="human-preview" width="540" height="820" aria-label="Rendered character preview"></canvas><svg id="human-anatomy-overlay" viewBox="0 0 540 820" preserveAspectRatio="xMidYMid meet" aria-label="Direct anatomy editor"></svg></div><div id="human-anatomy-tools"><label>Part<select id="human-feature" aria-label="Select anatomical feature"></select></label><button type="button" data-human="reset-feature" disabled>Reset part</button><label id="human-part-library-label">Shape<select id="human-part-library" aria-label="Anatomy component"></select></label><div class="human-part-actions"><input id="human-part-name" aria-label="Reusable part name" maxlength="64" placeholder="Part name"><button type="button" data-human="save-part">Save part</button><button type="button" data-human="remove-part">Remove saved</button><button type="button" data-human="export-part">Export part</button><button type="button" data-human="import-part">Import part</button><input id="human-part-file" type="file" accept=".ltkanatomy,application/json" hidden></div><small id="human-anatomy-help">Select a body part or zoom in to sculpt the face.</small></div>'+
    '<div id="human-surface-tools" hidden><label>Layer<select id="human-surface-layer">'+Object.entries(humanSurfaceLayers).map(([id,v])=>'<option value="'+id+'">'+escape(v[1])+'</option>').join('')+'</select></label><label>Brush<select id="human-brush">'+Object.entries(humanBrushes).map(([id,v])=>'<option value="'+id+'">'+escape(v)+'</option>').join('')+'</select></label><label>Colour<input id="human-brush-color" type="color" value="#bc7958"></label><label>Size<input id="human-brush-size" type="range" min="1" max="60" value="8"></label><label>Opacity<input id="human-brush-opacity" type="range" min=".05" max="1" step=".05" value=".55"></label>'+btn('Clear layer marks','clear-surface')+'<small>Paint directly on the selected layer; Undo removes a stroke.</small></div><footer><label>Motion<select id="human-motion">'+Object.entries(motionLabels).map(([key,label])=>'<option value="'+key+'">'+escape(label)+'</option>').join('')+'</select></label>'+btn('Preview motion','motion')+'<span id="human-performance-status"></span></footer></section>'+
    '<section class="human-inspector"><header><h3>Component inspector</h3><small>Changes update the real render.</small></header><div id="human-inspector-body"></div></section></div>'+
    '<footer class="human-workshop-footer"><output id="human-status" role="status">Ready · local painted character draft</output><span>All artwork and rigging generated on this device.</span></footer>'+
    '<input type="file" id="human-recipe-file" accept=".ltkcharacter,application/json" hidden></div>';
  renderGraph();renderInspector();draw();$('human-name').focus();
  const draft=current;characterSourceCatalog().then(entries=>{
   if(current!==draft||root.hidden)return;
   sourceEntries=entries.filter(r=>typeof r.data?.prompt==='string');
   const original=root.querySelector('[data-human="source-template"]');if(original)original.hidden=!entries.some(r=>r.id==='chibi:character:original-sample');
   const picker=$('human-chibi-source');picker.innerHTML='<option value="">Choose character source…</option>'+
    [...new Set(sourceEntries.map(r=>r.data.category))].map(category=>'<optgroup label="'+escape(category.replaceAll('_',' '))+'">'+
      sourceEntries.filter(r=>r.data.category===category).map(r=>'<option value="'+escape(r.id)+'">'+escape(r.name)+(r.data.native?' · editable adaptation':' · recipe only')+'</option>').join('')+'</optgroup>').join('');
   $('human-chibi-note').textContent='Original source recipes · choose an item to see how it can be used.';
  }).catch(e=>{if(current===draft)$('human-chibi-note').textContent=e.message;});
  if(current.rigStill)localCharacterStills().then(stills=>{
    if(current!==draft||root.hidden)return;
    $('human-local-still').innerHTML='<option value="">Choose a saved artwork…</option>'+stills.map(x=>'<option value="'+escape(x.id)+'">'+escape(x.name??'Saved still')+'</option>').join('');
  }).catch(()=>{});
  refreshProductionLibrary('anatomy').then(()=>{if(current===draft&&!root.hidden)queueDraw();}).catch(e=>{if(current===draft)setMessage('Local library unavailable: '+e.message,true);});
 }
 function setMessage(message,error=false){const o=$('human-status');if(o){o.textContent=message;o.classList.toggle('human-error',error);}}
 function disposeMotion(){
  previewGeneration++;cancelAnimationFrame(animFrame);animFrame=0;playing=false;
  const el=root.querySelector('[data-human="motion"]');if(el)el.textContent='Preview motion';
  if($('human-performance-status'))$('human-performance-status').textContent='';
 }
 function close(){
  if(busy)return;disposeMotion();cancelAnimationFrame(previewTask);root.hidden=true;const opener=current?.opener;current=null;root.replaceChildren();opener?.focus();
 }
 function history(next){
  validateHumanGraph(next);undo.push(cloneComposition(graph()));if(undo.length>60)undo.shift();redo=[];current.graph=next;
  disposeMotion();renderGraph();renderInspector();queueDraw();
 }
 function updateHistoryButtons(){
  root.querySelector('[data-human="undo"]').disabled=!undo.length;
  root.querySelector('[data-human="redo"]').disabled=!redo.length;
 }
 function renderGraph(){
  const doc=graph(),maxW=Math.max(440,...doc.nodes.map(n=>n.position[0]+(n.type==='assemble'?168:208)+16)),
    maxH=Math.max(574,...doc.nodes.map(n=>n.position[1]+(n.type==='assemble'?252:65)+16));
  const space=$('human-graph-space');space.style.width=maxW*zoom+'px';space.style.height=maxH*zoom+'px';
  $('human-wires').setAttribute('viewBox','0 0 '+maxW+' '+maxH);$('human-wires').style.width=maxW*zoom+'px';$('human-wires').style.height=maxH*zoom+'px';
  const nodeFor=id=>doc.nodes.find(n=>n.id===id);
  const ports=Object.keys(humanComponents);
  $('human-wires').innerHTML=doc.edges.map(e=>{
    const from=nodeFor(e.from.node),to=nodeFor(e.to.node),x=from.position[0]+208,y=from.position[1]+40,
      ex=to.position[0],ey=to.position[1]+42+ports.indexOf(e.to.port)*27,dx=Math.max(25,Math.abs(ex-x)*.55);
    return '<path d="M '+x+' '+y+' C '+(x+dx)+' '+y+' '+(ex-dx)+' '+ey+' '+ex+' '+ey+'" />';
  }).join('');
  $('human-nodes').innerHTML=doc.nodes.map(n=>{
    const active=n.id===selected,style='left:'+n.position[0]*zoom+'px;top:'+n.position[1]*zoom+'px;transform:scale('+zoom+')';
    if(n.type==='assemble')return '<article class="human-node human-output '+(active?'selected':'')+'" data-node="'+n.id+'" style="'+style+'">'+
      '<button class="human-grip" data-human="select" data-id="'+n.id+'" title="Select or drag to move">Character output</button>'+
      ports.map(k=>'<button type="button" class="human-input-port" data-input-port="'+k+'" data-human="port" aria-label="Configure '+labels[k]+' connection"><i class="human-socket '+(doc.edges.some(e=>e.to.port===k)?'wired':'')+'"></i>'+labels[k]+'<small>'+escape(typed(k))+'</small></button>').join('')+
      '<p>Editable 2.5D rig</p></article>';
    const wired=doc.edges.some(e=>e.from.node===n.id),v=n.params,summary=n.type==='face'?v.age+' years':n.type==='body'?v.height.toFixed(2)+' m · '+Math.round(v.build*100)+'%':n.type==='skin'?v.tone:n.type==='hair'?humanComponents.hair.fields.style.values.find(([k])=>k===v.style)?.[1]:n.type==='wardrobe'?humanComponents.wardrobe.fields.pattern.values.find(([k])=>k===v.pattern)?.[1]:n.type==='light'?Math.round(v.strength*100)+'% key':Math.round(v.pace*100)+'% speed';
    return '<article data-node="'+escape(n.id)+'" style="'+style+'" class="human-node '+(active?'selected':'')+'"><button class="human-grip" data-human="select" data-id="'+escape(n.id)+'" title="Select or drag to move">'+escape(title(n))+'</button>'+
      '<div class="human-node-meta"><span>'+escape(summary)+'</span><button class="human-source-port '+(wired?'wired':'')+'" draggable="true" data-source="'+escape(n.id)+'" data-human="wire" aria-label="Connect '+escape(title(n))+' output" title="Drag to matching output input or select to connect"><i class="human-socket '+(wired?'wired':'')+'"></i></button></div></article>';
  }).join('');
  $('human-graph-status').textContent=doc.edges.length+' / 7 inputs';
  updateHistoryButtons();
  const removeMap=root.querySelector('[data-human="remove-map"]');
  if(removeMap)removeMap.hidden=!doc.skinMap;
  root.querySelector('[data-human="appearance"]')?.setAttribute('aria-pressed',String(doc.appearance==='cinematic'));
 }
 function renderInspector(){
  const n=graph().nodes.find(n=>n.id===selected)??graph().nodes[0];selected=n.id;
  const target=$('human-inspector-body');
  if(n.type==='assemble'){
    target.innerHTML='<h2>Character output</h2><p>Choose the source of each typed input. Disconnecting blocks the rig output.</p>'+
     Object.entries(humanComponents).map(([id,component])=>{
       const connected=graph().edges.find(e=>e.to.port===id)?.from.node;
       return '<label>'+escape(component.title)+'<select data-connect="'+id+'" aria-label="'+escape(component.title)+' source"><option value="">Disconnected</option>'+
         graph().nodes.filter(n=>n.type===id).map(n=>'<option value="'+escape(n.id)+'" '+(n.id===connected?'selected':'')+'>'+escape(title(n))+'</option>').join('')+'</select></label>';
     }).join('');
  }else{
    const wired=graph().edges.some(e=>e.from.node===n.id);
    const component=humanComponents[n.type],part=anatomyRegions.find(r=>r.id===feature&&r.group===n.type);
    const direct=part&&wired?'<div class="human-direct-part"><strong>'+escape(part.label)+'</strong><small>Move the center or reshape individual points in the preview. Nearby tissue blends with the edit.</small></div>':'';
    target.innerHTML='<div class="human-component-title"><span>'+escape(typed(n.type))+'</span><h2>'+escape(title(n))+'</h2></div>'+direct+
     Object.entries(component.fields).map(([k,f])=>fieldMarkup(k,f,n.params[k]??f.value)).join('')+
     '<div class="human-component-actions">'+btn(wired?'Connected to output':'Connect to output','connect-selected',wired?'disabled':'')+
      btn('Duplicate component','duplicate')+btn('Remove component','remove-variant')+'</div>'+
      (wired?'<p>This component drives the current character.</p>':'<p>Connect this variant to the matching input to use it.</p>');
  }
 }
 function selectFeature(id){
  const region=anatomyRegions.find(r=>r.id===id);if(!region)return;
  disposeMotion();feature=id;anatomyEdit=true;closeup=region.group==='face';
  selected=graph().edges.find(e=>e.to.port===region.group)?.from.node??'assemble';
  root.querySelector('[data-human="full"]').setAttribute('aria-pressed',String(!closeup));
  root.querySelector('[data-human="closeup"]').setAttribute('aria-pressed',String(closeup));
  root.querySelector('[data-human="anatomy"]').setAttribute('aria-pressed','true');
  renderGraph();renderInspector();draw();$('human-anatomy-overlay').querySelector('[data-anatomy-handle="center"]')?.focus();
 }
 function renderAnatomy(regions=[]){
  const overlay=$('human-anatomy-overlay'),tools=$('human-anatomy-tools'),picker=$('human-feature');
  if(!overlay)return;
  const visible=anatomyEdit&&!surfaceEdit&&!playing&&regions.length>0;
  overlay.style.display=visible?'':'none';tools.hidden=!anatomyEdit||surfaceEdit;$('human-surface-tools').hidden=!surfaceEdit;
  picker.innerHTML='<option value="">Select a part…</option>'+anatomyRegions.filter(r=>r.group===(closeup?'face':'body')).map(r=>'<option value="'+r.id+'">'+escape(r.label)+'</option>').join('');
  if(!closeup)picker.innerHTML+='<option value="eye_l">Face (close-up)</option>';
  picker.value=feature??'';picker.disabled=!visible;
  const region=regions.find(r=>r.id===feature),cage=region&&anatomyCage(regions,feature);
  const source=region&&graph().nodes.find(n=>n.id===graph().edges.find(e=>e.to.port===region.group)?.from.node);
  root.querySelector('[data-human="reset-feature"]').disabled=!visible||!source||!Object.keys(source.params.geometry?.[feature]??{}).length;
  const lib=$('human-part-library'),entries=userLibrary('anatomy').filter(d=>d.region===feature);
  lib.disabled=!visible||!region;lib.innerHTML=region?Object.entries(partOptions(feature)).map(([key,opt])=>'<option value="'+key+'">'+escape(opt.label)+'</option>').join('')+entries.map((d,i)=>'<option value="saved:'+i+'">'+escape(d.name)+' (saved)</option>').join(''):'<option>Select a part first</option>';
  lib.value=source?.params.parts?.[feature]??'classic';
  root.querySelector('[data-human="save-part"]').disabled=!visible||!region;
  root.querySelector('[data-human="remove-part"]').disabled=!entries.length;
  $('human-anatomy-help').textContent=!visible?'Connect all nodes and pause motion to edit.':cage?cage.label+' · drag center to move, outer points to reshape.':'Select a part on the artwork or from the list.';
  if(!visible){overlay.innerHTML='';return;}
  const relevant=regions.filter(r=>r.group===(closeup?'face':'body'));
  if(!closeup) relevant.push({...regions.find(r=>r.id==='eye_l'),label:'Face (close-up)'});
  const marker=(r)=>{
   const [x,y]=deformAnatomyPoint(regions,r.x,r.y),label=escape(r.label);
   return '<g class="human-feature-pin" tabindex="0" role="button" aria-label="Select '+label+'" data-anatomy-feature="'+r.id+'"><title>'+label+'</title><circle cx="'+x+'" cy="'+y+'" r="12" class="human-feature-hit"/><circle cx="'+x+'" cy="'+y+'" r="4" class="human-feature-dot"/></g>';
  };
  const focused=document.activeElement?.dataset?.anatomyHandle;
  overlay.innerHTML=relevant.filter(r=>r.id!==feature).map(marker).join('');
  if(cage&&relevant.some(r=>r.id===feature)){
    const h=cage.handles,ring=['nw','n','ne','e','se','s','sw','w','nw'];
    overlay.innerHTML+='<polyline class="human-cage-outline" points="'+ring.map(k=>h[k].join(',')).join(' ')+'"/>'+
      '<path class="human-cage-guides" d="M'+h.n.join(' ')+' L'+h.s.join(' ')+' M'+h.w.join(' ')+' L'+h.e.join(' ')+'"/>'+
      Object.entries(h).map(([k,[x,y]])=>'<g role="button" tabindex="0" data-anatomy-handle="'+k+'" class="human-cage-point '+(k==='center'?'human-cage-center':'')+'" aria-label="'+(k==='center'?'Move ': 'Reshape '+k+' of ')+escape(cage.label)+'"><circle class="human-feature-hit" cx="'+x+'" cy="'+y+'" r="'+(k==='center'?13:9)+'"/><circle class="human-cage-dot" cx="'+x+'" cy="'+y+'" r="'+(k==='center'?5:3.8)+'"/></g>').join('');
  }
  if(focused)overlay.querySelector('[data-anatomy-handle="'+focused+'"]')?.focus();
 }
 function draw(){
  if(!current||root.hidden||busy)return;
  const state=$('human-preview-state'),button=root.querySelector('[data-human="commit"]'),motion=root.querySelector('[data-human="motion"]');
  try{previewHuman(graph(),$('human-preview'),{closeup});state.textContent='Local render · current';button.disabled=false;motion.disabled=false;
     renderAnatomy(humanPreviewAnatomy(graph(),$('human-preview'),{closeup}));setMessage(graph().appearance==='cinematic'?'Ready · cinematic surface and editable anatomy':'Ready · legacy painted character');}
  catch(e){const c=$('human-preview');c.getContext('2d').clearRect(0,0,c.width,c.height);
     renderAnatomy();state.textContent='Output unavailable';button.disabled=true;motion.disabled=true;setMessage(e.message,true);}
 }
 function queueDraw(){cancelAnimationFrame(previewTask);previewTask=requestAnimationFrame(draw);}
 function setView(v){
   closeup=v;feature=null;renderInspector();root.querySelector('[data-human="full"]').setAttribute('aria-pressed',String(!v));root.querySelector('[data-human="closeup"]').setAttribute('aria-pressed',String(v));
   disposeMotion();queueDraw();
 }
 async function playMotion(){
  if(animFrame||playing){disposeMotion();draw();return;}
  playing=true;renderAnatomy();
  const generation=++previewGeneration;
  try{
   const compiled=compileHuman(graph()),rig=compiled.rig,name=$('human-motion').value,anim=rig.animations[name];
   rig.clips=[{name,start:0,duration:anim.duration}];validateChibiRig(rig);
   const images=new Map();
   await Promise.all(chibiArtSources(rig).map(async art=>{const i=new Image();i.src=art;await i.decode();images.set(art,i);}));
   if(!current||generation!==previewGeneration)return;
   const canvas=$('human-preview'),ctx=canvas.getContext('2d'),start=performance.now();
   root.querySelector('[data-human="motion"]').textContent='Stop motion';$('human-performance-status').textContent=name;
   function tick(now){
    if(!current||generation!==previewGeneration)return;
    let t=(now-start)/1000%anim.duration;
    ctx.clearRect(0,0,canvas.width,canvas.height);ctx.save();
    const frame=humanPreviewFrame(graph(),canvas,closeup);
    ctx.translate(frame.ox,frame.oy);ctx.scale(frame.scale/1.35,frame.scale/1.35);
    drawChibi(ctx,rig,images,rig.canvas.w,rig.canvas.h,t);
    ctx.restore();animFrame=requestAnimationFrame(tick);
   }
   animFrame=requestAnimationFrame(tick);
  }catch(e){playing=false;draw();setMessage(e.message,true);}
 }
 function setBusy(flag){
  busy=flag;root.classList.toggle('human-busy',flag);
  for(const el of root.querySelectorAll('button,input,select'))el.disabled=flag;
  if(!flag){updateHistoryButtons();renderInspector();const apply=root.querySelector('[data-human="source-apply"]'),rig=root.querySelector('[data-human="source-rig"]');if(apply)apply.disabled=!$('human-chibi-source').value;if(rig)rig.disabled=!$('human-local-still').value;}
 }
 root.addEventListener('click',async e=>{
  const b=e.target.closest('[data-human]');if(!b||!current||busy)return;
  const key=b.dataset.human;
  try{
   if(key==='select'){selected=b.dataset.id;renderGraph();renderInspector();}
   else if(key==='port'){selected='assemble';renderGraph();renderInspector();$('human-inspector-body').querySelector('[data-connect="'+b.dataset.inputPort+'"]')?.focus();}
   else if(key==='wire'){const n=graph().nodes.find(n=>n.id===b.dataset.source);if(n){selected=n.id;history(humanConnect(graph(),n.id,n.type));}}
   else if(key==='connect-selected'){const n=graph().nodes.find(n=>n.id===selected);history(humanConnect(graph(),n.id,n.type));}
   else if(key==='duplicate'||key==='add-component'){
     const result=key==='duplicate'?addHumanVariant(graph(),selected):addHumanComponent(graph(),$('human-component-library').value);
     selected=result.id;history(result.doc);const node=root.querySelector('[data-node="'+selected+'"]');node?.scrollIntoView({block:'nearest',inline:'nearest'});
   }
   else if(key==='remove-variant'){const next=removeHumanNode(graph(),selected);selected='assemble';history(next);}
   else if(key==='foundation'){selected='face';feature=null;history(newHumanGraph($('human-foundation').value));}
   else if(key==='import-part')$('human-part-file').click();
   else if(key==='export-part'&&feature){
     const r=anatomyRegions.find(r=>r.id===feature),source=graph().nodes.find(n=>n.id===graph().edges.find(e=>e.to.port===r.group)?.from.node);
     const name=$('human-part-name').value.trim()||r.label;
     const doc={format:'lightek.anatomy',version:1,name,region:feature,profile:source.params.parts?.[feature]??'classic',geometry:source.params.geometry?.[feature]??{}};
     await download(new Blob([JSON.stringify(doc)],{type:'application/json'}),name.replace(/[^a-zA-Z0-9_-]/g,'-')+'.ltkanatomy');
   }
   else if(key==='save-part'&&feature){
     const region=anatomyRegions.find(r=>r.id===feature),source=graph().nodes.find(n=>n.id===graph().edges.find(e=>e.to.port===region.group)?.from.node);
     const name=$('human-part-name').value.trim();if(!name)throw Error('Name the reusable part first.');if(name){await saveLibraryEntry('anatomy',{format:'lightek.anatomy',version:1,name:name.trim(),region:feature,profile:source.params.parts?.[feature]??'classic',geometry:source.params.geometry?.[feature]??{}});renderAnatomy(humanPreviewAnatomy(graph(),$('human-preview'),{closeup}));setMessage('Anatomical part saved in the local library.');}
   }else if(key==='remove-part'&&feature){
     const entries=userLibrary('anatomy').filter(d=>d.region===feature),name=$('human-part-name').value.trim();if(!entries.some(d=>d.name===name))throw Error('Enter the saved part name to remove.');
     if(name){await removeLibraryEntry('anatomy',name);queueDraw();}
   }
   else if(key==='source-apply'){
     const entry=sourceEntries.find(r=>r.id===$('human-chibi-source').value);if(!entry)throw Error('Select a character source.');
     history(applyCharacterSource(graph(),entry));
     setMessage(entry.data.native?entry.name+' applied as editable native adaptation.':entry.name+' retained as a CPU recipe; no native artwork changed.');
   }
   else if(key==='source-import'){$('human-source-zip').click();}
   else if(key==='source-template'){
     if(!current.rigTemplate||!confirm('Create this character from the original layered Chibi artwork instead of the native anatomical draft?'))return;
     const draft=current,name=$('human-name').value.trim()||'Original Chibi';
     setBusy(true);disposeMotion();setMessage('Loading original layers, bones and expressions from LOM…');
     try{const item=await fetchOriginalCharacterTemplate();await draft.rigTemplate(name,item);setBusy(false);close();status(name+' · original editable Chibi rig');}
     catch(err){setBusy(false);draw();throw err;}
   }
   else if(key==='source-rig'||key==='source-generate'){
     if(!current.rigStill)throw Error('Start a new character to rig source artwork.');
     if(!confirm(key==='source-generate'?'Use the optional installed local CPU model to generate and rig standing chibi artwork? This may take minutes. It does not download weights.':'Rig this saved standing chibi image as a layered image character? The native anatomy graph is not applied to imported art.'))return;
     const draft=current,name=$('human-name').value.trim();if(!name||name.length>55)throw Error('Enter a character name.');
     const choice=$('human-local-still').value;
     setBusy(true);disposeMotion();setMessage('Preparing image for the local ChibiRig worker…');
     try{
       let id=choice;
       if(key==='source-generate'){
         const saved=await saveCharacterCPURecipe(name+' · CPU source',selectedCPUOptions(graph()),graph().librarySelections??[]);
         const still=await generateCharacterStill(saved.resource.id);id=still.uuid;
       }
       if(!id)throw Error('Choose a saved local artwork.');
       const item=await fetchCharacterStill(id);
       await draft.rigStill(name,item,graph().librarySelections??[]);
       setBusy(false);close();status(name+' · editable imported image rig');
     }catch(err){setBusy(false);draw();throw err;}
   }
   else if(key==='source-save'){
     const draft=current,name=$('human-name').value.trim()||'Character';
     await saveCharacterCPURecipe(name+' · CPU source',selectedCPUOptions(graph()),graph().librarySelections??[]);
     if(current===draft)setMessage('Generation recipe saved as an editable LOM resource. Open Saved resources to generate locally.');
   }
   else if(key==='source-export'){
     const name=$('human-name').value.trim()||'Character';
     const doc={kind:'recipe',name,format:'lightek.chibi-source-recipe',version:1,options:selectedCPUOptions(graph()),sources:graph().librarySelections??[]};
     await download(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}),name.replace(/[^a-zA-Z0-9_-]+/g,'-')+'-CPU-Recipe.json');
     setMessage('Original CPU-tag recipe exported; optional local model installation required to generate artwork.');
   }
   else if(key==='empty'){selected='assemble';history(humanAppearance(emptyHumanGraph(graph().template),graph().appearance??'painted'));setMessage('Empty composition. Add and connect components; use Undo to restore the template.');}
   else if(key==='remove-map'){const next=JSON.parse(JSON.stringify(graph()));delete next.skinMap;history(next);}
   else if(key==='appearance')history(humanAppearance(graph(),graph().appearance==='cinematic'?'painted':'cinematic'));
   else if(key==='full'||key==='closeup')setView(key==='closeup');
   else if(key==='surface'){
     surfaceEdit=!surfaceEdit;strokeDrag=null;b.setAttribute('aria-pressed',String(surfaceEdit));
     $('human-preview').classList.toggle('surface-painting',surfaceEdit);
     disposeMotion();if(surfaceEdit){anatomyEdit=false;root.querySelector('[data-human="anatomy"]').setAttribute('aria-pressed','false');setView(true);$('human-surface-layer').value='head';}queueDraw();
   }else if(key==='clear-surface')history(humanSurfaceEdit(graph(),$('human-surface-layer').value,null));
   else if(key==='anatomy'){surfaceEdit=false;root.querySelector('[data-human="surface"]').setAttribute('aria-pressed','false');$('human-preview').classList.remove('surface-painting');anatomyEdit=!anatomyEdit;b.setAttribute('aria-pressed',String(anatomyEdit));if(playing)disposeMotion();queueDraw();}
   else if(key==='reset-feature'&&feature)history(humanEditAnatomy(graph(),feature,null));
   else if(key==='motion')await playMotion();
   else if(key==='undo'||key==='redo'){
    const from=key==='undo'?undo:redo,to=key==='undo'?redo:undo;
    if(from.length){to.push(cloneComposition(graph()));current.graph=from.pop();if(!graph().nodes.some(n=>n.id===selected))selected='assemble';disposeMotion();renderGraph();renderInspector();queueDraw();}
   }else if(key==='save-recipe'){
     const doc=validateHumanGraph(graph());const name=$('human-name').value.trim()||'Character';
     await download(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}),name.replace(/[^a-zA-Z0-9_-]+/g,'-')+'.ltkcharacter');
     setMessage('Reusable character recipe saved.');
   }else if(key==='load-recipe')$('human-recipe-file').click();
   else if(key==='close')close();
   else if(key==='commit'){
     const name=$('human-name').value.trim();if(!name||name.length>55)throw Error('Enter a character name.');
     const draft=current;disposeMotion();setBusy(true);setMessage('Compiling artwork, depth layers and articulated rig…');
     try{await new Promise(requestAnimationFrame);const output=compileHuman(graph());await draft.commit(name,output);setBusy(false);close();status(name+' · editable human composition added to the project');}
     catch(err){setBusy(false);draw();throw err;}
   }
  }catch(err){setMessage(err.message,true);}
 });
 let initial=null;
 root.addEventListener('input',e=>{
  if(!current||busy||!e.target.dataset.param)return;
  const n=graph().nodes.find(n=>n.id===selected),key=e.target.dataset.param,f=humanComponents[n.type].fields[key];
  try{
   if(!initial)initial=cloneComposition(graph());
   current.graph=humanEdit(graph(),selected,key,f.kind==='range'?Number(e.target.value):e.target.value);
   const output=root.querySelector('[data-human-value="'+key+'"]');if(output)output.textContent=f.kind==='color'?e.target.value.toUpperCase():e.target.value;
   disposeMotion();renderGraph();queueDraw();
  }catch(err){setMessage(err.message,true);}
 });
 root.addEventListener('change',async e=>{
  if(!current||busy)return;
  const t=e.target;
  try{
   if(t.dataset.param){
    if(!initial){const n=graph().nodes.find(n=>n.id===selected),f=humanComponents[n.type].fields[t.dataset.param];initial=cloneComposition(graph());current.graph=humanEdit(graph(),selected,t.dataset.param,f.kind==='range'?Number(t.value):t.value);}
    if(JSON.stringify(initial)!==JSON.stringify(graph())){undo.push(initial);if(undo.length>60)undo.shift();redo=[];}initial=null;renderGraph();queueDraw();return;
   }
   if(t.id==='human-source-zip'){
    const f=t.files?.[0];t.value='';if(!f)return;if(f.size>12_000_000)throw Error('Choose the original ChibiRig ZIP under 12 MB.');
    const draft=current;setBusy(true);setMessage('Verifying original source bundle and registering its layers in LOM…');
    try{await draft.importTemplate(f);if(current===draft){setBusy(false);root.querySelector('[data-human="source-template"]').hidden=false;setMessage('Original ChibiRig archive verified and added to the local object library.');}}
    catch(err){setBusy(false);throw err;}return;
   }
   if(t.id==='human-local-still'){root.querySelector('[data-human="source-rig"]').disabled=!t.value;return;}
   if(t.id==='human-chibi-source'){
    const entry=sourceEntries.find(r=>r.id===t.value);
    root.querySelector('[data-human="source-apply"]').disabled=!entry;
    $('human-chibi-note').textContent=entry?(entry.data.prompt||'No accessory')+' — '+(entry.data.native?'native parameter adaptation; not exact source artwork.':'recipe only; optional local CPU generator.'):'';return;
   }
   if(t.dataset.connect){history(humanConnect(graph(),t.value||null,t.dataset.connect));return;}
   if(t.id==='human-part-file'){const f=t.files?.[0];t.value='';if(!f)return;if(f.size>50000)throw Error('Anatomy file too large.');
     const doc=JSON.parse(await f.text());if(doc.format!=='lightek.anatomy'||doc.version!==1||typeof doc.name!=='string')throw Error('Choose an anatomical component.');
     const next=humanSetPart(graph(),doc.region,doc.profile,doc.geometry??{});history(next);selectFeature(doc.region);$('human-part-name').value=doc.name;return;}
   if(t.id==='human-part-library'&&feature){
     if(t.value.startsWith('saved:')){const d=userLibrary('anatomy').filter(d=>d.region===feature)[Number(t.value.slice(6))];if(!d)throw Error('Saved part not found.');history(humanSetPart(graph(),feature,d.profile,d.geometry));}
     else history(humanSetPart(graph(),feature,t.value));
     return;
   }
   if(t.id==='human-feature'&&t.value){selectFeature(t.value);return;}
   if(t.id==='human-name')$('human-workshop-title').textContent=t.value.trim()||'New character';
   if(t.id==='human-zoom'){zoom=Number(t.value);renderGraph();}
   if(t.id==='human-recipe-file'){
     const file=t.files?.[0];t.value='';if(!file)return;
     if(file.size>512000)throw Error('Character recipe exceeds 512 KB.');
     const doc=validateHumanGraph(JSON.parse(await file.text()));selected=doc.nodes.some(n=>n.id==='face')?'face':'assemble';history(doc);
   }
  }catch(err){setMessage(err.message,true);renderInspector();}
 });
 // Visual port connections, with an equivalent select/keyboard path.
 root.addEventListener('dragstart',e=>{const port=e.target.closest('[data-source]');if(port&&current)e.dataTransfer.setData('text/plain',port.dataset.source);});
 root.addEventListener('dragover',e=>{if(e.target.closest('[data-input-port]'))e.preventDefault();});
 root.addEventListener('drop',e=>{
  const port=e.target.closest('[data-input-port]');if(!port||!current||busy)return;e.preventDefault();
  try{history(humanConnect(graph(),e.dataTransfer.getData('text/plain'),port.dataset.inputPort));}catch(err){setMessage(err.message,true);}
 });
 // Move nodes by their title bars. A simple click still selects the node.
 root.addEventListener('pointerdown',e=>{
   if(e.target.id==='human-preview'&&surfaceEdit&&!playing&&current&&!busy&&e.button===0){
     e.preventDefault();const layer=$('human-surface-layer').value;
     try{const stroke={brush:$('human-brush').value,color:$('human-brush-color').value,size:Number($('human-brush-size').value),opacity:Number($('human-brush-opacity').value),points:[brushPoint(e,layer)]};
       strokeDrag={layer,stroke,doc:cloneComposition(graph())};current.graph=humanSurfaceEdit(strokeDrag.doc,layer,stroke);root.setPointerCapture?.(e.pointerId);queueDraw();
     }catch(err){strokeDrag=null;setMessage(err.message,true);}return;
   }
   const pin=e.target.closest('[data-anatomy-feature]');
   if(pin&&current&&!busy&&e.button===0){e.preventDefault();selectFeature(pin.dataset.anatomyFeature);return;}
   const handle=e.target.closest('[data-anatomy-handle]');
   if(handle&&current&&!busy&&e.button===0&&feature){
     e.preventDefault();const region=humanPreviewAnatomy(graph(),$('human-preview'),{closeup}).find(r=>r.id===feature);
     const pt=editorPoint(e);cageDrag={id:feature,handle:handle.dataset.anatomyHandle,doc:cloneComposition(graph()),pt,rx:region.rx,ry:region.ry,moved:false};
     root.setPointerCapture?.(e.pointerId);return;
   }
   const grip=e.target.closest('.human-grip');if(!grip||e.button!==0||!current||busy)return;
   const n=graph().nodes.find(n=>n.id===grip.dataset.id);if(!n)return;
   drag={id:n.id,x:e.clientX,y:e.clientY,left:n.position[0],top:n.position[1],doc:cloneComposition(graph()),moved:false};
   root.setPointerCapture?.(e.pointerId);
 });
 function brushPoint(e,layer){
   const c=$('human-preview'),rect=c.getBoundingClientRect();
   const scale=Math.min(rect.width/c.width,rect.height/c.height),left=rect.left+(rect.width-c.width*scale)/2,top=rect.top+(rect.height-c.height*scale)/2;
   return humanSurfacePoint(graph(),c,closeup,layer,(e.clientX-left)/scale,(e.clientY-top)/scale).map(x=>Math.round(x*100)/100);
 }
 function editorPoint(e){
  const svg=$('human-anatomy-overlay'),p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(svg.getScreenCTM().inverse());
 }
 root.addEventListener('pointermove',e=>{
  if(strokeDrag&&current){
   try{const {layer,stroke,doc}=strokeDrag,pt=brushPoint(e,layer),last=stroke.points[stroke.points.length-1];
    if(stroke.points.length<160&&Math.hypot(pt[0]-last[0],pt[1]-last[1])>=.5){stroke.points.push(pt);current.graph=humanSurfaceEdit(doc,layer,stroke);queueDraw();}
   }catch(err){setMessage(err.message,true);}return;
  }
  if(cageDrag&&current){
   const p=editorPoint(e),dx=p.x-cageDrag.pt.x,dy=p.y-cageDrag.pt.y;
   if(!cageDrag.moved&&Math.abs(dx)+Math.abs(dy)<1)return;
   cageDrag.moved=true;current.graph=humanEditAnatomy(cageDrag.doc,cageDrag.id,cageDrag.handle,[dx/cageDrag.rx,dy/cageDrag.ry]);queueDraw();return;
  }
  if(!drag||!current)return;const dx=(e.clientX-drag.x)/zoom,dy=(e.clientY-drag.y)/zoom;
  if(!drag.moved&&Math.abs(dx)+Math.abs(dy)<5)return;
  drag.moved=true;current.graph=moveHumanNode(drag.doc,drag.id,drag.left+dx,drag.top+dy);renderGraph();
 });
 root.addEventListener('pointerup',()=>{
  if(strokeDrag&&current){undo.push(strokeDrag.doc);if(undo.length>60)undo.shift();redo=[];strokeDrag=null;renderGraph();queueDraw();return;}
  if(cageDrag&&current){
   if(cageDrag.moved&&JSON.stringify(cageDrag.doc)!==JSON.stringify(graph())){undo.push(cageDrag.doc);if(undo.length>60)undo.shift();redo=[];renderGraph();renderInspector();}
   cageDrag=null;queueDraw();return;
  }
  if(!drag||!current)return;
  if(drag.moved){undo.push(drag.doc);redo=[];selected=drag.id;renderGraph();renderInspector();}
  else{selected=drag.id;renderGraph();renderInspector();const grip=root.querySelector('.human-grip[data-id="'+selected+'"]');grip?.focus();}
  drag=null;
 });
 root.addEventListener('pointercancel',()=>{if(strokeDrag&&current){current.graph=strokeDrag.doc;strokeDrag=null;queueDraw();return;}if(cageDrag&&current){current.graph=cageDrag.doc;cageDrag=null;queueDraw();return;}if(drag?.moved&&current){current.graph=drag.doc;renderGraph();}drag=null;});
 root.addEventListener('keydown',e=>{
  if(!current||busy)return;
  const pin=e.target.closest('[data-anatomy-feature]'),handle=e.target.closest('[data-anatomy-handle]');
  if(pin&&['Enter',' '].includes(e.key)){e.preventDefault();selectFeature(pin.dataset.anatomyFeature);return;}
  if(handle&&feature&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();const h=handle.dataset.anatomyHandle,step=e.shiftKey?.08:.025;
    history(humanEditAnatomy(graph(),feature,h,[e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0,e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0]));
    return;
  }
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'&&!e.target.matches('input[type=text], #human-name')){e.preventDefault();e.stopPropagation();root.querySelector('[data-human="'+(e.shiftKey?'redo':'undo')+'"]')?.click();}
  if(e.altKey&&e.target.classList.contains('human-grip')&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
   e.preventDefault();const n=graph().nodes.find(n=>n.id===e.target.dataset.id);selected=n.id;
   history(moveHumanNode(graph(),n.id,n.position[0]+(e.key==='ArrowLeft'?-12:e.key==='ArrowRight'?12:0),n.position[1]+(e.key==='ArrowUp'?-12:e.key==='ArrowDown'?12:0)));
   root.querySelector('.human-grip[data-id="'+selected+'"]')?.focus();
  }
  if(e.key==='Tab'){
   const focus=[...root.querySelectorAll('button:not(:disabled),input:not([hidden]):not(:disabled),select:not(:disabled),[tabindex="0"]')].filter(el=>el.getClientRects().length);
   if(e.shiftKey&&document.activeElement===focus[0]){e.preventDefault();focus[focus.length-1]?.focus();}
   if(!e.shiftKey&&document.activeElement===focus[focus.length-1]){e.preventDefault();focus[0]?.focus();}
  }
 });
 return {open,close,isOpen:()=>!root.hidden};
}
