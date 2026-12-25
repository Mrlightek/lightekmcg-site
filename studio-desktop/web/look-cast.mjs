import {prepareNativeCharacterReview,verifiedNativeCharacterReview} from './nevaeh.mjs';
import {illustrationPanel} from './illustration.mjs';
import {orderedLayers} from './artwork.mjs';
import {drawWishArtwork,wishArtSources} from './semantic-artwork.mjs';
import {assetWorkspace} from './asset-workspace.mjs';
import {partProfile} from './anatomy-library.mjs';
import {reference as portraitExample,shelly,criteria} from './shelly.mjs';
import {volumeStudy,castingScene,referencePreview} from './cast-volume.mjs';
import {reviewHairGroom,compareHairReviews} from './hair-review.mjs';
import {sketch} from './cast-sketch.mjs';
import {castingPlate,preview} from './cast-preview.mjs';
import {fabricateCharacter} from './character-fabrication.mjs';
import {parseScreenplay} from './screenplay.mjs';
import {compileHuman} from './human-character-painter.mjs';
import {composer,generateHuman} from './cast-composer.mjs';
import {createAuthoredRig,kaiTemplate} from './chibi-author.mjs';
import {createCharacter,openCharacterFile,portraitFile} from './characters.mjs';
import {drawChibi,chibiArtSources} from './chibi-rig.mjs';
import {loadStageTextures} from './stage3d-assets.mjs';
import {grade} from './cast-grade.mjs';

const copy=v=>JSON.parse(JSON.stringify(v));
const options=items=>items.map(v=>'<option>'+v+'</option>').join('');
const btn=(task,label)=>'<button type="button" data-task="'+task+'">'+label+'</button>';
const select=(id,label,items)=>'<label>'+label+'<select data-field="'+id+'">'+options(items)+'</select></label>';
const slider=(id,label,min,max,step=1)=>'<label>'+label+'<input type="range" data-field="'+id+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
const roles=['Lead','Antagonist','Supporting','Recurring','Background','Narrator'];
const lights=['Studio','Daylight','Sunset','Night'];
const locks=['features','wardrobe','pigment','maturity','materials','comparison'];
const modes=['Direction','My cast','Create','Audition','Identity'];
const emotionMap={Smile:[.85,.15,0],Laugh:[1,.55,0],Cry:[-.8,.35,1],Angry:[-.8,-.7,0],Surprised:[0,.85,0]};
const resetGrade=()=>({schema:'visual-style/1',light:'Studio',exposure:100,contrast:100,saturation:100});
const defaultVoice=()=>({accent:'trinidadEnglish',emotion:'warm',pace:156,f0Hz:164});
const defaultDesign=()=>({age:.5,hair:'coils',face:'balanced',wardrobe:'indigo',complexion:'warm'});
function image(url){
  return new Promise((resolve,reject)=>{
    if(!/^(assets\/|data:image\/(png|jpeg|webp);base64,)/.test(url))return reject(Error('Choose local artwork.'));
    const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('Artwork unavailable'));i.src=url;
  });
}

export function mountCasting({root,form,studio,project,send,run,val,status,cast,baseCast,additions,touch,sample,edit,choose}){
  const q=s=>root.querySelector(s),field=k=>q('[data-field="'+k+'"]'),all=()=>[...baseCast,...additions];
  const visual=copy(edit&&project.visualProfile||resetGrade());
  const studies=new Map(),pics=new Map(),proposals=new Set(),sessionReferences=new WeakMap();
  let selected=all()[0],templates=[],loaded=false,screen='Original',motion='Idle',audio=null,frame=0,last=0;
  let reviewJob=null,reviewBusy=false;
  const label=(t,error=null)=>{
    q('[data-message]').textContent=t;
    const banner=q('[data-canvas-status]');if(!banner)return;
    banner.hidden=!t;banner.classList.toggle('lc-error',!!error);
    q('[data-canvas-message]').textContent=t;
    q('[data-view-log]').hidden=!error;q('[data-canvas-log]').hidden=true;
    q('[data-view-log]').setAttribute('aria-expanded','false');
    q('[data-canvas-log]').textContent=error?(error.detail||'Local operation failed · '+(error.name||'Error')):'';
  };
  root.innerHTML=`
    <div class="lc-bar">${modes.map(k=>btn(k,k)).join('')}${btn('assets','Asset Studio')}${btn('expand','Expand')}</div>
    <div class="lc-stage"><canvas width="832" height="460" aria-label="Casting monitor"></canvas>
      <span data-badge></span><b data-name></b>
      <div data-empty-viewport hidden><strong>New character</strong><small>Drop a reference image here or generate a local preview.</small><div class="lc-bar"><button type="button" data-task="ref">Load Reference</button><button type="button" data-task="generatePreview">Generate</button></div></div>
      <div data-canvas-status hidden role="status"><div data-canvas-message></div><button type="button" data-view-log hidden aria-expanded="false">View Log</button><pre data-canvas-log hidden></pre></div></div>
    <div class="lc-bar">${btn('Original','Original')}${btn('Study','3D study')}${btn('Compare','Compare')}${btn('Split','Wipe')}
      ${select('frame','View',['Full body','Portrait','Scene'])}
      <input hidden type="range" aria-label="Comparison position" data-field="wipe" value="50">
      <input hidden type="range" aria-label="3D orbit" data-field="orbit" min="-80" max="80" value="0"></div>
    <small role="note" data-message></small><div class="lc-bar" data-offers></div>
    <div data-shelf></div>
    <div data-assets hidden></div>
    <aside data-reference hidden><div data-fit-image style="position:relative;width:42%;flex:none"><img style="display:block;width:100%;max-width:100%;max-height:none;height:auto" alt="Character reference"></div><div><strong>Visual reference</strong><small>Pick a colour on the image</small>
    ${select('sampleTarget','Apply to',['Skin','Eyes','Hair','Wardrobe','Headwrap','Model'])}${btn('measure','Adjust points')}${btn('clearRef','Clear')}<fieldset><legend>Reference treatment</legend>
    <label><input type="radio" name="referenceMode" data-field="relief"> 2.5D portrait</label>
    <div data-relief hidden>${select('treatment','Look',['Photorealistic','Cinematic','Stylized'])}<small>Shallow depth for small camera moves. The study keeps the photo.</small></div>
    <label><input type="radio" name="referenceMode" data-field="standard" checked> Illustrated rig</label>
    <label><input type="radio" name="referenceMode" data-field="bust"> Photo portrait</label>
    <label><input type="radio" name="referenceMode" data-field="gray"> Neutral mesh · volumetric fit · estimated depth</label>
    <label data-inverse hidden><input type="checkbox" data-field="mitsuba" checked> Nevaeh · refine with Mitsuba</label></fieldset>
    <small>Reference stays in this workspace session; reload it if needed. Neutral studies use geometry only.</small><small data-guide></small></div></aside>
    <div data-pane="Direction">
      <div data-plate class="lc-bar" hidden></div><small data-direction></small><div class="lc-swatches"></div>
      <details><summary>Grade & lighting</summary><div class="lc-grid">
      ${['exposure','contrast','saturation'].map(k=>slider(k,k,40,160)).join('')}
      ${btn('reset','Reset grade')}${btn('save-style','Save preset')}${btn('load-style','Load preset')}
      <input hidden type="file" data-field="preset" accept=".json"></div></details>
    </div>
    <div data-pane="My cast">
      <div class="lc-bar">${btn('library','Character library')}${btn('import','Import character')}${btn('variation','Create variation')}${btn('copy','Independent copy')}${btn('adapt','Build 3D rig')}
      <input type="file" hidden data-field="file" accept=".ltkactor,.ltkcharacter,image/png,image/jpeg,image/webp"></div>
      <div class="lc-grid">${select('role','Role',roles)}${slider('height','Height · metres',1,2.5,.01)}${slider('headAngle','Head tilt',-35,35)}${slider('shoulderWidth','Shoulders',.24,.75,.01)}</div>
      <div class="lc-bar"><img src="${portraitExample}" width="58" height="77" style="border-radius:8px" alt="Shelly">${btn('shelly','Cast Shelly')}<small>Lightek quality reference · 15 editable layers</small></div>
      <div data-templates class="lc-bar"></div>
    </div>
    <div data-pane="Create" data-inspect="Subject">
      <div class="lc-inspector-tabs" role="tablist" aria-label="Character inspector">
        <button type="button" role="tab" data-inspector="Subject" aria-selected="true">Subject</button>
        <button type="button" role="tab" data-inspector="Generate" aria-selected="false">Generate</button>
        <button type="button" role="tab" data-inspector="Build / Rig" aria-selected="false">Build / Rig</button>
      </div><div data-subject>
      <label>Character name<input data-field="name" maxlength="48" placeholder="Name"></label>
      <label>Character description<textarea rows="2" maxlength="240" data-field="description" placeholder="Silver curls, green eyes, teal jacket…"></textarea></label>
      <div class="lc-bar">${btn('ref','Load Reference')}${btn('generateFullBody','Full-body illustration')}${btn('model','Import GLB / OBJ')}
      <input type="file" hidden data-field="refFile" accept="image/png,image/jpeg,image/webp">
      <input type="file" hidden data-field="modelFile" accept=".glb,.obj"></div>
      </div><details data-illustrate></details>
      <div data-rig-tools hidden><label>Build tool<select data-build-tool><option value="illustrated">Illustrated layers</option><option value="human">Human proportions &amp; rig</option><option value="volume">Silhouette volume</option><option value="sketch">Freehand</option><option value="mechanical">Mechanical</option><option value="kit">Stylized kit</option></select></label>
      <details data-composer></details>
      <details data-volume><summary>3D from a silhouette</summary><small>Use the selected cutout or transparent reference to build a solid mesh.</small>
      <div class="lc-bar"><input aria-label="Model colour" type="color" data-field="volumeColor" value="#458184">${slider('volumeDepth','Depth',.1,1,.05)}${btn('volume','Build volume')}</div></details>
      <details data-sketch></details><details data-mechanical><summary>Mechanical character</summary><div class="lc-grid">
      ${select('shellShape','Shell',['rounded','angular'])}${select('attachment','Attachment',['receiver','utility'])}
      <label>Alloy<input type="color" data-field="alloy" value="#416c91"></label><label>Enamel<input type="color" data-field="enamel" value="#c98947"></label></div>
      ${btn('mechanical','Build mechanical character')}</details>

      <details data-kai><summary>Stylized character kit</summary>
      <div class="lc-bar">${btn('new','From scratch')}${btn('kai','Kai template')}${btn('import','From artwork')}</div>
      <div class="lc-grid">
      ${select('hairStyle','Hair',['curls','short','waves'])}${select('outfit','Wardrobe',['jacket','shirt'])}
      ${['skin','hair','eyes','coat','pants'].map(k=>'<label>'+k+'<input type="color" data-field="'+k+'"></label>').join('')}</div>
      <div class="lc-bar">${btn('suggest','Ask Nevaeh')}${btn('make','Create character')}${btn('update','Update design')}</div></details></div>
    </div>
    <div data-pane="Audition">
      <div data-actions class="lc-bar"></div><div class="lc-grid">
        ${select('accent','Voice',['trinidadEnglish','trinidadElder'])}${select('emotion','Delivery',['warm','quiet','neutral'])}
        ${slider('pace','Pace',120,200)}${slider('f0Hz','Pitch',105,230)}
      </div><label>Audition line<input data-field="line" maxlength="180"></label>
      <div class="lc-bar">${btn('speak','Speak')}${btn('stop','Stop')}${btn('pair','Two-shot')}${btn('keep','Keep take')}${btn('play','Play saved take')}</div>
    </div>
    <div data-pane="Identity">
      <div data-report></div>
      <details data-standard><summary>Lightek quality · <span data-score></span></summary>
      ${btn('benchmark','Compare with Shelly')}
      <small>Judge the finish in the intended style. Preserve each character’s own proportions and identity.</small>
      ${criteria.map((text,i)=>'<label style="display:block"><input type="checkbox" data-check="'+i+'"> '+text+'</label>').join('')}</details>
      <details data-concept><summary>New 3D concept · adult portrait</summary>
      <small>This creates an independent design from the selected settings. No facial landmark match is claimed.</small>
      <div class="lc-grid">${select('face','Face',['balanced','rounded','angular'])}${select('complexion','Tone',['warm','deep'])}
      ${select('hair3','Hair',['wrap','coils'])}${select('garment','Wardrobe',['indigo','terracotta'])}
      ${slider('age','Maturity',0,1,.01)}${btn('concept','Build 3D concept')}</div></details>
      <div class="lc-bar">${btn('adapt','Adapt to 3D')}${btn('link','Save editable 3D study')}${btn('accept','Accept likeness')}${btn('revise','Needs revision')}</div>
      <details data-native-review open><summary>Cinematic character review</summary><label>Local renderer<select data-renderer><option value="mitsuba">Mitsuba CPU</option><option value="cycles">Cycles Standalone CPU</option></select></label><div class="lc-bar">${btn('nativeReview','Save & render character review')}<button type="button" data-task="cancelNativeReview" disabled>Cancel render</button></div><small data-native-status role="status">Uses the saved editable rig, materials and native film renderer, not the viewport.</small></details>
      <small>Each study keeps its own mesh, source, performance and lighting. Review the face and wardrobe before approval.</small>
    </div>`;
  const canvas=q('canvas'),ctx=canvas.getContext('2d'),panel=root.closest('section');
  const styleGrid=panel.querySelector('.film-grid'),looks=panel.querySelector('[data-looks]'),casting=panel.querySelector('[data-casting]');
  q('[data-pane=Direction]').prepend(styleGrid);
  q('[data-pane=Direction]').append(looks);
  
  const policy=document.createElement('details');
  policy.innerHTML='<summary>Identity preferences</summary>';
  policy.append(casting.querySelector('.film-grid'),casting.lastElementChild);
  q('[data-pane=Identity]').prepend(policy);
  const actorsArea=q('[data-pane="My cast"]');
  actorsArea.prepend(casting);
  const management=document.createElement('details');
  management.innerHTML='<summary>Manage draft cast</summary>';
  management.append(casting.querySelector('[data-added]'));actorsArea.append(management);
  const loadSketch=sketch(q('[data-sketch]'),(art,shapes)=>{
    try{
      const name=field('name').value.trim();
      if(!art||!name)throw Error('Name the character and draw a filled shape.');
      const actor=createCharacter(studio.id(),name,art);
      identify(actor).sketch={schema:'cast-sketch/1',shapes};
      add(actor);show('My cast');
    }catch(e){label(e.message);}
  });
  let trial=null;
  let draftImage=null,referenceImage=null,referencePreviewImage=null,generatedImage=null,example=false,designPreview=false;
  const exampleImage=new Image();
  exampleImage.onload=()=>{if(root.isConnected&&composing())paint();};
  // Load the benchmark only when explicitly requested in Identity review.
  q('[data-pane=Create]').addEventListener('input',e=>{
    if(e.target.closest('[data-composer]')){designPreview=true;example=false;paint();}
  });
  q('[data-pane=Create]').addEventListener('click',e=>{
    if(e.target.closest('[data-composer] button,.lc-prime button:not([data-task])')){designPreview=true;example=false;paint();}
  });
  function trialKey(){
    return JSON.stringify([human.graph(),field('name').value,field('description').value,performance(),field('garment').value,field('complexion').value]);
  }
  const creating=()=>!q('[data-pane=Create]').hidden;
  const composing=()=>creating()&&q('[data-composer]').open;
  let marks=null,fit=null;
  const guide=['First pupil','Other pupil','Left cheek edge','Right cheek edge','Left jaw at mouth height','Right jaw at mouth height','Left nostril edge','Right nostril edge'];
  function drawFit(){
    const plate=q('[data-fit-image]');
    plate.querySelectorAll('i').forEach(el=>el.remove());
    for(const [x,y] of fit?.points||[]){
      const dot=document.createElement('i');
      dot.style.cssText='position:absolute;pointer-events:none;border-radius:50%;width:5px;height:5px;background:#6efaff;box-shadow:0 0 2px black;transform:translate(-50%,-50%)';
      dot.style.left=x*100+'%';dot.style.top=y*100+'%';plate.append(dot);
    }
  }
  function applyFit(points,method,ratios={}){
    const prompt=q('[data-guide]');
    prompt.textContent='Try a clearer front view of one face or use Adjust points.';
    if(points.length!==8||points.some(p=>p.length!==2||p.some(v=>!Number.isFinite(v)||v<0||v>1)))return;
    const width=i=>Math.abs(points[i][0]-points[i+1][0]),span=width(0);
    if(span<.04||width(2)<=span||width(2)>3.5*span||width(4)<=span*.7||width(4)>width(2)*1.15||width(6)<.1*span||width(6)>.85*span)return;
    example=false;trial=null;
    const values={};
    for(const key of ['eyes','lips'])if(Number.isFinite(ratios[key]))values[key]=ratios[key];
    for(const [key,i,ratio,lo,hi] of [['cheeks',2,2.16,.8,1.2],['jaw',4,1.72,.85,1.15],['nose',6,.55,.78,1.28]]){
      values[key]=Math.max(lo,Math.min(hi,Math.round(100*width(i)/span/ratio)/100));
    }
    fit={method,points,values};human.fitFace(values);drawFit();
    prompt.textContent='Cheeks, jaw and nose fitted · '+method+' · inspect the design.';
  }
  function pin(url,saved=null){
    fit=Array.isArray(saved?.points)&&saved.points.length===8&&saved.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))?saved:null;drawFit();
    marks=null;q('[data-guide]').textContent='';
    field('treatment').value=fit?.look||'Photorealistic';
    field(fit?.mode==='portrait-relief'?'relief':fit?.mode==='neutral-head'?'gray':fit?.mode==='portrait-bust'?'bust':'standard').checked=true;
    field('mitsuba').checked=fit?.mitsuba!==false;
    q('[data-inverse]').hidden=!field('gray').checked;
    reliefUI();referenceImage=url||null;q('[data-reference]').hidden=!url;
    const img=q('[data-reference] img');referencePreviewImage=null;
    if(url){img.src=url;image(url).then(i=>{if(referenceImage===url){referencePreviewImage=i;paint();}}).catch(e=>label(e.message,e));}
    else img.removeAttribute('src');paint();
  }
  function reliefUI(){
    const active=field('relief').checked;
    q('[data-relief]').hidden=!active;
    q('[data-task=previewHuman]').textContent=active?'Preview 2.5D':'Preview 3D';
    q('[data-task=native]').textContent=active?'Create 2.5D character':'Create 3D human';
  }
  for(const key of ['standard','bust','gray','mitsuba','relief','treatment'])field(key).onchange=()=>{reliefUI();q('[data-inverse]').hidden=!field('gray').checked;trial=null;example=false;paint();};
  function attach(a){
    if(!referenceImage)return;
    const fitted=fit?{...fit}:field('standard').checked?null:{};
    if(fitted){
      delete fitted.mitsuba;delete fitted.look;
      if(field('relief').checked){fitted.mode='portrait-relief';fitted.look=field('treatment').value;}
      else if(field('gray').checked){fitted.mode='neutral-head';fitted.mitsuba=field('mitsuba').checked;}
      else if(field('bust').checked)fitted.mode='portrait-bust';
      else delete fitted.mode;
    }
    sessionReferences.set(a,{reference:referenceImage,fit:fitted});
  }
  const illustration=illustrationPanel(q('[data-illustrate]'),{studio,workspace:true,preview:c=>{generatedImage=c;designPreview=false;paint();},photo:()=>referenceImage,name:()=>field('name').value.trim(),
    direction:()=>field('description').value,flat:()=>val('medium')==='2D',label,
    commit:async actor=>{
      await preload(actor);show('My cast');add(actor);input('frame','Full body');paint();
    }});
  const human=composer(q('[data-composer]'),{
    measurements:()=>fit?.values,
    onPreview:c=>{draftImage=c;if(composing()&&designPreview)paint();},notify:label,description:()=>field('description').value||val('vision'),
    commit:(result,update)=>{
      const name=field('name').value.trim();if(!name)throw Error('Enter a character name.');
      const actor=buildActor(name,result);
      identify(actor).description=field('description').value;
      if(update){
        if(!selected?.chibiRig?.meta?.characterComposition||!additions.includes(selected))throw Error('Choose a draft human or create a variation to edit.');
        Object.assign(selected,{name,art:actor.art,chibiRig:actor.chibiRig,rig:actor.rig});
        identify(selected).finishReview={standard:'shelly/1',checks:[]};
        attach(selected);touch();cast();selectActor(selected);
      }else add(actor);
      show('My cast');
    }
  });
  q('[data-composer]').insertAdjacentHTML('beforebegin','<div class="lc-bar lc-prime">'+btn('previewHuman','Preview 3D')+btn('native','Create 3D human')+'</div>');
  q('[data-composer] summary').textContent='Edit proportions & materials';
  q('.lc-prime').append(q('[data-composer] .lc-bar button'));
  q('.lc-prime').append(q('[data-composer] .lc-bar button'));
  const createPane=q('[data-pane=Create]'),refPanel=q('[data-reference]'),refAnchor=document.createComment('reference panel');
  refPanel.before(refAnchor);
  const rigTools=q('[data-rig-tools]');
  q('[data-illustrate]').before(rigTools);
  const buildTools={human:[q('.lc-prime'),q('[data-composer]')],volume:[q('[data-volume]')],sketch:[q('[data-sketch]')],mechanical:[q('[data-mechanical]')],kit:[q('[data-kai]')]};
  function buildTool(){const key=q('[data-build-tool]').value;
    for(const [name,els] of Object.entries(buildTools))for(const el of els){el.hidden=name!==key;if(el.tagName==='DETAILS')el.open=name===key;}
    q('[data-illustrate]').hidden=key!=='illustrated'||createPane.dataset.inspect!=='Build / Rig';
  }
  function inspector(tab){
    createPane.dataset.inspect=tab;
    for(const b of root.querySelectorAll('[data-inspector]'))b.setAttribute('aria-selected',String(b.dataset.inspector===tab));
    q('[data-subject]').hidden=tab!=='Subject';rigTools.hidden=tab!=='Build / Rig';
    q('[data-illustrate]').hidden=tab==='Subject';
    q('[data-illustrate]').open=true;q('[data-local-images]').open=true;
    if(tab==='Build / Rig')buildTool();
    if(tab==='Generate')q('[data-illustrate]').hidden=false;
    createPane.scrollTop=0;
  }
  q('[data-build-tool]').onchange=buildTool;
  for(const b of root.querySelectorAll('[data-inspector]'))b.onclick=()=>inspector(b.dataset.inspector);
  q('[data-view-log]').onclick=()=>{const log=q('[data-canvas-log]');log.hidden=!log.hidden;q('[data-view-log]').setAttribute('aria-expanded',String(!log.hidden));};
  const stage=q('.lc-stage');
  stage.ondragover=e=>{if(creating()){e.preventDefault();stage.classList.add('lc-drop');}};
  stage.ondragleave=()=>stage.classList.remove('lc-drop');
  stage.ondrop=e=>{if(!creating())return;e.preventDefault();stage.classList.remove('lc-drop');const f=e.dataTransfer.files[0];if(f)job('Reading reference…',()=>loadReference(f));};
  function newCharacter(){
    if(illustration.busy()){label('Wait for the current local operation to finish.');return;}
    selected=null;trial=null;draftImage=null;generatedImage=null;designPreview=false;pin(null);loadSketch();input('name','');input('description','');human.suggest();illustration.reset();screen='Original';show('Create');inspector('Subject');shelf();label('');paint();
  }
  canvas.onclick=e=>{
    if(!composing()||!designPreview||!draftImage)return;
    if(example||trial){example=false;trial=null;paint();return;}
    const b=canvas.getBoundingClientRect(),size=Math.min(b.width,b.height);
    human.pick((e.clientX-b.left-b.width/2)/size+.5,(e.clientY-b.top-b.height/2)/size+.5);
  };
  q('[data-reference] img').onclick=e=>{
    const img=e.currentTarget,b=img.getBoundingClientRect(),c=document.createElement('canvas');
    const g=c.getContext('2d');
    example=false;
    if(marks){
      const x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height;
      marks.push([x,y]);
      const prompt=q('[data-guide]');
      if(marks.length<guide.length){prompt.textContent=guide[marks.length];return;}
      applyFit(marks,'manual');marks=null;return;
    }
    g.drawImage(img,Math.floor((e.clientX-b.left)*img.naturalWidth/b.width),Math.floor((e.clientY-b.top)*img.naturalHeight/b.height),1,1,0,0,1,1);
    const color='#'+Array.from(g.getImageData(0,0,1,1).data.slice(0,3),x=>x.toString(16).padStart(2,'0')).join('');
    const key=field('sampleTarget').value;
    if(key==='Model')field('volumeColor').value=color;
    else human.sample(...({Skin:['skin','tone'],Hair:['hair','hair'],Eyes:['face','iris'],Wardrobe:['wardrobe','dress'],Headwrap:['hair','wrap']})[key],color);
    label(key+' · '+color);
  };
  const input=(k,v)=>{field(k).value=v;};
  function design(values){for(const [k,v] of Object.entries(values))if(field(k))input(k,v);}
  design(kaiTemplate.style);design(visual);
  function button(text,task){
    const b=document.createElement('button');b.type='button';b.textContent=text;
    b.onclick=e=>{e.stopPropagation();task();};return b;
  }
  function job(text,fn){
    return run(async()=>{label(text);try{await fn();}catch(e){label(e.message,e);throw e;}});
  }
  function show(tab){
    q("[data-assets]").hidden=true;

    for(const x of root.querySelectorAll('[data-pane]'))x.hidden=x.dataset.pane!==tab;
    for(const b of root.querySelectorAll('.lc-bar [data-task]'))if(modes.includes(b.dataset.task))b.setAttribute('aria-pressed',String(tab===b.dataset.task));
    root.classList.toggle('lc-building',tab==='Create');
    if(tab==='Create'){label('');q('[data-subject]').append(refPanel);inspector('Subject');}
    else {refAnchor.after(refPanel);q('[data-empty-viewport]').hidden=true;q('[data-canvas-status]').hidden=true;}
    if(tab==='My cast'){casting.open=true;actorsArea.scrollTop=0;}
    if(tab==='Create'&&selected?.castIdentity?.design){design(selected.castIdentity.design);input('name',selected.name);}
    if(tab==='Create'){
      if(selected?.castIdentity?.sketch){input('name',selected.name);q('[data-sketch]').open=true;}
      const graph=selected?.chibiRig?.meta?.characterComposition;
      if(graph){
        example=false;input('name',selected.name);input('description',selected.castIdentity?.description||'');human.load(graph);
      }
      q('[data-composer]').open=false;
      q('[data-kai]').open=false;
      q('[data-pane=Create]').scrollTop=0;
    }
    shelf();
    if(tab==='Audition'||tab==='Direction')screen='Original';if(tab==='Direction')swatches();
    paint();
  }
  function stop(){
    cancelAnimationFrame(frame);frame=0;
    if(audio){audio.pause();audio=null;}
    motion='Idle';
    root.classList.remove('lc-large');
    q('[data-task=expand]').textContent='Expand';
  }
  const plate=castingPlate(q('[data-plate]'),()=>{if(root.isConnected){paint();swatches();}},label);
  const current=()=>studies.get(selected?.id);
  function actorRequired(){if(!selected)throw Error('Choose a cast member first.');}
  function identify(a){
    if(!a.castIdentity)a.castIdentity={schema:'cast-identity/1',role:'Supporting',locks:locks.filter(k=>form.elements.namedItem(k).checked)};
    return a.castIdentity;
  }
  function performance(){
    return {schema:'cast-performance/1',line:field('line').value.trim(),voice:{accent:field('accent').value,emotion:field('emotion').value,pace:+field('pace').value,f0Hz:+field('f0Hz').value}};
  }
  async function preload(actor){
    if(!actor)return;
    const urls=[actor.art,actor.castStudy?.preview,...wishArtSources(actor),...chibiArtSources(actor.chibiRig)].filter(Boolean);
    await Promise.all([...new Set(urls)].map(async url=>{if(!pics.has(url))pics.set(url,await image(url));}));
  }
  function review(a){
    const record=a?.castIdentity?.finishReview;
    const checks=record?.standard==='shelly/1'&&Array.isArray(record.checks)?record.checks:[];
    const boxes=[...root.querySelectorAll('[data-check]')];
    for(const box of boxes){box.disabled=!a;box.checked=checks.includes(+box.dataset.check);}
    q('[data-score]').textContent=boxes.filter(b=>b.checked).length+' / '+criteria.length+' reviewed';
  }
  q('[data-standard]').onchange=()=>{
    if(!selected)return;
    identify(selected).finishReview={standard:'shelly/1',checks:[...root.querySelectorAll('[data-check]:checked')].map(x=>+x.dataset.check)};
    review(selected);touch();
  };
  function selectActor(a){
    review(a);
    q('[data-assets]').hidden=true;
    stop();selected=a;screen='Original';
    const ref=a&&(sessionReferences.get(a)||a.castIdentity);
    pin(ref?.reference,ref?.fit);
    loadSketch(a?.castIdentity?.sketch?.shapes);
    input('orbit',0);
    input('role',a?.castIdentity?.role||'Supporting');
    for(const k of locks)form.elements.namedItem(k).checked=a?.castIdentity?.locks?.includes(k)??project.productionBrief?.identity?.[k]??(k!=='maturity');
    take=a?.castPerformance?.take||null;takeOwner=take?a:null;
    for(const k of ['height','headAngle','shoulderWidth'])input(k,a?.rig?.[k]??0);
    const perf=a?.castPerformance;
    input('line',perf?.line||'I’m glad to see you again.');
    design(perf?.voice||defaultVoice());
    const graph=a?.chibiRig?.meta?.characterComposition;
    if(graph){
      const params=k=>graph.nodes.find(n=>n.id===k)?.params||{};
      input('age',Math.max(0,Math.min(1,(params('face').age-18)/63)));
      input('hair3',params('hair').style==='wrap'?'wrap':'coils');
      const jaw=params('face').parts?.jaw;input('face',jaw==='angular'?'angular':jaw==='round'?'rounded':'balanced');
    }
    const actions=q('[data-actions]');actions.replaceChildren();
    const clips=Object.keys(a?.chibiRig?.animations||{});
    for(const name of [...new Set(['Idle',...clips.filter(x=>x!=='idle'),...Object.keys(emotionMap)])]){
      actions.append(button(name,()=>{stop();motion=name;screen='Original';animate();}));
    }
    if(a?.castStudy&&!studies.has(a.id))label('Saved study · choose 3D study to reopen.');
    preload(a).then(()=>{paint();swatches();}).catch(e=>label(e.message));
    shelf();paint();
  }
  function shelf(){
    const rail=q('[data-shelf]');rail.replaceChildren();
    for(const a of all()){
      const b=button(a.name,()=>{if(creating()){if(illustration.busy())return;generatedImage=null;designPreview=false;trial=null;illustration.reset();}selectActor(a);if(creating()){input('name',a.name);input('description',a.castIdentity?.description||'');if(a.chibiRig?.meta?.characterComposition)human.load(a.chibiRig.meta.characterComposition);paint();}});
      b.setAttribute('aria-pressed',String(a===selected));
      if(a.art&&/^(assets\/|data:image\/)/.test(a.art)){const pic=new Image();pic.src=a.castStudy?.preview||a.art;pic.alt='';b.prepend(pic);
        if(a.layers&&!a.chibiRig&&!a.castStudy)preload(a).then(()=>{
          const c=document.createElement('canvas');c.width=80;c.height=120;
          draw(a,c.getContext('2d'),0,80,120,0,true);pic.src=c.toDataURL();
        }).catch(()=>{});}
      b.title=(a.castIdentity?.role||'Unassigned')+' · '+(a.chibiRig?'Rigged':a.voiceOnly?'Voice':'Artwork');
      rail.append(b);
    }
    rail.append(button(creating()?'+ New Character':'＋ Cast',()=>creating()?newCharacter():show('My cast')));
  }
  function refresh(){
    if(!all().includes(selected))selectActor(all().slice(-1)[0]);else shelf();
  }
  function add(actor){
    if(!q('[data-pane=Create]').hidden)attach(actor);
    identify(actor).finishReview={standard:'shelly/1',checks:[]};
    additions.push(actor);touch();cast();selectActor(actor);
    label(actor.name+' joined the draft.');
  }
  function buildActor(name,character){
    const a=createCharacter(studio.id(),name,character.art);
    a.chibiRig=character.rig;a.layerMode='depth';a.rig.height=character.height??1.65;
    return a;
  }
  async function source(key,params){
    const found=all().find(a=>a.castIdentity?.template===key);
    if(found){selectActor(found);return;}
    const result=await send({action:'castStudy',task:'source',...params});
    const a=buildActor(result.brief.name,result.character);
    const identity=identify(a);
    identity.template=key;identity.portrait=result.brief;
    identity.raw=result.raw;
    a.castPerformance={schema:'cast-performance/1',line:result.brief.text,voice:result.brief.voice};
    add(a);
    label('Original Artistry rig · '+a.name+' · choose Adapt to 3D to fit a new mesh.');
  }
  for(const k of locks)form.elements.namedItem(k).addEventListener('change',()=>{
    if(selected)identify(selected).locks=locks.filter(key=>form.elements.namedItem(key).checked);
    touch();
  });
  const studyRequest=a=>({raw:a.castIdentity?.raw,brief:a.castIdentity?.portrait});
  async function adapt(independent=false,a=selected,graph=null,previewOnly=false){
    if(!a)actorRequired();
    if(!independent&&['character-wish-rig/1','character-guide/1'].includes(a.modelGuide?.schema)){
      const study=await volumeStudy({studio,name:a.name,cutout:a,depth:+field('volumeDepth').value});
      const reconstruction=study.document.reconstruction;
      let previous=studies.get(a.id)?.document;
      if(!previous&&a.castStudy){const r=await send({action:'castRevision',project:a.castStudy.project,commit:a.castStudy.commit});previous=r.document;}
      if(previous?.reconstruction?.hairGroom&&reconstruction?.hairGroom){
        const baseline=previous.reconstruction.hairReview??await reviewHairGroom(a,previous,(canvas,scene)=>studio.thumbnail(canvas,0,scene));
        const decision=compareHairReviews(baseline,reconstruction.hairReview);
        if(!decision.automaticReplacement)throw Error(decision.reason);
        reconstruction.hairReviewComparison=decision;
      }
      if(a!==selected)return;
      studies.set(a.id,study);screen='Compare';show('Identity');
      if(reconstruction?.hairReview){
        label('Measured front hair contour '+(reconstruction.hairReview.approximateFrontSilhouetteIoU*100).toFixed(1)+'% overlap · side/rear inferred · artistic review required.');return;
      }
      label(reconstruction?.facialAnatomy?.mouthConstruction?'Connected facial anatomy · editable lids, lips and oral geometry · inferred depth and unverified hidden surfaces.':reconstruction?.schema==='wish-character-volume/1'?'Inferred 3D volume · front registered · sides and back unverified.':'Layered 3D study · profile and hidden surfaces need review.');return;
    }
    const params=studyRequest(a);
    if(!independent&&!params.raw)throw Error('Choose a measured Artistry portrait in My cast, or use New 3D concept.');
    if(independent){
      params.raw=undefined;
      params.brief={fictional:true,name:a.name.slice(0,48),text:field('line').value||'Hello.',voice:performance().voice,
        context:a.castIdentity?.description||'Original adult portrait concept',focal:75,
        design:{face:field('face').value,age:+field('age').value,hair:field('hair3').value,
          wardrobe:field('garment').value,complexion:field('complexion').value}};
    }
    if(graph){
      const paramsFor=id=>graph.nodes.find(n=>n.id===id).params;
      const face=paramsFor('face'),hair=paramsFor('hair');
      params.brief.design.age=Math.max(0,Math.min(1,(face.age-18)/63));
      params.brief.design.hair=hair.style==='wrap'?'wrap':'coils';
      params.brief.design.face=({round:'rounded',angular:'angular'})[face.parts?.jaw]||'balanced';
      params.features={jaw:{horizontal:face.parts?.jaw==='tapered'?-.22:0}};
      for(const id of ['eye_l','eye_r','brow_l','brow_r','nose','mouth','ear','forehead','chin','cheek_l','cheek_r']){
        const {label,cage,...profile}=partProfile(face,id);
        if(cage)Object.assign(profile,{horizontal:cage.e[0],vertical:cage.s[1]});
        params.features[id]=profile;
      }
      params.shape=Object.fromEntries(["nose","jaw","lips","cheeks","eyes"].map(k=>[k,face[k]]));
      params.palette={skin:paramsFor('skin').tone,eyes:face.iris,cloth:paramsFor('wardrobe').dress,hair:hair.hair,wrap:hair.wrap};
    }
    const perf=performance();
    const request={action:'castStudy',task:independent?'concept':'adapt',...params,line:perf.line,voice:perf.voice};
    const ref=sessionReferences.get(a)||a.castIdentity;
    if(independent&&ref?.reference){
      request.referenceImage=ref.reference;
      request.referenceFit=ref.fit;
      if(!request.referenceFit)throw Error('No usable fit yet. Try a front view or adjust the points.');
    }
    const key=graph?JSON.stringify(request):null;
    if(!independent||request.referenceImage)request.scene=castingScene(studio,a.name);
    const r=key&&key===trial?.key?trial.result:await send(request);
    if(r.document?.reconstruction)Object.assign(r,await referencePreview(studio,r.document));
    if(!r.image)r.image=await image(r.preview);
    if(previewOnly){
      trial={key,result:r,inputs:trialKey()};example=false;paint();
      label(r.document.reconstruction?'LMMI reference preview · create to keep this rig.':'Cycles preview · create to keep this model.');return;
    }
    trial=null;
    if(r.document?.referenceFit?.method==='local-photo/1'||r.document?.referenceFit?.mode==='neutral-head'){
      a.castIdentity.fit=r.document.referenceFit;
      if(referenceImage===request.referenceImage)pin(referenceImage,a.castIdentity.fit);
    }
    if(graph&&!all().includes(a))add(a);
    studies.set(a.id,r);
    if(a===selected){screen='Compare';input('frame','Portrait');show('Identity');canvas.scrollIntoView({block:'center'});label(r.document.reconstruction?'LMMI · source-built rig · inspect the estimated depth before approval.':'Native Cycles study · review required. Save the editable study to keep it.');}
  }
  async function editAssets(){
    actorRequired();
    if(!current()){
      if(selected.castStudy)await openStudy();
      else if(selected.castIdentity?.raw||selected.modelGuide?.schema==='character-wish-rig/1')await adapt();
      else throw Error('Select a 3D study or adapt an Artistry character first.');
    }
    const actor=selected, initial=current();
    const prepared=await send({action:'castAssets',document:initial.document});
    if(actor!==selected||current()!==initial)return;
    const host=q('[data-assets]');
    host.replaceChildren();host.hidden=false;
    for(const pane of root.querySelectorAll("[data-pane]"))pane.hidden=true;
    root.classList.remove("lc-building");
    let draft=prepared.document;
    assetWorkspace({host,send,state:()=>draft,report:e=>label(e.message),
      download:(name,blob)=>{
        const a=document.createElement('a');a.href=URL.createObjectURL(blob);
        a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
      },
      commit:async atelier=>{
        if(actor!==selected)throw Error('Reopen Asset Studio for this character.');
        const previous=current();
        const {document:next}=await send({action:'castAssets',document:draft,atelier});
        const study=await referencePreview(studio,next);
        if(selected!==actor||current()!==previous)throw Error('The selected study changed. Reopen Asset Studio.');
        draft=next;studies.set(actor.id,study);trial=null;screen='Compare';
        input('frame','Portrait');paint();
        label('Updated study · compare with the original, then save the editable study.');
      },cast:true});
    host.querySelector('details').open=true;
    host.scrollIntoView({block:'nearest'});
  }
  async function openStudy(){
    actorRequired();
    if(current())return;
    const pin=selected.castStudy;
    if(!pin)throw Error('Create a 3D study in Identity first.');
    const a=selected;
    const r=await send({action:'castRevision',project:pin.project,commit:pin.commit});
    if((r.document.artistryFit?.source||r.document.conceptSource)!==pin.source)throw Error('The linked study changed. Review the new revision separately.');
    const study={document:r.document,image:await image(pin.preview),preview:pin.preview,linked:true};
    if(pin.nativeReview?.commit===pin.commit){
      try{const proof=await send({action:'filmJob',job:pin.nativeReview.job});
        if(verifiedNativeCharacterReview(proof,{project:pin.project,commit:pin.commit}))study.nativeReceipt=proof.receipt;
      }catch{} // A saved picture is not proof of an available native receipt.
    }
    studies.set(a.id,study);
  }
  async function link(){
    const a=selected,r=current();
    if(!r||r.linked)throw Error('Generate a new study before saving.');
    const {project:p}=await send({action:'import',document:r.document});
    a.castStudy={schema:'cast-study/1',project:p.id,commit:p.head,source:r.document.artistryFit?.source||r.document.conceptSource,preview:r.preview,review:'pending'};
    r.linked=true;touch();paint();label('Saved '+p.title+' in Projects. Save this draft to keep the link.');
  }
  async function nativeReview(){
    if(reviewBusy)throw Error('A character review is already running.');
    actorRequired();const a=selected;
    if(!current()&&a.castStudy)await openStudy();
    const study=current();if(!study)throw Error('Adapt this character to 3D first.');
    const nativeState=window.lightekAppState;
    if(nativeState&&!nativeState.capabilities?.includes('filmRender'))throw Error('Native film rendering is not verified. Open Nevaeh Film Engine Maintenance.');
    const renderer=q('[data-renderer]').value,status=q('[data-native-status]');
    const button=q('[data-task=nativeReview]'),cancel=q('[data-task=cancelNativeReview]');
    reviewBusy=true;reviewJob=null;button.disabled=true;cancel.disabled=true;
    const matches=()=>root.isConnected&&selected===a&&current()===study;
    try{
      if(!study.linked)await link();
      if(!matches())throw Error('The selected study changed. Reopen it before rendering.');
      status.textContent='Binding the saved character to the native film stage…';
      const bound=await prepareNativeCharacterReview({send,study:a.castStudy,renderer});
      // Keep the existing project and advance its pinned revision. A new
      // lighting/render revision is pending review; the rig remains intact.
      if(a.castStudy.commit!==bound.project.head){
        a.castStudy={...a.castStudy,commit:bound.project.head,review:'pending'};
        delete a.castStudy.nativeReview;delete study.nativeReceipt;
        study.document=bound.document;touch();
      }
      if(!matches())throw Error('Saved film stage. Reopen the selected character to render.');
      const expected={project:bound.project.id,commit:bound.project.head};
      reviewJob=await send({action:'filmStart',project:expected.project,revision:bound.project.revision,mode:'still',quality:'review'});
      cancel.disabled=reviewJob.status!=='rendering';
      while(reviewJob.status==='rendering'){
        status.textContent='Rendering the saved character locally on CPU…';
        await new Promise(resolve=>setTimeout(resolve,900));
        reviewJob=await send({action:'filmJob',job:reviewJob.job});
      }
      if(!verifiedNativeCharacterReview(reviewJob,expected))throw Error(reviewJob.error||('Native review '+reviewJob.status+'; no verified character frame.'));
      const file=await send({action:'filmArtifact',job:reviewJob.job,file:'preview.png'});
      if(file.mime!=='image/png'||typeof file.data!=='string'||!file.data||file.data.length>2_999_970)throw Error('Native preview PNG could not be attached to the character.');
      const preview='data:image/png;base64,'+file.data,im=await image(preview);
      if(im.width!==reviewJob.receipt.width||im.height!==reviewJob.receipt.height)throw Error('Native preview dimensions do not match the render receipt.');
      if(a.castStudy.commit!==expected.commit)throw Error('Study revised during rendering. The native job receipt is retained separately.');
      a.castStudy.preview=preview;a.castStudy.nativeReview={job:reviewJob.job,commit:expected.commit};a.castStudy.review='pending';
      Object.assign(study,{document:bound.document,image:im,preview,nativeReceipt:reviewJob.receipt,mesh:null});touch();
      status.textContent=reviewJob.receipt.renderer+' · '+reviewJob.receipt.width+' × '+reviewJob.receipt.height+' · inspect against the source before accepting likeness.';
      if(matches()){screen='Compare';paint();label(status.textContent);}
    }catch(e){status.textContent=e.message;throw e;}
    finally{reviewBusy=false;button.disabled=false;cancel.disabled=true;}
  }
  function draw(a,c,x,w,h,t,paired=false){
    if(!a)return;
    const art=pics.get(a.art),rig=a.chibiRig;
    if(!art)return;
    const portrait=field('frame').value==='Portrait'&&!paired;
    const eyes=rig?.meta?.artistry?.surfaces?.filter(p=>['eye_l','eye_r'].includes(p.id));
    const scale=Math.min(w/art.width,h/art.height)*(portrait?(eyes?.length===2?2.25:1.95):.94);
    const dw=art.width*scale,dh=art.height*scale;
    c.save();c.translate(x+(w-dw)/2,portrait?-dh*.03:(h-dh)*.63);
    if(rig){
      const animation=rig.animations[motion];
      const active=animation?{...rig,clips:[{name:motion,start:0,duration:60}]}:rig;
      const [smile,brow,lookDown]=emotionMap[motion]||[0,0,0];
      const cue=audio&&take?.cues.find(v=>audio.currentTime>=v.start&&audio.currentTime<v.end);
      const speech=cue&&cue.value!=='X'?(cue.value==='D'?.95:.4):0;
      drawChibi(c,active,pics,dw,dh,t,{headAngle:a.rig.headAngle,parallax:val('medium')==='2.5D'?Math.sin(t*1.6)*16:0,
        reaction:{smile,brow,lookDown,inner:brow},speech,speechShape:[0,1,speech,0,0]});
    }else if(a.modelGuide?.schema==='character-wish-rig/1'){
      const cue=audio&&take?.cues.find(v=>audio.currentTime>=v.start&&audio.currentTime<v.end);
      const speech=cue&&cue.value!=='X'?(cue.value==='D'?.95:.4):0;
      const blink=Math.max(0,1-Math.abs((t%3.6)-1.7)/.085);
      drawWishArtwork(c,a,pics,dw,dh,t,{blink,gaze:Math.sin(t*.9)*.4,brow:Math.sin(t*1.4)*.25},[speech,1]);
    }else if(Object.keys(a.layers||{}).length){
      for(const l of orderedLayers(a.layers)){const layer=pics.get(l.art);if(layer){
        const pan=val('medium')==='2.5D'&&a.layerMode==='depth'?Math.sin(t*1.6)*l.depth*dw*.0006:0;
        c.globalAlpha=l.opacity;c.drawImage(layer,l.x*dw+pan,l.y*dh,dw,dh);c.globalAlpha=1;
      }}
    }else c.drawImage(art,0,0,dw,dh);
    c.restore();
  }
  function background(c,w,h,light){
    const g=c.createRadialGradient(w*.47,h*.32,0,w*.5,h*.47,w*.64);
    g.addColorStop(0,({Studio:'#365b7b',Daylight:'#95c5cb',Sunset:'#bd7356',Night:'#323b84'})[light]);g.addColorStop(1,'#050e1a');
    c.fillStyle=g;c.fillRect(0,0,w,h);
  }
  function paint(t=0){
    if(panel.hidden||!root.isConnected)return;
    const width=creating()?Math.max(460,Math.round(460*canvas.clientWidth/Math.max(canvas.clientHeight,1))):832;
    if(canvas.width!==width)canvas.width=width;
    const r=current(),w=canvas.width,h=canvas.height;
    if(creating()&&trial&&trial.inputs===trialKey()){
      const i=trial.result.image;
      background(ctx,w,h,visual.light);ctx.drawImage(i,(w-h*i.width/i.height)/2,0,h*i.width/i.height,h);
      q('[data-empty-viewport]').hidden=true;
      q('[data-name]').textContent=field('name').value;
      q('[data-badge]').textContent=trial.result.document.reconstruction?'LMMI   /   DRAFT':'CYCLES   /   DRAFT';
      return;
    }
    if(creating()){
      const i=generatedImage||(designPreview&&draftImage)||referencePreviewImage||(selected?pics.get(selected.art):null);
      ctx.fillStyle='#111b26';ctx.fillRect(0,0,w,h);
      q('[data-empty-viewport]').hidden=!!i;
      q('[data-name]').textContent=i?(field('name').value||'Untitled character'):'';
      q('[data-badge]').textContent=generatedImage?'LOCAL PREVIEW · REVIEW':i?(designPreview?'DESIGN PREVIEW':'REFERENCE / CAST'):'';
      field('wipe').hidden=field('orbit').hidden=true;
      if(i){const scale=Math.min(w/i.width,h/i.height)*.93;ctx.drawImage(i,(w-i.width*scale)/2,(h-i.height*scale)/2,i.width*scale,i.height*scale);}
      return;
    }
    if(screen==='Benchmark'&&selected&&exampleImage.naturalWidth){
      background(ctx,w,h,visual.light);
      const scale=Math.min(w*.5/exampleImage.width,h/exampleImage.height)*.94;
      const dw=exampleImage.width*scale,dh=exampleImage.height*scale;
      ctx.drawImage(exampleImage,w*.25-dw/2,(h-dh)*.63,dw,dh);
      draw(selected,ctx,w/2,w/2,h,t,true);
      q('[data-name]').textContent='Shelly   /   '+selected.name;
      q('[data-badge]').textContent='QUALITY REVIEW';
      field('wipe').hidden=field('orbit').hidden=true;
      return;
    }
    const split=r&&screen==='Compare',wipe=r&&screen==='Split';
    const original=!r||screen==='Original'||screen==='Pair';
    field('wipe').hidden=!wipe;field('orbit').hidden=!r||screen!=='Study';
    q('[data-name]').textContent=selected?.name||'Example scene';
    q('[data-badge]').textContent=original?(selected?.chibiRig?'RIG PREVIEW':selected?'ARTWORK':'SCENE'):(split?'SOURCE   /   3D':r.mesh||!r.nativeReceipt?'3D VIEWPORT / SAVED PREVIEW':'NATIVE FILM REVIEW');
    ctx.save();background(ctx,w,h,visual.light);
    const medium=val('medium'),direction=!q('[data-pane=Direction]').hidden&&screen==='Original';
    const monitor=direction&&['3D','Live Action','Hybrid'].includes(medium);
    q('[data-plate]').hidden=!['Live Action','Hybrid'].includes(medium);
    q('[data-direction]').textContent='';
    if(monitor){
      const message=preview(canvas,medium,val('style'),plate(),r?.image||pics.get(selected?.castStudy?.preview),()=>draw(selected,ctx,0,w,h,t),visual);
      q('[data-direction]').textContent=message||'Look preview · '+val('style')+' · draft only';
      q('[data-badge]').textContent=message?'INPUT NEEDED':medium.toUpperCase()+' DRAFT';
    }else if(!selected||field('frame').value==='Scene'&&original){
      if(sample){
        const actors=all();
        const scene=actors.length?{...sample,actors,shots:sample.shots.map(s=>({...s,target:'both'})),lines:[],visualProfile:null}:sample;
        studio.thumbnail(canvas,0,scene);
      }
    }else if(screen==='Pair'){
      draw(selected,ctx,0,w/2,h,t,true);draw(all().find(a=>a!==selected),ctx,w/2,w/2,h,t,true);
    }else{
      ctx.save();
      if(split){ctx.beginPath();ctx.rect(0,0,w/2,h);ctx.clip();}
      if(original||split||wipe)draw(selected,ctx,0,split?w/2:w,h,t);
      ctx.restore();
      if(!original){
        const i=r.mesh&&screen==='Study'?r.mesh:r.image;
        const width=h*i.width/i.height,center=split?w*.75:w*.5;
        if(wipe){const x=w*field('wipe').value/100;ctx.beginPath();ctx.rect(x,0,w-x,h);ctx.clip();background(ctx,w,h,visual.light);}
        ctx.drawImage(i,center-width/2,0,width,h);
      }
    }
    ctx.restore();
    if(original&&!monitor)grade(canvas,visual,val('medium')==='2D'?val('style'):null);
    if(r){
      const fit=r.document.artistryFit;
      const built=r.document.reconstruction;
      const correction=r.document.neutralCorrection;
      const report=correction?.provider==='Mitsuba'?`Mitsuba · ${correction.trials} trials · fit error ${correction.history[0].toFixed(3)} → ${correction.loss.toFixed(3)} · review likeness · `:'';
      q('[data-report]').textContent=report+(built?(built.schema==='wish-character-volume/1'?'LS inferred volume · side/rear unverified · ':'LMMI · ')+built.surfaces+' surfaces · '+built.joints+' joints · '+(built.facialAnatomy?.mouthConstruction?'connected face and oral rig · ':'')+'estimated depth · ':fit?Object.entries(fit.relativeErrors).map(([k,v])=>k+' '+(v*100).toFixed(2)+'%').join(' · ')+' — contour differences only. ':'Independent concept · no correspondence measurements. ')+(r.linked?selected.castStudy.review:'Unsaved study');
    }else q('[data-report]').textContent=selected?.modelGuide?.schema==='character-wish-rig/1'?'Semantic 2.5D character · artistic and hidden-surface review pending':selected?.modelGuide?'Layered character · ready for a 3D study':selected?.castIdentity?.raw?'Source measured · ready to adapt':'Select an Artistry portrait from My cast to compare identities.';
  }
  function animate(){
    cancelAnimationFrame(frame);last=performanceNow();
    function tick(ms){
      if(!root.isConnected||panel.hidden){stop();return;}
      const t=(ms-last)/1000;paint(t);if(t<Math.max(3,audio?.duration||0))frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
  }
  function swatches(){
    if(panel.hidden)return;
    const rail=q('.lc-swatches');rail.replaceChildren();
    for(const button of root.querySelectorAll('[data-choices=style] button')){
      let c=button.querySelector('canvas');
      if(!c){c=document.createElement('canvas');c.width=144;c.height=104;button.prepend(c);}
      const g=c.getContext('2d');background(g,c.width,c.height,visual.light);
      if(selected)draw(selected,g,0,c.width,c.height,0);else g.drawImage(canvas,0,0,c.width,c.height);
      if(val('medium')==='2D')grade(c,visual,button.value);
      else if(val('medium')==='2.5D'&&selected?.chibiRig){
        background(g,c.width,c.height,visual.light);
        draw(selected,g,0,c.width,c.height,button.value==='Multiplane'?.4:button.value==='Cinematic parallax'?1.4:2.5);
       }else if(val('medium')!=='2.5D'){
        background(g,c.width,c.height,visual.light);
        const msg=preview(c,val('medium'),button.value,plate(),current()?.image||pics.get(selected?.castStudy?.preview),()=>draw(selected,g,0,c.width,c.height,0),visual);
        if(msg){c.remove();continue;}
      }
      button.onpointerenter=()=>{if(val('medium')==='2.5D')animate();};
      button.onpointerleave=()=>{cancelAnimationFrame(frame);paint();};
    }
    for(const light of lights){
      const b=button(light,()=>{visual.light=light;touch();paint();swatches();});
      const c=document.createElement('canvas');c.width=168;c.height=108;
      const g=c.getContext('2d');background(g,c.width,c.height,light);
      if(selected)draw(selected,g,0,c.width,c.height,0);else g.drawImage(canvas,0,0,c.width,c.height);
      grade(c,{...visual,light});b.prepend(c);b.setAttribute('aria-pressed',String(visual.light===light));rail.append(b);
    }
  }
  let take=null,takeOwner=null;
  function concept(){
    const text=field('description').value||val('vision');
    const values={};
    for(const [word,color] of Object.entries({silver:'#d7d9de',black:'#211f25',brown:'#70442f',green:'#397858',blue:'#244f98',teal:'#167d81',red:'#a33349',gold:'#d8a934',white:'#ecebea'})){
      for(const [part,key] of [['hair','hair'],['curls','hair'],['eyes','eyes'],['jacket','coat'],['shirt','coat'],['pants','pants']]){
        if(text.toLowerCase().includes(word+' '+part))values[key]=color;
      }
    }
    if(/curl/i.test(text))values.hairStyle='curls';
    if(/waves/i.test(text))values.hairStyle='waves';
    if(/shirt/i.test(text))values.outfit='shirt';
    design(values);label('Nevaeh · '+(Object.keys(values).join(', ')||'No supported wardrobe or hair cues found.'));
  }
  async function make(update=false){
    const name=field('name').value.trim();
    if(!name)throw Error('Name the new character.');
    if(update&&(!additions.includes(selected)||!selected.castIdentity?.design))throw Error('Choose a new editable design first.');
    if(!update&&val('mode')==='Autonomous')concept();
    const values=Object.fromEntries(Object.keys(kaiTemplate.style).map(k=>[k,field(k).value]));
    const a=buildActor(name,await createAuthoredRig(values));
    identify(a).design=values;
    a.castIdentity.description=field('description').value;
    if(update){
      const old=selected;
      Object.assign(old,{art:a.art,chibiRig:a.chibiRig,name});
      identify(old).finishReview={standard:'shelly/1',checks:[]};
      old.castIdentity.design=values;old.castIdentity.description=a.castIdentity.description;
      touch();cast();selectActor(old);
    }else add(a);
    show('My cast');
  }
  async function speak(){
    actorRequired();stop();screen='Original';
    const a=selected,perf=performance();
    if(!perf.line)throw Error('Enter a short line.');
    const brief=a.castIdentity?.portrait||{fictional:true,name:a.name.slice(0,48),text:perf.line,design:defaultDesign(),voice:perf.voice,context:'Fictional cast audition',focal:75};
    take=await send({action:'castStudy',task:'speak',brief,voice:perf.voice,line:perf.line});
    takeOwner=a;
    audio=new Audio(take.audio);audio.onended=()=>{audio=null;paint();};
    await audio.play();animate();label(take.label+' · '+take.duration.toFixed(1)+' s');
  }
  async function mesh(){
    const r=current();if(!r)return;
    const angle=+field('orbit').value;
    if(!angle){r.mesh=null;paint();return;}
    const d=r.document;
    await loadStageTextures(d.stage3d);
    const c=document.createElement('canvas');c.width=704;c.height=396;
    const shot=d.shots[0];
    studio.thumbnail(c,0,{...d,shots:[{...shot,camera3d:{...shot.camera3d,azimuth:angle}}]});
    r.mesh=c;paint();
  }
  async function activate(cmd){
    if(cmd==='Create'){newCharacter();return;}
    if(cmd==='generatePreview'||cmd==='generateFullBody'){inspector('Generate');if(referenceImage||cmd==='generateFullBody')illustration.fullBody();q('[data-generate]').focus();return;}
    if(modes.includes(cmd)){show(cmd);return;}
    if(cmd==='benchmark'){actorRequired();if(!exampleImage.src)exampleImage.src=portraitExample;await exampleImage.decode();screen='Benchmark';paint();return;}
    if(cmd==='shelly'){
      const actor=await shelly(studio.id());await preload(actor);add(actor);input('frame','Full body');paint();return;
    }
    if(cmd==='expand'){const big=root.classList.toggle('lc-large');q('[data-task=expand]').textContent=big?'Collapse':'Expand';return;}
    if(['Study','Compare','Split','Original'].includes(cmd)){
      if(cmd!=='Original')await openStudy();screen=cmd;paint();return;
    }
    if(cmd==='ref'){field('refFile').click();return;}
    if(cmd==='nativeReview')return nativeReview();
    if(cmd==='cancelNativeReview'){if(reviewBusy&&reviewJob?.status==='rendering')await send({action:'filmCancel',job:reviewJob.job});return;}
    if(cmd==='measure'){
      if(q('[data-pane=Create]').hidden)show('Create');
      marks=marks?null:[];q('[data-guide]').textContent=marks?guide[0]:'';
      q('[data-composer]').open=true;return;
    }
    if(cmd==='clearRef'){if(selected)sessionReferences.delete(selected);pin(null);paint();return;}
    if(cmd==='model'){field('modelFile').click();return;}
    if(cmd==='volume')return generateModel();
    if(cmd==='native'||cmd==='previewHuman'){
      const name=field('name').value.trim();if(!name)throw Error('Name the new character.');
      const graph=human.graph(),params=id=>graph.nodes.find(n=>n.id===id).params;
      if(!referenceImage&&params('face').age<18)throw Error('The portrait rig uses adult anatomy. Choose the rigged illustration for younger characters.');
      const a=buildActor(name,compileHuman(graph));identify(a).description=field('description').value;
      attach(a);
      await adapt(true,a,graph,cmd==='previewHuman');return;
    }
    if(cmd==='mechanical'){
      add(fabricateCharacter({id:studio.id(),name:field('name').value,shell:field('alloy').value,coat:field('enamel').value,design:field('shellShape').value,accessory:field('attachment').value}));
      show('My cast');return;
    }
    if(cmd==='library'){casting.open=true;form.elements.namedItem('search').focus();return;}
    if(cmd==='import'){field('file').click();return;}
    if(cmd==='new'||cmd==='kai'){
      design(cmd==='kai'?kaiTemplate.style:{...kaiTemplate.style,hairStyle:'short',outfit:'shirt'});
      input('name',cmd==='kai'?kaiTemplate.name:'');input('description','');return;
    }
    if(cmd==='make'||cmd==='update')return make(cmd==='update');
    if(cmd==='suggest')return concept();
    if(cmd==='reset'){Object.assign(visual,resetGrade());design(visual);touch();paint();swatches();return;}
    if(cmd==='save-style'){
      const a=document.createElement('a');a.download='studio-look.json';
      a.href=URL.createObjectURL(new Blob([JSON.stringify({visual,medium:val('medium'),style:val('style')})],{type:'application/json'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);return;
    }
    if(cmd==='load-style'){field('preset').click();return;}
    actorRequired();
    if(cmd==='variation'||cmd==='copy'){
      const a=copy(selected);a.id=studio.id();a.name=a.name.slice(0,42)+(cmd==='copy'?' copy':' variation');
      delete a.poses;delete a.heldProps;delete a.castStudy;
      if(cmd==='copy'){delete a.lomInheritance;delete identify(a).parent;}
      else identify(a).parent=selected.id;
      add(a);return;
    }
    if(cmd==='speak')return speak();
    if(cmd==='play'){
      if(!selected.castPerformance?.take)throw Error('Keep a take first.');
      stop();take=selected.castPerformance.take;audio=new Audio(take.audio);await audio.play();animate();return;
    }
    if(cmd==='stop'){stop();paint();return;}
    if(cmd==='pair'){
      if(all().length<2)throw Error('Add a second character.');
      screen='Pair';animate();return;
    }
    if(cmd==='keep'){
      if(!take||takeOwner!==selected)throw Error('Audition this character first.');
      selected.castPerformance={...performance(),take};touch();label('Take attached to character.');return;
    }
    if(cmd==='adapt'||cmd==='concept'){
      const graph=selected?.chibiRig?.meta?.characterComposition;
      if(graph&&!selected.castIdentity?.raw&&(selected.castIdentity?.fit||graph.nodes.find(n=>n.id==='face').params.age>=18))
        return adapt(true,selected,graph);
      return adapt(cmd==='concept');
    }
    if(cmd==='assets')return editAssets();
    if(cmd==='link')return link();
    if(cmd==='accept'||cmd==='revise'){
      if(!current()?.linked)throw Error('Save the editable 3D study first.');
      if(cmd==='accept'&&!current()?.nativeReceipt&&current().document.reconstruction?.schema==='wish-character-volume/1')throw Error('Render the native character review before accepting likeness.');
      selected.castStudy.review=cmd==='accept'?'accepted':'revise';touch();paint();
    }
  }
  root.addEventListener('click',e=>{
    const b=e.target.closest('[data-task]');if(!b)return;
    e.stopPropagation();
    const task=b.dataset.task;
    if(['shelly','assets','previewHuman','native','volume','make','update','adapt','concept','speak','link','Compare','Study','Split'].includes(task)){
      job(task==='adapt'?'Building the editable 3D study…':'Preparing '+task+'…',()=>activate(task));
    }else activate(task).catch(e=>label(e.message,e));
  });
  root.addEventListener('input',e=>{
    const k=e.target.dataset.field;if(!k)return;
    e.stopPropagation();
    if(['contrast','exposure','saturation'].includes(k)){visual[k]=+field(k).value;touch();swatches();}
    if(selected){
      if(k==='role'){identify(selected).role=field(k).value;touch();shelf();}
      if(['headAngle','height','shoulderWidth'].includes(k)){selected.rig[k]=+field(k).value;touch();}
      if(['accent','emotion','pace','f0Hz','line'].includes(k)){
        selected.castPerformance=performance();take=null;touch();
      }
    }
    if(k==='frame'){
      if(field(k).value==='Scene'){
        studio.loadStarterArt({actors:all()}).then(()=>paint()).catch(e=>label(e.message));
      }
      swatches();
    }
    paint();
  });
  field('orbit').onchange=()=>mesh().catch(e=>label(e.message));
  async function generateModel(file){
    const name=field('name').value.trim()||file?.name.split('.')[0]||selected?.name;
    if(!name)throw Error('Name the new character.');
    const art=referenceImage||selected?.art;
    if(!file&&!art)throw Error('Choose a transparent reference or a cast cutout first.');
    const r=await volumeStudy({studio,name,file,image:file?null:await image(art),color:field('volumeColor').value,depth:+field('volumeDepth').value});
    const actor=createCharacter(studio.id(),name,file||referenceImage?r.preview:art);
    add(actor);studies.set(actor.id,r);screen='Study';show('Identity');
    label('3D viewport · orbit to inspect, then use Cinematic character review for the native rendered frame.');
  }
  field('modelFile').onchange=()=>job('Opening model…',async()=>{
    const f=field('modelFile').files[0];field('modelFile').value='';if(f)await generateModel(f);
  });
  async function loadReference(f){
    if(!f)return;
    const url=await portraitFile(f);
    if(url.length>3000000)throw Error('Choose a smaller reference.');
    pin(url);label('Finding facial features…');
    const trace=await studio.traceCast(url).catch(()=>null);
    if(referenceImage!==url||marks||fit)return;
    const features=trace?.features;
    applyFit(features?[...trace.eyes,...features.cheeks,...features.jaw,...features.nose]:[],features?.method,features?.ratios);
    if(!fit){
      field('bust').checked=true;
      q('[data-guide]').textContent='Preview to fit this portrait locally. Use Adjust points for a manual fit.';
    }
    label('Reference pinned · pick colours from the image.');
  }
  field('refFile').onchange=()=>job('Reading reference…',async()=>{const f=field('refFile').files[0];field('refFile').value='';await loadReference(f);});
  field('file').onchange=()=>job('Reading local artwork…',async()=>{
    const file=field('file').files[0];if(!file)return;
    if(file.size>12000000)throw Error('Choose a file under 12 MB.');
    if(file.name.endsWith('.ltkactor'))add(openCharacterFile(JSON.parse(await file.text()),studio.id()));
    else if(file.name.endsWith('.ltkcharacter')){
      const raw=await file.text();
      const result=await send({action:'castStudy',task:'art',raw});
      const actor=buildActor(result.name,result.character);
      {
        const design=defaultDesign(),perf=performance();
        if(JSON.parse(raw).surfaces.some(s=>s.id==='headwrap'))design.hair='wrap';
        Object.assign(identify(actor),{raw,portrait:{fictional:true,name:result.name.slice(0,48),
          text:perf.line,voice:perf.voice,context:'Imported Artistry character',focal:75,
          design,...(result.measurement?{artistry:result.measurement}:{})}});
      }
      add(actor);
    }else add(createCharacter(studio.id(),file.name.split('.')[0].slice(0,48),await portraitFile(file)));
    field('file').value='';show('My cast');
  });
  field('preset').onchange=()=>job('Loading grade…',async()=>{
    const file=field('preset').files[0];if(!file||file.size>4096)throw Error('Choose a Studio look preset.');
    const {medium,style,visual:v}=JSON.parse(await file.text());
    if(v?.schema!=='visual-style/1'||!lights.includes(v.light)||['contrast','saturation','exposure'].some(k=>!Number.isInteger(v[k])||v[k]<40||v[k]>160))throw Error('Invalid style.');
    for(const [k,value] of [['medium',medium],['style',style]]){
      if(!Array.from(form.elements.namedItem(k).options).some(o=>o.value===value))throw Error('Unknown direction.');
      choose(k,value);
    }
    for(const k of Object.keys(visual))visual[k]=v[k];
    design(visual);touch();paint();swatches();label('Preset applied.');
  });
  function reference(ref,raw){
    show('My cast');
    if(raw)q('[data-templates]').append(button('Rig '+ref.name,()=>job('Compiling source…',()=>source(ref.source.version,{brief:ref.portrait,raw}))));
  }
  function sync(){
    if(panel.hidden)return;

    paint();swatches();
  }
  async function enter(){
    if(panel.hidden)return;
    if(!loaded){
      loaded=true;show('Direction');selectActor(selected);
      try{templates=(await send({action:'castTemplates'})).templates;}
      catch(e){loaded=false;label(e.message);return;}
      for(const t of templates)q('[data-templates]').append(button('Cast '+t.title,()=>job('Compiling original artwork…',()=>source(t.id,{template:t.id}))));
    }
    sync();
    const offers=q('[data-offers]');offers.replaceChildren();
    const mode=val('mode');if(mode==='Manual'||panel.hidden)return;
    const text=val('vision');
    const requested=new Set();
    if(/\bShelly\b/i.test(text))requested.add('shelly');
    for(const scene of parseScreenplay(val('script')).scenes)for(const d of scene.dialogue)requested.add(d.speaker.trim().toLowerCase());
    const castRequest=text.match(/(?:use|cast|include)\s+([^.,;\n]{1,48}?)\s+from (?:my |the )?(?:character )?library/i);
    if(castRequest)requested.add(castRequest[1].trim().toLowerCase());
    for(const t of templates){
      const name=t.title.split(' · ')[0].toLowerCase();
      if(text.toLowerCase().includes(name))requested.add(name);
    }
    const designs=new Map();
    for(const [,kind,name,brief] of text.matchAll(/^\s*create (human|robot) ([^:\n]{1,48}):[ \t]*([^\n]{1,240})/gim)){
      const id=name.trim().toLowerCase();
      designs.set(id,{name:name.trim(),kind:kind.toLowerCase(),brief});
      requested.add(id);
    }
    const operations=[];
    for(const name of requested){
      if(!name||all().some(a=>a.name.toLowerCase()===name)||proposals.has(name))continue;
      const match=templates.filter(t=>t.title.split(' · ')[0].toLowerCase()===name);
      async function prepare(){
        if(all().some(a=>a.name.toLowerCase()===name))return;
        if(name==='shelly'&&!designs.has(name)){
          await activate('shelly');
          if(val('medium')==='3D'){await adapt();await link();}
        }
        else if(designs.has(name)){
          const spec=designs.get(name);
          const [shell='#416c91',coat='#c98947']=spec.brief.match(/#[a-f0-9]{6}/ig)||[];
          const actor=spec.kind==='robot'?fabricateCharacter({id:studio.id(),name:spec.name,shell,coat,
            design:/angular/i.test(spec.brief)?'angular':'rounded',accessory:/utility/i.test(spec.brief)?'utility':'receiver'}):
            buildActor(spec.name,generateHuman(spec.brief));
          identify(actor).description=spec.brief;
          if(val('medium')==='3D'&&spec.kind==='human'&&actor.chibiRig.meta.characterComposition.nodes.find(n=>n.id==='face').params.age>=18){
            await adapt(true,actor,actor.chibiRig.meta.characterComposition);
            await link();
          }else add(actor);
        }else if(match.length===1){
          await source(match[0].id,{template:match[0].id});
          if(val('medium')==='3D'){await adapt();await link();}
        }else{
          const response=await send({action:'reusableObjects',query:name});
          const choices=response.items.filter(a=>a.type==='Character.Instance'&&a.name.toLowerCase()===name);
          if(choices.length!==1){
            label('Choose a revision or create '+name+' in My cast.');show('My cast');form.elements.namedItem('search').value=name;return;
          }
          const row=choices[0];
          const {actor}=await send({action:'productionCast',pin:{project:row.project,commit:row.head,object:row.id,kind:row.type,version:row.version}});
          add(actor);
          if(val('medium')==='3D'&&!actor.castStudy){
            const graph=actor.chibiRig?.meta?.characterComposition;
            if(actor.castIdentity?.raw){await adapt();await link();}
            else if(graph&&(actor.castIdentity?.fit||graph.nodes.find(n=>n.id==='face')?.params.age>=18)){await adapt(true,actor,graph);await link();}
          }
        }
        proposals.add(name);
      }
      if(mode==='Assisted')offers.append(button('Review casting · '+name,()=>job('Preparing '+name+'…',async()=>{await prepare();offers.replaceChildren();})));
      else operations.push(prepare);
    }
    if(operations.length)job('Nevaeh is preparing the requested cast…',async()=>{
      for(const task of operations)await task();
    });
  }
  form.elements.namedItem('mode').addEventListener('change',()=>{if(!panel.hidden)enter().catch(e=>label(e.message));});
  return {refresh,enter:()=>enter().catch(e=>label(e.message,e)),stop,sync,add,reference,show:tab=>tab==='Create'?newCharacter():show(tab),save:()=>({visual:copy(visual),base:baseCast})};
}
function performanceNow(){return window.performance.now();}

