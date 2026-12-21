const ink='#f5e5c5', accent='#deb679', line='#afd6c4';

export function framePalette(shot) {
  const authored=shot?.reference?.palette??[];
  if(authored.length)return authored;
  const canvas=shot?.preview;
  if(!canvas)return [];
  const ctx=canvas.getContext('2d');
  try{
    return [[.22,.26],[.52,.40],[.7,.67],[.35,.8]].map(([x,y])=>
      '#'+Array.from(ctx.getImageData(Math.floor(x*canvas.width),Math.floor(y*canvas.height),1,1).data)
        .slice(0,3).map(value=>value.toString(16).padStart(2,'0')).join(''));
  }catch{return [];}
}

function drawLine(ctx,points,color=line,width=1.5) {
  ctx.strokeStyle=color;ctx.lineWidth=width;
  ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
}

function label(ctx,text,x,y) {
  ctx.font='10px system-ui';ctx.fillStyle='#17201e';ctx.fillRect(x-4,y-11,ctx.measureText(text).width+8,15);
  ctx.fillStyle=ink;ctx.fillText(text,x,y);
}

function matte(ctx,values,shot,options,flags,w,h) {
  const [, ,alpha]=values??[0,0,128];
  const sample=shot.preview.getContext('2d');
  const read=name=>Array.from(sample.getImageData(options[name].x,options[name].y,1,1).data).slice(0,3);
  const fg=read('foreground'),bg=read('background');
  const x=w*.69,y=h*.12,wide=w*.25,tall=h*.33;
  ctx.fillStyle='#171b1c';ctx.fillRect(x-4,y-4,wide+8,tall+8);
  for(let row=0;row<7;row++)for(let col=0;col<10;col++){
    ctx.fillStyle=(row+col)%2?'#62656b':'#858788';
    ctx.fillRect(x+col*wide/10,y+row*tall/7,wide/10+.5,tall/7+.5);
  }
  ctx.save();
  ctx.beginPath();ctx.ellipse(x+wide/2,y+tall/2,wide*.32,tall*.38,0,0,Math.PI*2);ctx.clip();
  ctx.fillStyle='rgb('+bg.join(',')+')';ctx.fillRect(x,y,wide,tall);
  ctx.globalAlpha=flags.matte===false?1:alpha/255;
  ctx.fillStyle='rgb('+fg.join(',')+')';ctx.fillRect(x,y,wide,tall);
  ctx.restore();label(ctx,'Matte study · '+Math.round((flags.matte===false?255:alpha)/255*100)+'%',x+4,y+tall+15);
}

function overlay(ctx,course,values,shot,flags,w,h) {
  const x=w*.5,y=h*.5;
  if(course==='cad'){
    const fit=values?Math.max(.08,Math.min(1,(values[3]+(flags.margin===false?0:2*values[4]))/Math.max(1,values[2]))):.55;
    ctx.strokeStyle=accent;ctx.strokeRect(w*.18,h*.18,w*.64,h*.64);
    drawLine(ctx,[[w*.18,y],[w*.82,y]],accent);drawLine(ctx,[[x,h*.18],[x,h*.82]],accent);
    const offset=values&&flags.offset!==false?Math.max(-.23,Math.min(.23,values[1]/Math.max(1,values[2])*.36))*w:0;
    ctx.strokeStyle=line;ctx.strokeRect(x+offset-fit*w*.22,y-h*.19,fit*w*.44,h*.38);
    ctx.fillStyle=line;ctx.beginPath();ctx.arc(x+offset,y,3,0,Math.PI*2);ctx.fill();
    label(ctx,values?'Anchor study · '+(values[0]+(flags.offset===false?0:values[1]))+' mm':'Centered camera guide',w*.20,h*.23);
    return;
  }
  const left=w*.12,right=w*.90,base=h*.82,top=h*.29,span=right-left;
  ctx.fillStyle='rgba(15,19,20,.86)';ctx.fillRect(left-8,top-10,span+16,base-top+19);
  drawLine(ctx,[[left,top],[left,base],[right,base]],'#a6a29a');
  if(course==='motion'){
    const input=values??[0,1,0,1,0],beat=input[3],length=Math.max(1,input[1]-input[0]+1);
    const point=left+span*Math.max(0,Math.min(1,(input[2]-input[0])/length));
    const start=flags.hold===false?left:left+span*.12;
    const transition=Math.min(1,input[4]/length);
    const cut=right-span*transition;
    drawLine(ctx,[[left,base-9],[Math.min(start,cut),base-9],[cut,base-9],[right,top+12]]);
    drawLine(ctx,[[cut,base-10],[cut,base]],line);
    drawLine(ctx,[[point,top],[point,base]],accent);
    for(let index=0;index<Math.min(12,length/beat);index++){
      const tick=left+span*(index*beat/length);
      drawLine(ctx,[[tick,base],[tick,base-5]],accent);
    }
    label(ctx,'Motion study · '+beat+' frames per beat',left+8,top+15);
  }else if(course==='pipeline'){
    const [start,length,chunk,,ready]=values??[0,1,1,0,0];
    const count=Math.min(20,Math.max(1,(flags.partial===false?Math.floor:Math.ceil)(length/chunk)));
    for(let i=0;i<count;i++){
      ctx.fillStyle=i<ready?line:accent;
      ctx.fillRect(left+span*i/count,base-30,Math.max(2,span/count-3),16);
    }
    label(ctx,'Chunk coverage study',left+8,top+15);
    label(ctx,'Frame '+(values?start:shot.frame),left+8,base-38);
  }else{
    const [start,end,handles,sourceEnd]=values??[0,1,0,1];
    const handleLeft=start-handles,handleRight=end+handles;
    const trim=flags.clamp!==false;
    const low=trim?0:Math.min(0,handleLeft),high=trim?sourceEnd:Math.max(sourceEnd,handleRight);
    const at=frame=>left+span*(frame-low)/Math.max(1,high-low);
    ctx.fillStyle=accent;
    const rangeLeft=at(Math.max(low,handleLeft)),rangeRight=at(Math.min(high,handleRight));
    ctx.fillRect(rangeLeft,base-30,rangeRight-rangeLeft,16);
    ctx.fillStyle=line;ctx.fillRect(at(start),base-30,at(end)-at(start),16);
    label(ctx,'Editorial handle study',left+8,top+15);
    label(ctx,handles+' requested frames per edge',left+8,base-38);
  }
}

export function paintScreen(canvas,shot,course,comparison,split,values,options,flags) {
  if(!shot?.preview)return;
  const {width:w,height:h}=canvas,ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,w,h);ctx.drawImage(shot.preview,0,0,w,h);
  if(comparison==='before')return;
  ctx.save();
  if(comparison==='split'){
    ctx.beginPath();ctx.rect(w*split/100,0,w,h);ctx.clip();
  }
  if(course==='graphics'){
    if(options.foreground&&options.background)matte(ctx,values,shot,options,flags,w,h);
  }else overlay(ctx,course,values,shot,flags,w,h);
  ctx.restore();
  if(comparison==='split')drawLine(ctx,[[w*split/100,0],[w*split/100,h]],ink,2);
}
