import {activeTake,clamp} from './project.mjs';

// The portrait's painted lip seam, traced from corner to corner in source pixels.
const portraits = {
  'assets/nia.webp': [[162,202],[178,206],[196,207],[212,205],[224,202],[233,198]],
  'assets/carter.webp': [[148,181],[161,183],[175,184],[187,184],[199,184],[212,182.5],[222,180.5],[228,177.5]]
};

// Rhubarb poses: opening, width, upper teeth, rounding, lip bite, tongue tip.
const shape = {
  X: [0,1,0,0,0,0], A: [0,.965,0,0,0,0], B: [.22,1.10,.72,0,0,0],
  C: [.54,1.045,.68,0,0,0], D: [1,1,.57,0,0,0],
  E: [.88,.70,.10,.88,0,0], F: [.45,.63,0,1,0,0],
  G: [.24,1.02,.91,0,1,0], H: [.59,.97,.44,0,0,1]
};
const rest = shape.X;
export function mouthPose(cue) { return shape[cue] || rest; }
const smooth = x => x*x*(3-2*x);
const blend = (a,b,w) => a.map((v,i)=>v+(b[i]-v)*w);

function articulation(take, cue) {
  const pose = mouthPose(cue?.value);
  if(take.alignment !== 'rhubarb') return [pose[0]*.39,1,0,0,0,0];
  return pose;
}

function transitionTime(left,right) {
  if(!left||!right||Math.abs(left.end-right.start)>=.002)return 0;
  const pressed=left.value==='A'||right.value==='A';
  return Math.min(pressed?.037:.069,(left.end-left.start)*.42,(right.end-right.start)*.42);
}

export function speechPose(project, actor, time) {
  // Prefer the most recent audible take when the same actor's clips overlap.
  let active, from=-Infinity;
  for(const line of project.lines) {
    if(line.actor!==actor.id || line.start>time || line.start<from)continue;
    const take=activeTake(line);
    if(take && time-line.start<take.duration){active=take;from=line.start;}
  }
  if(!active)return rest;
  const t=time-from;
  const i=active.cues.findIndex(c=>t>=c.start&&t<c.end);
  if(i<0)return rest;
  const cue=active.cues[i], previous=active.cues[i-1], next=active.cues[i+1];
  const pose=articulation(active,cue);
  const enter=transitionTime(previous,cue), exit=transitionTime(cue,next);
  if(enter && t<cue.start+enter) {
    return blend(articulation(active,previous),pose,smooth(clamp((t-cue.start+enter)/(2*enter),0,1)));
  }
  if(exit && t>cue.end-exit) {
    return blend(pose,articulation(active,next),smooth(clamp((t-cue.end+exit)/(2*exit),0,1)));
  }
  const fade=Math.min(.04,(cue.end-cue.start)*.42);
  if(fade && !previous && t<cue.start+fade)return blend(rest,pose,smooth((t-cue.start)/fade));
  if(fade && !next && t>cue.end-fade)return blend(pose,rest,smooth((t-cue.end+fade)/fade));
  return pose;
}

let patch;
function portraitLandmarks(image, actor) {
  if(portraits[actor.art])return portraits[actor.art];
  const [x,y]=actor.mouth.map((v,i)=>v*[image.width,image.height][i]);
  const half=image.width*.085;
  return [[x-half,y-1],[x,y],[x+half,y-1]];
}

function creaseAt(landmarks,x) {
  if(x<=landmarks[0][0])return landmarks[0][1];
  const index=landmarks.findIndex(point=>x<=point[0]);
  if(index<0)return landmarks[landmarks.length-1][1];
  const [ax,ay]=landmarks[index-1], [bx,by]=landmarks[index];
  return ay+(by-ay)*(x-ax)/(bx-ax);
}

// Trace a continuous silhouette instead of painting mouth interiors as
// individual columns. Pixel coverage is shared along the entire contour.
function fillContour(context, samples, top, bottom, paint) {
  if(samples.length<2)return;
  const points=samples.map(p=>[p.x,top(p)])
    .concat(samples.slice().reverse().map(p=>[p.x,bottom(p)]));
  context.beginPath();
  context.moveTo(...points[0]);
  for(let i=1;i<points.length;i++) {
    const [x,y]=points[i], [nextX,nextY]=points[(i+1)%points.length];
    context.quadraticCurveTo(x,y,(x+nextX)*.5,(y+nextY)*.5);
  }
  context.closePath();
  context.fillStyle=paint;
  context.fill();
}

// Move the actual smile corners to the ends of the rounded pose and
// let the cheek return to its original position outside the mouth.
function roundedSourceX(x, center, spread, radius, outer) {
  const offset=x-center, distance=Math.abs(offset);
  if(distance>=outer)return x;
  const sourceDistance=distance<=radius
    ?distance*spread/radius
    :distance+(spread-radius)*smooth(1-(distance-radius)/(outer-radius));
  return center+Math.sign(offset)*sourceDistance;
}

// Blend the horizontal lip deformation into the surrounding portrait.
function drawRoundedTexture(c,image,p,step,top,bottom) {
  const x=p.x-step*.5;
  const span=p.srcX-x;
  function section(from,to,outputFrom,outputTo,upper) {
    const bands=8;
    for(let i=0;i<bands;i++) {
      const fraction=i/bands;
      const center=(i+.5)/bands;
      const influence=smooth(upper?center:1-center);
      const srcX=clamp(x+span*influence,0,image.width-step);
      const sectionTop=from+(to-from)*fraction;
      const dstY=outputFrom+(outputTo-outputFrom)*fraction;
      c.drawImage(image,srcX,sectionTop,step,(to-from)/bands,
        x,dstY,step,(outputTo-outputFrom)/bands+.16);
    }
  }
  section(top,p.sourceUpper,top,p.upper,true);
  section(p.sourceLower,bottom,p.lower-.06,bottom,false);
}

export function speakingPortrait(image, actor, pose) {
  const [opening,width,teeth,rounding,bite,tongue]=pose;
  if(opening<.012 && Math.abs(1-width)<.012)return image;
  const landmarks=portraitLandmarks(image,actor);
  const fullUpperLip=actor.art==='assets/nia.webp';
  const left=landmarks[0], right=landmarks[landmarks.length-1];
  const cx=(left[0]+right[0])*.5, spread=(right[0]-left[0])*.5;
  const cy=creaseAt(landmarks,cx);
  const outer=spread*(1.28+.18*rounding);
  const xmin=Math.max(0,Math.ceil(cx-outer)), xmax=Math.min(image.width,Math.floor(cx+outer));
  const top=Math.max(0,Math.floor(cy-spread*.39));
  const bottom=Math.min(image.height,Math.ceil(cy+spread*1.05));
  if(xmin>=xmax||bottom-top<4)return image;

  if(!patch)patch = document.createElement('canvas');
  const scale=Math.min(2,Math.max(1,1600/Math.max(image.width,image.height)));
  const w=Math.ceil(image.width*scale), h=Math.ceil(image.height*scale);
  if(patch.width!==w)patch.width=w;
  if(patch.height!==h)patch.height=h;
  const c=patch.getContext('2d');
  c.setTransform(scale,0,0,scale,0,0);
  c.clearRect(0,0,image.width+1,image.height+1);
  c.imageSmoothingQuality='high';
  c.drawImage(image,0,0);

  const widthChange=fullUpperLip&&width<1?(width-1)*1.44:width-1;
  const step=1/scale;
  const columns=[];
  for(let x=xmin;x<xmax;x+=step) {
    const center=x+step*.5;
    const taper=smooth(clamp(1-Math.abs(center-cx)/outer,0,1));
    const neutralX=cx+(center-cx)/(1+widthChange*taper);
    const roundedX=roundedSourceX(center,cx,spread,spread*clamp(width,.58,.98),outer);
    const srcX=clamp(neutralX+(roundedX-neutralX)*rounding,0,image.width-step);
    const u=clamp((srcX-cx)/spread,-1,1);
    const aperture=u/(1-.08*Number(fullUpperLip)*(1-rounding));
    const exponent=(.87+.43*Number(fullUpperLip))*(1-rounding)+.54*rounding;
    const envelope=Math.pow(Math.max(0,1-aperture*aperture),exponent);
    const gap=opening*spread*(.39+.16*rounding)*envelope;
    const seam=clamp(creaseAt(landmarks,srcX),top+1,bottom-1);
    const level=seam+(cy-seam)*rounding*.88*taper;
    const upper=clamp(level-gap*(.045+.48*rounding),top+1,bottom-1);
    const lower=clamp(upper+gap,upper,bottom-1);
    const innerLip=fullUpperLip?Math.min(gap*.38,spread*.071)*envelope:0;
    const lipEdge=Math.min(lower,upper+innerLip);
    const clearance=spread*.10*envelope*smooth(clamp(gap/3,0,1));
    const sourceUpper=Math.max(top+1,seam-clearance*.34);
    const sourceLower=Math.min(bottom-1,seam+clearance);

    const side=Math.abs(u), profile=Math.sqrt(Math.max(0,1-(side/.72)**2));
    const slot=side<.245?side/.245:(side-.245)/.19;
    const contact=smooth(clamp(Math.abs(slot-Math.round(slot))/.19,0,1));
    const visibleGap=lower-lipEdge;
    const exposure=smooth(clamp((visibleGap-spread*(fullUpperLip?.045:.024))/(spread*.14),0,1));
    const toothTop=lipEdge+Math.min(visibleGap*.095,1.4)*(1-bite);
    const enamelDepth=Math.min(visibleGap*(.36+.60*bite),spread*.116,lower-toothTop)
      *teeth*(exposure+(1-exposure)*bite)*profile*(.78+.22*contact);
    const tongueDepth=visibleGap*.70*tongue*Math.pow(Math.max(0,1-(u/.40)**2),.6);
    columns.push({x:center,srcX,upper:lipEdge,lower,sourceUpper,sourceLower,
      toothTop,toothBottom:toothTop+enamelDepth,tongueTop:lower-tongueDepth,gap:visibleGap});
  }

  const open=columns.filter(p=>p.gap>.045);
  if(open.length>=2) {
    const lift=spread*.15;
    const cavity=c.createRadialGradient(cx,cy+lift,spread*.025,cx,cy+lift,spread*.84);
    cavity.addColorStop(0,fullUpperLip?'#653732':'#542c2c');
    cavity.addColorStop(.53,fullUpperLip?'#472322':'#3a2021');
    cavity.addColorStop(1,fullUpperLip?'#6b3b32':'#53312e');
    const peak=open.reduce((largest,p)=>Math.max(largest,p.gap),0);
    c.globalAlpha=smooth(clamp(peak/(spread*.095),0,1));
    fillContour(c,open,p=>p.upper-.32,p=>p.lower+.32,cavity);
    c.globalAlpha=1;

    const tonguePaint=c.createLinearGradient(0,cy-1,0,cy+spread*.48);
    tonguePaint.addColorStop(0,fullUpperLip?'#a9665e':'#965953');
    tonguePaint.addColorStop(1,'#663a36');
    fillContour(c,open.filter(p=>p.lower-p.tongueTop>.10),p=>p.tongueTop,p=>p.lower,tonguePaint);
    const enamel=c.createLinearGradient(0,cy-spread*.19,0,cy+spread*.23);
    enamel.addColorStop(0,'#9c7261');
    enamel.addColorStop(.56,fullUpperLip?'#c7a38a':'#b99c87');
    enamel.addColorStop(1,'#91705e');
    fillContour(c,open.filter(p=>p.toothBottom-p.toothTop>.10),p=>p.toothTop,p=>p.toothBottom,enamel);
  }

  for(const p of columns) {
    if(rounding>.10) {
      drawRoundedTexture(c,image,p,step,top,bottom);
      continue;
    }
    const x=p.x-step*.5;
    // Keep the existing lip texture across the newly opened silhouette.
    // Move the lower lip with the jaw and absorb the displacement in the chin.
    const band=Math.min(spread*.235,p.sourceUpper-top-1,p.upper-top-1);
    if(band>1) {
      c.drawImage(image,p.srcX,top,step,p.sourceUpper-band-top,x,top,step,p.upper-band-top+.25);
      c.drawImage(image,p.srcX,p.sourceUpper-band,step,band,x,p.upper-band,step,band+.10);
    } else {
      c.drawImage(image,p.srcX,top,step,p.sourceUpper-top,x,top,step,p.upper-top+.10);
    }
    c.drawImage(image,p.srcX,p.sourceLower,step,bottom-p.sourceLower,x,p.lower-.10,step,bottom-p.lower+.10);
  }
  return patch;
}
