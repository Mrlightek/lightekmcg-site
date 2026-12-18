import {creativeChange,creativeObjectives,dialoguePending,interpretCreative,lightLooks,placeChoices,storyFields} from './creative-actions.mjs';

const paths={
  animation:['Story','People','Place','Performance','Finish'],
  commercial:['Story','Place','People','Performance','Finish'],
  documentary:['Story','Place','People','Performance','Finish'],
  musicVideo:['Story','People','Place','Performance','Finish'],
  character:['People','Story','Place','Performance','Finish'],
  environment:['Place','Story','People','Performance','Finish'],
  effects:['Place','Performance','Story','People','Finish'],
  audio:['Finish','Story','Performance','People','Place']
};
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const options=(values,selected='')=>values.map(([value,label])=>
  '<option value="'+escape(value)+'"'+(value===selected?' selected':'')+'>'+escape(label)+'</option>').join('');
const button=(label,key,value='')=>'<button type="button" data-creative="'+key+'" value="'+escape(value)+'">'+label+'</button>';
const submit=label=>'<button type="submit" class="accent">'+label+'</button>';
const input=(label,name,value,max=100)=>'<label>'+label+'<input type="text" name="'+name+'" maxlength="'+max+
  '" value="'+escape(value)+'" required></label>';

export function mountCreativeWorkspace(root,studio){
  let step='Story', proposal=null, message='', error=false, busy=false, request='', draft=null;
  let production=null,draftSource=null;
  const say=(text,failed=false)=>{message=text;error=failed;};
  function storyMarkup(project){
    const fields=draft??storyFields(project);
    if(fields.protected)return '<p>This script uses multiple scenes or camera directions.</p>'+button('Open the screenplay editor','tools','Plan');
    const speakers=[['','Who speaks?'],...project.actors.map(actor=>[actor.id,actor.name])];
    return '<form data-decision="story">'+input('Where does it happen?','place',fields.place,85)+
      '<label>What happens?<textarea name="action" rows="3" maxlength="450" required>'+escape(fields.action)+'</textarea></label>'+
      (fields.dialogue.length?'<fieldset><legend>What do they say?</legend>'+fields.dialogue.map(({actor,text,speaker},index)=>
        '<div class="creative-line"><label>Speaker '+(index+1)+'<select name="speaker" required>'+options(speakers,actor)+'</select></label>'+
        '<label>Line '+(index+1)+(actor?'':speaker?' · '+escape(speaker):'')+'<input type="text" name="line" maxlength="400" value="'+escape(text)+'" required></label>'+
        button('Remove','remove-line',index)+'</div>').join('')+'</fieldset>':'')+
      '<div class="creative-actions">'+(project.actors.length&&fields.dialogue.length<20?button('Add a line','add-line'):'')+
      submit('Save story')+'</div></form>'+
      (!project.actors.length?'<p>Add people before writing their dialogue.</p>':'');
  }

  function controls(project,caps){
    switch(step){
      case 'Story': return storyMarkup(project);
      case 'People': {
        const people=project.actors.filter(actor=>!actor.voiceOnly);
        return '<div class="creative-actions">'+button('Bring in original character artwork','artwork')+
          button('Open character tools','tools','Rig')+'</div>'+
          (people.length?'<ul class="creative-people">'+people.map(actor=>'<li><img alt="" src="'+escape(actor.art)+'"><div><strong>'+
          escape(actor.name)+'</strong><form data-decision="position"><input type="hidden" name="actor" value="'+escape(actor.id)+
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
        return '<form data-decision="coverage"><label>Scene length in seconds<input type="number" name="seconds" min="5" max="60" value="'+
          (project.timelineEdited?project.duration:30)+'" required></label>'+submit('Preview the shot plan')+'</form>'+
          (project.lines.length?'<p>'+hasTakes+' of '+project.lines.length+' lines have usable takes'+(caps.rhubarb?'.':'. Visible performers need Rhubarb for synchronized lips.')+'</p>'+
            '<div class="creative-actions">'+button('Review recording plan','dialogue')+button('Open voice tools','tools','Voice')+'</div>'+
            '<form data-decision="delivery"><label>Spoken line<select name="line" aria-label="Spoken line">'+
            options(project.lines.map(item=>[item.id,item.text.slice(0,64)]))+'</select></label>'+
            '<label>How should it feel?<select name="feeling" aria-label="How should it feel?">'+options([['neutral','Neutral'],['quiet','Quiet'],
              ['concerned','Concerned'],['reassured','Reassured'],['resolved','Resolved']])+'</select></label>'+
            submit('Preview delivery')+'</form>':'')+
          button('Open performance tools','tools','Artwork');
      }
      case 'Finish': return '<form data-decision="music"><label>Scene music<select name="mood" aria-label="Scene music">'+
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
    if(project!==production){
      production=project;step=paths[project.creator?.objective]?.[0]??'Story';
      proposal=null;draft=null;request='';message='';
    }
    if(draft&&draftSource!==project.planning?.script)draft=null;
    const steps=paths[project.creator?.objective]??paths.animation;
    const heading=project.creator?step:'What are you making?';
    root.innerHTML='<header class="creative-heading"><h1>'+heading+'</h1>'+
      (project.creator?'<nav aria-label="Creative decisions">'+steps.map(name=>'<button type="button" data-creative="step" value="'+name+'"'+
      (step===name?' aria-current="step"':'')+'>'+name+'</button>').join('')+'</nav>':'')+'</header>'+
      '<div class="creative-body">'+(project.creator?controls(project,caps):
      '<form data-decision="project"><label>Creative objective<select name="objective" aria-label="Creative objective">'+options(Object.entries(creativeObjectives))+
      '</select></label>'+input('Project name','title',project.title==='Untitled'?'':project.title)+submit('Start creating')+'</form>'+
      '<div class="creative-actions">'+button('Open a project','open')+'</div>')+
      (project.creator?'<details class="creative-nevaeh"'+(request||proposal?.fromNevaeh?' open':'')+
        '><summary>Work with Nevaeh</summary><form data-decision="nevaeh"><label>What would you like to change?<input type="text" name="request" maxlength="200" value="'+
        escape(request)+'" placeholder="Build a room" required></label>'+submit('Review suggestion')+'</form></details>':'')+
      (proposal?'<section class="creative-proposal" aria-label="Proposed change"><strong>'+escape(proposal.label)+'</strong>'+
        '<div class="creative-actions">'+button('Apply change','commit')+button('Discard preview','discard')+'</div></section>':'')+
      '<p class="creative-message'+(error?' failure':'')+'" role="status">'+escape(message)+'</p></div>';
  }

  function rememberStory(force=false){
    const form=root.querySelector('form[data-decision=story]');
    if(!form)return;
    const data=new FormData(form);
    draftSource=studio.context().project.planning?.script;
    const next={place:data.get('place'),action:data.get('action'),
      dialogue:data.getAll('speaker').map((actor,i)=>({actor,text:data.getAll('line')[i]}))};
    const existing=storyFields(studio.context().project);
    draft=force||next.place!==existing.place||next.action!==existing.action||
      next.dialogue.length!==existing.dialogue.length||next.dialogue.some((line,i)=>
        line.actor!==existing.dialogue[i]?.actor||line.text!==existing.dialogue[i]?.text)?next:null;
  }

  function propose(command,fromNevaeh=false){
    const {project,revision}=studio.context();
    if(proposal)throw new Error('Apply or discard the current preview before starting another.');
    if(command.kind==='dialogue'){
      const count=dialoguePending(project).length;
      if(!count)throw new Error('Plan spoken lines or add a new take first.');
      proposal={label:'Record '+count+' '+(count===1?'line':'lines')+' with local Studio voices',revision,fromNevaeh,command};
    }else{
      const change=creativeChange(project,command,studio.id);
      if(['project','story'].includes(command.kind)){
        studio.commit(change.scene);
        if(command.kind==='project')step=paths[command.objective][0];
        draft=null;say(change.label==='Save the story'?'Story saved.':'');render();return;
      }
      proposal={...change,fromNevaeh,revision,command};
      studio.preview(change.scene);
    }
    say('');render();
    root.querySelector('[data-creative=commit]').focus();
  }

  root.addEventListener('input',event=>{
    if(event.target.closest('[data-decision=story]'))rememberStory();
    if(event.target.name==='request')request=event.target.value;
  });
  root.addEventListener('submit',event=>{
    event.preventDefault();
    if(busy||studio.context().locked)return;
    const form=new FormData(event.target),kind=event.target.dataset.decision;
    try{
      if(kind==='nevaeh')propose(interpretCreative(form.get('request')),true);
      else if(kind==='story'){
        rememberStory(true);
        propose({...draft,kind});
      }else propose({kind,...Object.fromEntries(form),seconds:Number(form.get('seconds')),x:Number(form.get('position'))});
    }catch(cause){say(cause.message,true);render();}
  });
  root.addEventListener('click',async event=>{
    const target=event.target.closest('[data-creative]');
    if(!target||busy||studio.context().locked)return;
    const {creative}=target.dataset;
    try{
      if(creative==='commit'){
        if(!proposal)return;
        const current=proposal;
        if(current.revision!==studio.context().revision)throw new Error('Your project has changed. Discard this preview and try again.');
        busy=true;target.disabled=true;
        try{
          if(current.command.kind==='dialogue')await studio.record(current.revision);
          else studio.commit(current.scene);
          proposal=null;studio.preview(null);say('Change applied. You can undo it.');
        }finally{busy=false;}
      }else if(creative==='discard'){
        proposal=null;studio.preview(null);say('Preview discarded.');
      }else if(creative==='step'||creative==='add-line'||creative==='remove-line'){
        rememberStory(creative!=='step');
        if(creative==='step')step=target.value;
        else if(creative==='add-line')draft.dialogue.push({actor:'',text:''});
        else draft.dialogue.splice(Number(target.value),1);
      }else if(creative==='dialogue'){propose({kind:'dialogue'});return;}
      else{
        if(proposal)throw new Error('Apply or discard the preview first.');
        await studio.open(creative,target.value);
        return;
      }
    }catch(cause){say(cause.message,true);}
    render();
    if(creative==='step')root.querySelector('[aria-current=step]')?.focus();
  });

  return {render,hasPreview:()=>Boolean(proposal),hasUnappliedStory:()=>Boolean(draft),clear:()=>{proposal=null;draft=null;request='';say('');}};
}
