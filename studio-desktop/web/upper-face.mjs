import {activeTake,clamp} from './project.mjs';
import {resample} from './lower-face.mjs';
import {rotateEyePixel} from './eyeball.mjs';

// Eye center, half-width, upper/lower lid radii, crease slope, and brow height,
// measured on each source portrait.
const eyesByPortrait={
  'assets/nia.webp': [
    {x:157,y:144,w:21,upper:10,lower:8,slope:3.5,brow:105,
      irisX:158,irisY:144,irisRadius:9.9,sphereRadius:25,sclera:[145,171],printTop:7,printBottom:7},
    {x:231,y:141,w:22,upper:10,lower:8.5,slope:-3.7,brow:109,
      irisX:229,irisY:141,irisRadius:10,sphereRadius:25,sclera:[216,241],printTop:7,printBottom:7}
  ],
  'assets/carter.webp': [
    {x:155,y:121,w:21,upper:7.8,lower:6.7,slope:1.4,brow:92,
      irisX:156.5,irisY:120.8,irisRadius:8.3,sphereRadius:23,sclera:[144,168],printTop:5.8,printBottom:5.7},
    {x:221,y:121,w:21,upper:7.8,lower:6.8,slope:-1.4,brow:93,
      irisX:221,irisY:121,irisRadius:8.4,sphereRadius:23,sclera:[210,233],printTop:5.8,printBottom:5.7}
  ]
};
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
    if(!take)continue;
    const finish=line.start+take.duration;
    if(line.actor===actor.id)blink=Math.max(blink,blinkAt(time,finish+.13));
    if(line.start<=time&&finish>time&&line.start>=start) {
      start=line.start;end=finish;
      speaker=project.actors.find(candidate=>candidate.id===line.actor);
    }
  }
  const listening=Boolean(speaker&&speaker!==actor);
  const beat=speaker?smooth((time-start)/.18)*(1-smooth((time-start-.23)/.63)):0;
  const attention=speaker?smooth((time-start)/.21)*(1-.36*smooth((time-end+.26)/.26)):0;
  const gaze=directionTo(listening?speaker:other)*(.24+attention*(listening?.65:.29));
  return {blink,gaze:gaze*(1-blink*.76),gazeDown:reaction.lookDown*(1-blink),
    brow:beat*(listening?.60:.34)+reaction.brow,inner:reaction.inner,
    asymmetry:directionTo(other)*beat*.22};
}

function inverseLid(y,center,eye,arc,blink) {
  const top=center-eye.upper*arc, bottom=center+eye.lower*arc;
  const closure=smooth(clamp(blink*1.08,0,1));
  const outputTop=top+(bottom-top)*.815*closure;
  const outputBottom=bottom-(bottom-top)*.17*closure;
  const topAnchor=top-13, bottomAnchor=bottom+9;
  if(y<=topAnchor||y>=bottomAnchor)return y;
  if(y<outputTop)return topAnchor+(y-topAnchor)*(top-topAnchor)/(outputTop-topAnchor);
  if(y>outputBottom)return bottomAnchor+(y-bottomAnchor)*(bottom-bottomAnchor)/(outputBottom-bottomAnchor);
  return top+(y-outputTop)*(bottom-top)/Math.max(.01,outputBottom-outputTop);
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
  for(let y=0;y<height;y++){
    const sy=(top+y+.5)/scale;
    for(let x=0;x<width;x++){
      const sx=(left+x+.5)/scale;
      const u=(sx-eye.x)/eye.w;
      const arc=Math.sqrt(Math.max(0,1-u*u));
      const center=eye.y+eye.slope*u;
      const lidU=(sx-eye.x)/(eye.w+2.5*pose.blink);
      const lidArc=Math.sqrt(Math.max(0,1-lidU*lidU));
      let fromY=lidArc?inverseLid(sy,center,eye,lidArc,pose.blink):sy;
      const browField=(1-smooth(Math.abs(u)/1.30))*(1-smooth(Math.abs(sy-eye.brow)/13));
      const innerLift=(pose.inner??0)*smooth((1+side*u)*.52);
      fromY+=3.4*(pose.brow-side*pose.asymmetry+innerLift)*browField;
      const index=(y*width+x)*4;
      const dy=fromY-sy;
      if(Math.abs(dy)>=.035)resample(source.data,output.data,width,height,x,y+dy*scale,index);
      if(!arc)continue;
      const eyeOffset=fromY-center;
      const edge=eyeOffset<0?eye.upper:eye.lower;
      const aperture=smooth((arc*edge-Math.abs(eyeOffset))/1.6)*(1-smooth((pose.blink-.58)/.35));
      if(aperture>.001) {
        const lid=output.data.subarray(index,index+4).slice();
        rotateEyePixel(source.data,output.data,width,height,index,
          {x:sx,y:fromY,originX:left,originY:top,scale,aperture,lid},eye,pose);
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
  const landmarkScale=w/(actor.art==='assets/nia.webp'?374:390);
  for(const [i,eye] of eyes.entries())animateEye(context,performancePortrait,landmarkScale,eye,pose,i===0?1:-1);
  return performancePortrait;
}
