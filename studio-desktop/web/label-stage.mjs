import {lookWorkshop,referencePicker} from './look-workshop.mjs';
import {stageAssets} from './empire-cast.mjs';
import {compileHuman} from './human-character-painter.mjs';
import {drawChibi} from './chibi-rig.mjs';
import {compileSong,player} from './lmmi-stage-song.mjs';

export async function openLabelStage(id,request,download,addChibi){
  const result=await request({action:'performance',id});
  const {film}=result;
  let revision=result.revision;
  const image=async url=>{const img=new Image();img.src=url;await img.decode();return img;};
  const images=await stageAssets(film,async(url,w,h)=>{
    const img=await image(url);
    const surface=document.createElement('canvas');surface.width=w;surface.height=h;
    const ctx=surface.getContext('2d');ctx.drawImage(img,0,0);
    return ctx.getImageData(0,0,w,h).data;
  });
  const rigs=images.map(stage=>stage.cast);
  const root=document.createElement('section');
  root.setAttribute('role','dialog');root.setAttribute('aria-label','Empire of Grace');
  root.style.cssText='position:fixed;inset:3%;z-index:10000;background:#101826;color:#f5f7fa;padding:20px;overflow:auto;box-shadow:0 0 0 100vmax #030814dd;border:1px solid #466174;border-radius:14px';
  root.innerHTML='<button style="float:right" data-close>Close</button><h2>Empire of Grace · Performance</h2><div style="display:flex;gap:16px;flex-wrap:wrap"><div style="flex:2;min-width:320px"><canvas width="640" height="280" style="width:100%"></canvas><audio controls style="width:100%"></audio><output></output></div><div style="flex:1;min-width:310px"><label>Kaiso · 24 fps<textarea spellcheck="false" style="display:block;width:100%;height:46vh;white-space:pre;background:#0b1019;color:#cdf1ff;font:13px monospace"></textarea></label><p>Gesture, articulation, camera and light accept 0–1.3. Keep total frames at 3669.</p><button data-preview>Apply</button> <button data-save>Save revision</button> <button data-export>Render MP4</button><p role="status"></p></div></div>';
  const find=q=>root.querySelector(q),code=find('textarea'),audio=find('audio'),canvas=find('canvas'),ctx=canvas.getContext('2d');
  const msg=find('[role=status]');
  code.value=film.source;audio.src=film.audio;
  const still=document.createElement('p');
  still.innerHTML='<label>Reference <select data-reference></select></label> <button data-look>Open look</button> <button data-new-look>New reference</button>';
  const tools=document.createElement('button');
  tools.textContent='Tool library & Crown';tools.dataset.workshop='';still.append(' ',tools);
  tools.onclick=async()=>{
    audio.pause();tools.disabled=true;
    try{
      const {openTools}=await import('./tool-workshop.mjs');
      const call=async(action,options={})=>{
        const reply=await request({action,id,revision,...options});
        if(reply.revision)revision=reply.revision;
        return reply;
      };
      openTools({host:root,call,film,guide:await call('toolGuide'),add:addChibi,close:()=>find('[data-close]').click()});
    }catch(e){msg.textContent=e.message;}finally{tools.disabled=false;}
  };
  const refs=still.querySelector('select');
  function populate(){
    refs.replaceChildren(new Option('Current shot',''));
    film.surfaces.forEach((_,i)=>refs.add(new Option((i+1)+' · '+(film.sets[i]?.actors.map(a=>a.name).join(', ')||'Environment / reference'),String(i))));
  }
  populate();find('h2').after(still);
  async function openStill(extra={}){
    audio.pause();
    if(code.value!==film.source)throw Error('Save your Kaiso changes before opening the look.');
    const index=extra.reference?film.surfaces.length:refs.value===''?shot.index:Number(refs.value);
    const shelf=[];let tools;
    const operation=async fields=>{
      const result=await request({action:'lookStudy',id,revision,index,...fields});
      revision=result.revision;tools=result.tools;
      film.materialShelf=result.shelf??[];refreshSkin();
      shelf.splice(0,shelf.length,...(result.shelf??[]));
      return 'bakeLayer' in fields?result.selected:result.study;
    };
    const buttons=root.querySelectorAll('button');
    for(const b of buttons)b.disabled=true;
    try{
      msg.textContent='Preparing reference layers…';
      const study=await operation(extra);
      if(extra.reference){film.surfaces.push(extra.reference);populate();refs.value=String(index);}
      await lookWorkshop({root,study,shelf,tools,bake:bakeLayer=>operation({bakeLayer}),source:film.surfaces[index],add:addChibi,
        save:edits=>operation({edits}),close:()=>find('[data-close]').click()});
      msg.textContent='Reference '+(index+1)+' · stored in LOM';
    }finally{for(const b of buttons)b.disabled=false;showRole();}
  }
  find('[data-look]').onclick=()=>openStill().catch(e=>{msg.textContent=e.message;});
  find('[data-new-look]').onclick=()=>{audio.pause();referencePicker(root,openStill);};
  const strip=document.createElement('div');
  strip.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:12px 0';
  strip.innerHTML='<button data-prev>−1 frame</button><button data-next>+1 frame</button><label>Joint <select data-joint></select></label><label>Degrees <input data-angle type="number" min="-90" max="90" step=".5" value="0" style="width:66px"></label><button data-key>Set key</button><button data-remove>Clear key</button><small>Mouth opens from 0 to 30°. Other angles add to the performance.</small>';
  const singing=document.createElement('label');
  singing.innerHTML='<span></span> <select aria-label="Singing shape"><option value="">Original timing</option><option value="X">Rest</option><option value="A">Closed · M B P</option><option value="B">Teeth · S</option><option value="C">Open · EH</option><option value="D">Wide · AH</option><option value="E">Round · OH</option><option value="F">Pucker · OO</option><option value="G">Lip bite · F V</option><option value="H">Tongue · L</option></select>';
  strip.appendChild(singing);
  const shape=singing.querySelector('select');
  let cueNumber=0;
  shape.onchange=()=>{
    audio.pause();
    if(!cueNumber)return;
    const prefix='film.viseme(cue: '+cueNumber+', shape: .';
    const lines=code.value.trim().split('\n').filter(s=>!s.trim().startsWith(prefix));
    if(shape.value)lines.splice(lines.length-2,0,'    '+prefix+shape.value+')');
    code.value=lines.join('\n')+'\n';
    try{apply();}catch(e){msg.textContent=e.message;}
  };
  const cast=document.createElement('div');
  cast.innerHTML='<label>Cast <select data-role></select></label> <button data-view>Add shot rig to scene</button> <label>Character skin <select data-skin></select></label> <button data-body>Add full-body study to scene</button> <label>Motion <select data-clip></select></label> <button data-move>Apply to shot</button>';
  cast.style.cssText=strip.style.cssText;
  const skinChoice=cast.querySelector('[data-skin]');
  function refreshSkin(){
    const previous=skinChoice.value;
    skinChoice.replaceChildren(new Option('Original',''));
    (film.materialShelf??[]).forEach((m,i)=>{
      if(m.material==='skin')skinChoice.add(new Option(m.layer+' · Ref '+(m.source+1),i));
    });
    skinChoice.value=previous;
  }
  refreshSkin();
  audio.after(cast,strip);
  const style=document.createElement('style');
  style.textContent=`
    [aria-label="Empire of Grace"] { font: 14px/1.5 -apple-system, system-ui, sans-serif; color-scheme:dark; }
    [aria-label="Empire of Grace"] :is(button,select,input) { padding:7px 9px;border:1px solid #50647d;background:#1e3045;color:#f4f8ff;border-radius:6px; }
    [aria-label="Empire of Grace"] button:hover { background:#355774; }
    [aria-label="Empire of Grace"] button:disabled { opacity:.5; }
    [aria-label="Empire of Grace"] [data-export] {background:#166cad;}
    [aria-label="Empire of Grace"] [role=status] {color:#9dd8f7;}
    [aria-label="Empire of Grace"] textarea {padding:10px;box-sizing:border-box;border-radius:6px;}
  `;
  root.appendChild(style);
  const role=cast.querySelector('[data-role]'),clip=cast.querySelector('[data-clip]');
  const selected=()=>film.sets[shot.index].actors[role.selectedIndex];
  function showRole(){
    const actor=selected();
    clip.replaceChildren(new Option('Original performance',''));
    for(const name of Object.keys(actor?.chibiRig.animations??{}))clip.add(new Option(name,name));
    clip.value=shot.moves?.find(m=>m.actor===actor?.chibiRig.name)?.name??'';
    cast.querySelector('[data-body]').disabled=!film.characters[actor?.name];
  }
  function focusRole(){
    const rig=selected()?.chibiRig,previous=select.value;
    select.replaceChildren();
    for(const bone of rig?.bones??[]){
      if(bone.name.startsWith('eye_')||(bone.name==='mouth'&&!rig.lip?.[4]))continue;
      const id=rig.name+'.'+bone.name;
      select.add(new Option(bone.name,id,false,previous===id));
    }
    showRole();
    updateJoint();
    singing.hidden=!cueNumber||!rig?.lip?.[4];
    if(!singing.hidden)showCue();
  }
  role.onchange=()=>{audio.pause();focusRole();};
  function showCue(){
    singing.querySelector('span').textContent='Rhubarb estimate · cue '+cueNumber+' · '+film.singing.cues[cueNumber-1].value;
    shape.value=plan.corrections.get(cueNumber)??'';
  }
  cast.querySelector('[data-move]').onclick=()=>{
    audio.pause();
    const actor=selected();if(!actor)return;
    const prefix='film.motion(shot: '+(plan.shots.indexOf(shot)+1)+', actor: .'+actor.chibiRig.name+', clip: .';
    const lines=code.value.trim().split('\n').filter(l=>!l.trim().startsWith(prefix));
    if(clip.value)lines.splice(lines.length-2,0,'    '+prefix+clip.value+', weight: 0.25)');
    code.value=lines.join('\n')+'\n';
    try{apply();}catch(e){msg.textContent=e.message;}
  };
  async function add(full){
    audio.pause();
    if(code.value!==film.source){msg.textContent='Save your performance changes before leaving the stage.';return;}
    const actor=selected();if(!actor||!addChibi)return;
    msg.textContent='Preparing '+actor.name+'…';
    try{
      const rig=actor.chibiRig;
      let result;
      if(full){
        if(!film.characters[actor.name])throw Error('Choose a human character.');
        const graph=JSON.parse(JSON.stringify(film.characters[actor.name]));
        if(skinChoice.value!==''){
          graph.skinMap=film.materialShelf[Number(skinChoice.value)];
          graph.appearance='cinematic';
        }
        result=compileHuman(graph);
      }else{
        const art=document.createElement('canvas');art.width=rig.canvas.w;art.height=rig.canvas.h;
        const textures=new Map(await Promise.all(rig.parts.map(async p=>[p.art,await image(p.art)])));
        drawChibi(art.getContext('2d'),rig,textures,art.width,art.height,0,{rest:true});
        result={rig:JSON.parse(JSON.stringify(rig)),art:art.toDataURL('image/png')};
      }
      await addChibi(result,actor.name);
      find('[data-close]').click();
    }catch(e){msg.textContent=e.message;}
  }
  cast.querySelector('[data-body]').onclick=()=>add(true);
  cast.querySelector('[data-view]').onclick=()=>add(false);
  let draw,raf,last=-1,plan,shot;
  const select=find('[data-joint]'),angle=find('[data-angle]');
  function updateJoint(){
    const [actor,bone]=select.value.split('.');
    const track=plan.keys.find(a=>a.actor===actor&&a.bone===bone&&a.shot===shot);
    angle.value=track?.values.find(v=>v[0]===last-shot.start)?.[1]??0;
  }
  select.onchange=updateJoint;
  for(const [button,step] of [['prev',-1],['next',1]])find('[data-'+button+']').onclick=()=>{
    audio.pause();audio.currentTime=Math.max(0,Math.min(film.motion.length-1,last+step)+.01)/24;
  };
  function editKey(remove){
    audio.pause();
    if(!select.value||!angle.checkValidity()||angle.value==='')return;
    const [actor,bone]=select.value.split('.');
    const prefix='film.key(shot: '+(plan.shots.indexOf(shot)+1)+', actor: .'+actor+', joint: .'+bone+', frame: '+(last-shot.start)+', degrees: ';
    const lines=code.value.trim().split('\n').filter(s=>!s.trim().startsWith(prefix));
    if(!remove)lines.splice(lines.length-2,0,'    '+prefix+Number(angle.value)+')');
    code.value=lines.join('\n')+'\n';
    try{apply();}catch(e){msg.textContent=e.message;}
  }
  find('[data-key]').onclick=()=>editKey(false);
  find('[data-remove]').onclick=()=>editKey(true);
  function refresh(){
    const frame=Math.min(film.motion.length-1,Math.floor(audio.currentTime*24));
    if(frame!==last){
      ctx.putImageData(new ImageData(draw(frame),640,360),0,-40);
      find('output').textContent='Frame '+(frame+1)+' / '+film.motion.length;
      last=frame;
      const current=plan.shots.find(s=>frame>=s.start&&frame<s.start+s.length);
      if(current!==shot){
        shot=current;
        select.replaceChildren();
        const prior=role.value;
        role.replaceChildren();
        for(const a of film.sets[shot.index].actors)role.add(new Option(a.name,a.name,false,a.name===prior));
        cast.hidden=!role.options.length;
        cueNumber=0;
        focusRole();
      }
      cueNumber=(film.singing?.cues.findIndex(c=>frame/24>=c.start&&frame/24<c.end)??-1)+1;
      singing.hidden=!cueNumber||!selected()?.chibiRig.lip?.[4];
      if(!singing.hidden)showCue();
      updateJoint();
    }
  }
  function apply(){
    const next=compileSong(code.value,film.motion.length);
    draw=player(next,images,film.motion,rigs,film.singing);plan=next;
    last=-1;refresh();msg.textContent='Preview updated';
  }
  function tick(){refresh();if(!audio.paused)raf=requestAnimationFrame(tick);}
  audio.onplay=()=>{cancelAnimationFrame(raf);tick();};
  audio.onseeked=refresh;
  find('[data-close]').onclick=()=>{audio.pause();cancelAnimationFrame(raf);root.remove();};
  for(const button of root.querySelectorAll('[data-preview],[data-save],[data-export]')){
    button.onclick=async()=>{
      try{
        apply();
        if(button.hasAttribute('data-preview'))return;
        audio.pause();
        code.disabled=true;
        for(const b of root.querySelectorAll('button'))b.disabled=true;
        if(code.value!==film.source){
          const saved=await request({action:'savePerformance',id,source:code.value,revision});
          revision=saved.revision;film.source=code.value;
        }
        msg.textContent='Saved revision '+revision;
        if(button.hasAttribute('data-export')){
          msg.textContent='Rendering locally. Keep Studio open.';
          const print=await request({action:'printPerformance',id,revision});
          const binary=atob(print.movie);
          await download(new Blob([Uint8Array.from(binary,x=>x.charCodeAt(0))],{type:'video/mp4'}),'Empire-Performance.mp4');
          msg.textContent='Rendered revision '+revision+' · '+(print.review?.status??'unverified')+' '+(print.review?.issues??[]).join(' ');
        }
      }catch(e){msg.textContent=e.message;}
      finally{code.disabled=false;for(const b of root.querySelectorAll('button'))b.disabled=false;showRole();}
    };
  }
  apply();document.body.appendChild(root);
}
