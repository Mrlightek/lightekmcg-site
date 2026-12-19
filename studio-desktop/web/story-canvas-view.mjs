import {productionCutMarkup} from './composition-view.mjs';
import {branchStory} from './story-dna.mjs';
import {creativeBoard} from './creative-canvas.mjs';
import {timelineFps as fps} from './timeline-edit.mjs';

const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const choose=(value,label,current)=>'<option value="'+escape(value)+'"'+(value===current?' selected':'')+'>'+escape(label)+'</option>';
const button=(label,key,value='',disabled=false)=>'<button type="button" data-creative="'+key+'" value="'+escape(value)+'"'+
  (disabled?' disabled':'')+'>'+label+'</button>';
const seconds=frames=>Number((frames/fps).toFixed(2))+' s';
const submit=label=>'<button type="submit">'+label+'</button>';

function shotEditor(project,board,shot){
  const item=shot.item;
  const group=board.scenes.find(scene=>scene.id===shot.scene);
  const people=project.actors.filter(actor=>!actor.voiceOnly);
  const links=item.canvasLinks??{};
  const groupPosition=board.scenes.indexOf(group);
  const position=board.shots.findIndex(clip=>clip.id===shot.id);
  const framing=item.focal<36?'wide':item.focal<56?'medium':'close';
  const attached=project.lines.filter(line=>line.canvasShot===shot.id);
  const vote='<form data-decision="canvas-camera"><label>Shot name<input name="name" type="text" maxlength="100" value="'+
    escape(item.name)+'" required></label><label>Camera framing<select name="framing" aria-label="Camera framing">'+
    [choose('wide','Wide',framing),choose('medium','Medium',framing),choose('close','Close',framing)].join('')+'</select></label>'+
    '<label>Story beat<textarea name="beat" maxlength="420" rows="2">'+escape(links.beat)+'</textarea></label>'+submit('Preview framing')+'</form>';
  const connections='<form data-decision="canvas-link"><label>Place in this shot<select name="place" aria-label="Place in this shot">'+
    choose('shared',project.measuredSet?.name??'Shared setting',links.place??'shared')+choose('empty','Empty stage',links.place)+
    '</select></label><label class="canvas-check"><input type="checkbox" name="allPeople"'+(links.cast===undefined?' checked':'')+
    '> Keep the whole cast connected</label>'+
    (people.length?'<fieldset><legend>Visible people with a custom cast</legend>'+people.map(actor=>
      '<label class="canvas-check"><input type="checkbox" name="person" value="'+escape(actor.id)+'"'+
      (links.cast?.includes(actor.id)?' checked':'')+'>'+escape(actor.name)+'</label>').join('')+'</fieldset>':'')+
    submit('Preview connections')+'</form>';
  const speakers=project.actors.map(actor=>[actor.id,actor.name]);
  const lineForm=line=>'<form data-decision="canvas-dialogue">'+
    (line?'<input type="hidden" name="line" value="'+escape(line.id)+'">':'')+
    '<label>Speaker<select name="actor" aria-label="Speaker">'+speakers.map(([id,name])=>choose(id,name,line?.actor)).join('')+
    '</select></label><label>Spoken line<textarea name="text" maxlength="450" rows="2" required>'+escape(line?.text)+
    '</textarea></label>'+submit(line?'Preview line change':'Add dialogue')+
    (line?button('Remove line','remove-canvas-line',line.id):'')+'</form>';
  const titles=(project.titles??[]).filter(title=>title.canvasShot===shot.id);
  const titleForm=title=>'<form data-decision="canvas-title">'+
    (title?'<input type="hidden" name="title" value="'+escape(title.id)+'">':'')+
    '<label>On-screen title<input name="text" maxlength="64" value="'+escape(title?.text)+'" required></label>'+
    '<label>Second line<input name="detail" maxlength="80" value="'+escape(title?.detail)+'"></label>'+
    submit('Preview title')+'</form>';
  return '<section class="canvas-inspector" aria-label="Selected shot"><header><h2>'+escape(item.name)+'</h2><span>'+escape(group.name)+
    ' · '+seconds(shot.length)+'</span></header><div class="creative-actions">'+
    button('Earlier','move-shot','earlier',position===0)+button('Later','move-shot','later',position===board.shots.length-1)+
    button('Duplicate shot','duplicate-shot')+button('Remove shot','remove-shot',undefined,board.shots.length<2)+'</div>'+
    '<details><summary>Framing and beat</summary>'+vote+'</details>'+
    '<details><summary>Camera movement</summary><form data-decision="canvas-direction">'+
    '<label>Movement<select name="move" aria-label="Movement">'+[['locked','Hold'],['push','Push in'],['pull','Pull back'],['left','Pan left'],
      ['right','Pan right'],['tilt','Tilt up']].map(([key,label])=>choose(key,label,item.move??'locked')).join('')+
    '</select></label><label>Move strength<input type="number" name="amount" min="1" max="25" value="'+
    (item.moveAmount??8)+'" required></label>'+submit('Preview camera move')+'</form></details>'+
    '<details><summary>Shot fades</summary><form data-decision="canvas-fade">'+
    '<label>Fade in (seconds)<input name="fadeIn" type="number" min="0" max="2" step="0.05" value="'+(item.fadeIn??0)+'" required></label>'+
    '<label>Fade out (seconds)<input name="fadeOut" type="number" min="0" max="2" step="0.05" value="'+(item.fadeOut??0)+'" required></label>'+
    submit('Preview shot fades')+'</form></details>'+
    '<details><summary>Cast and place</summary>'+connections+'</details>'+
    '<details><summary>Dialogue'+(attached.length?' · '+attached.length:'')+'</summary>'+
    (speakers.length?attached.map(lineForm).join('')+lineForm(null):'<p>Add someone in People to write dialogue.</p>')+'</details>'+
    '<details><summary>On-screen titles</summary>'+(titles.length?titles.map(titleForm).join(''):titleForm(null))+'</details>'+
    '<details><summary>Promotional use</summary><form data-decision="canvas-promo"><label>Promotional restriction<select name="promo">'+
    choose('unreviewed','Review before use',links.promo??'unreviewed')+choose('restricted','Contains a reveal',links.promo)+
    '</select></label>'+submit('Review restriction')+'</form></details>'+
    '<details><summary>Shot timing and scene</summary><form data-decision="canvas-length">'+
    '<label>Length in seconds<input name="seconds" type="number" min="1" max="60" step="any" value="'+
    (shot.length/fps).toFixed(3)+'" required></label>'+submit('Preview length')+'</form>'+
    (board.scenes.length>1?'<form data-decision="canvas-connect"><label>Connect to scene<select name="scene" aria-label="Connect to scene">'+
      board.scenes.map(scene=>choose(scene.id,scene.name,group.id)).join('')+'</select></label>'+submit('Preview new scene link')+'</form>':'')+
    '<form data-decision="canvas-scene-name"><input type="hidden" name="scene" value="'+escape(group.id)+'">'+
    '<label>Scene name<input name="name" type="text" maxlength="100" value="'+escape(group.name)+'" required></label>'+
    submit('Rename scene')+'</form><div class="creative-actions">'+button('Move scene earlier','move-group',
      JSON.stringify({scene:group.id,direction:'earlier'}),groupPosition===0)+button('Move scene later','move-group',
      JSON.stringify({scene:group.id,direction:'later'}),groupPosition===board.scenes.length-1)+'</div></details></section>';
}

export function storyCanvasMarkup(project,selection){
  const board=creativeBoard(project);
  const active=board.shots.find(shot=>shot.id===selection)??board.shots[0];
  if(!board.scenes.length)return '<div class="canvas-start">'+button('Add first scene','add-scene')+'</div>';
  const dna=project.storyDNA;
  const branches=dna?branchStory(dna):null;
  const byId=new Map(branches?.events.map(event=>[event.id,event]));
  const names=new Map(board.shots.map(shot=>[shot.id,shot.item.name]));
  const narrative=branches?.order.narrative.map(id=>byId.get(id))??[];
  return '<section class="story-canvas" aria-label="Storyboard canvas"><div class="story-canvas-bar">'+
    button('Add scene','add-scene')+'<label>Card scale<select data-creative-scale aria-label="Card scale">'+
    [choose('0.75','Small',String(board.zoom)),choose('1','Medium',String(board.zoom)),choose('1.3','Large',String(board.zoom))].join('')+
    '</select></label></div><div class="story-canvas-scroll" tabindex="0" aria-label="Scene and shot flow" style="--canvas-scale:'+board.zoom+'">'+
    '<div class="canvas-board">'+board.scenes.map(scene=>{
      const shots=board.shots.filter(shot=>shot.scene===scene.id);
      return '<section class="canvas-scene" data-scene-drop="'+escape(scene.id)+'" aria-label="'+escape(scene.name)+'"><header><h2>'+
        '<button type="button" draggable="true" class="canvas-group-handle" data-group-drag="'+escape(scene.id)+'" data-creative="pick-shot" value="'+
        escape(shots[0]?.id??'')+'" title="Drag to reorder the scene">'+escape(scene.name)+'</button></h2>'+
        button('Add shot','add-shot',scene.id)+'</header><ol>'+shots.map(shot=>'<li><button type="button" class="canvas-shot" draggable="true" data-creative="pick-shot"'+
        ' value="'+escape(shot.id)+'" data-live-shot="'+escape(shot.id)+'" aria-pressed="'+String(active?.id===shot.id)+'"><canvas width="180" height="102" data-shot-thumbnail="'+
        shot.start+'" aria-hidden="true"></canvas><strong>'+escape(shot.item.name)+'</strong><small>'+seconds(shot.length)+'</small></button></li>').join('')+
        '</ol></section>';
    }).join('')+'</div></div>'+
    (active?'<section class="canvas-narrative" aria-label="Story continuities"><header><h2>Narrative</h2>'+
      button('Link selected shot to story','link-narrative',active.id)+'</header>'+
      (dna?'<nav aria-label="Storyboard continuities">'+dna.branches.map(branch=>button(escape(branch.name),'dna-open',branch.id,branch.id===dna.active)).join('')+'</nav>'+
      (narrative.length?'<ol>'+narrative.map(event=>'<li draggable="true" data-event-drag="'+escape(event.id)+'"'+(event.shot?' data-live-shot="'+escape(event.shot)+'"':'')+'>'+
        (names.has(event.shot)?button(escape(event.name),'pick-shot',event.shot):escape(event.name))+
        (event.requires.length?'<small>After '+escape(event.requires.map(id=>byId.get(id)?.name).filter(Boolean).join(', '))+'</small>':'')+'</li>').join('')+'</ol>':'')+
      '<div class="creative-actions">'+button('Edit narrative and explore alternatives','step','DNA')+
      (narrative.length&&narrative.every(event=>names.has(event.shot))?button('Review narrative cut','dna-cut'):'')+'</div>':'')+'</section>':'')+
    '</section>'+productionCutMarkup(project,active?.id)+(active?shotEditor(project,board,active):'');
}
