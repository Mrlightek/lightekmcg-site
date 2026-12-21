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
  let draw,raf,last=-1;
  function refresh(){
    const frame=Math.min(film.motion.length-1,Math.floor(audio.currentTime*24));
    if(frame!==last){
      ctx.putImageData(new ImageData(draw(frame),640,360),0,-40);
      find('output').textContent='Frame '+(frame+1)+' / '+film.motion.length;
      last=frame;
    }
  }
  function apply(){
    draw=player(compileSong(code.value,film.motion.length),images,film.motion);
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
