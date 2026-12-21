import {copyGrid,gridAnchor,gridPitches,noteLabel,putNote} from './vocal-grid.mjs';

const labelWidth=57,header=26,rateHeight=30,height=405;

export function mountVocalGrid(canvas,initial,{bpm,start,cursor,tool,brush,commit,seek,announce}){
  let grid=initial, pitches=gridPitches(grid.scale), position=cursor, drag=null;
  let selected=0,row=pitches.indexOf(0),width=canvas.clientWidth, cell=0,rowHeight=0;
  const context=canvas.getContext('2d');
  const anchor=gridAnchor(bpm,start);
  const x=step=>labelWidth+step*cell;
  const y=index=>header+index*rowHeight;

  function draw(){
    width=Math.max(labelWidth+grid.size*26,canvas.clientWidth);
    const ratio=Math.min(2,window.devicePixelRatio||1);
    const w=Math.round(width*ratio),h=Math.round(height*ratio);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    context.setTransform(w/width,0,0,h/height,0,0);
    cell=(width-labelWidth)/grid.size;
    rowHeight=(height-header-rateHeight)/pitches.length;
    context.fillStyle='#161b22';context.fillRect(0,0,width,height);
    context.font='11px system-ui,sans-serif';context.textBaseline='middle';
    for(const [i,pitch] of pitches.entries()){
      context.fillStyle=pitch===0?'#2b3542':i%2?'#1b232d':'#202a36';
      context.fillRect(0,y(i),width,rowHeight);
      context.fillStyle=pitch===0?'#e8f0ff':'#a9bbce';
      context.fillText(noteLabel(grid.root,pitch)+' '+(pitch>0?'+':'')+pitch,6,y(i)+rowHeight/2);
      context.strokeStyle='#344151';context.beginPath();context.moveTo(0,y(i));context.lineTo(width,y(i));context.stroke();
    }
    context.fillStyle='#a9bbce';context.fillText('Rate',8,height-rateHeight/2);
    for(let step=0;step<grid.size;step++){
      const beat=anchor.first+step;
      const major=beat%4===0;
      const left=x(step);
      context.strokeStyle=beat%16===0?'#758899':major?'#536577':'#394657';
      context.beginPath();context.moveTo(left,0);context.lineTo(left,height);context.stroke();
      context.fillStyle=major?'#e2e9f2':'#9bacc0';
      const label=major||step===0?(Math.floor(beat/16)+1)+'.'+(Math.floor(beat/4)%4+1)+(step===0&&beat%4?'.'+(beat%4+1):''):'·';
      context.fillText(label,left+4,header/2);
      const rate=grid.rates[step];
      context.fillStyle=rate===100?'#344151':rate<100?'#65518c':'#247d83';
      context.fillRect(left+1,height-rateHeight+3,cell-2,rateHeight-6);
      if(rate!==100){
        context.fillStyle='#eef1f5';
        context.fillText(String(rate),left+3,height-rateHeight/2);
      }
    }
    if(grid.length<grid.size){
      context.fillStyle='#0b1017a6';
      context.fillRect(x(grid.length),header,width-x(grid.length),height-header);
    }
    for(const note of grid.notes){
      const index=pitches.indexOf(note.pitch);
      const left=x(note.at)+2,top=y(index)+2,length=note.length*cell-4;
      context.fillStyle='#4bd6ac';
      context.fillRect(left,top,length,rowHeight-4);
      context.fillStyle='#142a29';
      if(length>34)context.fillText(noteLabel(grid.root,note.pitch),left+4,top+(rowHeight-4)/2,length-6);
    }
    const live=(position-anchor.start)/anchor.unit;
    if(live>=-1e-6&&live<grid.size){
      context.strokeStyle='#ffd478';context.lineWidth=2;context.beginPath();
      context.moveTo(x(Math.max(0,live)),0);context.lineTo(x(Math.max(0,live)),height);context.stroke();context.lineWidth=1;
    }
    if(document.activeElement===canvas){
      context.strokeStyle='#fff';context.strokeRect(x(selected)+2,y(row)+2,cell-4,rowHeight-4);
    }
  }

  const limit=(value,max)=>Math.max(0,Math.min(max,value));
  function hit(event){
    const bounds=canvas.getBoundingClientRect();
    const localX=(event.clientX-bounds.left)*width/bounds.width;
    const localY=(event.clientY-bounds.top)*height/bounds.height;
    return {step:limit(Math.floor((localX-labelWidth)/cell),grid.size-1),
      note:limit(Math.floor((localY-header)/rowHeight),pitches.length-1),
      ruler:localY<header,rate:localY>=height-rateHeight};
  }

  function paint(target){
    const mode=drag.mode;
    if(mode==='sustain'){
      grid=copyGrid(drag.before);
      putNote(grid,drag.start,Math.max(1,target.step-drag.start+1),drag.pitch);
    }else{
      const previous=drag.last??target;
      const delta=target.step-previous.step;
      for(let i=0;i<=Math.abs(delta);i++){
        const step=previous.step+i*Math.sign(delta);
        const note=delta?Math.round(previous.note+(target.note-previous.note)*i/Math.abs(delta)):target.note;
        if(mode==='rate'||mode==='erase-rate'){
          grid.rates[step]=mode==='erase-rate'?100:brush();
          if(mode==='rate')grid.length=Math.max(grid.length,step+1);
        }
        else putNote(grid,step,1,mode==='erase'?null:pitches[note]);
      }
    }
    drag.last=target;selected=target.step;row=target.note;
    draw();
  }

  function begin(target){
    const brushTool=tool();
    const mode=target.rate?(brushTool==='erase'?'erase-rate':'rate'):brushTool;
    const note=grid.notes.find(note=>target.step>=note.at&&target.step<note.at+note.length);
    drag={mode,before:grid,start:note?.at??target.step,pitch:note?.pitch??pitches[target.note]};
    grid=copyGrid(grid);paint(target);
  }

  function finish(commitEdit){
    if(!drag)return;
    const updated=grid;
    grid=commitEdit?updated:drag.before;drag=null;
    if(commitEdit){
      commit(updated);
      announce('Step '+(selected+1)+', '+noteLabel(grid.root,pitches[row])+', '+grid.rates[selected]+' percent rate');
    }
    draw();
  }

  canvas.addEventListener('pointerdown',event=>{
    if(event.button!==0||drag)return;
    const target=hit(event);
    if(target.ruler){seek(anchor.start+target.step*anchor.unit);return;}
    canvas.focus();canvas.setPointerCapture(event.pointerId);begin(target);
  });
  canvas.addEventListener('pointermove',event=>{
    if(drag&&canvas.hasPointerCapture(event.pointerId))paint(hit(event));
  });
  canvas.addEventListener('pointerup',event=>{if(canvas.hasPointerCapture(event.pointerId))finish(true);});
  canvas.addEventListener('pointercancel',()=>finish(false));
  canvas.addEventListener('lostpointercapture',()=>finish(false));
  canvas.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','Delete','Backspace'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    if(event.key==='ArrowLeft')selected=limit(selected-1,grid.size-1);
    else if(event.key==='ArrowRight')selected=limit(selected+1,grid.size-1);
    else if(event.key==='ArrowUp')row=limit(row-1,pitches.length-1);
    else if(event.key==='ArrowDown')row=limit(row+1,pitches.length-1);
    else if(event.key==='Enter'){begin({step:selected,note:row});finish(true);}
    else{const next=copyGrid(grid);putNote(next,selected,1,null);grid=next;commit(next);}
    announce('Step '+(selected+1)+', '+noteLabel(grid.root,pitches[row]));
    draw();
  });
  canvas.addEventListener('focus',draw);
  canvas.addEventListener('blur',draw);
  const resize=new ResizeObserver(draw);resize.observe(canvas);
  draw();
  return {
    seek(t){position=t;draw();},
    unmount(){resize.disconnect();}
  };
}
