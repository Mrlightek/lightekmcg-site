import {captionTrack} from './timeline-edit.mjs';
import {activeCaptionWord,captionAt,captionStyle} from './captions.mjs';
import {activeBible} from './series-bible.mjs';

const fonts={sans:'-apple-system, Arial, sans-serif',condensed:'"Avenir Next Condensed", "Arial Narrow", sans-serif',
  serif:'Georgia, serif'};

export function seriesAspect(project){
  if(project.motionGraphics?.aspect){const [w,h]=project.motionGraphics.aspect.split(':').map(Number);return w/h}
  if(project.deliveryFrame==='portrait')return 9/16;
  if(project.deliveryFrame==='landscape')return 16/9;
  const [w,h]=(activeBible(project)?.style.aspect??'16:9').split(':').map(Number);
  return w/h;
}

export function captionFrame(width,height,aspect){
  const w=Math.min(width,height*aspect),h=Math.min(height,width/aspect);
  return {x:(width-w)/2,y:(height-h)/2,w,h};
}

function roundedBox(c,x,y,w,h,r){
  c.beginPath();c.moveTo(x+r,y);
  c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);
  c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();c.fill();
}

function rowsFor(c,text,maximum){
  let index=0;
  return text.split('\n').flatMap(line=>{
    const rows=[[]];
    let width=0;
    for(const word of line.match(/\S+/gu)??[]){
      const size=c.measureText(word).width;
      const space=c.measureText(' ').width;
      if(width&&width+space+size>maximum){rows.push([]);width=0;}
      width+=(width?space:0)+size;
      rows[rows.length-1].push({word,size,index:index++});
    }
    return rows.filter(row=>row.length);
  });
}

// Coordinates are in the delivered frame, or its guide rectangle inside the Stage monitor.
export function paintCaptions(c,project,time,{x,y,w,h},guides=false){
  const frame=time*24+1e-7,profile=activeBible(project);
  const cues=project.captions?.length?captionAt(captionTrack(project),frame).slice(-4):[];
  const style=captionStyle(project,profile);
  const side=w*(w<h?.12:.08),safeTop=y+h*.14,safeBottom=y+h*.83,available=w-2*side;
  if(guides){
    c.save();
    c.strokeStyle='#9de2dca8';c.lineWidth=1.2;c.setLineDash([6,4]);
    c.strokeRect(x+side,safeTop,available,safeBottom-safeTop);
    c.restore();
  }
  if(!cues.length)return;
  c.save();
  c.beginPath();c.rect(x+side,safeTop,available,safeBottom-safeTop);c.clip();
  let size=Math.max(10,Math.min(w,h*1.6)*style.size/100),rows=[];
  for(let attempt=0;attempt<8;attempt++){
    c.font='800 '+size+'px '+fonts[style.font];
    rows=cues.flatMap(cue=>{
      const active=style.highlight==='none'?-1:activeCaptionWord(cue,frame);
      return rowsFor(c,cue.text,available-size*.9).map(words=>({words,active}));
    });
    if(rows.length*size*1.21<=safeBottom-safeTop||size<=9)break;
    size*=.82;
  }
  const gap=c.measureText(' ').width,pitch=size*1.21;
  const stack=Math.min(rows.length*pitch,safeBottom-safeTop);
  const bottom=Math.max(safeTop+stack,Math.min(safeBottom,y+h*style.position/100));
  c.textBaseline='middle';
  c.lineJoin='round';
  c.lineWidth=Math.max(1,size*.092);
  c.strokeStyle=style.outline;
  rows.slice(0,Math.max(1,Math.floor((safeBottom-safeTop)/pitch))).forEach(({words,active},row)=>{
    const width=words.reduce((sum,word)=>sum+word.size,0)+Math.max(0,words.length-1)*gap;
    const fit=Math.min(1,(available-size*.65)/Math.max(1,width));
    c.save();
    c.translate(x+w/2,bottom-stack+(row+.5)*pitch);
    c.scale(fit,1);
    const isLine=style.highlight==='line'&&words.some(word=>word.index===active);
    if(style.pill){
      c.fillStyle=style.background+'e8';
      roundedBox(c,-width/2-size*.3,-size*.57,width+size*.6,size*1.14,size*.23);
    }
    let left=-width/2;
    for(const word of words){
      if(style.shadow){
        c.shadowColor='#000b';c.shadowBlur=size*.16;c.shadowOffsetY=size*.055;
      }
      c.strokeText(word.word,left,0);
      c.shadowColor='transparent';c.shadowBlur=0;c.shadowOffsetY=0;
      c.fillStyle=isLine||(style.highlight==='word'&&word.index===active)?style.accent:style.fill;
      c.fillText(word.word,left,0);
      left+=word.size+gap;
    }
    c.restore();
  });
  c.restore();
}
