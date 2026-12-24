import {filmForm,applySetup} from './film-create.mjs';
import {blankProject} from './project.mjs';
import {productionStarters,reusableStarterSequence} from './lmmi-starters.mjs';
import {starterGallery} from './starter-gallery.mjs';
import {assembleProduction,continuityCut,recapExcerpt,titleSequence,trailerDraft} from './creative-sequences.mjs';
import {cutReviewMarkup,productionReviewMarkup} from './production-review-view.mjs';
import {sequenceFrames} from './sequence.mjs';
import {timelineFps} from './timeline-edit.mjs';
import {storyDNAMarkup} from './story-dna-view.mjs';
import {compositionMarkup,drawCompositionEdges,productionCutMarkup} from './composition-view.mjs';
import {creativeBoard} from './creative-canvas.mjs';
import {storyCanvasMarkup} from './story-canvas-view.mjs';
import {creativeChange,dialoguePending,interpretCreative,lightLooks,placeChoices} from './creative-actions.mjs';

const projectViews=[['Story','Story canvas'],['Composition','Composition'],['DNA','Universe DNA'],['Finish','Production cut']];
const assetViews=[['People','People'],['Place','Places'],['Performance','Performance']];
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const options=(values,selected='')=>values.map(([value,label])=>
  '<option value="'+escape(value)+'"'+(value===selected?' selected':'')+'>'+escape(label)+'</option>').join('');
const button=(label,key,value='')=>'<button type="button" data-creative="'+key+'" value="'+escape(value)+'">'+label+'</button>';
const filmSteps=[['Create','Create'],['Story','Write'],['People','Design'],['Performance','Direct'],
  ['Composition','Edit'],['Review','Review'],['Finish','Deliver']];
const filmLabel=key=>filmSteps.find(([id])=>id===key)?.[1];
function homeMarkup(){
  return '<section class="project-start" aria-label="Project actions">'+
    '<button type="button" data-creative="new-project"><span aria-hidden="true">＋</span>New Project</button>'+
    '<button type="button" data-creative="open"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 19V5h7l2 3h9v11H3zm0 0 3-8h16l-2 8"/></svg>Open Project…</button></section>'+
    '<section class="project-recent" aria-label="Recent Projects"><h2>Recent Projects</h2>'+
    '<div data-recent-list aria-live="polite">Loading projects…</div></section>';
}
function fillRecents(list,rows){
  if(!list.isConnected)return;
  if(!rows?.length){
    list.textContent=rows?'Your recent projects will appear here.':'Open a project file to continue on this device.';
    return;
  }
  const kind={'Studio.Project':'Scene','Editorial.Sequence':'Sequence','Narrative.Series':'Series'};
  list.innerHTML=rows.map(row=>{
    const date=new Date(row.recent);
    const stamp=Number.isNaN(+date)?'':date.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
    return '<button type="button" data-creative="resume-project" value="'+escape(row.id)+'">'+
      '<span class="project-symbol" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 3h10l4 4v14H5zM14 3v6h5M8 13h8m-8 4h6"/></svg></span>'+
      '<span><strong>'+escape(row.title)+'</strong><small>'+escape(kind[row.kind])+' · Revision '+escape(row.revision)+'</small></span>'+
      '<time>'+escape(stamp)+'</time></button>';
  }).join('');
}
const starterStep=project=>project.productionBrief?.state==='draft'?'Create':!project.productionStarter?'Story':
  ({audio:'Finish',effects:'Finish',environment:'Place'}[project.creator?.objective]??'Story');
const submit=label=>'<button type="submit" class="accent">'+label+'</button>';
export function mountCreativeWorkspace(root,studio){
  let home=true;
  let step='Story', proposal=null, message='', error=false, busy=false, request='', selection=null;
  let production=null,thumbnailObserver=null,compositionObserver=null,placing=null,eventSelection=null,cutReview=null,pan=null;
  let objective='',starterPreview=null,starterCreating=null,starterBlank=false,starterSources=new Map(),lastObjective='',lastPack='';
  let liveShot=null, liveFrame=0;
  const monitor=document.getElementById('viewport');
  const say=(text,failed=false)=>{message=text;error=failed;};
  function controls(project,caps){
    switch(step){
      case 'Review':{
        const missing=dialoguePending(project).length;
        return '<h2>'+escape(project.title)+'</h2><p>'+project.shots.length+' shots · '+project.lines.length+' lines · '+escape(project.duration)+' seconds</p>'+
          '<p>'+(!project.lines.length?'No dialogue added.':missing?missing+' lines still need a take.':'All dialogue lines have takes.')+'</p>'+
          '<div class="creative-actions">'+button('Play scene','play-review')+button('Review performances','step','Performance')+
          button('Review cut','tools','Sequence')+'</div>'+productionReviewMarkup(project)+button('Continue to Deliver','step','Finish');
      }

      case 'Story': return (project.creator.objective==='animation'?button('Open screenplay editor','tools','Plan'):'')+storyCanvasMarkup(project,selection);
      case 'Composition': return (project.creator.objective==='animation'?button('Open timeline and audio tracks','tools','Sequence'):'')+compositionMarkup(proposal?.scene??project,selection,proposal?.affected);
      case 'DNA': return storyDNAMarkup(proposal?.scene??project,eventSelection);
      case 'People': {
        const people=project.actors.filter(actor=>!actor.voiceOnly);
        return '<div class="creative-actions">'+button('Create character','modular-character')+button('Import portrait','artwork')+
          button('Open character tools','tools','Rig')+'</div>'+
          (people.length?'<ul class="creative-people">'+people.map(actor=>'<li><img alt="" src="'+escape(actor.art)+'"><div><strong>'+
          escape(actor.name)+'</strong>'+button('Place on stage','place-person',actor.id)+'<form data-decision="position"><input type="hidden" name="actor" value="'+escape(actor.id)+
          '"><label>Stage position<select name="position" aria-label="Stage position">'+options([['.25','Left'],['.5','Center'],['.75','Right']],
            actor.x<.375?'.25':actor.x>.625?'.75':'.5')+'</select></label>'+submit('Preview position')+'</form></div></li>').join('')+
          '</ul>':'<p>Choose a portrait you made or have permission to use. Studio will open its portrait setup when it needs your help.</p>');
      }
      case 'Place': return '<form data-decision="place"><label>Setting<select name="choice" aria-label="Setting">'+
        options(Object.entries(placeChoices),project.procedural?.recipe)+'</select></label>'+submit('Preview the setting')+'</form>'+
        '<form data-decision="light"><label>Lighting mood<select name="look" aria-label="Lighting mood">'+options(Object.entries(lightLooks))+
        '</select></label>'+submit('Preview the light')+'</form>'+button('Open set and prop tools','tools','Set');
      case 'Performance': {
        const hasTakes=project.lines.length-dialoguePending(project).length;
        return (project.creator.objective==='animation'?button('Open camera tools','tools','Camera'):'')+(project.creativeCanvas?button('Arrange shots on Story','step','Story'):
          '<form data-decision="coverage"><label>Scene length in seconds<input type="number" name="seconds" min="5" max="60" value="'+
          (project.timelineEdited?project.duration:30)+'" required></label>'+submit('Preview the shot plan')+'</form>')+
          (project.lines.length?'<p>'+hasTakes+' of '+project.lines.length+' lines have usable takes'+(caps.rhubarb?'.':'. Visible performers need Rhubarb for synchronized lips.')+'</p>'+
            '<div class="creative-actions">'+button('Review recording plan','dialogue')+button('Open voice tools','tools','Voice')+'</div>'+
            '<details><summary>Use an LMMI workshop take</summary><form data-review="lmmi-take">'+
            '<label>Target line<select name="line" aria-label="Target line">'+options(project.lines.map(item=>[item.id,item.text.slice(0,64)]))+
            '</select></label><label>Timeline receipt<input name="receipt" type="file" accept=".json" required></label>'+
            '<label>Rendered turn WAV<input name="take" type="file" accept=".wav" required></label>'+
            '<label>Turn number<input name="turn" type="number" min="1" max="30" value="1" required></label>'+
            '<label class="canvas-check"><input name="authorized" type="checkbox" required> I have permission to use these recordings</label>'+
            '<label class="canvas-check"><input name="cleared" type="checkbox"> AM performance and rights are cleared for delivery</label>'+
            '<p>AM uses the clarity foundation. AN takes stay in local review.</p>'+submit('Import and align take')+'</form></details>'+
            '<form data-decision="delivery"><label>Spoken line<select name="line" aria-label="Spoken line">'+
            options(project.lines.map(item=>[item.id,item.text.slice(0,64)]))+'</select></label>'+
            '<label>How should it feel?<select name="feeling" aria-label="How should it feel?">'+options([['neutral','Neutral'],['quiet','Quiet'],
              ['concerned','Concerned'],['reassured','Reassured'],['resolved','Resolved']])+'</select></label>'+
            submit('Preview delivery')+'</form>':'')+
          button('Open performance tools','tools','Artwork');
      }
      case 'Finish': return (project.creator?.objective==='animation'?
        '<form data-decision="delivery-frame"><label>Delivery frame<select name="shape" aria-label="Delivery frame">'+
        options([['landscape','Landscape · 16:9'],['portrait','Reel · 1080 × 1920']],project.deliveryFrame??'landscape')+
        '</select></label>'+submit('Preview delivery frame')+'</form>'+
        (project.lines.some(line=>line.active)?button('Create captions from takes','reel-captions'):''):'')+(project.creator?.objective==='audio'?
        '<div class="creative-actions">'+button('Edit score and mix','tools','Music')+button('Export score WAV','score-wav')+'</div>':'')+
        (project.creator?.objective==='effects'&&project.motionGraphics?'<div class="creative-actions">'+button('Edit opening effects','tools','Camera')+'</div>':'')+
        productionCutMarkup(project,selection)+(project.productionStarter?.reusableSequences.length?
        '<details class="production-review"><summary>Starter runtime and titles</summary><form data-decision="starter-budget">'+
        '<label>Runtime target in seconds<input type="number" name="seconds" min="1" max="60" value="'+
        project.productionStarter.plannedSeconds+'" required></label>'+submit('Review runtime target')+'</form>'+
        '<div class="creative-actions">'+(project.productionStarter.plannedSeconds!==project.duration?
          button('Preview cut at target runtime','fit-runtime'):'')+button('Save reusable opening','starter-save-sequence','opening')+
        button('Save reusable closing','starter-save-sequence','closing')+'</div></details>':'')+productionReviewMarkup(project)+'<form data-decision="music"><label>Scene music<select name="mood" aria-label="Scene music">'+
        options([['pulse','Quiet pulse'],['silence','Silence']],project.music?'pulse':'silence')+'</select></label>'+
        submit('Preview music choice')+'</form>'+
        (project.creator?.objective==='animation'&&project.music?
          '<form data-decision="score-level"><label>Score level (%)<input name="percent" type="number" min="0" max="100" value="'+
          Math.round(project.musicGain*100)+'" required></label>'+submit('Review score level')+'</form>':'')+
        '<div class="creative-actions">'+button('Save editable project','save')+button('Save a recovery copy','recovery')+
        (caps.ffmpeg?button('Render MP4','export'):'')+'</div>'+
        (!caps.ffmpeg?'<p>Install FFmpeg to render an MP4 on this machine.</p>':'')+
        button('Open the cut and audio tracks','tools','Sequence');
    }
  }

  let setup=null;
  function setupPanel(project,edit){
    const pack=starterCreating;
    const revision=studio.context().revision;
    const sample=edit?project:starterSources.get(pack?.key)??starterSources.values().next().value;
    return filmForm({project,pack,studio,edit,sample,back:workflows=>{
      if(workflows){studio.preview(null);objective='';starterPreview=null;starterSources.clear();}
      starterCreating=null;starterBlank=false;setup=null;render();
    },save:async data=>{
      if(busy||studio.context().locked||proposal)throw Error('Finish the current operation first.');
      busy=true;
      try{
        const command=pack?{kind:'production-pack',objective:'animation',title:data.title,pack:pack.key,episode:data.episode,
          source:pack.source?starterSources.get(pack.key):undefined}:{kind:'project',objective:'animation',title:data.title};
        const base=edit?project:creativeChange(blankProject(),command,studio.id).scene;
        let next=applySetup(base,data,studio.id);
        if(data.look)next=(await studio.production({action:'productionLook',scene:next,look:data.look})).scene;
        await studio.loadStarterArt(next);
        if(revision!==studio.context().revision||studio.context().project!==project)throw Error('Project changed. Reopen Create to review it.');
        if(edit){studio.commit(next);await studio.flush();}
        else await studio.create(next);
        setup=null;step=data.action==='write'?'Story':'Create';
        say(data.action==='draft'?'Draft saved.':'Production setup saved.');
        render();
      }finally{busy=false;}
    }});
  }

  function render(){
    const {project,caps}=studio.context();
    const changedProject=project!==production;
    if(changedProject){
      setup=null;production=project;step=starterStep(project);
      proposal=null;selection=null;placing=null;eventSelection=null;cutReview=null;request='';message='';
      objective='';starterPreview=null;starterCreating=null;starterBlank=false;starterSources=new Map();
    }
    thumbnailObserver?.disconnect();
    compositionObserver?.disconnect();
    monitor.classList.toggle('placing-person',Boolean(placing)&&step==='People');
    const previousPane=root.querySelector('.creative-main');
    const welcome=home&&!project.creator&&!objective&&!starterBlank;
    const film=project.creator?.objective==='animation';
    const configuring=(film&&step==='Create')||(objective==='animation'&&(starterBlank||!!starterCreating));
    if(!configuring)setup=null;
    const view=configuring?'Create':welcome?'projects':project.creator?step:starterCreating||starterBlank?'setup':objective||'launcher';
    const previousTop=!changedProject&&previousPane?.dataset.view===view?previousPane.scrollTop:0;
    const oldBoard=root.querySelector('.story-canvas-scroll');
    const viewport={left:oldBoard?.scrollLeft??0,top:oldBoard?.scrollTop??0};
    const historyOpen=root.querySelector('.dna-history')?.open;
    const opened=[...root.querySelectorAll('.canvas-inspector details')].map(detail=>detail.open);
    const active=creativeBoard(project).shots;
    if(!active.some(shot=>shot.id===selection))selection=active[0]?.id??null;
    const layout=root.closest('.workspace');
    layout.classList.toggle('film-configuring',configuring);
    layout.classList.toggle('canvas-mode',Boolean(project.creator));
    layout.classList.toggle('creative-launch',!project.creator&&!objective);
    layout.classList.toggle('starter-unavailable',!project.creator&&Boolean(objective)&&!starterPreview);
    layout.classList.toggle('starter-browsing',!project.creator&&Boolean(objective));
    document.getElementById('creative-stage-title').textContent=
      starterPreview?.title??active.find(shot=>shot.id===selection)?.item.name??'Stage';
    const heading=(film&&filmLabel(step))||[...projectViews,...assetViews].find(([value])=>value===step)?.[1]||'Story canvas';
    const nav=(label,views)=>'<nav aria-label="'+label+'">'+views.map(([value,name])=>
      '<button type="button" data-creative="step" value="'+value+'"'+(step===value?' aria-current="page"':'')+'>'+name+'</button>').join('')+'</nav>';
    root.innerHTML=(project.creator?'<aside class="creative-rail">'+(film?nav('Film & Television',filmSteps)+nav('Project tools',[['Place','Places'],['DNA','Universe DNA']]):nav('Project',projectViews)+nav('Assets',assetViews))+
      (project.actors.some(actor=>!actor.voiceOnly)?'<div class="rail-cast">'+project.actors.filter(actor=>!actor.voiceOnly).map(actor=>
        '<button type="button" draggable="true" data-cast-drag="'+escape(actor.id)+'" data-creative="step" value="People">'+
        '<img src="'+escape(actor.art)+'" alt="">'+escape(actor.name)+'</button>').join('')+'</div>':'')+
      (project.procedural?.recipe?'<button type="button" draggable="true" data-place-drag data-creative="step" value="Place">'+
        escape(project.measuredSet?.name??placeChoices[project.procedural.recipe]??'Shared setting')+'</button>':'')+
      '<div class="creative-rail-end">'+button('New production','new-production')+'</div></aside>':'')+
      '<div class="creative-main" data-view="'+view+'"><header class="creative-heading"><h1>'+(configuring?'Create':project.creator?heading:welcome?'Lightek Studio':'New Project')+'</h1></header>'+
      '<div class="creative-body">'+(configuring?(film?'':'<ol class="film-route" aria-label="Film &amp; Television">'+filmSteps.map(([,name])=>'<li>'+name+'</li>').join('')+'</ol>')+'<div data-film-create></div>':project.creator?controls(project,caps):welcome?homeMarkup():
      (objective==='animation'?'<ol class="film-route" aria-label="Film &amp; Television">'+filmSteps.map(([,name])=>'<li>'+name+'</li>').join('')+'</ol>':'')+
      starterGallery({objective,packs:productionStarters(objective),preview:starterPreview?.key,lastObjective,lastPack,
        creating:starterCreating,blank:starterBlank})) +
      (project.creator&&!configuring?'<details class="creative-nevaeh"'+(request||proposal?.fromNevaeh?' open':'')+
        '><summary>Work with Nevaeh</summary><form data-decision="nevaeh"><label>What would you like to change?<input type="text" name="request" maxlength="200" value="'+
        escape(request)+'" placeholder="Build a room" required></label>'+submit('Review suggestion')+'</form></details>':'')+
      cutReviewMarkup(cutReview)+(proposal?'<section class="creative-proposal" aria-label="Proposed change"><strong>'+escape(proposal.label)+'</strong>'+
        '<div class="creative-actions">'+button('Apply change','commit')+button('Discard preview','discard')+'</div></section>':'')+
      '<p class="creative-message'+(error?' failure':'')+'" role="status">'+escape(message)+'</p></div></div>';
    if(configuring){
      setup??=setupPanel(project,film);
      root.querySelector('[data-film-create]').append(setup);
    }
    root.querySelector('.creative-main').scrollTop=previousTop;
    if(welcome){
      const list=root.querySelector('[data-recent-list]');
      studio.recent().then(rows=>fillRecents(list,rows)).catch(()=>{
        list.innerHTML='Could not load recent projects. '+button('Retry','project-home');
      });
    }
    for(const poster of root.querySelectorAll('[data-pack-poster]')){
      const source=starterSources.get(poster.dataset.packPoster);
      if(source)studio.thumbnail(poster,4*timelineFps,source);
    }
    const graph=root.querySelector('.composition');
    if(graph){
      drawCompositionEdges(graph);
      if(typeof ResizeObserver==='function'){
        compositionObserver=new ResizeObserver(()=>drawCompositionEdges(graph));
        compositionObserver.observe(graph);
      }
    }
    const history=root.querySelector('.dna-history');
    if(history)history.open=Boolean(historyOpen);
    const scroll=root.querySelector('.story-canvas-scroll');
    if(scroll){
      scroll.scrollLeft=viewport.left;scroll.scrollTop=viewport.top;
      root.querySelectorAll('.canvas-inspector details').forEach((detail,i)=>{detail.open=Boolean(opened[i]);});
      if(typeof IntersectionObserver==='function'){
        const observer=new IntersectionObserver(entries=>{
          for(const {target,isIntersecting} of entries)if(isIntersecting&&root.contains(target)){
            studio.thumbnail(target,Number(target.dataset.shotThumbnail));
            observer.unobserve(target);
          }
        },{root:scroll});
        thumbnailObserver=observer;
        root.querySelectorAll('[data-shot-thumbnail]').forEach(canvas=>observer.observe(canvas));
      }else root.querySelectorAll('[data-shot-thumbnail]').forEach((canvas,index)=>{
        if(index<6)studio.thumbnail(canvas,Number(canvas.dataset.shotThumbnail));
      });
    }else root.querySelectorAll('[data-shot-thumbnail]').forEach(canvas=>
      studio.thumbnail(canvas,Number(canvas.dataset.shotThumbnail),proposal?.scene));
    follow(liveFrame,liveShot);
  }

  function follow(frame,shot){
    liveFrame=frame;liveShot=shot;
    const project=proposal?.scene??studio.context().project;
    const name=project.creator&&project.shots.find(item=>item.id===shot)?.name;
    if(project.creator&&name)document.getElementById('creative-stage-title').textContent=name;
    for(const element of root.querySelectorAll('[data-live-shot]'))
      element.toggleAttribute('data-on-air',Boolean(shot)&&element.dataset.liveShot===shot);
    root.querySelector('.creative-playhead')?.style.setProperty('left',Math.min(100,frame/(project.duration*timelineFps)*100)+'%');
  }

  function propose(command,fromNevaeh=false){
    const {project,revision}=studio.context();
    if(proposal)throw new Error('Apply or discard the current preview before starting another.');
    cutReview=null;
    if(command.kind.startsWith('canvas-')){
      const active=creativeBoard(project).shots.find(shot=>shot.id===selection);
      command={shot:selection,scene:active?.scene,...command};
    }
    if(command.kind==='dialogue'){
      const count=dialoguePending(project).length;
      if(!count)throw new Error('Plan spoken lines or add a new take first.');
      proposal={label:'Record '+count+' '+(count===1?'line':'lines')+' with local Studio voices',revision,fromNevaeh,command};
    }else{
      const change=creativeChange(project,command,studio.id);
      if(command.kind==='project'||command.kind==='canvas-zoom'){
        studio.commit(change.scene);
        if(command.kind==='project')step='Story';
        say('');render();return;
      }
      const selectedFrame=creativeBoard(project).shots.find(shot=>shot.id===selection)?.start;
      const at=change.at??selectedFrame;
      proposal={...change,at,fromNevaeh,revision,command};
      studio.preview(change.scene,at);
    }
    say('');render();
    root.querySelector('[data-creative=commit]').focus();
  }

  root.addEventListener('input',event=>{
    if(event.target.name==='request')request=event.target.value;
  });
  root.addEventListener('submit',async event=>{
    event.preventDefault();
    if(busy||studio.context().locked)return;
    const form=new FormData(event.target),kind=event.target.dataset.decision;
    const review=event.target.dataset.review;
    try{
      if(event.target.hasAttribute('data-starter-create')){
        busy=true;
        try{
          const {revision}=studio.context();
          const title=String(form.get('title')).trim();
          if(!title)throw Error('Enter a project name.');
          if(starterBlank&&!objective){
            await studio.create(blankProject({title}));
            return;
          }
          const requested={objective,title};
          const command=starterBlank?{kind:'project',...requested}:{kind:'production-pack',...requested,
            pack:starterCreating.key,episode:Number(form.get('episode')??1),source:starterCreating.source?starterSources.get(starterCreating.key):undefined};
          const change=creativeChange(blankProject(),command,studio.id);
          await studio.loadStarterArt(change.scene);
          if(studio.context().revision!==revision)throw new Error('The project changed. Choose the pack again.');
          objective='';starterPreview=null;starterCreating=null;starterBlank=false;starterSources.clear();
          step=starterStep(change.scene);
          await studio.create(change.scene);
          say(change.scene.productionStarter?.recap==='awaiting-reviewed-source'?
            'Recap unavailable until you have an authorized, reviewed episode-one source.':'');
          render();
          if(change.scene.creator?.objective==='effects'&&change.scene.motionGraphics)await studio.open('tools','Camera');
          else if(change.scene.creator?.objective==='character')await studio.open('tools','Rig');
          else if(change.scene.creator?.objective==='audio')await studio.open('tools','Music');
        }finally{busy=false;}
      }else if(review){
        if(proposal)throw new Error('Apply or discard the current preview first.');
        busy=true;
        try{
          const {project,revision}=studio.context();
          const fields=Object.fromEntries(form);
          if(review==='lmmi-take'){
            const take=await studio.importLMMITake({...fields,turn:Number(fields.turn),
              authorized:form.has('authorized'),cleared:form.has('cleared')},revision);
            say(take.mission+(take.reviewOnly?' take ready for local review':' take ready for editing'));
          }else if(review==='title'){
            const scene=titleSequence({...fields,seconds:Number(fields.seconds)},studio.id);
            if(await studio.saveDocument(scene,'ltkstudio'))
              say('Title project saved. Open it to edit the typography or add sound.');
          }else if(review==='recap'){
            const recap=recapExcerpt(project,{shotId:fields.shot,reviewed:form.has('reviewed')},studio.id);
            if(await studio.saveDocument(recap,'ltkcut'))say('Recap saved. Add it to a later episode in Assemble production.');
          }else if(review==='trailer'){
            cutReview=trailerDraft(project,{target:Number(fields.target),reviewed:form.getAll('reviewed')},studio.id);
          }else if(review==='assembly'){
            const read=async file=>{
              if(!file?.size)return undefined;
              if(file.size>96_000_000)throw new Error('A sequence source exceeds the 96 MB project limit.');
              return JSON.parse(await file.text());
            };
            const [opening,closing,recap]=await Promise.all([fields.opening,fields.closing,fields.recap].map(read));
            if(studio.context().revision!==revision)throw new Error('The project changed. Review the assembly again.');
            const episode=Number(fields.episode);
            cutReview=assembleProduction(project,{format:fields.format,episode,target:Number(fields.target),opening,closing,recap,
              useRecap:fields.format==='series'&&episode>1&&fields.recapChoice!=='omit'},studio.id);
          }
          render();
          if(cutReview)root.querySelector('[aria-label="Cut review"]')?.scrollIntoView({block:'nearest'});
        }finally{busy=false;}
      }else if(kind==='nevaeh')propose(interpretCreative(form.get('request')),true);
      else if(kind==='canvas-direction')propose({kind,move:form.get('move'),amount:Number(form.get('amount'))});
      else if(kind==='canvas-fade')propose({kind,fadeIn:Number(form.get('fadeIn')),fadeOut:Number(form.get('fadeOut'))});
      else if(kind==='score-level')propose({kind,percent:Number(form.get('percent'))});
      else if(kind==='wardrobe')propose({kind,actor:form.get('actor'),opacity:Number(form.get('opacity'))});
      else if(kind==='canvas-link')propose({kind,place:form.get('place'),
        cast:form.has('allPeople')?undefined:form.getAll('person')});
      else propose({kind,...Object.fromEntries(form),seconds:Number(form.get('seconds')),x:Number(form.get('position'))});
    }catch(cause){say(cause.message,true);render();}
  });
  root.addEventListener('click',async event=>{
    const target=event.target.closest('[data-creative]');
    if(!target||busy||studio.context().locked)return;
    const {creative}=target.dataset;
    try{
      if(setup?.hasChanges()&&['step','new-production'].includes(creative)&&
          !confirm('Leave Create without saving your setup changes?'))return;
      if(creative==='vault-create'){studio.createVault();return;}
      if(creative==='resume-project'){
        busy=true;
        try{await studio.reopen(target.value);return;}finally{busy=false;}
      }else if(creative==='play-review'){
        await studio.playStarter();return;
      }else if(creative==='project-home'||creative==='new-project'){
        home=creative==='project-home';say('');
      }else if(creative==='starter-browse'){
        const chosen=target.value;
        const {revision}=studio.context();
        busy=true;
        let sources;const assets=new Map();
        try{
          sources=await Promise.all(productionStarters(chosen).map(async pack=>{
            if(pack.source&&!assets.has(pack.source))assets.set(pack.source,studio.loadStarterSource(pack));
            const source=pack.source?await assets.get(pack.source):undefined;
            return [pack.key,creativeChange(blankProject(),{kind:'production-pack',objective:chosen,pack:pack.key,title:pack.title,source},studio.id).scene];
          }));
          await studio.loadStarterArt(...sources.map(([,scene])=>scene));
        }finally{busy=false;}
        if(studio.context().revision!==revision)throw new Error('The project changed. Choose a workflow again.');
        if(lastObjective!==chosen)lastPack='';
        objective=chosen;lastObjective=chosen;starterSources=new Map(sources);
        starterBlank=chosen==='animation';
        starterPreview=productionStarters(chosen)[0]??null;
        if(starterPreview)studio.preview(starterSources.get(starterPreview.key),Math.min(4,starterPreview.duration/2)*timelineFps,'pack');
      }else if(creative==='starter-preview'){
        const pack=productionStarters(objective).find(item=>item.key===target.value);
        const source=starterSources.get(target.value);
        if(!source||!pack)throw new Error('This production preview is unavailable.');
        starterPreview=pack;lastPack=pack.key;studio.preview(source,0,'pack');render();
        document.getElementById('creative-play').focus();
        await studio.playStarter();
        return;
      }else if(creative==='starter-objective'){
        studio.preview(null);objective='';starterPreview=null;starterSources.clear();
      }else if(creative==='starter-use'||creative==='starter-blank'){
        starterBlank=creative==='starter-blank';
        starterCreating=productionStarters(objective).find(pack=>pack.key===target.value)??null;
        if(starterCreating){
          lastPack=starterCreating.key;starterPreview=starterCreating;
          studio.preview(starterSources.get(starterCreating.key),Math.min(4,starterCreating.duration/2)*timelineFps,'pack');
        }
      }else if(creative==='fit-runtime'){
        propose({kind:'canvas-fit-runtime'});return;
      }else if(creative==='starter-save-sequence'){
        if(proposal)throw new Error('Apply or discard the current preview first.');
        const source=reusableStarterSequence(studio.context().project,target.value,studio.id);
        if(await studio.saveDocument(source,'ltkstudio'))say('Reusable title project saved.');
      }else if(creative==='starter-back'){
        starterCreating=null;starterBlank=false;
      }else if(creative==='commit'){
        if(!proposal)return;
        const current=proposal;
        if(current.revision!==studio.context().revision)throw new Error('Your project has changed. Discard this preview and try again.');
        busy=true;target.disabled=true;
        try{
          if(current.command.kind==='dialogue')await studio.record(current.revision);
          else {
            selection=current.selected??selection;
            studio.commit(current.scene,current.at);
          }
          proposal=null;studio.preview(null);say('Change applied. You can undo it.');
        }finally{busy=false;}
      }else if(creative==='discard'){
        proposal=null;studio.preview(null);say('Preview discarded.');
      }else if(creative==='step'){
        step=target.value;placing=null;
      }else if(creative==='place-person'){
        if(proposal)throw new Error('Apply or discard the preview first.');
        placing=target.value;
        say('Click a position in the scene preview.');
      }else if(creative==='dna-cut'){
        if(proposal)throw new Error('Apply or discard the preview first.');
        const cut=continuityCut(studio.context().project,studio.id);
        cutReview={cut,actual:sequenceFrames(cut.clips)/timelineFps};
      }else if(creative==='preview-cut'){
        if(!cutReview)return;
        busy=true;
        try{await studio.previewCut(cutReview.cut);await studio.playStarter();}
        finally{busy=false;}
        return;
      }else if(creative==='open-cut'){
        if(!cutReview)return;
        busy=true;
        try{await studio.openCut(cutReview.cut);}
        finally{busy=false;}
        return;
      }else if(creative==='save-cut'){
        if(!cutReview)return;
        const cut=cutReview.cut;
        busy=true;
        try{
          if(await studio.saveDocument(cut,'ltkcut'))say('Editable cut saved. Open it to play and revise.');
        }
        finally{busy=false;}
      }else if(creative==='dismiss-cut'){
        await studio.previewCut(null);cutReview=null;
      }else if(creative==='dna-select'){
        if(proposal)throw new Error('Apply or discard the preview first.');
        eventSelection=target.value;
        const event=studio.context().project.storyDNA;
        const head=event.revisions.find(rev=>rev.id===event.branches.find(branch=>branch.id===event.active).head);
        const clip=head.story.events.find(item=>item.id===eventSelection)?.shot;
        const shot=creativeBoard(studio.context().project).shots.find(item=>item.id===clip);
        if(shot){selection=shot.id;studio.seek(shot.start);}
      }else if(creative==='link-narrative'){
        propose({kind:'dna-link-shot',shot:target.value});return;
      }else if(creative==='dna-open'){
        eventSelection=null;propose({kind:'dna-switch',branch:target.value});return;
      }else if(creative==='dna-order'){
        propose({kind:'dna-move',...JSON.parse(target.value)});return;
      }else if(creative==='dna-rebase'){
        propose({kind:'dna-rebase'});return;
      }else if(creative==='light-look'){propose({kind:'light',look:target.value});return;
      }else if(creative==='pick-shot'){
        if(proposal)throw new Error('Apply or discard the preview first.');
        selection=target.value;
        const shot=creativeBoard(studio.context().project).shots.find(clip=>clip.id===selection);
        if(shot)studio.seek(shot.start);
      }else if(creative==='add-scene'){propose({kind:'canvas-scene'});return;}
      else if(creative==='add-shot'){propose({kind:'canvas-shot',scene:target.value});return;}
      else if(creative==='move-group'){propose({kind:'canvas-group-move',...JSON.parse(target.value)});return;}
      else if(creative==='move-shot'){propose({kind:'canvas-move',direction:target.value});return;}
      else if(creative==='duplicate-shot'){propose({kind:'canvas-duplicate'});return;}
      else if(creative==='remove-shot'){propose({kind:'canvas-remove'});return;}
      else if(creative==='remove-canvas-line'){propose({kind:'canvas-line-remove',line:target.value});return;}
      else if(creative==='dialogue'){propose({kind:'dialogue'});return;}
      else{
        if(proposal)throw new Error('Apply or discard the preview first.');
        await studio.open(creative,target.value);
        return;
      }
    }catch(cause){say(cause.message,true);}
    render();
    if(creative==='new-project')root.querySelector('.starter-workflows button')?.focus();
    if(creative==='project-home')root.querySelector('[data-creative="new-project"]')?.focus();
    if(creative==='starter-objective')root.querySelector('.starter-workflows [data-last-workflow]')?.focus();
    if(creative==='starter-use'||creative==='starter-blank')root.querySelector('[name=title]')?.focus();
    if(creative==='step')root.querySelector('[aria-current=page]')?.focus();
    if(creative==='pick-shot')root.querySelector('.canvas-shot[aria-pressed=true]')?.focus({preventScroll:true});
  });

  monitor.addEventListener('pointerup',event=>{
    if(!placing||step!=='People'||busy||proposal||studio.context().locked||
      !root.closest('.workspace').classList.contains('reset-mode'))return;
    const bounds=monitor.getBoundingClientRect();
    if(!bounds.width)return;
    const actor=placing;
    placing=null;
    try{propose({kind:'position',actor,x:studio.stagePosition((event.clientX-bounds.left)/bounds.width)});}
    catch(cause){say(cause.message,true);render();}
  });
  root.addEventListener('change',event=>{
    if(!event.target.matches('[data-creative-scale]')||busy||studio.context().locked)return;
    try{propose({kind:'canvas-zoom',zoom:Number(event.target.value)});}
    catch(cause){say(cause.message,true);render();}
  });

  root.addEventListener('pointerdown',event=>{
    const scroll=event.target.closest('.story-canvas-scroll');
    if(!scroll||event.button!==0||event.target.closest('button,header')||event.pointerType==='touch')return;
    pan={scroll,id:event.pointerId,x:event.clientX,y:event.clientY,left:scroll.scrollLeft,top:scroll.scrollTop};
    scroll.setPointerCapture(event.pointerId);
  });
  root.addEventListener('pointermove',event=>{
    if(!pan||event.pointerId!==pan.id)return;
    pan.scroll.scrollLeft=pan.left+pan.x-event.clientX;
    pan.scroll.scrollTop=pan.top+pan.y-event.clientY;
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    root.addEventListener(type,event=>{if(pan?.id===event.pointerId)pan=null;});
  }

  const shotMime='application/x-lightek-shot';
  const assetMime='application/x-lightek-shot-asset';
  const groupMime='application/x-lightek-scene';
  const eventMime='application/x-lightek-event';
  const dropTarget='[data-shot-drop],.canvas-shot';
  root.addEventListener('dragstart',event=>{
    const target=event.target.closest('.canvas-shot,[data-cast-drag],[data-place-drag],[data-group-drag],[data-event-drag]');
    if(!target||busy||proposal||studio.context().locked||!event.dataTransfer){event.preventDefault();return;}
    if(target.hasAttribute('data-event-drag')){
      event.dataTransfer.setData(eventMime,target.dataset.eventDrag);
      event.dataTransfer.effectAllowed='link';
    }else if(target.hasAttribute('data-group-drag')){
      event.dataTransfer.setData(groupMime,target.dataset.groupDrag);
      event.dataTransfer.effectAllowed='move';
    }else if(target.matches('.canvas-shot')){
      event.dataTransfer.setData(shotMime,target.value);
      event.dataTransfer.effectAllowed='move';
    }else{
      event.dataTransfer.setData(assetMime,JSON.stringify(target.hasAttribute('data-place-drag')?
        {place:'shared'}:{actor:target.dataset.castDrag}));
      event.dataTransfer.effectAllowed='copy';
    }
  });
  root.addEventListener('dragover',event=>{
    const types=Array.from(event.dataTransfer?.types??[]);
    const accepts=event.target.closest('[data-scene-drop]')&&(types.includes(groupMime)||types.includes(shotMime))||
      event.target.closest(dropTarget)&&types.includes(assetMime)||
      event.target.closest('[data-event-drag]')&&types.includes(eventMime);
    if(!accepts||busy||proposal||studio.context().locked)return;
    event.preventDefault();
    event.dataTransfer.dropEffect=types.includes(assetMime)?'copy':types.includes(eventMime)?'link':'move';
  });
  root.addEventListener('drop',event=>{
    const group=event.target.closest('[data-scene-drop]');
    const target=event.target.closest(dropTarget);
    const shot=event.dataTransfer?.getData(shotMime);
    const asset=event.dataTransfer?.getData(assetMime);
    const draggedGroup=event.dataTransfer?.getData(groupMime);
    const cause=event.dataTransfer?.getData(eventMime);
    const consequence=event.target.closest('[data-event-drag]')?.dataset.eventDrag;
    if(busy||proposal||studio.context().locked||(!shot&&!asset&&!draggedGroup&&!cause))return;
    event.preventDefault();
    try{
      if(cause&&consequence&&cause!==consequence)
        propose({kind:'dna-connect',cause,event:consequence});
      else if(draggedGroup&&group&&draggedGroup!==group.dataset.sceneDrop)
        propose({kind:'canvas-group-move',scene:draggedGroup,before:group.dataset.sceneDrop});
      else if(shot&&target?.matches('.canvas-shot')&&shot!==target.value)
        propose({kind:'canvas-move',shot,before:target.value});
      else if(shot&&!target&&group)propose({kind:'canvas-connect',shot,scene:group.dataset.sceneDrop});
      else if(asset&&target){
        const drop=JSON.parse(asset);
        const shot=target.dataset.shotDrop??target.value;
        const item=studio.context().project.shots.find(item=>item.id===shot);
        const links=item?.canvasLinks??{};
        const cast=drop.actor?[...new Set([...(links.cast??[]),drop.actor])]:links.cast;
        propose({kind:'canvas-link',shot,cast,place:drop.place??links.place??'shared'});
      }
    }
    catch(cause){say(cause.message,true);render();}
  });

  return {render,follow,chooseType:()=>{home=false;},hasPreview:()=>Boolean(proposal),clear:()=>{
    setup=null;home=true;objective='';starterPreview=null;starterCreating=null;starterBlank=false;starterSources.clear();
    thumbnailObserver?.disconnect();compositionObserver?.disconnect();proposal=null;selection=null;placing=null;eventSelection=null;cutReview=null;request='';say('');
  }};
}
