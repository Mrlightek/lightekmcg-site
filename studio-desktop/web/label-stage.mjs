import {compileSong,player} from './lmmi-stage-song.mjs';

export async function openLabelStage(id,request,download){
  const result=await request({action:'performance',id});
  const {film}=result;
  let revision=result.revision;
  const images=await Promise.all(film.surfaces.map(async url=>{
    const img=new Image();img.src=url;await img.decode();
    const surface=document.createElement('canvas');surface.width=640;surface.height=360;
    const ctx=surface.getContext('2d');ctx.drawImage(img,0,0);
    return ctx.getImageData(0,0,640,360).data;
  }));
  const root=document.createElement('section');
  root.setAttribute('role','dialog');root.setAttribute('aria-label','Empire of Grace');
  root.style.cssText='position:fixed;inset:3%;z-index:10000;background:#101826;color:#f5f7fa;padding:20px;overflow:auto;box-shadow:0 0 0 100vmax #030814dd;border:1px solid #466174;border-radius:14px';
  root.innerHTML='<button style="float:right" data-close>Close</button><h2>Empire of Grace · Performance</h2><div style="display:flex;gap:16px;flex-wrap:wrap"><div style="flex:2;min-width:320px"><canvas width="640" height="280" style="width:100%"></canvas><audio controls style="width:100%"></audio><output></output></div><div style="flex:1;min-width:310px"><label>Kaiso · 24 fps<textarea spellcheck="false" style="display:block;width:100%;height:46vh;white-space:pre;background:#0b1019;color:#cdf1ff;font:13px monospace"></textarea></label><p>Gesture, articulation, camera and light accept 0–1.3. Keep total frames at 3669.</p><button data-preview>Apply</button> <button data-save>Save revision</button> <button data-export>Render MP4</button><p role="status"></p></div></div>';
  const find=q=>root.querySelector(q),code=find('textarea'),audio=find('audio'),canvas=find('canvas'),ctx=canvas.getContext('2d');
  const msg=find('[role=status]');
  code.value=film.source;audio.src=film.audio;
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
  audio.after(strip);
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
        shot=current;const previous=select.value;
        select.replaceChildren();
        for(const actor of film.stageRigs[shot.index])for(const bone of actor.bones){
          if(bone.name.startsWith('eye_')||(bone.name==='mouth'&&!actor.lip?.[4]))continue;
          const id=actor.name+'.'+bone.name;
          select.add(new Option(id,id,false,previous===id));
        }
      }
      cueNumber=(film.singing?.cues.findIndex(c=>frame/24>=c.start&&frame/24<c.end)??-1)+1;
      singing.hidden=!cueNumber||!film.stageRigs[shot.index].some(a=>a.lip?.[4]);
      if(!singing.hidden){
        singing.querySelector('span').textContent='Rhubarb estimate · cue '+cueNumber+' · '+film.singing.cues[cueNumber-1].value;
        shape.value=plan.corrections.get(cueNumber)??'';
      }
      updateJoint();
    }
  }
  function apply(){
    const next=compileSong(code.value,film.motion.length);
    draw=player(next,images,film.motion,film.stageRigs,film.singing);plan=next;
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
          msg.textContent='Rendered revision '+revision;
        }
      }catch(e){msg.textContent=e.message;}
      finally{code.disabled=false;for(const b of root.querySelectorAll('button'))b.disabled=false;}
    };
  }
  apply();document.body.appendChild(root);
}
