import {cueDuration,directedLook} from './performance.mjs';
import {activeTake,clamp} from './project.mjs';
import {resample} from './lower-face.mjs';
import {compositeEyeLayers,lidContour,lidCoverage,shadeEyeballPixel} from './eyeball.mjs';

// Eye centers, traced lid contours and brow heights in source portrait pixels.
const eyesByPortrait={
  'assets/nia.webp': [
    {x:157,y:144,w:21,lower:8,brow:105,
      irisX:158,irisY:144,irisRadius:9.9,sphereRadius:25,glint:3.2,white:[207,184,165],brown:[52,36,26],
      lids:[[137,144,144],[142,141,149],[149,138.6,151.8],[156,137,153],[163,138.5,153],
        [169,141,152.5],[174,145.5,151.5],[177,150,150]]},
    {x:231,y:141,w:22,lower:8.5,brow:109,
      irisX:229,irisY:141,irisRadius:10,sphereRadius:25,glint:2.2,white:[213,192,171],brown:[53,36,26],
      lids:[[213,148.2,148.2],[218,143,149.4],[224,138.6,150.3],[230,136.7,150.1],
        [237,135.8,148.9],[243,137,147],[248,138.5,144.5],[251,141,141]]}
  ],
  'assets/carter.webp': [
    {x:155,y:121,w:21,lower:6.7,brow:92,
      irisX:156.5,irisY:120.8,irisRadius:8.3,sphereRadius:23,glint:3.4,white:[207,187,174],brown:[47,34,27],
      lids:[[137,123.7,123.7],[143,120,126.7],[149,117.5,127.7],[156,116.2,128],
        [163,117.5,127.8],[169,120.3,127],[173,124.1,126.6],[175,125.6,125.6]]},
    {x:221,y:121,w:21,lower:6.8,brow:93,
      irisX:221,irisY:121,irisRadius:8.4,sphereRadius:23,glint:1.9,white:[206,190,175],brown:[48,35,27],
      lids:[[204,125.8,125.8],[210,121,127.1],[216,117.8,128],[222,116.4,128.1],
        [229,117.8,127.2],[235,120.1,125.5],[239,122.8,122.8]]}
  ]
};
for(const art of ['mira','jonah']){
  const y=art==='mira'?147:149;
  eyesByPortrait['assets/production/'+art+'.svg']=[150,252].map(x=>({
    x,y,w:25,lower:10,brow:y-19,irisX:x,irisY:y,irisRadius:8,sphereRadius:24,glint:2.4,
    white:[235,200,166],brown:[56,36,42],
    lids:[[-24,3,3],[-18,-2,5],[-9,-6,8],[0,-7,8],[9,-6,7],[18,-2,5],[24,2,2]].map(
      ([dx,top,bottom])=>[x+dx,y+top,y+bottom])
  }));
}
const smooth=value=>{
  const x=clamp(value,0,1);
  return x*x*(3-2*x);
};

function blinkAt(time,start) {
  const t=time-start;
  if(t<0||t>=.178)return 0;
  return t<.068?smooth(t/.068):1-smooth((t-.068)/.11);
}

export function upperFacePose(project,actor,time,reaction={brow:0,inner:0,lookDown:0}) {
  const directionTo=other=>Math.sign((other?.x??actor.x)-actor.x);
  const other=project.actors.find(candidate=>candidate!==actor);
  let speaker, start=-Infinity, end=-Infinity;
  let blink=0;
  // Offset each character's ordinary blinks, then add a blink near a handoff.
  const interval=3.81+actor.x*.48;
  const phase=.83+actor.x*2.7;
  blink=blinkAt(time,phase+Math.floor((time-phase)/interval)*interval);
  for(const line of project.lines) {
    const take=activeTake(line);
    if(!take&&!line.direction)continue;
    const finish=line.start+cueDuration(line);
    if(line.actor===actor.id)blink=Math.max(blink,blinkAt(time,finish+.13));
    if(line.start<=time&&finish>time&&line.start>=start) {
      start=line.start;end=finish;
      speaker=project.actors.find(candidate=>candidate.id===line.actor);
    }
  }
  const listening=Boolean(speaker&&speaker!==actor);
  const beat=speaker?smooth((time-start)/.18)*(1-smooth((time-start-.23)/.63)):0;
  const attention=speaker?smooth((time-start)/.21)*(1-.36*smooth((time-end+.26)/.26)):0;
  const directed=directedLook(project,actor,time);
  const gaze=directionTo(directed.speaker??(listening?speaker:other))*(.24+attention*(listening?.65:.29))*(1-directed.strength*.66);
  return {blink,gaze:gaze*(1-blink*.76),gazeDown:reaction.lookDown*(1-blink),
    brow:beat*(listening?.60:.34)+reaction.brow,inner:reaction.inner,
    asymmetry:directionTo(other)*beat*.22};
}

function inverseLid(y,contour,blink) {
  const {upper,lower}=contour;
  const closure=smooth(clamp(blink*1.08,0,1));
  const gap=lower-upper;
  // The upper lid does most of the travel and meets the lower lid on closure.
  const outputTop=upper+gap*.84*closure;
  const outputBottom=lower-gap*.16*closure;
  const topAnchor=upper-13, bottomAnchor=lower+9;
  if(y<=topAnchor||y>=bottomAnchor)return y;
  if(y<=outputTop)return topAnchor+(y-topAnchor)*(upper-topAnchor)/(outputTop-topAnchor);
  if(y>=outputBottom)return bottomAnchor+(y-bottomAnchor)*(lower-bottomAnchor)/(outputBottom-bottomAnchor);
  return upper+(y-outputTop)*gap/Math.max(.001,outputBottom-outputTop);
}

function animateEye(context,canvas,scale,eye,pose,side) {
  const left=Math.max(0,Math.floor((eye.x-eye.w-8)*scale));
  const right=Math.min(canvas.width,Math.ceil((eye.x+eye.w+8)*scale));
  const top=Math.max(0,Math.floor((eye.brow-16)*scale));
  const bottom=Math.min(canvas.height,Math.ceil((eye.y+eye.lower+11)*scale));
  const width=right-left,height=bottom-top;
  if(width<2||height<2)return;
  const source=context.getImageData(left,top,width,height);
  const output=context.createImageData(width,height);
  output.data.set(source.data);
  const eyeball=new Float32Array(3);
  const contours=Array.from({length:width},(_,x)=>lidContour(eye.lids,(left+x+.5)/scale));
  for(let y=0;y<height;y++){
    const sy=(top+y+.5)/scale;
    for(let x=0;x<width;x++){
      const sx=(left+x+.5)/scale;
      const u=(sx-eye.x)/eye.w;
      const contour=contours[x];
      let fromY=contour?inverseLid(sy,contour,pose.blink):sy;
      const browField=(1-smooth(Math.abs(u)/1.30))*(1-smooth(Math.abs(sy-eye.brow)/13));
      const innerLift=(pose.inner??0)*smooth((1+side*u)*.52);
      fromY+=3.4*(pose.brow-side*pose.asymmetry+innerLift)*browField;
      const index=(y*width+x)*4;
      const dy=fromY-sy;
      if(Math.abs(dy)>=.035)resample(source.data,output.data,width,height,x,y+dy*scale,index);
      if(contour&&fromY>contour.upper&&fromY<contour.lower) {
        const lids=lidCoverage(contour,fromY);
        shadeEyeballPixel(eyeball,sx,fromY,smooth((fromY-contour.upper)/4.4),eye,pose);
        compositeEyeLayers(output.data,index,eyeball,lids);
      }
    }
  }
  context.putImageData(output,left,top);
}

let performancePortrait;

export function animateUpperFace(image,actor,pose) {
  const eyes=eyesByPortrait[actor.art];
  if(!eyes)return image;
  if(!performancePortrait)performancePortrait=document.createElement('canvas');
  const scale=image.width<650?2:1;
  const w=image.width*scale,h=image.height*scale;
  if(performancePortrait.width!==w)performancePortrait.width=w;
  if(performancePortrait.height!==h)performancePortrait.height=h;
  const context=performancePortrait.getContext('2d',{willReadFrequently:true});
  context.clearRect(0,0,w,h);
  context.imageSmoothingQuality='high';
  context.drawImage(image,0,0,w,h);
  // Mouth poses are already rendered at 2×; eye landmarks use original pixels.
  const landmarkScale=w/(actor.art==='assets/nia.webp'?374:actor.art==='assets/carter.webp'?390:400);
  for(const [i,eye] of eyes.entries())animateEye(context,performancePortrait,landmarkScale,eye,pose,i===0?1:-1);
  return performancePortrait;
}
