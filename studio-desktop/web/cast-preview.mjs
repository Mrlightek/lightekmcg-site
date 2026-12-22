// Local audition only. No media upload or implicit attachment to the project.
import {grade} from './cast-grade.mjs';

export function castingPlate(container,refresh,notify){
  container.innerHTML='<label>Local plate · preview only <input type="file" accept="image/png,image/jpeg,image/webp,video/*"></label><input type="range" aria-label="Plate time" hidden min="0" step=".04"><button type="button">Clear plate</button>';
  const [file,scrub]=container.querySelectorAll('input');
  let plate=null,pending=null;
  function clear(){
    if(pending){
      pending.onloadeddata=pending.onload=pending.onerror=pending.onseeked=null;
      URL.revokeObjectURL(pending.src);pending.removeAttribute('src');
    }
    pending=plate=null;scrub.hidden=true;file.value='';refresh();
  }
  container.querySelector('button').onclick=clear;
  file.onchange=()=>{
    const f=file.files[0];if(!f)return;
    clear();
    const video=f.type.startsWith('video/');
    if(!video&&!/^image\/(png|jpeg|webp)$/.test(f.type)){notify('Choose a local image or video.');return;}
    const media=pending=document.createElement(video?'video':'img');
    media.onerror=()=>{clear();notify('Cannot decode this plate.');};
    media.onloadeddata=media.onload=()=>{
      plate=media;
      if(video&&Number.isFinite(media.duration)){
        scrub.hidden=false;scrub.max=Math.max(0,media.duration-.04);scrub.value=0;
      }
      refresh();
    };
    media.onseeked=refresh;media.muted=true;media.preload='auto';media.src=URL.createObjectURL(f);
  };
  scrub.oninput=()=>{if(plate)plate.currentTime=+scrub.value;};
  const observer=new MutationObserver(()=>{
    if(!container.isConnected){observer.disconnect();clear();}
  });
  observer.observe(document.body,{childList:true,subtree:true});
  return ()=>plate;
}

export function preview(c,medium,style,plate,study,subject,visual){
  const g=c.getContext('2d'),w=c.width,h=c.height;
  function cover(i,contain=false){
    const iw=i.videoWidth||i.naturalWidth||i.width,ih=i.videoHeight||i.naturalHeight||i.height;
    const scale=(contain?Math.min:Math.max)(w/iw,h/ih);
    g.drawImage(i,(w-scale*iw)/2,(h-scale*ih)/2,scale*iw,scale*ih);
  }
  if(medium==='3D'){
    if(!study)return 'Build a 3D study in Identity';
    cover(study,true);
    if(style==='Stylized')grade(c,visual,'Illustrated');
    if(style==='Cinematic')grade(c,{...visual,contrast:120,saturation:86,light:'Sunset'});
    if(style==='Realistic')grade(c,{...visual,contrast:visual.contrast*.95,saturation:visual.saturation*.92});
    return '';
  }
  if(!plate)return 'Choose a local plate in Direction';
  cover(plate);
  if(style!=='Filmed footage'){
    subject();
    grade(c,visual,medium==='Hybrid'?'Illustrated':null);
    if(style==='Virtual production')grade(c,{...visual,light:'Night'});
  }
  return '';
}
