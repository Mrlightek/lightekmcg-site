import {mountCasting} from './look-cast.mjs';
import {productionStarters,composeStarter} from './lmmi-starters.mjs';

// Camera times are in seconds on the bundled Studio examples. The projection
// omits subtitles so the format name remains readable even on small screens.
const covers={
  'Feature Film':['last-mile',23,26],
  'Television Series':['harbour-light',5,9],
  'Short Film':['look-up',10,13],
  'Animated Series':['last-lantern',9,13],
  'Limited Series':['last-lantern',4,7],
  'Web Series':['last-lantern',16.5,19],
  'Social Short':['kite-for-morning',5,8],
  'Custom Production':['kite-for-morning',10,14]
};
function card(name,info){
  return '<button type="button" data-format="'+esc(name)+'" aria-label="'+esc(name)+'" title="'+esc(info)+'">'+
    (covers[name]?'<canvas width="432" height="243" aria-hidden="true"></canvas>':
    '<span class="blank-mark" aria-hidden="true">＋</span>')+
    '<strong>'+esc(name)+'</strong><i aria-hidden="true">✓</i></button>';
}
async function paintGallery(root,studio){
  const scenes=new Map();
  for(const pack of productionStarters('animation')){
    if(!Object.values(covers).some(([key])=>key===pack.key))continue;
    const scene=composeStarter({pack:pack.key},studio.id);
    const shots=scene.shots.map(shot=>shot.target==='both'?shot:
      {...shot,canvasLinks:{...shot.canvasLinks,cast:[shot.target]}});
    scenes.set(pack.key,{...scene,shots,titles:[],captions:[]});
  }
  await studio.loadStarterArt(...scenes.values());
  for(const tile of root.querySelectorAll('[data-format]')){
    const cover=covers[tile.dataset.format];
    if(!cover||!root.isConnected)continue;
    const [key,start,end]=cover,scene=scenes.get(key),canvas=tile.querySelector('canvas');
    const draw=t=>studio.thumbnail(canvas,Math.round(t*24),scene);
    draw(start);
    tile.dataset.ready='true';
    let queued=0;
    tile.onpointermove=e=>{
      if(e.pointerType!=='mouse'||queued||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
      const box=tile.getBoundingClientRect(),ratio=Math.min(1,Math.max(0,(e.clientX-box.left)/box.width));
      queued=requestAnimationFrame(()=>{queued=0;draw(start+(end-start)*ratio);});
    };
    tile.onpointerleave=()=>{cancelAnimationFrame(queued);queued=0;draw(start);};
  }
}

import {blankBible} from './production-format.mjs';
import {newBible,newBibleCharacter} from './series-bible.mjs';
import {parseScreenplay,screenplayLimit,emptyPlanning} from './screenplay.mjs';

const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const counts={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,twelve:12};
const options=values=>values.map(x=>'<option>'+esc(x)+'</option>').join('');
const labels={features:'Preserve facial proportions',wardrobe:'Keep wardrobe and accessories',pigment:'Preserve pigmentation',
  maturity:'Allow age adjustments',materials:'Adapt materials and light',comparison:'Require comparison before approval'};
const fields={format:'Production type',medium:'Medium',style:'Visual direction',episodes:'Episodes per season',seasons:'Seasons',
  seconds:'Runtime in seconds',frame:'Framing',resolution:'Master',preview:'Working preview',genre:'Genre',audience:'Intended viewers',language:'Dialogue language',setting:'Place & community',title:'Project name'};

const menus={
  genre:['Action','Adventure','Animation','Comedy','Crime','Documentary','Drama','Fantasy','Folklore','Horror','Musical','Mystery','Romance','Science fiction','Thriller','Western'],
  language:['English','Trinidadian English Creole','Tobagonian English Creole','Jamaican Patois','Haitian Creole','Spanish','French','Portuguese','Dutch','Arabic','Hindi','Mandarin','Japanese','Korean','German','Italian','Swahili','Yoruba','Multilingual','No dialogue'],
  audience:['Family','Children','Teens','Adults','All ages']
};
function clock(total){
  return [Math.floor(total/3600),Math.floor(total/60)%60,total%60].map(x=>String(x).padStart(2,'0')).join(':');
}

// Pure local inference. Only propose fields supported by the production contract.
export function recommend(text,config){
  const result={},lower=text.toLowerCase();
  for(const k of ['format','medium','style','genre','audience','setting','language','resolution','frame']){
    const choices={format:config.choices.format,medium:['2.5D','2D','3D','Live Action','Hybrid'],
      style:Object.values(config.styles).flatMap(Object.keys),genre:['Fantasy','Adventure','Drama','Comedy','Thriller','Mystery','Horror','Romance'],
      audience:['Family','Children','Adults','Teens'],resolution:['UHD 4K','1080p'],frame:['portrait','landscape']}[k]||[];
    const found=choices.find(v=>lower.includes(v.toLowerCase()));
    if(found)result[k]=found;
  }
  if(/\b4k\b/i.test(text))result.resolution='UHD 4K';
  if(/\b(vertical|reel|9:16)\b/i.test(text))result.frame='portrait';
  if(/\b(reel|social short)\b/i.test(text))result.format='Social Short';
  if(/\banimated series\b/i.test(text)&&!result.medium)result.medium='2.5D';
  if(result.style&&!result.medium)result.medium=Object.keys(config.styles).find(m=>config.styles[m][result.style]);
  if(result.medium&&!config.styles[result.medium][result.style])result.style=Object.keys(config.styles[result.medium])[0];
  const number='(\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)';
  for(const [key,unit] of [['episodes','episode'],['seasons','season'],['seconds','minute|min|second|sec']]){
    const m=text.match(new RegExp('\\b'+number+'[ -]*(?:'+unit+')s?\\b','i'));
    if(m)result[key]=(Number(m[1])||counts[m[1].toLowerCase()])*(/min/i.test(m[0])?60:1);
  }
  const title=text.match(/(?:called|titled|named)\s+["“]([^"”]{1,100})["”]/i);
  if(title)result.title=title[1];
  const place=text.match(/(?:set in|takes place in)\s+([^.,;\n]{1,100})/i);
  if(place)result.setting=place[1];
  const lang=text.match(/(?:language[: ]+|spoken in )([a-z -]{2,32})/i);
  if(lang)result.language=lang[1].trim();
  const count=text.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s+\d+[ -]minutes?\s+episodes?\b/i);
  if(count&&!result.episodes)result.episodes=Number(count[1])||counts[count[1].toLowerCase()];
  if(result.episodes>1&&!result.format)result.format='Television Series';
  if(result.format){
    const [minutes,count]=config.formats[result.format];
    result.seconds??=minutes*60;result.episodes??=count;
    if(result.format==='Social Short')result.frame='portrait';
  }
  return result;
}

export function filmForm({project,pack,studio,save,edit,sample,back}){
  const root=document.createElement('div');
  root.className='film-setup';
  root.textContent='Loading production settings…';
  const send=studio.production;
  const old=edit?project.productionBrief:null;
  const manual=new Set(Array.isArray(old?.overrides)?old.overrides:[]),automatic=new Map();
  const additions=[],references=[...(project.productionReferences??[])];
  let pending=false,dirty=false,look='';
  root.hasChanges=()=>dirty||pending;
  async function mount(){
    const c=await send({action:'productionOptions'});
    const start=pack?.episodic?'Television Series':pack?'Feature Film':'Short Film';
    const initial={title:edit?project.title:pack?.title||'',format:start,vision:pack?.summary||project.creator?.intent||'',
      mode:'Assisted',genre:'',audience:'',setting:'',language:'English',episodes:c.formats[start][1],seasons:1,seconds:c.formats[start][0]*60,
      medium:'2.5D',style:'Multiplane',resolution:'1080p',preview:'720p',quality:'Cinematic',...old,
      frame:edit?project.deliveryFrame||old?.frame||'landscape':'landscape'};
    const input=(k,extra='maxlength="160"')=>'<label>'+fields[k]+'<input name="'+k+'" '+extra+'></label>';
    const select=(k,values=c.choices[k])=>'<label>'+fields[k]+'<select name="'+k+'">'+options(values)+'</select></label>';
    const menu=k=>'<label>'+fields[k]+'<select name="'+k+'"><option value="">'+(k==='audience'?'Optional':'Choose…')+'</option>'+options(menus[k])+'<option value="__custom">Other…</option></select><input hidden data-other="'+k+'" maxlength="160" aria-label="Custom '+fields[k]+'" placeholder="Enter your own"></label>';
    const count=k=>input(k,'required inputmode="numeric" maxlength="3" pattern="'+(k==='seasons'?'[1-9][0-9]?|100':'[1-9][0-9]{0,2}')+'"');
    const button=(cmd,label)=>'<button type="button" data-do="'+cmd+'">'+label+'</button>';
    root.innerHTML=`<form class="production-form choosing-format">
      <div class="film-content">
      <div data-gallery><div class="film-head"><div><span>FILM &amp; TELEVISION</span><h2>What are we creating?</h2></div>
        ${edit?'':'<div class="film-nav">'+button('workflows','Back to workflows')+button('back',pack?'Back to production packs':'Browse production packs')+'</div>'}</div>
      <div class="film-types film-gallery">${Object.entries(c.formats).filter(([name])=>(!pack&&!edit)||name!=='Start from Scratch'||old?.format===name).map(([name,[,,info]])=>card(name,info)).join('')}</div>
      <div class="film-caption" aria-live="polite"></div></div>
      <div class="brief" hidden>
      <div class="brief-heading">${button('formats','← Formats')}<strong data-kind></strong></div>
      <nav aria-label="Project setup">${['Project details','Look & Cast','Script','Delivery'].map((name,i)=>'<button type="button" data-panel="'+i+'"><small aria-hidden="true">0'+(i+1)+'</small>'+name+'</button>').join('')}</nav>
      <section data-page="0"><div class="story-pitch">${input('title','required maxlength="100" placeholder="Working title"')}
      <label>What's your vision?<textarea rows="3" maxlength="8000" name="vision" placeholder="Start with a character, a place or a story…"></textarea></label></div>
      <div class="story-meta">${menu('genre')}${menu('language')}${menu('audience')}${input('setting','maxlength="160" placeholder="e.g. Tobago, 1980s"')}</div>
      <div class="story-length">${pack?.episodic?'<label>Starting episode<input inputmode="numeric" name="episode" pattern="[1-9][0-9]{0,2}" maxlength="3" value="1"></label>':''}${count('seasons')}${count('episodes')}
      <label><span data-duration-label>Runtime</span><input name="duration" required maxlength="8" placeholder="HH:MM:SS" aria-describedby="runtime-help"></label>
      <input type="hidden" name="seconds"><small id="runtime-help" data-runtime></small></div></section>
      <section data-page="1" hidden><div data-workshop></div><div class="film-grid">${select('medium')}${select('style',[])}</div>
      <details data-looks><summary>Compare lighting and camera looks</summary>
      <small>${edit?'Current scene':pack?'Selected example':'Example scene only · no cast or story will be copied'}. These adjust environment, lighting and camera, independently of medium.</small>
      <div class="film-types">${c.looks.map(key=>'<button type="button" data-look="'+esc(key)+'" aria-pressed="false"><canvas width="288" height="162"></canvas>'+esc(key.replaceAll('_',' '))+'</button>').join('')}</div>
      <small data-selection>Keep current look</small></details>
      <details data-casting><summary>Local library</summary><p data-cast></p>
      <div class="lc-search"><input type="search" name="search" placeholder="Name or project" aria-label="Search local characters" maxlength="200"><select data-kind aria-label="Library type"><option value="all">All</option><option value="Character.Instance">Cast</option><option value="Portrait.Reference">Portraits</option></select><button type="button" data-do="find" aria-label="Search library">Find</button></div>
      <div data-results></div><div data-pages></div><div data-added></div><div class="film-grid">${Object.entries(labels).map(([k,v])=>'<label class="film-check"><input type="checkbox" name="'+k+'">'+v+'</label>').join('')}</div>
      <small>These are review instructions. Adding a character keeps the source rig and artwork.</small></details></section>
      <section data-page="2" hidden><details open data-script><summary>Import or paste a screenplay</summary>
      <label>Fountain or plain text<input name="file" type="file" accept=".txt,.fountain,text/plain"></label>
      <label>Screenplay<textarea name="script" rows="8" maxlength="${screenplayLimit}"></textarea></label>
      <div data-breakdown></div></details>${button('opening','Ask Nevaeh to draft an opening')}<small>Uses your local language model.</small></section>
      <section data-page="3" hidden>
      <div class="delivery-frame"><canvas width="432" height="243" aria-hidden="true"></canvas><span></span></div><div class="film-grid">${select('frame')}${select('resolution')}</div>
      <details><summary>Advanced settings</summary><div class="film-grid">${select('preview')}${select('quality')}</div>
      <p>24 fps · Local CPU · Stereo</p><small>LOM autosave and version history start when you save. Master settings are targets. Export is a separate step.</small></details></section></div>
      </div>
      <aside data-format-intro><small>FILM &amp; TELEVISION</small><h3></h3><p></p><span>Next · Project details</span></aside>
      <details hidden open class="film-assistant"><summary><span class="nevaeh-light" aria-hidden="true"></span>Nevaeh</summary>
      <label>Operating mode<select name="mode">${options(c.choices.mode)}</select></label>
      <p data-mode></p><div data-changes></div>
      <h3>Production summary</h3><div data-summary></div>
      <h3>Readiness</h3><div data-health></div><div data-recipes></div></details>
      <footer><button type="button" class="accent" data-do="details">Next</button><span role="status"></span><button hidden value="draft">Save Draft</button>
      <button hidden value="save">${edit?'Save changes':'Create Project'}</button>
      <button hidden value="write" class="accent">${edit?'Save':'Create'} &amp; Continue to Write</button></footer></form>`;
    paintGallery(root,studio).then(framing).catch(error=>{
      root.querySelector('.film-caption').textContent='Preview unavailable · '+error.message;
    });
    const form=root.querySelector('form'),q=s=>root.querySelector(s),el=k=>form.elements.namedItem(k),val=k=>el(k).value==='__custom'&&menus[k]?q('[data-other='+k+']').value.trim():el(k).value;
    const status=text=>q('footer [role=status]').textContent=text;
    let format=initial.format,chosen=!!(pack||edit);

    const styles=()=>el('style').innerHTML=options(Object.keys(c.styles[val('medium')]));
    function assign(k,v){
      const field=el(k);
      if(menus[k]&&v&&!Array.from(field.options).some(o=>o.value===v))field.add(new Option(v,v),field.options.length-1);
      field.value=v;
      if(menus[k]){
        const other=q('[data-other='+k+']');
        other.hidden=true;other.required=false;other.setCustomValidity('');
      }
      if(k==='seconds'){el('duration').value=clock(v);el('duration').setCustomValidity('');}
    }
    for(const [k,v] of Object.entries(initial))if(el(k)&&k!=='style')assign(k,v);
    styles();el('style').value=initial.style;
    for(const k in labels)el(k).checked=old?.identity?.[k]??(k!=='maturity');
    el('script').value=project.planning?.script||'';
    const baseCast=(edit?project.actors:pack?sample.actors:[]).map(actor=>({...actor,rig:{...actor.rig}}));
    let workshop;

    const cast=()=>{
      workshop?.refresh();
      q('[data-cast]').textContent=(baseCast.length+additions.length)+' in cast · '+references.length+' references';
      const added=q('[data-added]');added.replaceChildren();
      references.forEach((item,i)=>{
        const remove=document.createElement('button');remove.type='button';
        remove.textContent='Remove '+item.name+' · '+(item.measured?'Measured likeness':'Portrait reference');
        remove.onclick=()=>{references.splice(i,1);cast();dirty=true;};
        added.append(remove);
      });
      additions.forEach((actor,i)=>{
        const remove=document.createElement('button');remove.type='button';remove.textContent='Remove '+actor.name;
        remove.onclick=()=>{additions.splice(i,1);cast();dirty=true;};
        added.append(remove);
      });
    };
    cast();
    function breakdown(){
      const {scenes,title}=parseScreenplay(val('script'));
      const people=[...new Set(scenes.flatMap(s=>s.dialogue.map(d=>d.speaker)))];
      q('[data-breakdown]').textContent=scenes.length+' scenes · '+(people.join(', ')||'No dialogue cues')+' · '+scenes.slice(0,6).map(s=>s.heading).join(' / ');
      if(title&&!val('title')&&val('mode')!=='Manual')el('title').value=title.slice(0,100);
    }
    breakdown();
    const report=c.report;
    q('[data-health]').textContent='Writing available. '+(!report?'No local film report. Check Nevaeh’s Film Engine Maintenance before rendering.':
      'Last check · '+(report.total-report.failed.length)+'/'+report.total+' engines verified. '+(report.failed.length?'Needs attention — '+report.failed.join(', ')+'. Open Film Engine Maintenance.':''));
    if(report?.diagnosis){
      const detail=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent='Repair details';
      detail.append(summary,document.createTextNode(report.diagnosis));
      q('[data-health]').append(detail);
    }
    function recipes(){
      const names=[c.styles[val('medium')][val('style')]];
      if(+val('episodes')>1||+val('seasons')>1)names.push('episodic');
      if(val('resolution')==='UHD 4K')names.push('uhd4k_video');
      names.push(format==='Social Short'?'publish_social':'publish_tv_cinema');
      return names.map(n=>'lpi.recipe.'+n);
    }
    function page(index){
      const gallery=index===null;
      form.classList.toggle('choosing-format',gallery);
      q('[data-format-intro]').hidden=!gallery;
      q('.film-assistant').hidden=gallery;
      for(const b of form.querySelectorAll('footer button[value]'))b.hidden=gallery;
      q('[data-gallery]').hidden=!gallery;
      q('.brief').hidden=gallery;
      q('[data-kind]').textContent=format;
      q('[data-do=details]').hidden=!gallery;
      for(const item of form.querySelectorAll('[data-page]'))item.hidden=item.dataset.page!==index;
      for(const tab of form.querySelectorAll('[data-panel]'))tab.setAttribute('aria-pressed',String(tab.dataset.panel===index));
      if(index==='1')workshop?.enter();else workshop?.stop();
      framing();
      form.scrollIntoView({block:'start'});
    }
    form.addEventListener('invalid',e=>{
      const section=e.target.closest('[data-page]');
      if(section&&chosen)page(section.dataset.page);
    },true);
    function choices(k){
      const field=el(k);
      let group=q('[data-choices='+k+']');
      if(!group){
        group=document.createElement('div');
        group.dataset.choices=k;
        group.setAttribute('role','group');
        group.setAttribute('aria-label',fields[k]||k);
        field.hidden=true;
        field.parentElement.after(group);
        group.prepend(field.parentElement);
      }
      if(group.dataset.list!==field.innerHTML){
        group.dataset.list=field.innerHTML;
        group.querySelectorAll('button').forEach(b=>b.remove());
        for(const option of field.options){
          const b=document.createElement('button');
          b.type='button';b.textContent=option.text;b.value=option.value;
          b.onclick=()=>{field.value=b.value;field.dispatchEvent(new Event('input',{bubbles:true}));};
          group.append(b);
        }
      }
      for(const b of group.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.value===field.value));
    }
    function framing(){
      if(!form.isConnected||q('[data-page="3"]').hidden)return;
      const preview=q('.delivery-frame'),canvas=preview.querySelector('canvas');
      const tile=Array.from(form.querySelectorAll('[data-format]')).find(b=>b.dataset.format===format);
      const source=tile?.querySelector('canvas'),vertical=val('frame')==='portrait';
      canvas.width=vertical?137:432;
      if(source){
        canvas.getContext('2d').drawImage(source,(432-canvas.width)/2,0,canvas.width,243,0,0,canvas.width,243);
      }
      preview.querySelector('span').textContent=(source?'Sample framing':'Framing')+' · '+(vertical?'9:16':'16:9')+' · '+val('resolution')+' · 24 fps';
    }
    function sync(){
      framing();
      ['medium','style','frame','resolution','preview','quality'].forEach(choices);
      for(const b of root.querySelectorAll('[data-format]'))b.setAttribute('aria-pressed',String(chosen&&format===b.dataset.format));
      q('[data-kind]').textContent=format;
      q('[data-do=details]').disabled=!chosen;
      q('[data-format-intro] h3').textContent=chosen?format:'Choose a format';
      q('[data-format-intro] p').textContent=chosen?c.formats[format][2]:'Select a card to see what it includes.';
      const series=/Series/.test(format)||+val('seasons')>1||+val('episodes')>1;
      for(const k of Object.keys(menus))el(k).title=val(k);
      q('[data-duration-label]').textContent=series?'Runtime per episode':'Runtime';
      const sec=+val('seconds'),frames=24*sec*val('episodes')*val('seasons')||0;
      q('[data-runtime]').textContent=frames?'HH:MM:SS · '+clock(frames/24)+' total':'HH:MM:SS';
      q('[data-summary]').innerHTML='<strong>'+esc(val('title')||'Untitled')+'</strong><p>'+[format,val('medium')+' · '+val('style'),val('seasons')==='1'&&val('episodes')==='1'?'Single production':val('seasons')+' seasons × '+val('episodes')+' episodes',val('resolution')+' · '+val('frame'),frames.toLocaleString()+' frames at 24 fps',val('preview')+' preview · '+val('quality')].map(esc).join('<br>')+'</p>';
      q('[data-recipes]').innerHTML=recipes().map(id=>'<p>'+esc(c.recipes[id].title)+'<br><small>'+(c.recipes[id].missing?c.recipes[id].missing+' stages need checks':'Providers probed')+'</small></p>').join('');
      workshop?.sync();
      q('[data-do=opening]').disabled=!!val('script').trim();
    }
    function set(k,v){
      if(k==='format')format=v;
      else {assign(k,v);if(k==='medium')styles();}
    }
    function suggest(){
      const mode=val('mode'),auto=mode==='Autonomous',box=q('[data-changes]');
      q('[data-mode]').textContent=auto?'I’ll configure this draft from your vision. Your edits take priority. Saving and rendering stay with you.':
        mode==='Manual'?'You control every field. Ask for an opening or search your library at any time.':'I’ll suggest changes for you to review before applying them.';
      box.replaceChildren();
      const guess=mode==='Manual'?{}:recommend(val('vision'),c);
      if(auto){
        // A shortened brief must not leave an obsolete automatic decision behind.
        if(!guess.medium&&automatic.has('medium')){set('medium',automatic.get('medium'));automatic.delete('medium');}
        for(const [k,v] of automatic)if(!(k in guess)){set(k,v);automatic.delete(k);}
      }
      if(manual.has('medium')||manual.has('style')){delete guess.medium;delete guess.style;}
      if((pack||edit)&&guess.format==='Start from Scratch')delete guess.format;
      const changes=Object.entries(guess).filter(([k,v])=>!manual.has(k)&&String(v)!==String(k==='format'?format:val(k)));
      if(auto){
        for(const [k,v] of changes){
          if(k==='medium'&&!automatic.has('style'))automatic.set('style',val('style'));
          if(!automatic.has(k))automatic.set(k,k==='format'?format:val(k));
          set(k,v);
        }
        if(automatic.size)box.innerHTML='<p>Configured · '+[...automatic.keys()].map(k=>fields[k]).join(', ')+'</p>'+button('undo','Undo automatic changes');
      }else if(changes.length){
        box.innerHTML=changes.map(([k,v])=>'<label class="film-check"><input type="checkbox" checked data-change="'+k+'">'+fields[k]+' → '+esc(v)+'</label>').join('')+button('apply','Apply recommendations');
      }else if(mode==='Assisted')box.textContent='Try “an animated series, eight 22-minute episodes in 2.5D”.';
      const request=mode!=='Manual'&&val('vision').match(/\b(?:use|cast|include)\s+([^.,;\n]{1,100}?)\s+from (?:my |the )?(?:character )?library\b/i);
      if(request){
        const find=document.createElement('button');
        find.type='button';find.textContent='Find '+request[1]+' in the library';
        find.onclick=()=>{page('1');workshop.show('My cast');el('search').value=request[1].trim();q('[data-casting]').open=true;
          q('[data-do=find]').click();q('[data-casting]').scrollIntoView({block:'center'});};
        box.append(find);
      }
      sync();
    }
    if(old?.mode==='Autonomous'){sync();q('[data-mode]').textContent='Saved setup. Edit the vision to update unlocked fields.';}else suggest();
    workshop=mountCasting({root:q('[data-workshop]'),form,studio,project,send,run,val,status,cast,baseCast,additions,
      touch:()=>{dirty=true;},sample,edit,choose:(k,v)=>{assign(k,v);el(k).dispatchEvent(new Event('input',{bubbles:true}));}});
    if(edit)page('0');
    form.oninput=e=>{
      let k=e.target.name;
      if(k==='duration'){
        const m=/^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(val(k));
        const seconds=m?3600*Number(m[1])+60*Number(m[2])+Number(m[3]):0;
        el(k).setCustomValidity(seconds>0&&seconds<=86400?'':'Use HH:MM:SS from 00:00:01 through 24:00:00.');
        el('seconds').value=seconds;k='seconds';
      }
      if(e.target.dataset.other)k=e.target.dataset.other;
      if(menus[k]){
        const other=q('[data-other='+k+']'),custom=el(k).value==='__custom';
        other.hidden=!custom;other.required=custom;
        other.setCustomValidity(custom&&!other.value.trim()?'Enter a value.':'');
        if(custom&&e.target===el(k))other.focus();
      }
      if(e.target.dataset.change){if(!e.target.checked)manual.add(e.target.dataset.change);else manual.delete(e.target.dataset.change);return;}
      if(!k||['search','file'].includes(k))return;
      dirty=true;
      if(k==='medium')styles();
      if(k==='script')breakdown();
      if(Object.hasOwnProperty.call(fields,k)){manual.add(k);automatic.delete(k);}
      if(k==='medium'||k==='style'){manual.add('medium');manual.add('style');automatic.delete('medium');automatic.delete('style');}
      if(k==='vision'||k==='mode'||val('mode')!=='Autonomous')suggest();else sync();
    };
    async function run(fn){
      if(pending)return;
      pending=true;status('Working…');
      const enabled=[...form.elements].filter(x=>!x.disabled);
      enabled.forEach(x=>x.disabled=true);
      try{await fn();}catch(e){status(e.message);}
      finally{pending=false;enabled.forEach(x=>x.disabled=false);sync();}
    }
    el('file').onchange=()=>run(async()=>{
      const file=el('file').files[0];if(!file){status('');return;}
      if(file.size>4*screenplayLimit)throw Error('Choose a shorter screenplay.');
      const text=await file.text();
      if(text.length>screenplayLimit||text.includes('\0'))throw Error('Choose plain text up to 256,000 characters.');
      if(val('script')&&!confirm('Replace the current screenplay in this draft?')){status('');return;}
      el('script').value=text;dirty=true;breakdown();status('Imported into draft.');
    });
    q('[data-looks]').ontoggle=async event=>{
      const group=event.target;
      if(!group.open||group.dataset.loaded)return;
      group.dataset.loaded='true';
      for(const tile of group.querySelectorAll('[data-look]')){
        if(!root.isConnected)return;
        try{
          const {scene}=await send({action:'productionLook',scene:sample,look:tile.dataset.look});
          studio.thumbnail(tile.querySelector('canvas'),Math.min(4,scene.duration/2)*24,scene);
        }catch(err){
          tile.disabled=true;tile.textContent=err.message;
        }
      }
    };
    let requestNumber=0,searchDelay;
    async function browse(offset=0){
      clearTimeout(searchDelay);
      const token=++requestNumber,results=q('[data-results]'),nav=q('[data-pages]');
      const query=val('search'),kind=q('[data-kind]').value;
      results.replaceChildren();nav.replaceChildren();nav.textContent='Finding characters…';
      try{
        const {items,more}=await send({action:'castGallery',query,kind,offset});
        if(token!==requestNumber||!form.isConnected)return;
        nav.replaceChildren();
        const control=(name,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=fn;nav.append(b);};
        if(offset)control('‹ Previous',()=>browse(offset-6));
        nav.append(items.length?(offset+1)+'–'+(offset+items.length):'No matches · try another name');
        if(more)control('Next ›',()=>browse(offset+6));
        for(const row of items){
          const portrait=row.type==='Portrait.Reference';
          const add=document.createElement('button');add.type='button';
          const title=(portrait?'Reference ':'Add ')+row.name+' · '+row.title;
          add.title=title;add.setAttribute('aria-label',title);
          const mark=document.createElement('span');mark.textContent=row.name.slice(0,1).toUpperCase();
          if(row.preview){const img=new Image();img.alt='';img.onload=()=>mark.replaceChildren(img);img.src=row.preview;}
          const info=document.createElement('div'),name=document.createElement('strong'),sub=document.createElement('small');
          name.textContent=row.name;sub.textContent=(portrait?'Portrait':'Cast')+' · '+row.title;
          info.append(name,sub);add.append(mark,info);
          add.onclick=()=>run(async()=>{
            const pin={project:row.project,commit:row.head,object:row.id,kind:row.type,version:row.version};
            if(portrait){
              if(references.some(r=>r.source.object===row.id))throw Error('Already referenced.');
              const {reference}=await send({action:'productionReference',pin});
              references.push(reference);dirty=true;cast();status('Portrait reference linked. A performance rig is still required.');
            }else{
              if([...baseCast,...additions].some(a=>a.lomInheritance?.source?.object===row.id))throw Error('Already in the cast.');
              const {actor}=await send({action:'productionCast',pin});
              workshop.add(actor);status('Added to draft.');
            }
          });
          results.append(add);
        }
      }catch(error){if(token===requestNumber)nav.textContent=error.message;}
    }
    el('search').oninput=()=>{++requestNumber;clearTimeout(searchDelay);searchDelay=setTimeout(()=>browse(),220);};
    el('search').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();browse();}};
    q('[data-kind]').onchange=()=>browse();
    q('[data-casting]').ontoggle=e=>{if(e.target.open&&!requestNumber)browse();};
    form.onclick=e=>{
      const b=e.target.closest('button');if(!b||pending)return;
      const cmd=b.dataset.do;
      if(b.hasAttribute('data-panel'))page(b.dataset.panel);
      else if(cmd==='formats')page(null);
      else if(cmd==='details'){
        page('0');
        const title=el('title');
        title.scrollIntoView({block:'center'});
        title.focus({preventScroll:true});
      }else if(b.dataset.look){
        look=look===b.dataset.look?'':b.dataset.look;dirty=true;
        for(const t of root.querySelectorAll('[data-look]'))t.setAttribute('aria-pressed',String(t.dataset.look===look));
        q('[data-selection]').textContent=look?'Apply '+look.replaceAll('_',' ')+' on save. Select again to clear.':'Keep current look';
      }else if(b.dataset.format){
        chosen=true;format=b.dataset.format;manual.add('format');automatic.delete('format');dirty=true;
        const [minutes,count]=c.formats[format];
        for(const [k,v] of Object.entries({seconds:minutes*60,episodes:count,frame:format==='Social Short'?'portrait':'landscape'})){
          if(!manual.has(k)){set(k,v);automatic.delete(k);}
        }
        suggest();
      }else if(cmd==='back'||cmd==='workflows'){if(!dirty||confirm('Discard this unsaved setup?'))back(cmd==='workflows');}
      else if(cmd==='apply'){
        const guess=recommend(val('vision'),c);
        for(const x of root.querySelectorAll('[data-change]:checked')){
          const k=x.dataset.change;
          if(k==='style'&&!c.styles[val('medium')][guess.style])continue;
          set(k,guess[k]);manual.add(k);automatic.delete(k);
        }
        dirty=true;suggest();
      }else if(cmd==='undo'){
        el('mode').value='Assisted';
        if(automatic.has('medium'))set('medium',automatic.get('medium'));
        for(const [k,v] of automatic)if(k!=='medium')set(k,v);
        automatic.clear();suggest();
      }else if(cmd==='opening')run(async()=>{
        const {script}=await send({action:'productionOpening',vision:val('vision')});
        el('script').value=script;dirty=true;q('[data-script]').open=true;breakdown();status('Opening drafted for review.');
      });
      else if(cmd==='find')browse();
    };
    form.onsubmit=e=>{
      e.preventDefault();e.stopPropagation();
      if(!q('[data-gallery]').hidden){if(chosen)page('0');return;}
      const action=e.submitter?.value||'save',title=val('title').trim();
      if(!title){page('0');el('title').focus();status('Enter a working title.');return;}
      const brief={schema:'production-brief/1',format,state:action==='draft'?'draft':'created',fps:24,renderer:'Local CPU',audio:'Stereo',
        overrides:[...manual],identity:Object.fromEntries(Object.keys(labels).map(k=>[k,el(k).checked])),recipes:recipes()};
      for(const k of ['mode','genre','audience','language','setting','vision','medium','style','resolution','frame','quality','preview'])brief[k]=val(k);
      for(const k of ['seasons','episodes','seconds'])brief[k]=+val(k);
      run(async()=>{
        await save({title,look,references,casting:workshop.save(),episode:+el('episode')?.value||1,brief,script:val('script'),additions,action});
        dirty=false;status('Saved.');
      });
    };
  }
  mount().catch(e=>{root.textContent=e.message;});
  return root;
}

export function applySetup(scene,{title,brief,script,additions,references,casting},id){
  const next={...scene,title,creator:{objective:'animation',intent:brief.vision.slice(0,600)},productionBrief:brief,deliveryFrame:brief.frame};
  if(casting){
    next.visualProfile=casting.visual;
    next.actors=scene.actors.map((a,i)=>{
      const edited=casting.base[i];
      if(!edited||edited.name!==a.name)return a;
      return {...a,rig:edited.rig,...Object.fromEntries(['castIdentity','castPerformance','castStudy'].filter(k=>edited[k]).map(k=>[k,edited[k]]))};
    });
  }
  if(references.length||scene.productionReferences)next.productionReferences=references;
  if(additions.length)next.actors=[...next.actors,...additions];
  if(script||scene.planning){
    const casting={...scene.planning?.casting};
    const speakers=new Set(parseScreenplay(script).scenes.flatMap(s=>s.dialogue.map(d=>d.speaker)));
    for(const speaker of speakers){
      const matching=next.actors.filter(a=>a.name.toUpperCase()===speaker);
      if(!Object.prototype.hasOwnProperty.call(casting,speaker)&&matching.length===1)casting[speaker]=matching[0].id;
    }
    next.planning={...(scene.planning||emptyPlanning()),script,casting};
  }
  if(brief.format!=='Start from Scratch'){
    const series=brief.seasons*brief.episodes>1;
    const style=brief.medium+' · '+brief.style;
    // Refresh generated fields only while they still match the previous setup.
    const bodyFor=(b,actors)=>({logline:b.vision.slice(0,300),world:b.setting,style_notes:b.medium+' · '+b.style,
      characters:actors.map(a=>a.name),seasons:b.seasons,episodes_per_season:b.episodes,
      runtime_seconds:b.seconds,episodes:b.seasons*b.episodes>1?Array.from({length:b.episodes},(_,i)=>'Episode '+(i+1)):[]});
    const body=bodyFor(brief,[...next.actors,...references]);
    if(!scene.showBible){
      next.showBible={...blankBible(title),generatedBy:'production-brief/1'};
      Object.assign(next.showBible.body,body);
      if(!scene.productionBrief&&scene.show==='Lightek Studio')next.show=title;
    }else if(scene.productionBrief&&scene.showBible.generatedBy==='production-brief/1'){
      const before=bodyFor(scene.productionBrief,[...scene.actors,...(scene.productionReferences??[])]),current=scene.showBible;
      next.showBible={...current,body:{...current.body}};
      for(const k in before)if(JSON.stringify(before[k])===JSON.stringify(current.body[k]))next.showBible.body[k]=body[k];
      if(current.title===scene.title)next.showBible.title=title;
      if(current.body.series===scene.title)next.showBible.body.series=title;
      if(scene.show===scene.title)next.show=title;
    }
    // Leave an existing artist-authored bible intact.
    if(series&&!scene.seriesBibles){
      const profile=newBible(id(),title,'custom');
      profile.locked=false;
      profile.style.render=style;profile.style.aspect=brief.frame==='portrait'?'9:16':'16:9';
      profile.style.negative=[brief.identity.features&&'No facial redesign',brief.identity.pigment&&'No skin tone changes',brief.identity.wardrobe&&'No costume changes',!brief.identity.maturity&&'No age changes'].filter(Boolean).join('. ');
      profile.characters=next.actors.map(actor=>newBibleCharacter(id(),actor));
      next.seriesBibles={active:profile.id,profiles:[profile],assets:{}};
    }else if(additions.length&&scene.seriesBibles?.active){
      const lib=scene.seriesBibles;
      next.seriesBibles={...lib,profiles:lib.profiles.map(p=>p.id!==lib.active||p.locked?p:
        {...p,characters:[...p.characters,...additions.map(a=>newBibleCharacter(id(),a))]})};
    }
  }
  return next;
}
