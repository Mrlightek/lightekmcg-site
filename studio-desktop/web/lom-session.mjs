import {delivery as lmmiDelivery} from './lmmi-engine.mjs';
import {mountBoard,inputsFor,parameterEditor,addOperation} from './kaiso-board.mjs';
import {mountKaisoHelp} from './kaiso-help.mjs';
import {mountFilmStage} from "./film-stage.mjs";
// The editor is a working projection of a durable LOM revision.
// Serialize writes, reject stale revisions, and never discard an unsaved draft.
export class ObjectSession {
  constructor(send,read,validate,onSaved,onError){
    Object.assign(this,{send,read,validate,onSaved,onError,record:null,pending:Promise.resolve(),generation:0,saved:0,timer:null});
  }
  changed(){
    this.generation++;
    clearTimeout(this.timer);
    this.timer=setTimeout(()=>this.flush().catch(this.onError),450);
  }
  async flush(force=false){
    clearTimeout(this.timer);this.timer=null;
    const job=async()=>{
      if(!force&&this.generation===this.saved)return this.record;
      const generation=this.generation,document=this.validate(this.read());
      // Freeze the projection before the HTTP request; later edits get another revision.
      const body=JSON.parse(JSON.stringify(document));
      const result=await this.send(this.record?{action:'commit',project:this.record.id,revision:this.record.revision,document:body}:{action:'import',document:body});
      this.record=result.project;this.saved=generation;
      if(this.generation===generation)this.onSaved(this.record);
      return this.record;
    };
    const result=this.pending.then(job);
    this.pending=result.catch(()=>{});
    return result;
  }
  async bind(document,record=null){
    await this.flush();
    clearTimeout(this.timer);
    const next=record??(await this.send({action:'import',document:this.validate(document)})).project;
    while(this.generation!==this.saved)await this.flush();
    this.record=next;this.generation=0;this.saved=0;
    return next;
  }
  async recover(){
    clearTimeout(this.timer);await this.pending;
    if(this.generation===this.saved)return;
    const generation=this.generation,document=JSON.parse(JSON.stringify(this.validate(this.read())));
    const result=await this.send({action:'import',document});
    this.record=result.project;this.saved=generation;
    if(this.generation===generation)this.onSaved(this.record);
  }
  reset(){clearTimeout(this.timer);this.record=null;this.generation=0;this.saved=0;}
}

export function installObjectBrowser({send,produceEpisode,desktopRender,canEncode,current,ensureProject=async()=>null,open,flush,recover,exportCopy,report,validate,downloadFile}){
  const button=document.createElement('button');
  button.type='button';button.id='lom-projects';button.textContent='My projects';
  document.getElementById('open').before(button);
  const dialog=document.createElement('dialog');dialog.id='lom-browser';dialog.setAttribute('aria-label','Local projects and objects');
  dialog.innerHTML='<div class="lom-head"><div><h2>My projects</h2><p>Stored locally in Lightek Object Engine</p></div><button data-lom="close">Close</button></div><div class="lom-actions"><button data-lom="assets">Reusable objects</button><button data-lom="originals">Studio originals</button><button data-lom="import">Import project file</button><button data-lom="copy">Export project copy</button><button data-lom="refresh">Refresh</button><button data-lom="film">Film stage template</button><button data-lom="film-assets">Import film assets</button><button data-lom="film-anatomy">Refine anatomy</button><button data-lom="recover" hidden>Save unsaved draft separately</button></div><div class="lom-layout"><nav aria-label="Stored projects" class="lom-projects"></nav><section class="lom-detail"><h3>Choose a project</h3></section></div><p class="lom-status" role="status" aria-live="polite"></p>';
  document.body.append(dialog);
  // AppKit WKWebView on the Intel Big Sur baseline predates native dialog.
  if(!dialog.showModal){
    dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');
    dialog.style.position='fixed';dialog.style.top='50%';dialog.style.left='50%';
    dialog.style.transform='translate(-50%,-50%)';dialog.style.zIndex='10000';dialog.style.margin='0';
    dialog.hidden=true;
    dialog.showModal=()=>{dialog.hidden=false;dialog.setAttribute('open','');};
    dialog.close=()=>{dialog.hidden=true;dialog.removeAttribute('open');};
  }
  const style=document.createElement('style');
  style.textContent='#lom-browser{width:min(960px,92vw);height:min(690px,88vh);padding:22px;background:#101b2b;color:#e2ebf8;border:1px solid #36516b;border-radius:12px;box-shadow:0 20px 80px #0009}#lom-browser::backdrop{background:#050910bf}#lom-browser h2,#lom-browser h3{margin:0 0 8px}#lom-browser p{margin:4px 0;color:#a4b7cd}#lom-browser button,#lom-browser input,#lom-browser select{font:inherit}#lom-browser button{cursor:pointer}#lom-browser .lom-head{display:flex;justify-content:space-between;align-items:center}#lom-browser .lom-actions{display:flex;gap:8px;margin:16px 0;flex-wrap:wrap}#lom-browser .lom-layout{display:grid;grid-template-columns:minmax(180px,28%) 1fr;gap:18px;height:calc(100% - 160px);min-height:0}#lom-browser .lom-projects,#lom-browser .lom-detail{overflow:auto;min-width:0}#lom-browser .lom-projects button,#lom-browser .lom-objects button{text-align:left;display:block;width:100%;margin:4px 0;white-space:normal;overflow-wrap:anywhere}#lom-browser .lom-projects button[aria-current=true]{border-color:#70bcfc;background:#19344e}#lom-browser .lom-filter,#lom-browser .lom-controls{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}#lom-browser .lom-fields label{display:grid;grid-template-columns:1fr 2fr;gap:10px;margin:8px 0;align-items:center}#lom-browser .lom-fields input{width:100%;min-width:0}#lom-browser .lom-status{margin-top:12px;overflow-wrap:anywhere}#lom-browser .lom-links{padding-left:18px;overflow-wrap:anywhere}#lom-browser small{display:block;color:#93abc6}';
  style.textContent+=`
    #lom-browser [hidden],#lom-browser[hidden],#lom-browser.composing .lom-projects,
    #lom-browser.composing .lom-actions{display:none!important}
    #lom-browser.composing{width:96vw;height:95vh;box-sizing:border-box;max-width:100vw;max-height:100vh;padding:14px}
    #lom-browser.composing .lom-layout{display:block;height:calc(100% - 96px)}
    #lom-browser.composing .lom-detail{height:100%;display:flex;flex-direction:column;align-items:stretch;box-sizing:border-box}
    #lom-browser.composing .lom-detail>button{align-self:flex-start}
    #lom-browser.composing .lom-detail>p{display:none}
    #lom-browser.composing h3{margin:4px 0}
    .kaiso-work{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(320px,1fr);gap:16px;min-height:0;flex:1}
    .kaiso-side,.kaiso-main{min-width:0;overflow:auto;padding:6px}
    .kaiso-side summary{cursor:pointer;padding:8px 0;color:#98d7ff}
    .kaiso-stage .active-node,.kaiso-side .selected-node{outline:2px solid #54cfff}
    .kaiso-side textarea{background:#091523;color:#e0efff;line-height:1.45;padding:8px}
    @media(max-width:760px){.kaiso-work{display:block;overflow:auto}.kaiso-main,.kaiso-side{overflow:visible}}
  `;
  document.head.append(style);
  const nav=dialog.querySelector('.lom-projects'),detail=dialog.querySelector('.lom-detail'),status=dialog.querySelector('.lom-status');
  let selected=null, busy=false, filter='',search='',offset=0;
  const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
  const msg=t=>status.textContent=t;
  const waiting=new Set();
  const run=fn=>async()=>{
    if(busy)return;
    busy=true;dialog.setAttribute('aria-busy','true');
    try{await fn();}catch(e){msg(e.message);report(e);}
    finally{
      busy=false;dialog.removeAttribute('aria-busy');
      for(const button of waiting)button.removeAttribute('aria-disabled');
      waiting.clear();
    }
  };
  const btn=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=run(fn);
    if(busy){b.setAttribute('aria-disabled','true');waiting.add(b);}
    return b;};
  const call=(action,extra={})=>send({action,project:selected.id,...extra});
  async function copyObject(source,item){
    await flush();
    const target=current()??await ensureProject();
    if(target?.kind!=='Studio.Project')throw Error('Open a scene to add this object.');
    const payload={project:target.id,revision:target.revision,sourceProject:source.id,
      sourceCommit:source.head,sourceObject:item.id,sourceVersion:item.version};
    const preview=await send({action:'previewReuse',...payload});
    validate(preview.document);
    const result=await send({action:'reuse',...payload,newId:preview.newId});
    await open(result);dialog.close();
  }
  async function assets(){
    const input=el('input'),matches=el('div');
    input.type='search';input.placeholder='Character, object or project';
    input.maxLength=200;input.setAttribute('aria-label',input.placeholder);
    const page=async start=>{
      const {items,more}=await send({action:'reusableObjects',query:input.value.trim(),offset:start});
      matches.replaceChildren();
      for(const item of items){
        const row=el('div',undefined,'lom-controls');
        row.append(btn('Add to scene',()=>copyObject({id:item.project,head:item.head},item)),
          el('span',item.name),el('small',[item.title,item.characterType].filter(Boolean).join(' · ')));
        matches.append(row);
      }
      if(!items.length)matches.append(el('p','No saved objects match. Choose a Studio original to add it to My projects.'));
      if(start)matches.append(btn('Previous',()=>page(start-50)));
      if(more)matches.append(btn('Next',()=>page(start+50)));
    };
    const find=btn('Find',()=>page(0));
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();find.click();}};
    nav.replaceChildren(btn('My projects',()=>list()),btn('Studio originals',originals));
    detail.replaceChildren(el('h3','Reusable objects'),el('p','Add an independent copy from a saved project. Your source stays intact.'),input,find,matches);
    await page(0);input.focus();
  }
  dialog.querySelector('[data-lom=assets]').onclick=run(assets);
  async function originals(){
    const {originals}=await send({action:'studioOriginals'});
    const input=el('input'),matches=el('div');
    input.type='search';input.placeholder='Search productions';
    input.setAttribute('aria-label',input.placeholder);
    input.style.width='100%';
    nav.replaceChildren(btn('Back to my projects',()=>list()),input,matches);
    detail.replaceChildren(el('h3','Studio originals'),el('p','Choose a production to open its local workspace. Your edits stay in My projects. Create a variation for an independent copy.'));
    const draw=()=>{
      matches.replaceChildren();
      for(const entry of originals){
        if(!(entry.label+' '+entry.title).toLowerCase().includes(input.value.trim().toLowerCase()))continue;
        const choice=btn(entry.label,async()=>{
          msg('Preparing local objects…');
          const {project}=await send({action:'openOriginal',id:entry.id});
          filter='';search='';offset=0;
          await list(project.id);msg('Ready to open, reuse or create a variation.');
        });
        choice.append(el('small',entry.title));matches.append(choice);
      }
      if(!matches.childElementCount)matches.append(el('p','No matching originals.'));
    };
    input.oninput=draw;draw();input.focus();
  }
  dialog.querySelector('[data-lom=originals]').onclick=run(originals);
  async function list(prefer=current()?.id){
    dialog.classList.remove('composing');
    const {projects}=await send({action:'list'});nav.replaceChildren();
    for(const p of projects){
      const b=btn(p.title,async()=>{selected=p;filter='';search='';offset=0;await list(p.id);});
      b.append(el('small',p.kind+' · revision '+p.revision));b.setAttribute('aria-current',String(p.id===prefer));nav.append(b);
    }
    selected=projects.find(p=>p.id===prefer)??projects[0]??null;
    if(selected)await objects();else detail.replaceChildren(el('p','Create or import a production to begin.'));
  }
  async function productionIntelligence(study){
    const project=selected.id,revision=selected.revision;
    const execute=(selector,args={})=>send({action:'intelligenceRun',project,revision,selector,arguments:args});
    const panel=el('section'),recipe=el('select'),summary=el('p'),rows=el('ol');
    recipe.setAttribute('aria-label','Production recipe');
    panel.append(btn('Back to objects',objects),el('h3','Production intelligence'),recipe,summary);
    const {result}=await execute('lpi.recommend',{family:'all'});
    const planned=study.productionBrief?.recipes??[];
    const rank=item=>planned.includes(item.id)?planned.indexOf(item.id):planned.length;
    for(const item of result.candidates.slice().sort((a,b)=>rank(a)-rank(b)))
      recipe.add(new Option((planned.includes(item.id)?'Project · ':'')+item.title,item.id));
    const requirements=el('p');
    panel.append(requirements);
    const portrait=btn('Direct Artistry portrait',()=>composition(true,null,'lpi.portrait'));
    const portraitRecipe=study.portraitBrief?(await execute('lpi.plan',{recipe:'auto'})).result.recipe:null;
    if(portraitRecipe)recipe.value=portraitRecipe;
    const checkFace=btn('Compare 2.5D and 3D',()=>composition(true,null,'lpi.identityReview'));
    checkFace.hidden=portrait.hidden=true;
    let refreshGeneration=0;
    const refresh=async()=>{
      const generation=++refreshGeneration,chosen=recipe.value;
      checkFace.hidden=portrait.hidden=true;
      master.disabled=review.disabled=true;
      summary.textContent='Checking recipe prerequisites…';
      requirements.textContent='';
      rows.replaceChildren();
      const {result:p}=await execute('lpi.plan',{recipe:chosen});
      if(generation!==refreshGeneration||p.recipe!==recipe.value)return;
      checkFace.hidden=portrait.hidden=p.recipe!==portraitRecipe;
      summary.textContent=p.hardware.profile+' · '+p.hardware.freeMiB+' MiB free · '+p.stages.length+' stages · review only';
      requirements.textContent='Recipe inputs · '+p.inputs.join(', ')+' — delivery · '+p.requestedDeliveries.map(x=>x.split('.').pop()).join(', ');
      const plan=p.sourcePlan;
      rows.replaceChildren();
      if(plan.blockers.length)requirements.append(el('p',plan.blockers.join(' · ')));
      master.disabled=review.disabled=checkFace.disabled=portrait.disabled=!!plan.blockers.length;
      for(const key of plan.reverseOrder){
        const s=p.graph[key],state=p.readiness[key],line=el('li'),info=el('details');
        info.append(el('summary',s.operation+' · '+state.status),
          el('div','Stage · '+p.workItems[key].state+' · group '+(p.workItems[key].ext.wave+1)),
          el('div','Prerequisites · '+(s.after.join(', ')||'Project')),
          ...Object.entries(plan.bindings[key]).map(([field,sources])=>el('div',
            field+' ← '+(sources.length===1?sources[0]:sources.length?'Choose between '+sources.join(', '):'Supply or verify source'))),
          el('div','Providers · '+(state.providers.join(', ')||'Review operation')),
          el('div','Checks · '+(s.gates.join(', ')||'None declared')),
          el('div','On failure · '+s.failure));
        if(state.adapter&&study.filmScene)info.append(btn('Open '+state.adapter,()=>composition(true,null,state.adapter)));
        line.append(info);rows.append(line);
      }
    };
    recipe.onchange=()=>{refresh().catch(e=>{msg(e.message);report(e);});};
    const master=btn('Render local master candidate',()=>composition(true,null,'lpi.renderMaster',recipe.value));
    const review=btn('Run recipe for review',()=>composition(true,null,'lpi.runRecipe',recipe.value));
    panel.append(master,review);
    panel.append(btn('Verify film providers',async()=>{
      summary.textContent='Running local native exercises…';
      const {result:r}=await execute('lpi.verify');
      await refresh();
      summary.textContent+=' · '+r.evidence.filter(e=>e.outcome==='pass').length+'/'+r.evidence.length+' film probes passed · '+r.supplemental.filter(e=>e.outcome==='pass').length+'/'+r.supplemental.length+' additional probes passed · '+r.untested.length+' without probes';
    }));
    const {templates}=await send({action:'lpiTemplates'});
    for(const template of templates)panel.append(btn('New · '+template.title,async()=>{
      const {document}=await send({action:'lpiTemplates',key:template.id});
      const saved=await send({action:'import',document});
      await list(saved.project.id);
    }));
    if(study.portraitBrief&&study.artistrySource)panel.append(checkFace,portrait);
    if(study.filmScene?.stageBinding)panel.append(btn('UHD 4K review',()=>composition(true,null,'lpi.uhdReview')));
    panel.append(rows);
    detail.replaceChildren(panel);
    await refresh();
  }
  function portraitPanel(brief,source=''){
    const fields=el('div',undefined,'lom-controls');
    const field=(title,value,options)=>{
      const label=el('label',title+' ');
      const input=el(options?'select':'input');
      if(options)for(const item of options)input.add(new Option(item,item));
      input.value=String(value);
      label.append(input);fields.append(label);
      return input;
    };
    const art=el('input');
    art.type='file';art.accept='.ltkcharacter';art.setAttribute('aria-label','Original 2.5D character');
    fields.append(el('span','Original 2.5D character'),art);
    const name=field('Character name',brief.name);
    const context=field('Fictional background',brief.context);
    const text=field('Spoken line',brief.text);
    const face=field('Face shape',brief.design.face,['balanced','rounded','angular']);
    const hair=field('Hair',brief.design.hair,['wrap','coils']);
    const age=field('Age blend (0–1)',brief.design.age);
    const complexion=field('Skin palette',brief.design.complexion,['warm','deep']);
    const wardrobe=field('Blouse palette',brief.design.wardrobe,['indigo','terracotta']);
    const focal=field('Lens (65–90 mm)',brief.focal);
    const renderer=field('Renderer',['cycles-host','cycles-core'].includes(brief.renderer)?'Native Cycles core':'Standalone Cycles',['Standalone Cycles','Native Cycles core']);
    renderer.setAttribute('aria-label','Renderer');
    const accent=field('Pronunciation',brief.voice.accent,['trinidadEnglish','trinidadElder']);
    const emotion=field('Delivery',brief.voice.emotion,['neutral','warm','quiet']);
    const pace=field('Words per minute',brief.voice.pace);
    const pitch=field('Pitch (Hz)',brief.voice.f0Hz);
    const proportions=brief.artistry?field('Face proportions','Artistry',['Artistry','Adult preset']):null;
    proportions?.setAttribute('aria-label','Face proportions');
    const voiceInfo=el('p');
    function describeVoice(){
      voiceInfo.textContent=brief.unit?.text===text.value.trim()
        ?'LMMI recorded performance ('+brief.unit.region+'). Cadence affects timing and pitch. The speaker keeps their accent.'
        :'LMMI vocal tract synthesis. Regional pronunciation is experimental.';
    }
    text.addEventListener('input',describeVoice);
    describeVoice();
    const overrides=el('details');
    overrides.append(el('summary','Skin, hair, eyes and expression'),
      el('p','Leave any field empty to let the portrait preset set it.'));
    const sliders=el('div',undefined,'lom-controls');
    overrides.append(sliders);
    const controls=[
      ['SkinMaterial','melanin','Melanin',0,1],
      ['SkinMaterial','hemoglobin','Hemoglobin',0,1.5],
      ['SkinMaterial','age_spots','Pigment spots',0,.8],
      ['SkinMaterial','micro_normal_strength','Pore relief',0,1.5],
      ['SkinMaterial','periorbital_darkening','Under-eye shading',0,.6],
      ['HairMaterial','grey_fraction','Silver fraction',0,1],
      ['HairMaterial','strand_radius','Strand radius (µm)',20,80],
      ['HairGroom','frizz','Frizz',0,1],
      ['Eye','pupil_diameter','Pupil diameter (mm)',1.5,8.5],
      ['Eye','arcus_senilis','Iris edge haze',0,1],
      ['Eye','wetness','Eye moisture',0,1],
      ['ExpressionModel','smile_au12','Smile',0,1],
      ['ExpressionModel','smile_au6_coupling','Lid response to smile',0,1]
    ].map(([group,key,label,min,max])=>{
      const row=el('label',label+' ');
      const input=el('input');
      Object.assign(input,{type:'number',min,max,step:'any',placeholder:min+' – '+max,
        value:brief.realism?.[group]?.[key]??''});
      row.append(input);sliders.append(row);
      return {group,key,input,label};
    });
    name.maxLength=48;context.maxLength=240;text.maxLength=180;
    detail.replaceChildren(btn('Back to objects',objects),el('h3','Speaking portrait'),
      el('p','Create a new fictional brief using the adult portrait preset. The current project stays unchanged.'),
      fields,voiceInfo,overrides,btn('Save new portrait brief',async()=>{
        const {blankProject}=await import('./project.mjs');

        const portraitBrief={fictional:true,name:name.value.trim(),context:context.value.trim(),
          ...(brief.unit?.text===text.value.trim()?{unit:brief.unit}:{}),
          ...(proportions?.value==='Artistry'?{artistry:brief.artistry}:{}),
          text:text.value.trim(),focal:Number(focal.value),renderer:renderer.value==='Native Cycles core'?'cycles-core':'cycles',
          design:{face:face.value,age:Number(age.value),complexion:complexion.value,hair:hair.value,wardrobe:wardrobe.value},
          voice:{accent:accent.value,emotion:emotion.value,pace:Number(pace.value),f0Hz:Number(pitch.value)}};
        for(const {group,key,input,label} of controls){
          if(!input.validity.valid)throw Error(label+' must be within '+input.placeholder+'.');
          if(input.value==='')continue;
          portraitBrief.realism??={};
          portraitBrief.realism[group]??={};
          portraitBrief.realism[group][key]=input.valueAsNumber;
        }
        if(!portraitBrief.name||!portraitBrief.text||!portraitBrief.context||
           [age,focal,pace,pitch].some(i=>!i.value.trim()||!Number.isFinite(Number(i.value)))||
           portraitBrief.design.age<0||portraitBrief.design.age>1||portraitBrief.focal<65||portraitBrief.focal>90||
           portraitBrief.voice.pace<90||portraitBrief.voice.pace>240||portraitBrief.voice.f0Hz<40||portraitBrief.voice.f0Hz>2000||!Number.isInteger(portraitBrief.voice.pace))throw Error('Check the portrait fields. Use 90–240 whole words per minute and 40–2000 Hz.');
        await flush();
        if(art.files.length){
          if(art.files[0].size>4000000)throw Error('Choose a character under 4 MB.');
          source=await art.files[0].text();
          portraitBrief.artistry=(await send({action:'lpiMeasure',source})).artistry;
        }
        const saved=await send({action:'import',document:{...blankProject({title:portraitBrief.name+' · Portrait brief'}),
          ...(source&&portraitBrief.artistry?{artistrySource:source}:{}),portraitBrief}});
        await list(saved.project.id);
        msg('Brief saved. Choose Nevaeh · Speaking portrait to direct the take.');
      }));
  }
  async function objects(){
    dialog.classList.remove("composing");
    const result=await call('query',{type:filter,query:search,offset,limit:100});
    const history=await call('history');selected=history.project;
    detail.replaceChildren(el('h3',selected.title),el('p',selected.kind+' · revision '+selected.revision+' · '+result.total+' matching objects'));
    const controls=el('div',undefined,'lom-controls');
    if(['Studio.Project','Editorial.Sequence','Narrative.Series'].includes(selected.kind)){
      controls.append(btn('Open production',async()=>{const data=await call('open');await open(data);dialog.close();}));
      controls.append(btn('Create variation',async()=>{const title=prompt('Name this independent variation',selected.title+' · variation');if(!title)return;const data=await call('fork',{revision:selected.revision,title});await list(data.project.id);msg('Independent variation created.');}));
      if(selected.kind==='Editorial.Sequence')controls.append(btn('Production styles',()=>productionPanel(null)));
      if(result.types.some(t=>t.type==='Composition.Procedure')&&(selected.kind!=='Editorial.Sequence'||(await call('open')).document.lomComposition))controls.append(btn('Kaiso composition',()=>composition()));
      if(selected.kind==='Studio.Project')controls.append(btn('Storyboard · New Kaiso variation',()=>composition(true)));
      if(history.canUndo){
        controls.append(btn('Undo revision',async()=>{const data=await call('undo',{revision:selected.revision});if(current()?.id===selected.id)await open(data);await list(data.project.id);msg('Previous revision restored.');}));
      }
      if(history.redo)controls.append(btn('Redo revision',async()=>{const data=await call('redo',{revision:selected.revision});if(current()?.id===selected.id)await open(data);await list(data.project.id);msg('Revision reapplied.');}));
    }
    for(const [type,label] of [['Stage.Object','3D objects'],['Character.Instance','Characters']]){
      if(result.types.some(t=>t.type===type))controls.append(btn(label,async()=>{
        filter=type;search='';offset=0;await objects();
      }));
    }
    detail.append(controls);
    if(selected.kind==='Studio.Project'){
      const snapshot=await call('open');
      controls.append(btn('Production styles',()=>productionPanel(snapshot.document)));
      const study=snapshot.document;
      controls.append(btn('Production intelligence',()=>productionIntelligence(study)));
      if(study.portraitBrief)controls.append(btn('Vary portrait brief',()=>portraitPanel(study.portraitBrief,study.artistrySource)));
      if(study.portraitBrief)controls.append(btn('Nevaeh · Speaking portrait',async()=>{
        await flush();
        await composition(true,null,'nevaeh.createHuman');
      }));
      if(study.shots.length===1&&!study.musicSession&&study.stage3d?.objects.filter(o=>o.kind==='character'&&o.id!=='cyclorama').length===1){
        controls.append(btn('Nevaeh · A Familiar Tune',async()=>{
          const {programs}=await call('verandaPrograms',{revision:selected.revision});
          const choices=el('div',undefined,'lom-controls');
          for(const [name,source] of Object.entries(programs)){
            choices.append(btn(name.replaceAll('_',' '),()=>composition(true,source)));
          }
          detail.replaceChildren(btn('Back to objects',objects),el('h3','A Familiar Tune'),
            el('p','Choose an arrangement to edit and preview as a new Kaiso variation.'),choices);
        }));
      }
      const cast=[...snapshot.document.actors,...(snapshot.document.stage3d?.objects??[]).filter(o=>o.kind==='character'&&!o.rig?.materials?.every(m=>m.traceUnlit))];
      if(cast.length)controls.append(btn('Character styles',()=>stylePanel(cast)));
      if(produceEpisode&&snapshot.document.planning?.script?.trim()){
        controls.append(btn('Nevaeh · 1080p 3D production',async()=>{
          await flush();
          await composition(true,null,'nevaeh.produce3D');
        }));
        controls.append(btn('Nevaeh · Produce episode',async()=>{
          await flush();
          const r=await send({action:'intelligenceRun',project:snapshot.project.id,
            revision:snapshot.project.revision,program:'Nevaeh.produceEpisode()'});
          dialog.close();
          await produceEpisode(r);
        }));
      }
      if(snapshot.document.filmScene)mountFilmStage({host:detail,send,record:snapshot.project,document:snapshot.document,flush,open,current,report,downloadFile});
    }
    const filters=el('div',undefined,'lom-filter'),types=el('select');types.setAttribute('aria-label','Object type');types.append(new Option('All object types',''));
    for(const t of result.types)types.append(new Option(t.type+' ('+t.count+')',t.type));
    types.value=filter;types.onchange=run(async()=>{filter=types.value;offset=0;await objects();});
    const input=el('input');input.type='search';input.placeholder='Find an object';input.value=search;input.setAttribute('aria-label','Find an object');
    const find=btn('Find',async()=>{search=input.value;offset=0;await objects();});input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();find.click();}};
    filters.append(types,input,find);detail.append(filters);
    const items=el('div',undefined,'lom-objects');for(const item of result.objects){const b=btn(item.name,()=>inspect(item.id));b.append(el('small',item.type));items.append(b);}detail.append(items);
    const pages=el('div',undefined,'lom-controls');
    if(offset)pages.append(btn('Previous',async()=>{offset=Math.max(0,offset-100);await objects();}));
    if(result.total>offset+100)pages.append(btn('Next',async()=>{offset+=100;await objects();}));detail.append(pages);
  }
  async function productionPanel(scene){
    const {definition,saved}=await send({action:'productionStyles'});
    const form=el('section'),rows=el('div'),preview=el('div');
    const title=s=>s.replace(/_/g,' ').replace(/^./,ch=>ch.toUpperCase());
    const field=(label,input)=>{
      const node=el('label');node.append(document.createTextNode(label+' '),input);return node;
    };
    const palette=el('select');
    palette.add(new Option('Automatic by cast or rhythm','auto'));
    for(const key of Object.keys(definition.productions))palette.add(new Option(title(key),key));
    saved.forEach((entry,i)=>palette.add(new Option('Reuse · '+entry.title,'saved-'+i)));
    const summary=el('p','Select the groups to apply. Preview lists the controls that will change.');
    const selectors={},targets={};
    const stage=scene?.stage3d;
    const choices={
      props:[...(stage?.objects??[]).filter(o=>o.kind!=='character'&&!o.performer),...(scene?.showChair?[{id:'@chair',name:'Chair'}]:[])],
      cinematography:scene?.shots??[],music:scene?.musicSession?.tracks??[]
    };
    const cast=[...(scene?.actors??[]),...(stage?.objects??[]).filter(o=>o.kind==='character'&&o.rig?.materials?.some(m=>!m.traceUnlit))];
    const includeCast=el('input');includeCast.type='checkbox';
    let generation=0,loading=false;
    const clear=()=>{generation++;preview.replaceChildren();};
    for(const [domain,recipes] of Object.entries(definition.domains)){
      const line=el('div',undefined,'lom-controls'),enabled=el('input'),recipe=el('select');
      enabled.type='checkbox';enabled.checked=true;
      recipe.setAttribute('aria-label',title(domain)+' recipe');
      recipe.add(new Option('Follow production',''));
      for(const key of Object.keys(recipes))recipe.add(new Option(title(key),key));
      selectors[domain]={enabled,recipe};
      line.append(field(title(domain),enabled),recipe);
      if(choices[domain]?.length){
        const target=el('select');targets[domain]=target;
        target.setAttribute('aria-label',title(domain)+' target');
        target.add(new Option(({props:'All props',cinematography:'All shots',music:'Master and tracks'})[domain],''));
        for(const item of choices[domain])target.add(new Option(item.name,item.id));
        line.append(target);
      }
      rows.append(line);
    }
    const extra=el('details'),overrides=el('textarea');
    overrides.rows=4;overrides.style.width='100%';overrides.value='{}';
    overrides.setAttribute('aria-label','Production overrides');
    extra.append(el('summary','Override individual controls'),el('p','Use the group name and control, for example {"lighting":{"rimGain":45}}.'),overrides);
    let style='auto';
    palette.onchange=run(async()=>{
      clear();loading=true;
      try{
        const value=palette.value;
        const params=value.startsWith('saved-')?(await send({action:'readProductionStyle',...saved[Number(value.slice(6))]})).params:{style:value};
        style=params.style;
        for(const [key,{recipe,enabled}] of Object.entries(selectors)){
          enabled.checked=!params.groups||params.groups.includes(key);
          recipe.value=params.recipes?.[key]??'';
          recipe.options[0].text=definition.productions[style]?title(definition.productions[style][key])+' · default':'Follow production';
        }
        overrides.value=JSON.stringify(params.overrides??{},null,2);
        for(const input of Object.values(targets))input.value='';
      }finally{loading=false;}
    });
    form.oninput=clear;
    const plan=btn('Preview production style',async()=>{
      if(loading)return;
      clear();const token=generation;
      const params={style,groups:[],recipes:{},targets:{},overrides:JSON.parse(overrides.value)};
      if(includeCast.checked)params.characters={bind:cast.map(x=>x.id)};
      for(const [key,{recipe,enabled}] of Object.entries(selectors)){
        if(!enabled.checked)continue;
        params.groups.push(key);
        if(recipe.value)params.recipes[key]=recipe.value;
        if(targets[key]?.value)params.targets[key]=targets[key].value;
      }
      msg('Evaluating local style…');
      const result=await call('planProductionStyle',{revision:selected.revision,params});
      if(token!==generation)return;
      validate(result.document);
      effectReview(preview,result.trace);
      for(const warning of result.warnings)preview.append(el('p',warning));
      preview.append(btn('Create styled variation',async()=>{
        if(token!==generation)return;
        await flush();
        const applied=await call('applyGraph',{revision:selected.revision,mode:'new',graph:result.graph,receipt:result.receipt});
        await open(applied);dialog.close();
      }));
      msg('Preview ready. The original stays unchanged.');
    });
    form.append(field('Production',palette),summary,rows);
    if(cast.length)form.append(field('Include automatic character styles',includeCast));
    form.append(extra,plan);
    detail.replaceChildren(btn('Back to objects',objects),el('h3','Production styles'),form,preview);
  }
  function effectReview(host,trace){
    for(const step of trace)for(const change of step.effects??[]){
      if(change.domain){
        const part=el('details');
        const heading=[change.clip,change.domain,change.recipe].filter(Boolean).join(' · ');
        part.append(el('summary',heading+' · '+change.changes.length+' changes'));
        for(const [target,key,old,value] of change.changes)
          part.append(el('small',target+' · '+key+'   '+(old??'default')+' → '+value));
        if(!change.changes.length)part.append(el('small','No applicable changes to existing controls.'));
        host.append(part);continue;
      }
      host.append(el('h4',change.bind+' · '+change.characterType+' · '+change.style));
      for(const [group,fields] of Object.entries(change.groups)){
        const part=el('details');
        part.append(el('summary',group+' · '+Object.keys(fields).join(', ')),el('pre',JSON.stringify(fields,null,2)));
        host.append(part);
      }
      for(const m of change.materials)host.append(el('small',(m.name??m.slot)+' roughness '+m.old+' → '+m.new));
      host.append(el('p','Material roughness updates the rig. Other settings are saved as editable controls.'));
    }
  }
  async function stylePanel(cast){
    const {definition}=await send({action:'characterStyles'});
    const preview=el('div'),form=el('div'),style=el('select');
    const choices=(title,items,all)=>{
      form.append(el('h4',title));
      return items.map(([id,name],i)=>{
        const label=el('label'),box=el('input');box.type='checkbox';box.value=id;box.checked=all||i===0;
        label.append(box,document.createTextNode(name));form.append(label,el('br'));return box;
      });
    };
    const targets=choices('Characters',cast.map(a=>[a.id,a.name+' · '+(a.characterType??'untagged')]),false);
    style.setAttribute('aria-label','Character style');style.add(new Option('Automatic by character type',''));
    for(const name of Object.keys(definition.styles))style.add(new Option(name.replace(/_/g,' '),name));
    form.append(el('h4','Style'),style);
    const groups=choices('Effect groups',Object.keys(definition.groups).map(k=>[k,k]),true);
    const checked=boxes=>boxes.filter(b=>b.checked).map(b=>b.value);
    let generation=0;
    form.onchange=()=>{generation++;preview.replaceChildren();};
    const plan=btn('Preview style',async()=>{
      const token=++generation;
      const params={bind:checked(targets),groups:checked(groups)};
      if(style.value)params.style=style.value;
      const proposal=await call('planCharacterStyle',{revision:selected.revision,params});
      if(token!==generation)return;
      validate(proposal.document);preview.replaceChildren();
      effectReview(preview,proposal.trace);
      for(const warning of proposal.warnings)preview.append(el('p',warning));
      preview.append(btn('Create styled variation',async()=>{
        if(token!==generation)return;
        await flush();
        const applied=await call('applyGraph',{mode:'new',graph:proposal.graph,receipt:proposal.receipt,revision:selected.revision});
        await open(applied);dialog.close();
      }));
    });
    detail.replaceChildren(btn('Back to objects',objects),el('h3','Character styles'),form,plan,preview);
  }
  async function composition(fresh=false,program=null,capability=null,recipeID=null){
    const mode=fresh?'new':'update';
    const pin={project:selected.id,commit:selected.head};
    const state=fresh?{project:selected,program:`func Variation() {
    let original = LOM.project(project: ${JSON.stringify(pin.project)}, commit: ${JSON.stringify(pin.commit)})
    let camera = original.camera(focal_length: 85)
    let result = camera.output(title: "Camera study")
    return result
}`,graph:{nodes:[],name:'New Kaiso variation'}}:await call('readGraph');
    let graph=JSON.parse(JSON.stringify(state.graph));
    selected=state.project;
    detail.replaceChildren(btn('Back to objects',objects),el('h3',graph.name),el('p','Typed dependency graph · edit parameters or input connections and preview the actual evaluation.'));
    const cards=el('div',undefined,'lom-objects');
    const controls=el('div',undefined,'lom-controls');
    let draft=null;
    const review=el('section');const code=el('textarea');code.value=program??state.program;code.rows=12;code.setAttribute('aria-label','Kaiso source');code.style.width='100%';code.style.boxSizing='border-box';code.style.fontFamily='monospace';
    dialog.classList.add('composing');
    const boardHost=el('section',undefined,'kaiso-stage');
    const side=el('section',undefined,'kaiso-side');
    const work=el('div',undefined,'kaiso-work');
    const main=el('section',undefined,'kaiso-main');
    work.append(main,side);
    let board,editing=null,epoch=0,timer,modified=false;
    const syncStatus=el('small');
    syncStatus.setAttribute('role','status');
    async function synchronize(stamp){
      if(stamp!==epoch||!editing||!detail.contains(boardHost))return;
      const source=editing==='source';
      try{
        const result=await call('syncKaiso',{revision:selected.revision,...(source?{program:code.value}:{graph:read()})});
        if(epoch!==stamp||!detail.contains(boardHost))return;
        if(source){
          graph=result.graph;
          drawCards();
        }else code.value=result.program;
        board?.draw(result.graph);
        editing=null;code.readOnly=false;cards.inert=false;
        syncStatus.textContent='Source and nodes synchronized · preview to evaluate';
      }catch(error){
        if(stamp===epoch)syncStatus.textContent=error.message;
      }
    }
    const clear=(view='nodes')=>{
      modified=true;const stamp=++epoch;
      clearTimeout(timer);
      editing=view;draft=null;review.replaceChildren(el('small','Stage shows the last evaluation. Preview to update.'));
      syncStatus.textContent='Checking draft…';
      inputsBody.replaceChildren();inputsReview.open=false;
      timer=setTimeout(()=>synchronize(stamp),400);
      code.readOnly=view==='nodes';
      cards.inert=view==='source';
    };
    code.oninput=()=>clear('source');
    function read(){
      if(editing==='source')throw Error('Preview your Kaiso edits first.');
      return {...graph,nodes:graph.nodes.map(n=>({id:n.id,type:n.type,params:n._read(),inputs:{...n.inputs}}))};
    }
    function drawCards(){
      functionName.value=graph.name;cards.replaceChildren();
      for(const node of graph.nodes){
        const card=el('section');card.dataset.binding=node.id;card.style.cssText='padding:12px;margin:8px 0;border:1px solid #36516b;border-radius:8px;background:#142339';
        const name=el('input');name.value=node.id;name.setAttribute('aria-label','Binding '+node.id);
        name.onchange=()=>{
          const id=name.value.trim();
          if(!/^[A-Za-z_]\w{0,63}$/.test(id)||id==='LOM'||graph.nodes.some(n=>n!==node&&n.id===id)){
            name.value=node.id;msg('Choose a unique Kaiso identifier.');return;
          }
          const next=read();
          const renamed=next.nodes.find(n=>n.id===node.id);
          const originalKey=renamed.params.id??node.id;
          for(const n of next.nodes){
            if(n.id===node.id)n.id=id;
            if(originalKey===node.id&&renamed.params.id==null){
              const method=Object.values(help.methods).find(m=>m.kind===n.type);
              for(const [field,spec] of Object.entries(method.fields)){
                if(spec.target===node.type&&n.params[field]===node.id)n.params[field]=id;
              }
            }
            for(const k in n.inputs)if(n.inputs[k]===node.id)n.inputs[k]=id;
          }
          if(next.output===node.id)next.output=id;
          editGraph(next);
        };
        card.append(name,el('small',node.type),btn('Remove node',()=>{
          const next=read();next.nodes=next.nodes.filter(n=>n.id!==node.id);
          for(const n of next.nodes)for(const k in n.inputs)if(n.inputs[k]===node.id)n.inputs[k]='';
          if(next.output===node.id)next.output=next.nodes.find(n=>n.type===help.methods.output.kind)?.id??'';
          editGraph(next);
        }));
        for(const [port,from] of Object.entries(node.inputs)){
          const label=el('label','Input · '+port),input=el('select');input.setAttribute('aria-label',node.id+' '+port);
          for(const n of inputsFor(graph,node,port,help.methods))input.append(new Option(n.id+' · '+n.type,n.id));
          input.value=from;input.onchange=()=>{node.inputs[port]=input.value;clear();};label.append(input);card.append(label);
        }
        const method=Object.values(help.methods).find(m=>m.kind===node.type);
        if(method.binding)card.append(el("small",method.domain+" · "+method.description));
        const editor=parameterEditor(method,node.params,el,()=>clear(),help,graph);
        card.append(editor.form);
        node._read=editor.read;
        if(node.type==='Production.Style')card.append(btn('Save as starter',async()=>{
          const name=prompt('Starter name · lowercase letters, numbers and underscores');
          if(!name)return;
          await send({action:'createStarter',name,params:node._read()});
          msg('Starter saved. Open a new storyboard to use it.');
        }));
        if(node.type==='Object.Source')card.append(btn('Preview source rebase',async()=>{
          const history=await send({action:'history',project:node.params.project});
          const commit=prompt('Source commit (leave the latest to rebase onto it)',history.project.head);if(!commit)return;
          const request={action:'previewRebase',revision:selected.revision,node:node.id,sourceCommit:commit};
          const result=await call(request.action,request);showReview(result,{...request,action:'applyRebase'});
        }));
        cards.append(card);
      }
    }
    function editGraph(next){
      graph=next;
      drawCards();board?.draw(graph);
      inspector.open=true;
      clear();
    }
    function showReview(result,request){
      modified=true;++epoch;clearTimeout(timer);
      validate(result.document);draft={result,request};review.replaceChildren(el('h3','Evaluation preview'),el('p',result.document.format==='lightek.sequence'?result.document.clips.length+' clips':result.document.actors.length+' characters · '+result.document.shots.length+' camera cuts · '+result.document.duration+' seconds'));
      effectReview(review,result.trace);
      for(const warning of result.warnings??[])review.append(el('p',warning));
      const list=el('ul');
      for(const t of result.trace){const previous=state.trace?.find(x=>x.id===t.id);list.append(el('li',t.id+' · '+t.output+' · '+(previous?.fingerprint===t.fingerprint?'unchanged':'re-evaluated')));}
      review.append(list,btn('Apply evaluated revision',async()=>{
        if(!draft)return;
        await flush();
        const result=await call(draft.request.action,{...draft.request,receipt:draft.result.receipt});
        validate(result.document);
        if(current()?.id===result.project.id)await open(result);
        selected=result.project;await composition();msg('Procedural production revision committed.');
      }));
      graph=JSON.parse(JSON.stringify(result.graph));
      editing=null;code.readOnly=false;cards.inert=false;drawCards();board?.draw(graph);board?.show(result.document);
      code.value=result.program;msg('Preview ready. Apply to commit this revision.');
    }
    async function preview(clean){
      const request={revision:selected.revision,graph:clean,mode};
      const stamp=epoch;
      const result=await call('previewGraph',request);
      if(stamp!==epoch)throw Error('Draft changed. Preview again.');
      showReview(result,{...request,action:'applyGraph'});
    }
    const inputsReview=el('details'),inputsBody=el('div');
    inputsReview.append(el('summary','Output prerequisites'),inputsBody);
    controls.append(btn('Check composition inputs',async()=>{
      const stamp=epoch,fromSource=editing==='source'||fresh&&!graph.nodes.length;
      const request={revision:selected.revision,mode,inspectInputs:true,
        ...(fromSource?{program:code.value}:{graph:read()})};
      const result=await call(fromSource?'previewProgram':'previewGraph',request);
      if(stamp!==epoch||!detail.contains(boardHost))return;
      inputsBody.replaceChildren();inputsReview.open=true;
      const plan=result.sourcePlan;
      for(const issue of plan.blockers)inputsBody.append(el('p',issue.node+' · '+issue.reason));
      for(const step of plan.steps){
        const info=el('details');
        info.append(el('summary',step.id+' · '+step.output),
          ...Object.entries(step.inputs).map(([port,src])=>el('div',port+' ← '+src.node+' · '+src.type)));
        if(step.source)info.append(el('small','Saved source · '+String(step.source.commit??'Missing commit').slice(0,12)));
        if(step.required.length)info.append(el('div','Parameters · '+step.required.join(', ')));
        inputsBody.append(info);
      }
      msg(plan.blockers.length?'Restore the named sources before previewing.':'Sources resolved. Preview to evaluate the derived results.');
    }),inputsReview);
    controls.append(btn('Preview node changes',()=>preview(read())));
    controls.append(btn('Preview Kaiso source',async()=>{
      if(editing==='nodes')throw Error('Preview your node edits first.');
      const request={revision:selected.revision,program:code.value,mode};
      const stamp=epoch,result=await call('previewProgram',request);
      if(stamp!==epoch)throw Error('Draft changed. Preview again.');
      showReview(result,{...request,action:'applyProgram'});
    }));
    const section=el('details');section.open=fresh;section.append(el('summary','Kaiso source'),code);
    const guide=el('details'),picker=el('select'),reference=el('div');
    picker.setAttribute('aria-label','Kaiso object type');
    guide.append(el('summary','Kaiso field reference'),picker,reference);
    const inspector=el('details');
    inspector.append(el('summary','Node inspector'),cards);
    const tools=el('div',undefined,'lom-controls'),operations=el('select'),description=el('small');
    operations.setAttribute('aria-label','Kaiso node library');
    main.append(boardHost);
    side.append(syncStatus,controls,review,inspector,section,tools,description,guide);
    detail.append(work);
    inspector.open=!fresh;section.open=true;
    const help=await call('kaisoHelp',{revision:selected.revision});
    const schemas=el('details');
    schemas.append(el('summary','Local LOM definitions'));
    for(const row of help.schemas??[]){
      schemas.append(el('small',row.schema_id+(row.fields?' · '+row.types+' types · '+row.fields+' fields':' · definition')));
    }
    side.append(schemas);
    let renderClip;
    const entries=fresh ? help.intelligences?.filter(e=>e.engine||e.selector.startsWith('lpi.')||['nevaeh.directFilm','nevaeh.produce3D','nevaeh.createHuman','nevaeh.refinePortrait','lbi.buildContextPack','nevaeh.filmResult','nevaeh.produceEpisode'].includes(e.selector)) : help.intelligences;
    if(entries?.length){
      const pane=el('details'),pick=el('select'),expr=el('textarea'),hint=el('small'),out=el('pre');
      const project=selected.id,revision=selected.revision;
      pick.setAttribute('aria-label','Intelligence capability');
      expr.setAttribute('aria-label','Kaiso intelligence expression');
      expr.rows=3;expr.style.width='100%';out.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';
      const grant=el('input');
      grant.type='password';grant.autocomplete='off';grant.placeholder='LCI grant (never saved)';
      grant.setAttribute('aria-label','One-use LCI review grant');
      const outputs=el('div');
      async function jobFile(job,file){
        const parts=[];
        let offset=0,total,mime;
        do{
          const chunk=await send({action:'filmArtifact',job,file,offset});
          if(chunk.offset!==offset||!chunk.data||(total!==undefined&&total!==chunk.total))throw Error('The render changed during download.');
          total=chunk.total;mime=chunk.mime;
          const bytes=Uint8Array.from(atob(chunk.data),c=>c.charCodeAt(0));
          parts.push(bytes);offset+=bytes.length;
        }while(offset<total);
        if(offset!==total)throw Error('Incomplete render download.');
        return new Blob(parts,{type:mime});
      }
      async function showFilm(result){
        outputs.replaceChildren();
        out.textContent=JSON.stringify(result,null,2);
        if(result.status==='rendering'){
          outputs.append(btn('Refresh Nevaeh job',async()=>{
            const next=await send({action:'intelligenceRun',project,revision,
              selector:'nevaeh.filmResult',arguments:{job:result.job}});
            await showFilm(next.result);
          }),btn('Cancel job',async()=>send({action:'filmCancel',job:result.job})));
        }
        if(['failed','interrupted'].includes(result.status)&&result.task?.portrait){
          outputs.append(btn('Resume interrupted portrait',async()=>{
            const next=await send({action:'intelligenceRun',project,revision,
              selector:'nevaeh.refinePortrait',arguments:{job:result.job}});
            await showFilm(next.result);
          }));
        }
        if(result.status==='completed'){
          if(result.receipt.recipeReview){
            const r=result.receipt.recipeReview;
            outputs.append(el('h4',r.title+' · local review'),el('p',r.frames+' frames · '+r.pending.length+' open stages'));
            const viewFile=result.receipt.artifacts.includes('preview.png')?'preview.png':'mix.wav';
            if(result.receipt.artifacts.includes(viewFile)){
              const {data,mime}=await send({action:'filmArtifact',job:result.job,file:viewFile});
              const preview=el(viewFile==='mix.wav'?'audio':'img');
              preview.controls=true;preview.alt=r.title+' review';preview.style.maxWidth='100%';
              preview.src='data:'+mime+';base64,'+data;outputs.append(preview);
            }
            for(const row of r.pending)outputs.append(el('p',row.operation+' · '+row.reason));
          }
          if(result.receipt.identityReview){
            const report=result.receipt.identityReview;
            const compare=el('section'),pair=el('div');
            pair.style.cssText='display:grid;grid-template-columns:1fr 1fr;align-items:start;gap:8px';
            compare.append(el('h4','Artistry source and 3D study'),pair,
              el('p','Compare the silhouette, eyes, age and expression before directing the performance.'));
            for(const [key,value] of Object.entries(report.relativeErrors)){
              compare.append(el('div',key+' width deviation · '+(value*100).toFixed(1)+'%'));
            }
            const correction=report.expressionCorrection;
            if(correction)compare.append(el('p','Resting mouth curve · '+correction.accepted.length+' adjustments · '+(correction.needsReview?'check fit':'within geometric tolerance')));
            outputs.append(compare);
            {
              const [{referenceCanvas},{data:source},{data:plate}]=await Promise.all([
                import('./artistry-workshop.mjs'),
                send({action:'filmArtifact',job:result.job,file:'portrait.ltkstudio'}),
                send({action:'filmArtifact',job:result.job,file:'preview.png'})]);
              const doc=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(source),x=>x.charCodeAt(0))));
              const canvas=referenceCanvas(JSON.parse(doc.artistrySource)),img=el('img');
              img.alt='Rendered 3D identity review';img.src='data:image/png;base64,'+plate;
              canvas.style.width=img.style.width='100%';
              pair.append(canvas,img);
            }
          }
          if(result.receipt.portrait&&!result.receipt.surfaceDetail&&result.receipt.performance?.fps===24){
            outputs.append(btn('Resolve skin and eye detail',async()=>{
              const next=await send({action:'intelligenceRun',project,revision,
                selector:'nevaeh.refinePortrait',arguments:{job:result.job}});
              await showFilm(next.result);
            }));
          }
          if(result.receipt.lpi)outputs.append(btn('Inspect quality gates',async()=>{
            const check=await send({action:'intelligenceRun',project,revision,selector:'lpi.assess',arguments:{job:result.job}});
            const report=check.result;
            const panel=el('section'),gates=el('ul');
            panel.append(el('h4','Quality review · '+report.disposition.approval),
              el('p',report.frameCount+' frames · '+report.corruptFrames.length+' invalid · '+report.deliveryMismatches.length+' delivery issues'),
              el('p','Uncalibrated thresholds · accent requested · human review required'));
            for(const [name,gate] of Object.entries(report.gates)){
              const title=name.split('.').pop().replaceAll('_',' ');
              const row=el('li',title+' · '+gate.status+(gate.actual==null?'':' · '+gate.actual));
              if(gate.action)row.append(el('div',gate.action));
              gates.append(row);
            }
            panel.append(gates);
            outputs.querySelector('[data-quality]')?.remove();
            panel.dataset.quality=report.subjectHash;
            outputs.prepend(panel);
            out.textContent=JSON.stringify(report,null,2);
          }));
          if(result.receipt.project)outputs.append(btn(result.receipt.portrait?'Open speaking portrait':'Open 3D episode',async()=>{
            await flush();
            await open(await send({action:'open',project:result.receipt.project.id}));
            dialog.close();
          }));
          for(const file of [...result.receipt.artifacts,'receipt.json']){
            outputs.append(btn('Save '+file,async()=>{
              await downloadFile(await jobFile(result.job,file),file);
            }));
          }
        }
      }
      const choose=item=>{
        outputs.replaceChildren();
        grant.value='';grant.hidden=item.selector!=='lci.runApproved';
        pick.value=item.selector;expr.value=item.program;hint.textContent=(item.connection?'Site · '+item.connection+' · ':'Local · ')+item.description;
        out.textContent='';
      };
      for(const item of entries)pick.add(new Option((item.connection?'Site · ':'')+item.selector,item.selector));
      pick.onchange=()=>choose(entries[pick.selectedIndex]);
      const matches=el('div');
      expr.oninput=()=>{
        grant.hidden=!expr.value.includes('runApproved');
        matches.replaceChildren();
        const prefix=expr.value.trim();
        if(prefix.endsWith('.'))for(const item of entries.filter(e=>e.program.startsWith(prefix))){
          const b=btn(item.selector,()=>{choose(item);matches.replaceChildren();});
          b.title=item.description;matches.append(b);
        }
      };
      choose(entries.find(e=>e.selector===(capability??(fresh?'nevaeh.directFilm':'nevaeh.production')))??entries[0]);
      if(recipeID)expr.value='Nevaeh.'+capability+'(recipe: '+JSON.stringify(recipeID)+')';
      if(capability)pane.open=true;
      pane.append(el('summary','Nevaeh · Intelligence registry'),el('small','Run on saved revision '+revision),
        pick,hint,expr,grant,matches,btn('Check inputs',async()=>{
          const program=expr.value;
          out.textContent='';
          const report=await send({action:'intelligenceRun',project,revision,program,inspectInputs:true});
          if(expr.value!==program)return;
          out.textContent=report.steps.slice().reverse().map(step=>{
            const lines=[step.selector];
            if(step.target)lines.push('Target · '+step.target);
            if(step.requires.length)lines.push('Requires · '+step.requires.join(', '));
            for(const field of step.inputs){
              const link=step.derived[field];
              lines.push(field+' ← '+(link?link.join('.'):'expression'));
            }
            if(step.production)lines.push('Recipe inputs · '+step.production.inputs.join(', '),...step.production.blockers);
            return lines.join('\n');
          }).join('\n\n');
        }),btn('Run Kaiso expression',async()=>{
          out.textContent='';
          const item=entries.find(e=>expr.value.trim().startsWith(e.program.split('(')[0]+'('));
          outputs.replaceChildren();
          if((item?.engine||['lpi.renderMaster','lpi.runRecipe','lpi.execute','lpi.identityReview','lpi.portrait','lpi.uhdReview','nevaeh.directFilm','nevaeh.produce3D','nevaeh.createHuman','nevaeh.refinePortrait'].includes(item?.selector))&&window.lightekAppState&&!window.lightekAppState.capabilities.includes('filmRender')){
            throw Error(window.lightekAppState.summary);
          }
          const credential=grant.hidden?undefined:grant.value;grant.value='';
          const r=await send({action:'intelligenceRun',project,revision,program:expr.value,
            version:item?.digest,grant:credential,desktop:!!renderClip});
          if(r.selector==='nevaeh.produceEpisode'&&produceEpisode){
            dialog.close();
            await produceEpisode(r);
            return;
          }
          if(r.selector==='lmmi.render'&&r.result.status==='desktopRequired'&&renderClip){
            await renderClip();
            out.textContent='Clip rendered. Open Render history for review.';
            return;
          }
          if(r.result?.provider==='nevaeh')await showFilm(r.result);
          else out.textContent=JSON.stringify(r.result,null,2);
        }),btn('Execution history',async()=>{
          const {runs}=await send({action:'intelligenceHistory',project,revision});
          outputs.replaceChildren();
          for(const row of runs.filter(r=>r.job&&r.revision===revision)){
            outputs.append(btn('View '+row.selector+' · '+row.job.slice(0,8),async()=>{
              const response=await send({action:'intelligenceRun',project,revision,selector:'nevaeh.filmResult',arguments:{job:row.job}});
              await showFilm(response.result);
            }));
          }
          out.textContent=runs.map(r=>r.created+' UTC · r'+r.revision+' · '+r.selector+' · '+r.result_digest.slice(0,12)).join('\n')||'No saved runs.';
        }),outputs,out);
      side.append(pane);
      if(capability){
        pane.append(el('p',capability==='nevaeh.createHuman'?'4K vertical still and 1080p 24 fps speaking scene. Uses the saved portrait brief, local directed voice and native Cycles. Check progress in Execution history.':'Full HD · 24 fps. CPU rendering can take hours. Use [[ANIMATION 6]] and [[SAMPLES 4]] on separate screenplay lines for a faster motion test. Reopen this revision’s Execution history to check the job.'));
        pane.scrollIntoView({block:'nearest'});
      }
    }
    for(const [key,m] of Object.entries(help.methods).sort(([a],[b])=>a.localeCompare(b))){
      if(selected.kind==='Editorial.Sequence'&&!m.sequence)continue;
      operations.add(new Option(m.binding?m.domain+' · '+key+(m.binding==='processor'?' (LMMI)':' (Studio)'):key+' · '+m.kind,key));
    }
    operations.onchange=()=>description.textContent=help.methods[operations.value].description;
    operations.onchange();
    const functionName=el('input');functionName.value=graph.name;
    functionName.setAttribute('aria-label','Kaiso function name');
    functionName.onchange=()=>{graph.name=functionName.value;clear();};
    tools.append(functionName,operations,btn('Add node',()=>{
      const next=addOperation(read(),help,operations.value,pin);
      editGraph(next);
    }));
    if(fresh){
      const parsed=await call('syncKaiso',{revision:selected.revision,program:code.value});
      graph=parsed.graph;
    }
    if(help.objects){
      inspector.insertBefore(btn('Show all nodes',()=>{
        for(const card of cards.children){card.hidden=false;card.classList.remove('selected-node');}
        for(const node of boardHost.querySelectorAll('.active-node'))node.classList.remove('active-node');
      }),cards);
      const focusNode=id=>{
        inspector.open=true;
        for(const card of cards.children){
          card.hidden=card.dataset.binding!==id;
          card.classList.toggle('selected-node',!card.hidden);
        }
        const start=code.value.indexOf('let '+id+' =');
        if(start>=0)code.setSelectionRange(start,code.value.indexOf('\n',start));
        inspector.scrollIntoView({block:'nearest'});
      };
      board=mountBoard(boardHost,{help,pin,fresh,read,preview,el,btn,report,focusNode});
      board.draw(graph);
      if(!fresh){
        const saved=await call('open');
        board.show(saved.document);
        const screening=el('section');boardHost.after(screening);
        const projectId=selected.id;
        controls.append(btn('Render history',async()=>{
          const {prints}=await send({action:'productionHistory',project:projectId});
          const list=el('section'),viewer=el('section');
          list.append(el('strong',prints.length?'Saved renders':'No saved renders for this project.'));
          for(const print of prints){
            const {receipt:r}=print;
            const file=r.files.find(f=>f.startsWith('master.'))??'preview.png';
            const label='Revision '+print.revision+(print.current?' · current':' · previous')+' · '+print.created+' UTC';
            list.append(btn(label,async()=>{
              const {data,mime}=await send({action:'productionArtifact',project:projectId,job:print.job,file});
              const media=el(mime.startsWith('video/')?'video':'img');
              media.controls=true;media.style.width='100%';media.src='data:'+mime+';base64,'+data;
              viewer.replaceChildren(media,el('small',label+' · '+r.provider));
              if(r.review){
                viewer.append(el('small',r.review.status+' · '+(r.review.lufs??'—')+' LUFS · '+(r.review.peakDbtp??'—')+' dBTP'));
                for(const issue of r.review.issues)viewer.append(el('small',issue));
                if(r.review.performance) viewer.append(el("pre",JSON.stringify(r.review.performance,null,2)));
              }
            }));
          }
          screening.replaceChildren(list,viewer);
          screening.scrollIntoView({block:'nearest'});
        }));
        if(desktopRender&&saved.document.stage3d&&saved.document.use3D!==false){
          for(const mode of canEncode?['still','clip']:['still']){
            const renderSaved=async()=>{
              if(modified)throw Error('Apply your preview to render the saved revision.');
              const snapshot=await call('open');
              if(snapshot.project.head!==selected.head)throw Error('Reopen the latest project revision.');
              const t=board.time(),stamp=epoch;
              const state=el('p','Rendering revision '+selected.revision+' at '+t.toFixed(2)+' s');
              screening.replaceChildren(state);
              const active=()=>screening.isConnected&&dialog.hasAttribute('open')&&stamp===epoch;
              const media=await desktopRender({snapshot,time:t,mode,active,progress:(i,n)=>{state.textContent='Frame '+i+' / '+n;}});
              if(!active())return;
              const player=el(mode==='still'?'img':'video');
              const url=URL.createObjectURL(media);player.src=url;player.controls=true;player.style.width='100%';
              const cleanup=new MutationObserver(()=>{if(!player.isConnected){URL.revokeObjectURL(url);cleanup.disconnect();}});
              cleanup.observe(detail,{childList:true,subtree:true});
              screening.replaceChildren(player,el('small','Studio stage · revision '+selected.revision+' · '+t.toFixed(2)+' s'),
                btn('Save render',()=>downloadFile(media,mode==='still'?'Studio-frame.png':'Studio-clip.'+(lmmiDelivery(snapshot.document).master?.container??'mp4'))));
              screening.scrollIntoView({block:'nearest'});
            };
            if(mode==='clip')renderClip=renderSaved;
            controls.append(btn(mode==='still'?'Render current frame':'Render stage clip',renderSaved));
          }
        }else for(const mode of help.stageRender??[])controls.append(btn(mode==='clip'?'Render stage clip':'Render current frame',async()=>{
          if(modified)throw Error('Apply the preview before rendering this edit.');
          const time=board.time();
          let job=await call('filmStart',{revision:selected.revision,provider:'stage',time,mode});
          const progress=el('p','Rendering saved revision '+selected.revision);
          screening.replaceChildren(progress);
          while(job.status==='rendering'){
            await new Promise(resolve=>setTimeout(resolve,750));
            job=await send({action:'filmJob',job:job.job});
            if(job.progress?.frames)progress.textContent='Frame '+job.progress.frame+' / '+job.progress.frames;
            if(!screening.isConnected)return;
          }
          if(job.status!=='completed')throw Error(job.error??job.status);
          const file=mode==='clip'?job.receipt.files.find(f=>f.startsWith('master.')):'preview.png';
          const {mime,data}=await send({action:'filmArtifact',job:job.job,file});
          const media=el(mode==='clip'?'video':'img');
          media.controls=true;media.style.width='100%';media.src='data:'+mime+';base64,'+data;
          screening.replaceChildren(media,el('small',job.receipt.renderer+' · revision '+job.revision));
          const evidence=job.receipt.review;
          if(evidence){
            const label={technicalPass:'Technical checks passed',review:'Review the master',unverified:'Master unverified'};
            screening.append(el('strong',label[evidence.status]??'Check the master'));
            if(evidence.lufs!=null)screening.append(el('small',evidence.lufs+' LUFS · '+evidence.peakDbtp+' dBTP · '+evidence.frames+' decoded frames'));
            for(const issue of evidence.issues)screening.append(el('small',issue));
          }
        }));
      }
    }
    drawCards();
    mountKaisoHelp(section,code,help.methods,help.objects);
    if(help.methods.lciNetworkDevice){
      const catalog=el('details'),body=el('div');
      catalog.append(el('summary','LCI · Security records and policy reference'),body);
      section.insertBefore(catalog,code);
      let loaded=false;
      catalog.ontoggle=async()=>{
        if(!catalog.open||loaded)return;
        loaded=true;
        try{
          const {definition}=await send({action:'lciSchema'});
          const category=el('select'),entry=el('select'),info=el('pre');
          category.setAttribute('aria-label','LCI registry');
          entry.setAttribute('aria-label','LCI definition');
          info.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;max-height:25rem;overflow:auto';
          const groups=Object.entries(definition).filter(([,value])=>value&&typeof value==='object');
          for(const [key] of groups)category.add(new Option(key.replaceAll('_',' '),key));
          category.onchange=()=>{
            const rows=Object.entries(definition[category.value]);
            entry.replaceChildren();
            rows.forEach(([key,v],index)=>entry.add(new Option(v?.id??v?.name??key,String(index))));
            entry.onchange=()=>{info.textContent=JSON.stringify(rows[entry.selectedIndex]?.[1],null,2);};
            entry.onchange();
          };
          category.value='object_types';category.onchange();
          body.replaceChildren(el('p','Local records only. Capability descriptions do not execute changes.'),category,entry,info);
          if(help.reviewPlan){
            const credential=el('input'),ticket=el('input'),result=el('pre');
            credential.type='password';credential.autocomplete='off';credential.placeholder='Local credential';
            ticket.placeholder='Request ID';
            result.style.whiteSpace='pre-wrap';
            const perform=async operation=>{
              const secret=credential.value;
              credential.value='';
              const reply=await call('lciAuthorize',{operation,revision:selected.revision,credential:secret,
                ...(ticket.value.trim()?{requestId:ticket.value.trim()}:{})});
              if(reply.requestId)ticket.value=reply.requestId;
              result.textContent=JSON.stringify(reply,null,2);
            };
            body.append(el('strong','Saved review · '+help.reviewPlan.capability),
              el('small',selected.id+' · revision '+selected.revision+' · '+help.reviewPermission),
              el('pre',JSON.stringify(help.reviewPlan.settings,null,2)),
              el('small','Re-enter a local credential for each step. Approval requires a different principal.'),
              credential,ticket,btn('Request review',()=>perform('request')),
              btn('Approve saved review',()=>perform('approve')),btn('Run once',()=>perform('run')),
              btn('Verify audit history',()=>perform('audit')),btn('Halt reviews',()=>perform('halt')),result);
          }
          for(const r of help.securityReview??[]){
            body.append(el('p',r.id+' · '+(r.profiles.join(', ')||'No matching profile')+
              (r.unbound.length?' · Needs '+r.unbound.join(', '):'')));
          }
          for(const s of help.securitySuggestions??[]){
            body.append(el('small',s.id+' · '+s.targets.join(', ')+' · '+s.condition));
          }
        }catch(error){loaded=false;body.textContent=error.message;}
      };
    }
    if(help.links?.length){
      const links=el('details');links.open=true;
      links.append(el('summary','Live property links'));
      const path=ref=>{
        const [name,root]=Object.entries(help.objects).find(([,o])=>o.kind===ref.category&&o.id===ref.bind)??[ref.bind];
        const slot=Object.entries(root?.members.rig?.members.materials?.members??{}).find(([,m])=>m.slot===ref.slot);
        return name+(ref.slot===undefined?'':'.rig.materials.'+(slot?.[0]??ref.material))+'.'+ref.field;
      };
      for(const {source,target,scale=1,offset=0} of help.links)
        links.append(el('p',path(target)+' ← '+path(source)+' × '+scale+' + '+offset));
      section.insertBefore(links,code);
    }
    const {definition,selectors}=await send({action:'realismSchema'});
    const fieldObjects={...definition.objects};
    for(const method of Object.values(help.methods)){
      if(method.binding)fieldObjects[method.kind]={props:method.fields,description:method.description};
    }
    for(const name of Object.keys(fieldObjects))picker.add(new Option(name,name));
    picker.onchange=()=>{
      const name=picker.value;
      reference.replaceChildren(el('p',fieldObjects[name].description??(definition.schema+' · '+selectors[name])));
      for(const [key,s] of Object.entries(fieldObjects[name].props)){
        const description=[s.type,s.unit,s.animatable?'keyable':'',
          s.min!==undefined?'limits '+s.min+' to '+s.max:'',
          s.plausible?'suggested '+s.plausible.join(' to '):'',
          s.enum?.join(', '),s.default!==undefined?'default '+JSON.stringify(s.default):''].filter(Boolean);
        reference.append(el('strong',key),el('small',description.join(' · ')));
        if(s.note)reference.append(el('p',s.note));
      }
    };
    picker.onchange();
  }
  async function inspect(id){
    const item=await call('inspect',{object:id});
    detail.replaceChildren(btn('Back to objects',objects),el('h3',item.name),el('p',item.type),el('small',item.id));
    const fields=el('div',undefined,'lom-fields'),edits={};
    const editable=['Studio.Project','Editorial.Sequence','Narrative.Series'].includes(selected.kind);
    for(const [key,value] of Object.entries(item.fields)){
      const label=el('label',key),input=el('input');input.value=String(value??'');input.setAttribute('aria-label',key);
      if(typeof value==='boolean'){input.type='checkbox';input.checked=value;}
      if(typeof value==='number'){input.type='number';input.step='any';}
      input.disabled=!editable||value===null||!item.editableFields.includes(key);
      input.onchange=()=>{const next=typeof value==='boolean'?input.checked:typeof value==='number'?Number(input.value):input.value;if(next!==value)edits[key]=next;else delete edits[key];};
      label.append(input);fields.append(label);
    }
    detail.append(fields);
    const target=current();
    if(['Character.Instance','Stage.Object'].includes(item.type)&&target?.kind==='Studio.Project'&&target.id!==selected.id){
      detail.append(btn('Reuse in open production',()=>copyObject(selected,item)));
    }
    if(item.inheritance){
      const p=item.inheritance.source;
      detail.append(el('h3','Pinned inheritance'),el('p',p.kind+' · source object '+p.object),el('small','Commit '+p.commit+' · version '+p.version));
      const fields=el('pre',JSON.stringify(item.inheritance.overrides,null,2));fields.style.whiteSpace='pre-wrap';detail.append(fields);
    }
    if(item.lineage?.length)detail.append(el('p','Derived from pinned source object '+item.lineage[0].source_object));
    if(editable&&item.editableFields.length)detail.append(btn('Apply object changes',async()=>{
      if(!Object.keys(edits).length){msg('No changes to apply.');return;}
      const payload={object:item.id,version:item.version,revision:selected.revision,set:edits};
      const preview=await call('previewPatch',payload);validate(preview.document);
      const result=await call('patch',payload);
      if(current()?.id===selected.id)await open(result);
      selected=result.project;msg('Object changes committed to the production.');await inspect(item.id);
    }));
    detail.append(el('h3','Relationships'));
    const links=el('ul',undefined,'lom-links');for(const edge of item.relationships){const li=el('li',edge.relation+' · '+edge.type+' · ');li.append(btn(edge.name,()=>inspect(edge.target)));links.append(li);}detail.append(links);
  }
  button.onclick=run(async()=>{let problem='';try{await flush();}catch(e){problem=e.message;}dialog.querySelector('[data-lom=recover]').hidden=!problem;dialog.showModal();await list();msg(problem||'');});
  dialog.querySelector('[data-lom=close]').onclick=()=>dialog.close();
  dialog.querySelector('[data-lom=recover]').onclick=run(async()=>{await recover();dialog.querySelector('[data-lom=recover]').hidden=true;await list();msg('Unsaved draft saved as a separate local production.');});
  dialog.querySelector('[data-lom=film]').onclick=run(async()=>{await flush();const r=await send({action:'filmPreset'});await list(r.project.id);msg('Editable native film stage created. Render a frame to review it.');});
  dialog.querySelector('[data-lom=film-assets]').onclick=run(async()=>{const r=await send({action:'filmAssetCatalog'});await list(r.project.id);msg('Rights-cleared production assets registered in LOM.');});
  dialog.querySelector('[data-lom=film-anatomy]').onclick=run(async()=>{const r=await send({action:'filmSubdivideAnatomy'});await list(r.catalog.id);msg('OpenSubdiv: '+r.vertices+' → '+r.refinedVertices+' vertices. Original retained.');});
  dialog.querySelector('[data-lom=refresh]').onclick=run(async()=>{await flush();await list(selected?.id);});
  dialog.querySelector('[data-lom=import]').onclick=()=>{dialog.close();document.getElementById('project-file').click();};
  dialog.querySelector('[data-lom=copy]').onclick=run(async()=>{await exportCopy();msg('Portable project copy requested.');});
  async function reviewOriginal(id){
    await flush();
    const {project}=await send({action:'openOriginal',id});
    selected=(await send({action:'fork',project:project.id,revision:project.revision,title:'Granny · Mac editing review'})).project;
    dialog.showModal();
    await composition();
    return dialog;
  }
  return {reviewOriginal,open:()=>button.click(),assets:run(async()=>{await flush();dialog.showModal();await assets();})};
}
