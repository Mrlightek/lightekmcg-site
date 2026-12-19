import {activeMusic,importMusicMidi,musicCover} from './lmmi-music-production.mjs';
import {musicProductionMarkup} from './music-production-view.mjs';
import {productionStarters,reusableStarterSequence} from './lmmi-starters.mjs';
import {starterGallery} from './starter-gallery.mjs';
import {assembleProduction,continuityCut,titleSequence,trailerDraft} from './creative-sequences.mjs';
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
const starterStep=project=>project.creator?.objective==='audio'&&project.musicProduction?'Music':!project.productionStarter?'Story':
  ({audio:'Finish',environment:'Place'}[project.creator?.objective]??'Story');
const submit=label=>'<button type="submit" class="accent">'+label+'</button>';
export function mountCreativeWorkspace(root,studio){
  let step='Story', proposal=null, message='', error=false, busy=false, request='', selection=null;
  let production=null,thumbnailObserver=null,compositionObserver=null,placing=null,eventSelection=null,cutReview=null,pan=null;
  let objective='',starterPreview=null,starterCreating=null,starterBlank=false,starterSources=new Map(),lastObjective='',lastPack='';
  let musicSelection={panel:'Arrange',clip:'',track:'lead',bar:0}, recorder=null, armRecording=false;
  let recordingSource=null;
  const monitor=document.getElementById('viewport');
  const say=(text,failed=false)=>{message=text;error=failed;};
  function controls(project,caps){
    switch(step){
      case 'Music': return musicProductionMarkup(proposal?.scene??project,musicSelection);
      case 'Story': return storyCanvasMarkup(project,selection);
      case 'Composition': return compositionMarkup(proposal?.scene??project,selection,proposal?.affected);
      case 'DNA': return storyDNAMarkup(proposal?.scene??project,eventSelection);
      case 'People': {
        const people=project.actors.filter(actor=>!actor.voiceOnly);
        return '<div class="creative-actions">'+button('Bring in original character artwork','artwork')+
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
        return (project.creativeCanvas?button('Arrange shots on Story','step','Story'):
          '<form data-decision="coverage"><label>Scene length in seconds<input type="number" name="seconds" min="5" max="60" value="'+
          (project.timelineEdited?project.duration:30)+'" required></label>'+submit('Preview the shot plan')+'</form>')+
          (project.lines.length?'<p>'+hasTakes+' of '+project.lines.length+' lines have usable takes'+(caps.rhubarb?'.':'. Visible performers need Rhubarb for synchronized lips.')+'</p>'+
            '<div class="creative-actions">'+button('Review recording plan','dialogue')+button('Open voice tools','tools','Voice')+'</div>'+
            '<form data-decision="delivery"><label>Spoken line<select name="line" aria-label="Spoken line">'+
            options(project.lines.map(item=>[item.id,item.text.slice(0,64)]))+'</select></label>'+
            '<label>How should it feel?<select name="feeling" aria-label="How should it feel?">'+options([['neutral','Neutral'],['quiet','Quiet'],
              ['concerned','Concerned'],['reassured','Reassured'],['resolved','Resolved']])+'</select></label>'+
            submit('Preview delivery')+'</form>':'')+
          button('Open performance tools','tools','Artwork');
      }
      case 'Finish': return '<label>Reuse editable W8 soundtrack<input type="file" data-music-file="score" accept=".ltkstudio"></label>'+
        (project.creator?.objective==='animation'&&project.musicProduction?
          '<p>Score · '+escape(activeMusic(project.musicProduction).label)+'</p>':'')+(project.creator?.objective==='audio'?
        '<div class="creative-actions">'+button('Edit score and mix','tools','Music')+button('Export score WAV','score-wav')+'</div>':'')+
        productionCutMarkup(project,selection)+(project.productionStarter?.reusableSequences.length?
        '<details class="production-review"><summary>Starter runtime and titles</summary><form data-decision="starter-budget">'+
        '<label>Runtime target in seconds<input type="number" name="seconds" min="1" max="60" value="'+
        project.productionStarter.plannedSeconds+'" required></label>'+submit('Review runtime target')+'</form>'+
        '<div class="creative-actions">'+button('Save reusable opening','starter-save-sequence','opening')+
        button('Save reusable closing','starter-save-sequence','closing')+'</div></details>':'')+productionReviewMarkup(project)+'<form data-decision="music"><label>Scene music<select name="mood" aria-label="Scene music">'+
        options([['pulse','Quiet pulse'],['silence','Silence']],project.music?'pulse':'silence')+'</select></label>'+
        submit('Preview music choice')+'</form>'+
        '<div class="creative-actions">'+button('Save editable project','save')+button('Save a recovery copy','recovery')+
        (caps.ffmpeg?button('Render MP4','export'):'')+'</div>'+
        (!caps.ffmpeg?'<p>Install FFmpeg to render an MP4 on this machine.</p>':'')+
        button('Open the cut and audio tracks','tools','Sequence');
    }
  }

  function render(){
    const {project,caps}=studio.context();
    const previous=project===production?root.querySelector('.creative-main'):null;
    const previousTop=previous?.dataset.panel===musicSelection.panel?previous.scrollTop:0;
    const musicDetails=new Set([...root.querySelectorAll('details[data-music-details][open]')].map(detail=>detail.dataset.musicDetails));
    if(project!==production){
      production=project;step=starterStep(project);
      musicSelection={panel:'Arrange',clip:'',track:'lead',bar:0};
      proposal=null;selection=null;placing=null;eventSelection=null;cutReview=null;request='';message='';
      objective='';starterPreview=null;starterCreating=null;starterBlank=false;starterSources=new Map();
    }
    thumbnailObserver?.disconnect();
    compositionObserver?.disconnect();
    monitor.classList.toggle('placing-person',Boolean(placing)&&step==='People');
    const viewport=root.querySelector('.story-canvas-scroll')?.scrollLeft??0;
    const historyOpen=root.querySelector('.dna-history')?.open;
    const opened=[...root.querySelectorAll('.canvas-inspector details')].map(detail=>detail.open);
    const active=creativeBoard(project).shots;
    if(!active.some(shot=>shot.id===selection))selection=active[0]?.id??null;
    const layout=root.closest('.workspace');
    layout.classList.toggle('music-production-mode',step==='Music');
    layout.classList.toggle('canvas-mode',Boolean(project.creator));
    layout.classList.toggle('creative-launch',!project.creator&&!starterPreview);
    layout.classList.toggle('starter-browsing',!project.creator&&Boolean(objective));
    document.getElementById('creative-stage-title').textContent=
      starterPreview?.title??active.find(shot=>shot.id===selection)?.item.name??'Stage';
    const heading=step==='Music'?'Music & Audio':[...projectViews,...assetViews].find(([value])=>value===step)?.[1]??'Story canvas';
    const nav=(label,views)=>'<nav aria-label="'+label+'">'+views.map(([value,name])=>
      '<button type="button" data-creative="step" value="'+value+'"'+(step===value?' aria-current="page"':'')+'>'+name+'</button>').join('')+'</nav>';
    root.innerHTML=(project.creator?'<aside class="creative-rail">'+
      (project.creator.objective==='audio'&&project.musicProduction?nav('Project',[['Music','Music production'],['Story','Story canvas'],['Finish','Production cut']]):
        nav('Project',projectViews)+nav('Assets',assetViews))+
      (project.actors.some(actor=>!actor.voiceOnly)?'<div class="rail-cast">'+project.actors.filter(actor=>!actor.voiceOnly).map(actor=>
        '<button type="button" draggable="true" data-cast-drag="'+escape(actor.id)+'" data-creative="step" value="People">'+
        '<img src="'+escape(actor.art)+'" alt="">'+escape(actor.name)+'</button>').join('')+'</div>':'')+
      (project.procedural?.recipe?'<button type="button" draggable="true" data-place-drag data-creative="step" value="Place">'+
        escape(project.measuredSet?.name??placeChoices[project.procedural.recipe]??'Shared setting')+'</button>':'')+
      '</aside>':'')+
      '<div class="creative-main" data-panel="'+musicSelection.panel+'"><header class="creative-heading"><h1>'+(project.creator?heading:'What are you making?')+'</h1></header>'+
      '<div class="creative-body">'+(project.creator?controls(project,caps):
      starterGallery({objective,packs:productionStarters(objective),preview:starterPreview?.key,lastObjective,lastPack,
        creating:starterCreating,blank:starterBlank})) +
      (step==='Music'?'<div class="creative-actions">'+button('Save editable project','save')+
        button('Open a project','open')+button('Undo edit','music-undo')+button('Redo edit','music-redo')+'</div>':'')+
      (project.creator?'<details class="creative-nevaeh"'+(request||proposal?.fromNevaeh?' open':'')+
        '><summary>Work with Nevaeh</summary><form data-decision="nevaeh"><label>What would you like to change?<input type="text" name="request" maxlength="200" value="'+
        escape(request)+'" placeholder="Build a room" required></label>'+submit('Review suggestion')+'</form></details>':'')+
      cutReviewMarkup(cutReview)+(proposal?'<section class="creative-proposal" aria-label="Proposed change"><strong>'+escape(proposal.label)+'</strong>'+
        '<div class="creative-actions">'+button('Apply change','commit')+button('Discard preview','discard')+'</div></section>':'')+
      '<p class="creative-message'+(error?' failure':'')+'" role="status">'+escape(message)+'</p></div></div>';
    if(step==='Music'){
      root.querySelector('.creative-main').scrollTop=previousTop;
      for(const detail of root.querySelectorAll('details[data-music-details]'))detail.open=musicDetails.has(detail.dataset.musicDetails);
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
      scroll.scrollLeft=viewport;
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

  function applyMusic(command){
    const {project}=studio.context();
    if(proposal)throw new Error('Finish reviewing the current proposal first.');
    const change=creativeChange(project,command,studio.id);
    studio.commit(change.scene);
    say(change.label);render();
  }

  async function addMusicRecording(blob,name,source){
    const recording=await studio.readMusicAudio(blob);
    const {project,revision}=studio.context();
    if(project!==source.project||revision!==source.revision)throw new Error('The production changed while the audio was being prepared.');
    const active=activeMusic(project.musicProduction);
    const selected=active.score.playlist.find(item=>item.id===musicSelection.clip);
    applyMusic({kind:'music-recording',name:name.slice(0,100),beat:(selected?.bar??0)*4,...recording});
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
          const {project,revision}=studio.context();
          const requested={objective:objective||'animation',title:form.get('title')};
          const command=starterBlank?{kind:'project',...requested}:{kind:'production-pack',...requested,
            pack:starterCreating.key,episode:Number(form.get('episode')??1)};
          const change=creativeChange(project,command,studio.id);
          await studio.loadStarterArt(change.scene);
          if(studio.context().revision!==revision)throw new Error('The project changed. Choose the pack again.');
          objective='';starterPreview=null;starterCreating=null;starterBlank=false;starterSources.clear();
          step=starterStep(change.scene);
          studio.commit(change.scene,0);
          say(change.scene.productionStarter?.recap==='awaiting-reviewed-source'?
            'Recap unavailable until you have an authorized, reviewed episode-one source.':'');
          render();
        }finally{busy=false;}
      }else if(review){
        if(proposal)throw new Error('Apply or discard the current preview first.');
        busy=true;
        try{
          const {project,revision}=studio.context();
          const fields=Object.fromEntries(form);
          if(review==='title'){
            const scene=titleSequence({...fields,seconds:Number(fields.seconds)},studio.id);
            if(await studio.saveDocument(scene,'ltkstudio'))
              say('Title project saved. Open it to edit the typography or add sound.');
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
        }finally{busy=false;}
      }else if(kind?.startsWith('music-')){
        const fields=Object.fromEntries(form);
        for(const key of ['repeat','velocity','gain','cutoff','delay','pan','tempo','beat','ceiling','value'])
          if(fields[key]!==undefined)fields[key]=Number(fields[key]);
        if(kind==='music-artist'){fields.low=Number(fields.low);fields.high=Number(fields.high);}
        fields.muted=form.has('muted');fields.remove=form.has('remove');
        fields.solo=form.has('solo');fields.normalize=form.has('normalize');
        applyMusic({kind,...fields});
      }else if(kind==='nevaeh')propose(interpretCreative(form.get('request')),true);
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
      if(creative.startsWith('music-')){
        const candidate=proposal?.scene??studio.context().project;
        const source=activeMusic(candidate.musicProduction);
        switch(creative){
          case 'music-panel': musicSelection.panel=target.value;break;
          case 'music-open-arrangement': applyMusic({kind:'music-select',id:target.value});return;
          case 'music-remove-arrangement': propose({kind:'music-track-remove'});return;
          case 'music-clip': musicSelection.clip=target.value;musicSelection.bar=0;break;
          case 'music-lane': [musicSelection.clip,musicSelection.track]=JSON.parse(target.value);musicSelection.bar=0;break;
          case 'music-note': applyMusic({kind:creative,...JSON.parse(target.value)});return;
          case 'music-art': applyMusic({kind:creative,color:target.value});return;
          case 'music-branch': case 'music-cinematic': {
            if(!source)throw new Error('Choose an arrangement first.');
            const cinematic=creative==='music-cinematic';
            propose({kind:'music-branch',name:(cinematic?'Soundtrack':'Alternate')+' '+(candidate.musicProduction.arrangements.length+1),cinematic});
            return;
          }
          case 'music-play': {
            const clip=source?.score.playlist.find(part=>part.id===musicSelection.clip);
            await studio.playMusic(candidate.musicProduction,(clip?.bar??0)*240/source.score.tempo);
            return;
          }
          case 'music-stop': studio.stopMusic();return;
          case 'music-undo': studio.musicHistory('undo');return;
          case 'music-redo': studio.musicHistory('redo');return;
          case 'music-export': case 'music-stem':
            await studio.exportMusic(candidate.musicProduction,creative==='music-stem'?target.value:null);return;
          case 'music-midi': await studio.exportMusicMidi(source.score);return;
          case 'music-cover':
            await studio.saveFile(new Blob([musicCover(candidate.musicProduction,candidate.title)],{type:'image/svg+xml'}),'Cover.svg');return;
          case 'music-artist-export':
            await studio.saveDocument({...candidate.musicProduction.artist,title:candidate.musicProduction.artist.name},'ltkartist');return;
          case 'music-record': {
            if(recorder||armRecording)throw new Error('A recording is already active.');
            if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder!=='function')
              throw new Error('Microphone recording is unavailable here. You can add a local audio file.');
            recordingSource=studio.context();armRecording=true;
            let stream;
            try{stream=await navigator.mediaDevices.getUserMedia({audio:true});}finally{armRecording=false;}
            try{
              recorder=new MediaRecorder(stream);
              const chunks=[];
              const current=recorder;
              current.ondataavailable=event=>chunks.push(event.data);
              current.onstop=()=>{
                stream.getTracks().forEach(track=>track.stop());recorder=null;
                const blob=new Blob(chunks,{type:current.mimeType});
                addMusicRecording(blob,'Microphone take',recordingSource).catch(cause=>{say(cause.message,true);render();});
              };
              current.start();setTimeout(()=>{if(recorder===current)current.stop();},28000);
              say('Recording. Choose Finish recording when done.');
            }catch(cause){stream.getTracks().forEach(track=>track.stop());recorder=null;throw cause;}
            break;
          }
          case 'music-record-stop':
            if(recorder?.state==='recording')recorder.stop();break;
          default: throw new Error('Choose a supported music action.');
        }
        render();return;
      }else if(creative==='starter-browse'){
        const chosen=target.value;
        const {project}=studio.context();
        const sources=productionStarters(chosen).map(pack=>[pack.key,creativeChange(project,
          {kind:'production-pack',objective:chosen,pack:pack.key,title:pack.title},studio.id).scene]);
        busy=true;
        try{await studio.loadStarterArt(...sources.map(([,scene])=>scene));}
        finally{busy=false;}
        if(lastObjective!==chosen)lastPack='';
        objective=chosen;lastObjective=chosen;starterSources=new Map(sources);
      }else if(creative==='starter-preview'){
        const pack=productionStarters(objective).find(item=>item.key===target.value);
        const source=starterSources.get(target.value);
        if(!source||!pack)throw new Error('This production preview is unavailable.');
        starterPreview=pack;lastPack=pack.key;studio.preview(source,0);render();
        document.getElementById('creative-play').focus();
        await studio.playStarter();
        return;
      }else if(creative==='starter-objective'){
        studio.preview(null);objective='';starterPreview=null;starterSources.clear();
      }else if(creative==='starter-use'||creative==='starter-blank'){
        studio.preview(null);starterPreview=null;starterBlank=creative==='starter-blank';
        starterCreating=productionStarters(objective).find(pack=>pack.key===target.value)??null;
        if(starterCreating)lastPack=starterCreating.key;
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
        cutReview=null;
      }else if(creative==='dna-select'){
        if(proposal)throw new Error('Apply or discard the preview first.');
        eventSelection=target.value;
        const event=studio.context().project.storyDNA;
        const head=event.revisions.find(rev=>rev.id===event.branches.find(branch=>branch.id===event.active).head);
        const clip=head.story.events.find(item=>item.id===eventSelection)?.shot;
        const shot=creativeBoard(studio.context().project).shots.find(item=>item.id===clip);
        if(shot){selection=shot.id;studio.seek(shot.start);}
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
  root.addEventListener('change',async event=>{
    const fileKind=event.target.dataset.musicFile;
    const picked=event.target.dataset.musicSelect;
    if((!fileKind&&!picked)||busy||studio.context().locked)return;
    const source=studio.context();
    try{
      if(picked==='arrangement'){
        applyMusic({kind:'music-select',id:event.target.value});return;
      }
      if(picked){musicSelection[picked]=picked==='bar'?Number(event.target.value):event.target.value;render();return;}
      const file=event.target.files[0];
      if(!file)return;
      if(fileKind==='recording'){await addMusicRecording(file,file.name,source);return;}
      if(fileKind==='midi'){
        if(file.size>2_000_000)throw new Error('Choose a MIDI file under 2 MB.');
        const bytes=new Uint8Array(await file.arrayBuffer());
        if(studio.context().revision!==source.revision)throw new Error('The project changed while the MIDI was opening.');
        applyMusic({kind:'music-append',arrangement:importMusicMidi(bytes,file.name.replace(/\.[^.]+$/,'').slice(0,100),studio.id)});
        return;
      }
      if(file.size>(['score','album-track'].includes(fileKind)?96000000:64000))throw new Error('The imported file is too large.');
      const input=JSON.parse(await file.text());
      if(studio.context().revision!==source.revision)throw new Error('The project changed while the file was opening.');
      if(fileKind==='score')applyMusic({kind:'music-reuse',source:input});
      else if(fileKind==='album-track')applyMusic({kind:'music-append-project',source:input});
      else if(fileKind==='voice')applyMusic({kind:'music-link-voice',voice:input});
      else applyMusic({kind:'music-artist-import',artist:input});
    }catch(cause){say(cause.message,true);render();}
  });
  root.addEventListener('dragstart',event=>{
    const section=event.target.closest('[data-music-drag]');
    if(!section||!event.dataTransfer)return;
    event.stopImmediatePropagation();
    event.dataTransfer.setData('application/x-lightek-music-section',section.dataset.musicDrag);
    event.dataTransfer.effectAllowed='move';
  });
  root.addEventListener('dragover',event=>{
    if(event.target.closest('[data-music-drag]')&&Array.from(event.dataTransfer?.types??[]).includes('application/x-lightek-music-section'))
      event.preventDefault();
  });
  root.addEventListener('drop',event=>{
    const before=event.target.closest('[data-music-drag]')?.dataset.musicDrag;
    const from=event.dataTransfer?.getData('application/x-lightek-music-section');
    if(!before||!from||before===from||busy||studio.context().locked)return;
    event.preventDefault();
    try{applyMusic({kind:'music-order',id:from,before});}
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
  root.addEventListener('dragstart',event=>{
    const target=event.target.closest('.canvas-shot,[data-cast-drag],[data-place-drag]');
    if(!target||busy||proposal||studio.context().locked||!event.dataTransfer){event.preventDefault();return;}
    const kind=target.matches('.canvas-shot')?shotMime:assetMime;
    event.dataTransfer.setData(kind,kind===shotMime?target.value:
      JSON.stringify(target.hasAttribute('data-place-drag')?{place:'shared'}:{actor:target.dataset.castDrag}));
    event.dataTransfer.effectAllowed=kind===shotMime?'move':'copy';
  });
  root.addEventListener('dragover',event=>{
    const types=Array.from(event.dataTransfer?.types??[]);
    if(event.target.closest('.canvas-shot')&&(types.includes(shotMime)||types.includes(assetMime))){
      event.preventDefault();event.dataTransfer.dropEffect=types.includes(shotMime)?'move':'copy';
    }
  });
  root.addEventListener('drop',event=>{
    const target=event.target.closest('.canvas-shot');
    const shot=event.dataTransfer?.getData(shotMime);
    const asset=event.dataTransfer?.getData(assetMime);
    if(!target||(!shot&&!asset)||busy||studio.context().locked)return;
    event.preventDefault();
    try{
      if(shot&&shot!==target.value)propose({kind:'canvas-move',shot,before:target.value});
      if(asset){
        const drop=JSON.parse(asset);
        const project=studio.context().project;
        const item=project.shots.find(item=>item.id===target.value);
        const links=item?.canvasLinks??{};
        const cast=drop.actor?[...new Set([...(links.cast??[]),drop.actor])]:links.cast;
        propose({kind:'canvas-link',shot:target.value,cast,place:drop.place??links.place??'shared'});
      }
    }
    catch(cause){say(cause.message,true);render();}
  });

  return {render,hasPreview:()=>Boolean(proposal),clear:()=>{
    objective='';starterPreview=null;starterCreating=null;starterBlank=false;starterSources.clear();
    thumbnailObserver?.disconnect();compositionObserver?.disconnect();proposal=null;selection=null;placing=null;eventSelection=null;cutReview=null;request='';say('');
  }};
}
