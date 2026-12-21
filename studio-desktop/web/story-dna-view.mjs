import {branchStory,compareStories,storyLanes} from './story-dna.mjs';
import {creativeBoard} from './creative-canvas.mjs';

const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const option=(id,label,selected)=>'<option value="'+escape(id)+'"'+(id===selected?' selected':'')+'>'+escape(label)+'</option>';
const button=(action,label,value='',disabled=false)=>'<button type="button" data-creative="'+action+'" value="'+
  escape(value)+'"'+(disabled?' disabled':'')+'>'+escape(label)+'</button>';
const move=(label,value,arrow,disabled)=>'<button type="button" data-creative="dna-order" value="'+escape(value)+
  '" aria-label="'+escape(label)+'"'+(disabled?' disabled':'')+'>'+arrow+'</button>';
const submit=label=>'<button type="submit">'+label+'</button>';

export function storyDNAMarkup(project,selection){
  const dna=project.storyDNA;
  if(!dna)return '<form class="dna-start" data-decision="dna-start"><label>Universe name<input name="name" maxlength="100" required></label>'+
    submit('Create universe')+'</form>';
  const branch=dna.branches.find(item=>item.id===dna.active);
  const story=branchStory(dna);
  const active=story.events.find(event=>event.id===selection);
  const shots=creativeBoard(project).shots;
  const name=id=>story.events.find(event=>event.id===id)?.name??'Missing event';
  const difference=compareStories(branchStory(dna,'canon'),story);
  const label=branch.id==='canon'?'Canon':branch.name+' · Alternate continuity';
  return '<section class="dna-canvas" aria-label="Narrative events"><header><h2>'+escape(dna.universe)+'</h2><span>'+escape(label)+'</span></header>'+
    '<nav class="dna-branches" aria-label="Continuities">'+dna.branches.map(item=>
      button('dna-open',item.name,item.id,item.id===dna.active)).join('')+'</nav>'+
    '<ol class="dna-events">'+story.order.chronological.map(id=>{
      const item=story.events.find(event=>event.id===id);
      return '<li'+(item.shot?' data-live-shot="'+escape(item.shot)+'"':'')+'>'+button('dna-select',item.name,id)+
        (item.requires.length?'<small>Follows '+escape(item.requires.map(name).join(', '))+'</small>':'')+
        (item.shot&&!shots.some(shot=>shot.id===item.shot)?'<small>Referenced shot is unavailable</small>':'')+'</li>';
    }).join('')+'</ol>'+
    '<details class="dna-event-edit"'+(active||!story.events.length?' open':'')+'><summary>'+
      (active?'Edit selected event':'Write an event')+'</summary><form data-decision="dna-event">'+(active?'<input type="hidden" name="event" value="'+escape(active.id)+'">':'')+
      '<label>Event<input name="name" required maxlength="100" value="'+escape(active?.name)+'"></label>'+
      '<label>Follows<select name="cause">'+option('','No required event',active?.requires[0]??'')+
      story.events.filter(event=>event!==active).map(event=>option(event.id,event.name,active?.requires[0])).join('')+'</select></label>'+
      '<label>Reference a shot<select name="shot">'+option('','No shot',active?.shot??'')+
      shots.map(shot=>option(shot.id,shot.item.name,active?.shot)).join('')+'</select></label>'+
      submit(active?'Preview event revision':'Add event')+(active?button('dna-select','Write another event'):'')+'</form></details>'+
    '</section><section class="dna-timelines" aria-label="Independent story timelines">'+Object.entries(storyLanes).map(([lane,title])=>
      '<section><h3>'+title+'</h3><ol>'+story.order[lane].map((id,index,items)=>'<li><span>'+escape(name(id))+'</span>'+
      '<div class="dna-order-controls">'+move('Move '+name(id)+' earlier in '+title,JSON.stringify({lane,event:id,offset:-1}),'←',index===0)+
      move('Move '+name(id)+' later in '+title,JSON.stringify({lane,event:id,offset:1}),'→',index===items.length-1)+'</div></li>').join('')+
      '</ol></section>').join('')+'</section>'+
    '<details class="dna-history"><summary>Explore and compare continuities</summary><form data-decision="dna-fork">'+
      '<label>Alternate continuity name<input name="name" maxlength="100" required></label>'+
      '<label>Start from<select name="revision">'+option('','Current revision')+dna.revisions.map((rev,index)=>
        option(rev.id,'Revision '+(index+1))).join('')+'</select></label>'+submit('Preview alternate continuity')+'</form>'+
      button('dna-cut','Review a cut from Narrative order')+
      (branch.id==='canon'?'':'<h3>Changes from Canon</h3><ul>'+difference.events.map(({before,after})=>
        '<li>'+escape((before?.name??'New event')+' → '+(after?.name??'Removed event'))+'</li>').join('')+
        difference.timelines.map(lane=>'<li>'+escape(storyLanes[lane]+' order changed')+'</li>').join('')+'</ul>'+
        button('dna-rebase','Review latest Canon'))+
      '<form data-decision="dna-restore"><label>Story revision<select name="revision">'+dna.revisions.map((rev,index)=>
        option(rev.id,'Revision '+(index+1),branch.head)).join('')+'</select></label>'+submit('Review restore')+'</form>'+
      dna.branches.filter(item=>item!==branch&&branchStory(dna,item.id).events.length).map(item=>
        '<form data-decision="dna-bring"><input type="hidden" name="source" value="'+escape(item.id)+'">'+
        '<label>Event from '+escape(item.name)+'<select name="event">'+branchStory(dna,item.id).events.map(event=>
          option(event.id,event.name)).join('')+'</select></label>'+submit('Review bringing in event')+'</form>').join('')+
    '</details>';
}
