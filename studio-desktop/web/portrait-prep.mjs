import {clamp} from './project.mjs';
import {cutOutPerson,fitPortrait} from './characters.mjs';

export async function loadPortrait(art) {
  const image=new Image();
  image.src=art;
  await image.decode();
  return image;
}

function raster(image) {
  const canvas=document.createElement('canvas');
  canvas.width=image.naturalWidth;
  canvas.height=image.naturalHeight;
  return canvas;
}

export function hasCutout(image) {
  const canvas=document.createElement('canvas');
  canvas.width=64;canvas.height=64;
  const context=canvas.getContext('2d');
  context.drawImage(image,0,0,64,64);
  const pixels=context.getImageData(0,0,64,64).data;
  let clear=0, solid=0;
  for(let i=3;i<pixels.length;i+=4){
    if(pixels[i]<32)clear++;
    if(pixels[i]>224)solid++;
  }
  return clear>=80&&solid>=80;
}

function trace(context,points,w,h) {
  context.beginPath();
  for(const [i,[x,y]] of points.entries()) {
    if(i)context.lineTo(x*w,y*h);
    else context.moveTo(x*w,y*h);
  }
  context.closePath();
}

function buildCutout(image,points) {
  const canvas=raster(image);
  const ctx=canvas.getContext('2d');
  if(points.length>=3){
    trace(ctx,points,canvas.width,canvas.height);
    ctx.clip();
  }
  ctx.drawImage(image,0,0);
  return canvas;
}

function crop(canvas,mouth,mouthWidth) {
  const {width,height}=canvas;
  const rgba=canvas.getContext('2d').getImageData(0,0,width,height).data;
  let l=width,r=-1,t=height,b=-1;
  for(let y=0;y<height;y++){
    for(let x=0;x<width;x++){
      if(rgba[(y*width+x)*4+3]<6)continue;
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
    }
  }
  if(r-l<12||b-t<12)throw new Error('Include more of the person inside the outline.');
  l=Math.max(0,l-3);t=Math.max(0,t-3);
  r=Math.min(width-1,r+3);b=Math.min(height-1,b+3);
  const mx=Math.min(width-1,Math.floor(mouth[0]*width)), my=Math.min(height-1,Math.floor(mouth[1]*height));
  if(rgba[(my*width+mx)*4+3]<32||mouth[0]*width<l||mouth[0]*width>r||mouth[1]*height<t||mouth[1]*height>b){
    throw new Error('Place the mouth guide inside the cutout.');
  }
  const output=document.createElement('canvas');
  output.width=r-l+1;output.height=b-t+1;
  output.getContext('2d').drawImage(canvas,-l,-t);
  return {
    art:output.toDataURL('image/png'),
    mouth:[(mouth[0]*width-l)/output.width,(mouth[1]*height-t)/output.height],
    mouthWidth:clamp(mouthWidth*width/output.width,.03,.35)
  };
}

export function createPortraitPrep(element) {
  const canvas=element.querySelector('canvas'), context=canvas.getContext('2d');
  const find=id=>element.querySelector('#portrait-'+id);
  let session=null;

  function draw() {
    const {image,points,mouth,mode,working}=session;
    const {width:w,height:h}=canvas;
    context.clearRect(0,0,w,h);
    context.drawImage(image,0,0,w,h);
    if(points.length){
      context.save();
      if(points.length>=3){
        context.fillStyle='#000a';
        context.fillRect(0,0,w,h);
        trace(context,points,w,h);context.clip();
        context.drawImage(image,0,0,w,h);
        context.restore();context.save();
      }
      trace(context,points,w,h);
      context.strokeStyle='#f6bb80';context.lineWidth=2;context.stroke();
      context.fillStyle='#f6bb80';
      for(const [x,y] of points){
        context.beginPath();context.arc(x*w,y*h,3,0,Math.PI*2);context.fill();
      }
      context.restore();
    }
    const half=Number(find('width').value)*w/200;
    context.beginPath();context.moveTo(mouth[0]*w-half,mouth[1]*h);context.lineTo(mouth[0]*w+half,mouth[1]*h);
    context.lineWidth=2;context.strokeStyle='#68e9eb';context.stroke();
    context.beginPath();context.arc(mouth[0]*w,mouth[1]*h,3,0,Math.PI*2);context.fillStyle='#68e9eb';context.fill();
    find('outline').setAttribute('aria-pressed',String(mode==='outline'));
    find('mouth').setAttribute('aria-pressed',String(mode==='mouth'));
    find('undo').disabled=working||!points.length;
    find('use').disabled=working||(!session.ready&&points.length<3);
    find('auto').disabled=working;
    find('fit').disabled=working;
  }

  function finish(value) {
    const current=session;
    session=null;element.hidden=true;
    if(current.previous?.isConnected)current.previous.focus();
    current.resolve(value);
  }

  async function open(art,{mouth=[.5,.37],mouthWidth=.17}={}) {
    if(session)throw new Error('Finish the open portrait first.');
    const image=await loadPortrait(art);
    if(session)throw new Error('Finish the open portrait first.');
    const previous=document.activeElement;
    element.hidden=false;
    find('auto').hidden=!window.lightekPortraitCutoutAvailable;
    find('fit').hidden=!window.webkit?.messageHandlers?.portraitFit;
    canvas.width=Math.max(1,Math.round(image.naturalWidth*Math.min(1,580/image.naturalHeight,760/image.naturalWidth)));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*Math.min(1,580/image.naturalHeight,760/image.naturalWidth)));
    find('width').value=mouthWidth*100;
    const result=new Promise(resolve=>{
      session={image,art,mouth:[...mouth],points:[],mode:'outline',ready:hasCutout(image),working:false,resolve,previous};
    });
    find('status').textContent=session.ready?'Adjust the mouth guide or refine the cutout.':
      'Click around the person to trace the outline, then place the mouth guide.';
    draw();
    find('outline').focus();
    return result;
  }

  canvas.addEventListener('click',event=>{
    if(!session||session.working)return;
    const box=canvas.getBoundingClientRect();
    const point=[clamp((event.clientX-box.left)/box.width,0,1),clamp((event.clientY-box.top)/box.height,0,1)];
    if(session.mode==='outline'){
      if(session.points.length<300)session.points.push(point);
    }
    else session.mouth=point;
    draw();
  });
  for(const mode of ['outline','mouth'])find(mode).addEventListener('click',()=>{
    session.mode=mode;
    find('status').textContent=mode==='outline'?'Click around the person. Studio joins the last point to the first.':'Click the center of the lips. Use Mouth width to set both corners.';
    draw();
  });
  find('width').addEventListener('input',()=>draw());
  find('undo').addEventListener('click',()=>{session.points.pop();draw();});
  find('cancel').addEventListener('click',()=>finish(null));
  find('use').addEventListener('click',()=>{
    if(find('use').disabled)return;
    try{
      finish(crop(buildCutout(session.image,session.points),session.mouth,Number(find('width').value)/100));
    }catch(error){find('status').textContent=error.message;}
  });
  for(const name of ['auto','fit'])find(name).addEventListener('click',async()=>{
    const current=session;
    current.working=true;draw();
    find('status').textContent=name==='auto'?'Removing the background…':'Locating the lips…';
    try{
      if(name==='auto'){
        const art=await cutOutPerson(current.art), image=await loadPortrait(art);
        if(session!==current)return;
        if(!hasCutout(image))throw new Error('Vision could not isolate the person. Trace the outline instead.');
        Object.assign(current,{art,image,ready:true,points:[]});
        find('status').textContent='Background removed. Place the mouth guide or fit it with Vision.';
      } else {
        const fitted=await fitPortrait(current.art);
        if(session!==current)return;
        current.mouth=fitted.mouth;find('width').value=fitted.mouthWidth*100;
        find('status').textContent='Mouth fitted. Verify the guide against the lips.';
      }
    }catch(error){
      if(session===current)find('status').textContent=error.message;
    }finally{
      if(session===current){current.working=false;draw();}
    }
  });
  element.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();finish(null);}
    if(event.key!=='Tab')return;
    const controls=Array.from(element.querySelectorAll('button,input')).filter(item=>!item.hidden&&!item.disabled);
    const first=controls[0],last=controls[controls.length-1];
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
    if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  });
  return {open,active:()=>session!==null};
}
