import {creativeBoard} from './creative-canvas.mjs';
import {productionFormats,sequenceRoles} from './creative-sequences.mjs';
import {clipFrames} from './sequence.mjs';
import {timelineFps as fps} from './timeline-edit.mjs';

const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const options=(map,selected)=>Object.entries(map).map(([id,label])=>'<option value="'+id+'"'+
  (id===selected?' selected':'')+'>'+escape(label)+'</option>').join('');
const number=(label,name,value,max)=>'<label>'+label+'<input type="number" name="'+name+'" min="1" max="'+max+'" value="'+value+'" required></label>';
const file=(label,name,accept='.ltkstudio')=>'<label>'+label+'<input type="file" name="'+name+'" accept="'+accept+'"></label>';

export function cutReviewMarkup(review){
  if(!review)return '';
  const {cut,actual,target}=review;
  return '<section class="creative-proposal" aria-label="Cut review"><h2>'+escape(cut.title)+'</h2><p>'+actual+
    ' seconds'+(target?' · '+target+' second target'+(actual!==target?' · '+Math.abs(target-actual).toFixed(2)+' seconds '+(actual>target?'over':'under'):''):'')+
    '</p><ol>'+cut.clips.map(clip=>'<li>'+escape(clip.name)+' · source '+(clip.inFrame/fps).toFixed(2)+
    '–'+(clip.outFrame/fps).toFixed(2)+' s · '+(clipFrames(clip)/fps).toFixed(2)+' s</li>').join('')+'</ol>'+
    (review.review?.length?'<h3>Excluded</h3><ul>'+review.review.map(item=>'<li>'+escape(item.name)+' · '+escape(item.reason)+'</li>').join('')+'</ul>':'')+
    '<div class="creative-actions"><button type="button" data-creative="preview-cut">Play assembled cut</button>'+
    '<button type="button" data-creative="open-cut">Open in sequence editor</button>'+
    '<button type="button" data-creative="save-cut">Save editable cut</button>'+
    '<button type="button" data-creative="dismiss-cut">Close cut review</button></div></section>';
}

export function productionReviewMarkup(project){
  const shots=creativeBoard(project).shots;
  const starter=project.productionStarter;
  const canRecap=shots.filter(shot=>starter?.sections.find(section=>section.scene===shot.scene)?.role==='story'&&
    shot.item.canvasLinks?.promo!=='restricted');
  return '<details class="production-review"><summary>Titles and credits</summary>'+
    (project.sequenceRole?'<p>Sequence role · '+escape(sequenceRoles[project.sequenceRole.role])+'</p>':'')+
    '<form data-review="title"><label>Sequence role<select name="role">'+options(sequenceRoles)+'</select></label>'+
    '<label>On-screen title<input name="name" maxlength="64" required></label><label>Credit or subtitle<input name="detail" maxlength="80"></label>'+
    number('Duration in seconds','seconds',5,60)+'<button type="submit">Save new title project</button></form></details>'+
    (shots.length?'<details class="production-review"><summary>Assemble production</summary>'+
    '<form data-review="assembly"><label>Format<select name="format">'+options(productionFormats,['harbour-light','last-lantern'].includes(starter?.key)?'series':undefined)+'</select></label>'+
    number('Episode number','episode',starter?.episode??1,999)+number('Runtime target in seconds','target',starter?.plannedSeconds??30,3600)+
    file('Opening project','opening')+file('Closing project','closing')+
    '<label>Recap<select name="recapChoice"><option value="default">Use episode default</option><option value="omit">Omit recap</option></select></label>'+
    file('Recap project','recap','.ltkstudio,.ltkcut')+'<button type="submit">Review assembled cut</button></form></details>'+
    (canRecap.length?'<details class="production-review"><summary>Save a reusable recap excerpt</summary>'+
      '<form data-review="recap"><label>Reviewed shot<select name="shot" aria-label="Reviewed shot">'+
      canRecap.map(shot=>'<option value="'+escape(shot.id)+'">'+escape(shot.item.name)+'</option>').join('')+
      '</select></label><label class="canvas-check"><input type="checkbox" name="reviewed" required> I reviewed the full shot and approve its reuse in a later episode</label>'+
      '<button type="submit">Save recap excerpt</button></form></details>':'')+
    '<details class="production-review"><summary>Trailer review</summary><form data-review="trailer">'+
    '<p>Play each full shot, including speech and on-screen text, before approving promotional use.</p>'+
    shots.map(shot=>'<label class="canvas-check"><input type="checkbox" name="reviewed" value="'+escape(shot.id)+'"'+
      (shot.item.canvasLinks?.promo==='restricted'?' disabled':'')+'>'+escape(shot.item.name)+
      (shot.item.canvasLinks?.promo==='restricted'?' · Contains a reveal':'')+'</label>').join('')+
    number('Runtime target in seconds','target',15,120)+'<button type="submit">Review trailer cut</button></form></details>':'');
}
