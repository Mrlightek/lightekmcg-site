import {backdropImage,composeGuardianBackdrop,validateGuardianBackdrop,guardianBackdrop} from './guardian-backdrop.mjs';
export async function editGuardianBackdrop(card,{onApply,toData}){
 const overlay=document.createElement('div');overlay.style.cssText='position:fixed;inset:0;z-index:100000;background:#000b;display:flex;align-items:center;justify-content:center;';
 const dialog=document.createElement('div');dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','Compose opening background');dialog.tabIndex=-1;dialog.style.cssText='width:min(1040px,94vw);max-height:92vh;overflow:auto;background:#111a2a;color:#edf4ff;border:1px solid #405a88;border-radius:12px;padding:18px;';overlay.append(dialog);
 dialog.innerHTML='<h2>Compose opening background</h2><label>Import source photograph or cover <input type="file" accept="image/png,image/jpeg,image/webp" data-source></label><div style="display:flex;gap:12px;flex-wrap:wrap;margin:10px 0"><button data-crop-mode="skyCrop">Drag sky crop</button><button data-crop-mode="groundCrop">Drag ground crop</button><button data-crop-mode="mask">Trace color mask</button><button data-clear>Clear mask</button></div><div style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap"><canvas data-image width="440" height="440" style="width:min(44vw,440px);height:auto;touch-action:none;background:#080d17"></canvas><canvas data-preview width="252" height="448" style="height:448px;max-width:38vw;object-fit:contain;background:#080d17"></canvas></div><div style="display:flex;gap:16px;flex-wrap:wrap;margin:12px 0"><label>Cobalt sky grade <input data-grade type="range" min="0" max="1" step=".02" value="0"></label><label>Original platform <input data-floor type="range" min="0" max="1" step=".02" value="1"></label></div><p data-status>Import art, drag the two crop areas, then click points around the sky. The mask closes automatically; the original source stays editable.</p><button data-apply disabled>Apply to opening</button> <button data-cancel>Cancel</button>';
 
 const $=q=>dialog.querySelector(q),sourceCanvas=$('[data-image]'),sg=sourceCanvas.getContext('2d'),preview=$('[data-preview]'),pg=preview.getContext('2d');
 const chamber=await backdropImage(card.hall);
 let draft=card.backdrop?JSON.parse(JSON.stringify(card.backdrop)):null,image=draft?await backdropImage(draft.source):null,mode='skyCrop',begin=null,drag=null,disposed=false,request=0;
 const note=s=>{$('[data-status]').textContent=s;};
 const focusBefore=document.activeElement;const close=()=>{disposed=true;overlay.remove();focusBefore?.focus();};dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}});
 $('[data-cancel]').onclick=close;
 function draw(){
  if(!image||!draft)return;
  sg.clearRect(0,0,440,440);sg.drawImage(image,0,0,440,440);
  // Normalized screen coordinates are independent of source aspect.
  for(const [k,color] of [['skyCrop','#62bdfa'],['groundCrop','#e5ad6a']]){
   const q=k===mode&&drag?drag:draft[k];sg.strokeStyle=color;sg.lineWidth=k===mode?3:1.5;sg.strokeRect(...q.map(x=>x*440));
  }
  if(draft.mask.length){sg.beginPath();draft.mask.forEach(([x,y],i)=>i?sg.lineTo(x*440,y*440):sg.moveTo(x*440,y*440));if(draft.mask.length>=3)sg.closePath();sg.strokeStyle='#74e6ff';sg.lineWidth=2;sg.stroke();for(const [x,y] of draft.mask){sg.fillStyle='#fff';sg.fillRect(x*440-2,y*440-2,4,4)}}
  if(draft.mask.length===1||draft.mask.length===2){$('[data-apply]').disabled=true;return;}
  try{const plate=composeGuardianBackdrop(draft,image,chamber,252,448);pg.clearRect(0,0,252,448);pg.drawImage(plate,0,0);$('[data-apply]').disabled=false;}catch(e){note(e.message);$('[data-apply]').disabled=true;}
 }
 function coords(e){const r=sourceCanvas.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]}
 const bounds=(a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1])];
 sourceCanvas.onpointerdown=e=>{if(!draft)return;const p=coords(e);if(mode==='mask'){if(draft.mask.length<128)draft.mask=[...draft.mask,p];draw();return;}sourceCanvas.setPointerCapture(e.pointerId);begin=p;drag=null;};
 sourceCanvas.onpointermove=e=>{if(!begin)return;drag=bounds(begin,coords(e));draw();};
 sourceCanvas.onpointerup=e=>{if(!begin)return;const q=bounds(begin,coords(e));begin=null;drag=null;if(q[2]>=.025&&q[3]>=.025)draft[mode]=q;draw();};
 sourceCanvas.onpointercancel=()=>{begin=null;drag=null;draw();};
 for(const b of dialog.querySelectorAll('[data-crop-mode]'))b.onclick=()=>{mode=b.dataset.cropMode;note(mode==='mask'?'Click around the area to recolor. Clear and retrace if needed.':mode==='skyCrop'?'Drag a rectangle around the main background.':'Drag a rectangle around the unlettered foreground.');draw();};
 $('[data-clear]').onclick=()=>{if(draft){draft.mask=[];draw();}};
 $('[data-grade]').oninput=e=>{if(draft){draft.grade=Number(e.target.value);draw();}};
 $('[data-floor]').oninput=e=>{if(draft){draft.floor=Number(e.target.value);draw();}};
 $('[data-source]').onchange=async e=>{const file=e.target.files?.[0],id=++request;if(!file)return;try{if(file.size>2_900_000||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Choose a PNG, JPEG or WebP under 2.9 MB.');const raw=await toData(file),i=await backdropImage(raw);if(disposed||id!==request)return;draft=guardianBackdrop(raw);image=i;$('[data-grade]').value=0;$('[data-floor]').value=1;draw();}catch(error){if(!disposed)note(error.message)}};
 $('[data-apply]').onclick=async()=>{try{validateGuardianBackdrop(draft);$('[data-apply]').disabled=true;await onApply(draft);if(!disposed)close();}catch(error){if(!disposed){note(error.message);$('[data-apply]').disabled=false}}};
 if(draft){$('[data-grade]').value=draft.grade;$('[data-floor]').value=draft.floor;draw()}
 document.body.append(overlay);dialog.focus();
}
