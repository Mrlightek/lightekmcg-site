import {creativeBoard,shotCast,shotPlace} from './creative-canvas.mjs';
import {dialogueTrack,scoreTrack,timelineFps as fps} from './timeline-edit.mjs';

const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const control=(action,label,value='')=>'<button type="button" data-creative="'+action+'" value="'+escape(value)+'">'+escape(label)+'</button>';
const seconds=frames=>(frames/fps).toFixed(frames%fps?1:0)+' s';

export function productionCutMarkup(project,selection){
  const {shots}=creativeBoard(project);
  if(!shots.length)return '';
  const frames=Math.round(project.duration*fps);
  const bars=(clips,label,style)=>!clips.length?'':'<div class="creative-track '+style+'" aria-label="'+label+'">'+clips.map(clip=>
    '<span style="left:'+100*clip.start/frames+'%;width:'+100*clip.length/frames+'%" title="'+
      escape(clip.item?.text??label)+'">'+label+'</span>').join('')+'</div>';
  const starter=project.productionStarter;
  const budget=starter?'<p class="starter-budget">'+seconds(shots.reduce((total,shot)=>total+shot.length,0))+
    ' of '+seconds(starter.plannedSeconds*fps)+' planned'+
    (starter.reusableSequences.length?' · Opening, story and closing included':'')+
    (starter.recap==='awaiting-reviewed-source'?' · Recap unavailable pending reviewed prior episode':'')+'</p>':'';
  return '<section class="creative-cut" aria-label="Production cut"><header><h2>Production cut</h2><output>'+
    seconds(frames)+'</output></header>'+budget+'<div class="creative-tracks"><div class="creative-picture-cut" aria-label="Picture">'+shots.map(shot=>
    '<button type="button" data-creative="pick-shot" data-live-shot="'+escape(shot.id)+'" value="'+escape(shot.id)+'" title="'+
    escape(shot.item.name)+'" style="left:'+100*shot.start/frames+'%;width:'+100*shot.length/frames+'%" aria-pressed="'+
    String(selection===shot.id)+'">'+escape(shot.item.name)+'</button>').join('')+
    '</div>'+bars(dialogueTrack(project),'Dialogue','voice')+bars(scoreTrack(project),'Music','score')+
    '<div class="creative-playhead" aria-hidden="true"></div></div></section>';
}

export function compositionMarkup(project,selection,affected=[]){
  const board=creativeBoard(project);
  const shot=board.shots.find(item=>item.id===selection);
  if(!shot)return '<p>Add a scene on the story canvas to start composing.</p>';
  const world=shotPlace(project,shot.item);
  const cast=shotCast(project,shot.item).filter(actor=>!actor.voiceOnly);
  const lines=dialogueTrack(project).filter(line=>line.start<shot.start+shot.length&&line.start+line.length>shot.start);
  const music=scoreTrack(project).some(clip=>clip.start<shot.start+shot.length&&clip.start+clip.length>shot.start);
  const node=(type,label,controls='',connected=true)=>'<section class="composition-node'+(connected?' linked':'')+'"><h3>'+
    type+'</h3><p>'+escape(label)+'</p>'+controls+'</section>';
  const wardrobes=cast.filter(actor=>actor.layers?.torso).map(actor=>
    '<form data-decision="wardrobe"><input type="hidden" name="actor" value="'+escape(actor.id)+'">'+
    '<label>'+escape(actor.name)+' wardrobe layer opacity<input type="range" name="opacity" min="0" max="1" step=".05" value="'+
    actor.layers.torso.opacity+'"></label><button type="submit">Preview wardrobe</button></form>').join('');
  const lantern=world.procedural?.recipe==='quay'&&!world.emptyStage&&cast.length?
    node('Lantern action',cast.find(actor=>actor.id===shot.item.canvasLinks?.lantern)?.name??'No performer',
      '<form data-decision="canvas-lantern"><label>Lantern performer<select name="actor" aria-label="Lantern performer"><option value="">None</option>'+
      cast.map(actor=>'<option value="'+escape(actor.id)+'"'+(actor.id===shot.item.canvasLinks?.lantern?' selected':'')+'>'+
        escape(actor.name)+'</option>').join('')+'</select></label><button type="submit">Preview lantern action</button></form>',
      cast.some(actor=>actor.id===shot.item.canvasLinks?.lantern)):'';
  const lighting='<div class="creative-actions">'+control('light-look','Warm','warm')+
    control('light-look','Cool','cool')+control('light-look','Soft daylight','soft')+'</div>';
  return '<section class="composition" aria-label="Composition"><svg class="composition-edges" aria-hidden="true"></svg><div class="composition-inputs">'+
    node('Cast and wardrobe',cast.map(actor=>actor.name).join(', ')||'Empty cast',
      control('step','Choose characters','People')+wardrobes,cast.length>0)+
    node('World',world.emptyStage?'Empty stage':world.measuredSet?.name??world.procedural?.recipe??'Stage',
      control('step','Choose setting','Place'),!world.emptyStage)+
    node('Camera',shot.item.focal+' mm',control('step','Edit framing on Story','Story'))+
    node('Lighting',shot.item.lighting?'Authored light':'Stage default',lighting)+lantern+
    node('Performance and audio',[lines.length?lines.length+' lines':'No dialogue',music?'Music':'No music'].join(' · '),
      control('step','Edit performance','Performance'),lines.length>0||music)+
    '</div><div class="composition-shot" data-shot-drop="'+escape(shot.id)+'" data-live-shot="'+escape(shot.id)+'"><canvas width="320" height="180" data-shot-thumbnail="'+shot.start+'"></canvas><h2>'+
    escape(shot.item.name)+'</h2>'+seconds(shot.length)+'</div><div class="composition-outputs">'+
    node('Stage preview','Current project')+node('Production cut',board.shots.length+' shots')+
    '</div></section>'+(affected.length?'<section class="composition-impact"><h2>Affected shots</h2><ul>'+
    affected.map(id=>'<li>'+escape(board.shots.find(shot=>shot.id===id)?.item.name??id)+'</li>').join('')+'</ul></section>':'');
}

export function drawCompositionEdges(graph){
  const layer=graph.querySelector('.composition-edges');
  const shot=graph.querySelector('.composition-shot');
  const bounds=graph.getBoundingClientRect();
  if(!bounds.width||!shot)return;
  layer.setAttribute('viewBox','0 0 '+bounds.width+' '+bounds.height);
  const target=shot.getBoundingClientRect();
  const rows=[...graph.querySelectorAll('.composition-inputs .linked')];
  const outputs=[...graph.querySelectorAll('.composition-outputs .linked')];
  const wire=(from,to)=>{
    const [x,y]=from,[right,end]=to,mid=(x+right)/2;
    return '<path d="M '+x+' '+y+' C '+mid+' '+y+' '+mid+' '+end+' '+right+' '+end+'"/>'+
      '<path d="M '+(right-5)+' '+(end-4)+' L '+right+' '+end+' L '+(right-5)+' '+(end+4)+'"/>';
  };
  const center=rect=>rect.top+rect.height/2-bounds.top;
  layer.innerHTML=rows.map((node,index)=>{
    const rect=node.getBoundingClientRect();
    return wire([rect.right-bounds.left,center(rect)],
      [target.left-bounds.left,center(target)+(index-(rows.length-1)/2)*14]);
  }).join('')+outputs.map((node,index)=>{
    const rect=node.getBoundingClientRect();
    return wire([target.right-bounds.left,center(target)+(index-(outputs.length-1)/2)*14],
      [rect.left-bounds.left,center(rect)]);
  }).join('');
}
