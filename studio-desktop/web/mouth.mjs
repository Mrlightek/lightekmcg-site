import {dialogueWindow} from './timeline-edit.mjs';
import {activeTake,clamp} from './project.mjs';
import {moveLowerFace} from './lower-face.mjs';
import {mouthRadius} from './reaction.mjs';

// The portrait's painted lip seam, traced from corner to corner in source pixels.
const portraits = {
  'assets/nia.webp': [[162,203],[171,206],[182,208.6],[195,210.4],[204,209.8],[215,207.6],[224,203.9],[233,198.3]],
  'assets/carter.webp': [[148,181],[161,183],[175,184],[187,184],[199,184],[212,182.5],[222,180.5],[228,177.5]]
};

// Trace Cupid's bow separately from the split between the lips so the
// mouth can open while retaining the full upper lip from the portrait.
const upperRims = {
  'assets/nia.webp': [[162,202],[173,202],[184,199.7],[191,198.6],[198,200],
    [205,197.4],[214,198.1],[223,198.5],[233,198.3]]
};

// Rhubarb poses: opening, width, upper teeth, rounding, lip bite, tongue tip, corner lift.
const shape = {
  X: [0,1,0,0,0,0,0], A: [0,.90,0,.12,0,0,-.018], B: [.23,1.105,.72,0,0,0,.039],
  C: [.57,1.07,.68,0,0,0,.018], D: [1,1.035,.57,0,0,0,-.053],
  E: [.72,.76,.08,.84,0,0,-.043], F: [.37,.67,0,.95,0,0,-.019],
  G: [.24,1.04,.91,0,1,0,.006], H: [.63,1.02,.44,0,0,1,-.027]
};
const rest = shape.X;
export function mouthPose(cue) { return shape[cue] || rest; }
const smooth = x => x*x*(3-2*x);
const blend = (a,b,w) => a.map((v,i)=>v+(b[i]-v)*w);

function articulation(take, cue) {
  const pose = mouthPose(cue?.value);
  // Generated native voice supplies actual phone boundaries. Keep this
  // separate from Rhubarb and from energy-only estimates of unknown audio.
  const measured=take.alignment==='rhubarb'||(take.alignment==='local-phoneme-timing'&&take.source==='lmmi-native-phoneme');
  if(!measured) return [pose[0]*.39,1,0,0,0,0,0];
  return pose;
}

function transitionTime(left,right) {
  if(!left||!right||Math.abs(left.end-right.start)>=.002)return 0;
  const pressed=left.value==='A'||right.value==='A';
  return Math.min(pressed?.037:.069,(left.end-left.start)*.42,(right.end-right.start)*.42);
}

export function speechPose(project, actor, time) {
  // Prefer the most recent audible take when the same actor's clips overlap.
  let active, sourceTime, from=-Infinity;
  for(const line of project.lines) {
    if(line.actor!==actor.id || line.start<from)continue;
    const take=activeTake(line);
    if(!take)continue;
    const local=time-line.start;
    const window=dialogueWindow(line,take);
    if(line.edit&&(local<0||local>=window.length))continue;
    const source=local+window.start-(take.lipOffset??0)/1000;
    if(source>=0&&source<take.duration){active=take;from=line.start;sourceTime=source;}
  }
  if(!active)return rest;
  const t=sourceTime;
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
  if(actor.lipMarks){
    const [left,right,upper,lower]=actor.lipMarks;
    const center=[(upper[0]+lower[0])*.5,(upper[1]+lower[1])*.5];
    return [left,center,right].map(([x,y])=>[x*image.width,y*image.height]);
  }
  if(actor.portraitTrace){
    const seam=actor.portraitTrace.mouth,[x,y]=actor.mouth;
    const [sx,sy]=seam[Math.floor(seam.length/2)];
    const span=Math.max(.005,seam[seam.length-1][0]-seam[0][0]);
    const scale=(actor.mouthWidth??.17)/span;
    return seam.map(([u,v])=>[(x+(u-sx)*scale)*image.width,(y+v-sy)*image.height]);
  }
  if(portraits[actor.art])return portraits[actor.art];
  const [x,y]=actor.mouth.map((v,i)=>v*[image.width,image.height][i]);
  const half=image.width*(actor.mouthWidth ?? .17)/2;
  return [[Math.max(0,x-half),y-1],[x,y],[Math.min(image.width-1,x+half),y-1]];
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
function contourPath(samples, top, bottom) {
  const path=new Path2D();
  if(samples.length<2)return path;
  const points=samples.map(p=>[p.x,top(p)])
    .concat(samples.slice().reverse().map(p=>[p.x,bottom(p)]));
  path.moveTo(...points[0]);
  for(let i=1;i<points.length;i++) {
    const [x,y]=points[i], [nextX,nextY]=points[(i+1)%points.length];
    path.quadraticCurveTo(x,y,(x+nextX)*.5,(y+nextY)*.5);
  }
  path.closePath();
  return path;
}

function fillContour(context,samples,top,bottom,paint) {
  context.fillStyle=paint;
  context.fill(contourPath(samples,top,bottom));
}

// Map each visible lip corner to its pose target, anchoring the outer cheek.
function sourceXForCorners(x, center, spread, radius, outer) {
  const offset=x-center, distance=Math.abs(offset);
  if(distance>=outer)return x;
  const sourceDistance=distance<=radius
    ?distance*spread/radius
    :distance+(spread-radius)*smooth(1-(distance-radius)/(outer-radius));
  return center+Math.sign(offset)*sourceDistance;
}

// Preserve the lip texture and spread its displacement through the cheek
// and jaw. Both edges of the face region return to the source coordinates.
function drawFaceTexture(c,image,p,step,top,bottom,spread) {
  const x=p.x-step*.5;
  const span=p.srcX-p.x;
  function section(from,to,outputFrom,outputTo,influenceStart,influenceEnd,bands) {
    for(let i=0;i<bands;i++) {
      const fraction=i/bands, mix=smooth((i+.5)/bands);
      const influence=influenceStart+(influenceEnd-influenceStart)*mix;
      const srcX=clamp(x+span*influence,0,image.width-step);
      const sourceY=from+(to-from)*fraction;
      const outputY=outputFrom+(outputTo-outputFrom)*fraction;
      c.drawImage(image,srcX,sourceY,step,(to-from)/bands,
        x,outputY,step,(outputTo-outputFrom)/bands+.12);
    }
  }
  const upperBand=clamp(p.upperLipDepth,0,Math.min(p.sourceUpper-top-1,p.upper-top-1));
  const lowerBand=Math.min(spread*.29,bottom-p.sourceLower-1,bottom-p.lower-1);
  section(top,p.sourceUpper-upperBand,top,p.upper-upperBand,0,1,7);
  section(p.sourceUpper-upperBand,p.sourceUpper,p.upper-upperBand,p.upper,1,1,1);
  section(p.sourceLower,p.sourceLower+lowerBand,p.lower-.08,p.lower+lowerBand,1,1,1);
  section(p.sourceLower+lowerBand,bottom,p.lower+lowerBand,bottom,1,0,9);
}

export function speakingPortrait(image, actor, pose) {
  const [opening,width,teeth,rounding,bite,tongue,cornerLift]=pose;
  if(opening<.012 && Math.abs(1-width)<.012 && Math.abs(cornerLift)<.012)return image;
  const landmarks=portraitLandmarks(image,actor);
  const upperRim=actor.lipMarks?null:upperRims[actor.art];
  // Portrait-specific tint only. Both characters share the same motion and visibility rules.
  const warmPortrait=actor.art==='assets/nia.webp';
  const left=landmarks[0], right=landmarks[landmarks.length-1];
  const cx=(left[0]+right[0])*.5, spread=(right[0]-left[0])*.5;
  const cy=creaseAt(landmarks,cx);
  const outer=spread*1.78;
  const xmin=Math.max(0,Math.ceil(cx-outer)), xmax=Math.min(image.width,Math.floor(cx+outer));
  const top=Math.max(0,Math.floor(cy-spread*.67));
  const bottom=Math.min(image.height,Math.ceil(cy+spread*1.55));
  if(xmin>=xmax||bottom-top<4)return image;

  if(!patch)patch = document.createElement('canvas');
  const scale=Math.min(2,Math.max(1,1600/Math.max(image.width,image.height)));
  const w=Math.ceil(image.width*scale), h=Math.ceil(image.height*scale);
  if(patch.width!==w)patch.width=w;
  if(patch.height!==h)patch.height=h;
  const c=patch.getContext('2d',{willReadFrequently:true});
  c.setTransform(scale,0,0,scale,0,0);
  c.clearRect(0,0,image.width+1,image.height+1);
  c.imageSmoothingQuality='high';
  c.drawImage(image,0,0);

  const radius=mouthRadius(actor.art,cx,spread,width);
  const step=1/scale;
  const columns=[];
  for(let x=xmin;x<xmax;x+=step) {
    const center=x+step*.5;
    const distance=Math.abs(center-cx);
    const cheekFalloff=1-smooth(clamp((distance-radius)/(outer-radius),0,1));
    const srcX=clamp(sourceXForCorners(center,cx,spread,radius,outer),0,image.width-step);
    const u=clamp((center-cx)/radius,-1,1);
    const exponent=.68-.13*rounding;
    const envelope=Math.pow(Math.max(0,1-u*u),exponent);
    const gap=opening*spread*(.38+.21*rounding)*envelope;
    const seam=clamp(creaseAt(landmarks,srcX),top+1,bottom-1);
    const cornerTravel=spread*cornerLift*u*u;
    const level=seam+((cy-seam)*rounding*.9-cornerTravel)*cheekFalloff;
    const upper=clamp(level-gap*(.09+.32*rounding),top+2,bottom-2);
    const lower=clamp(upper+gap,upper,bottom-1);
    const clearance=spread*.10*envelope*smooth(clamp(gap/3,0,1));
    const sourceUpper=Math.max(top+1,seam-clearance*.34);
    const sourceLower=Math.min(bottom-1,seam+clearance);

    const side=Math.abs(u), profile=Math.sqrt(Math.max(0,1-(side/.78)**2));
    const slot=side<.24?side/.24:(side-.24)/.17;
    const contact=smooth(clamp(Math.abs(slot-Math.round(slot))/.22,0,1));
    const visibleGap=lower-upper;
    const exposure=smooth(clamp((visibleGap-spread*.024)/(spread*.14),0,1));
    // Anchor the teeth to the upper jaw. The lip mask hides their roots,
    // and the deeper centers and shorter edges suggest curved crowns.
    const toothTop=upper-spread*.034;
    const crown=spread*.23*teeth*profile*(.76+.24*contact);
    const toothBottom=Math.min(lower,upper+crown*(exposure+(1-exposure)*bite));
    const tongueShape=Math.pow(Math.max(0,1-(u/(.64-.22*tongue))**2),.7);
    const tongueDepth=visibleGap*(.23*opening*(1-rounding)+.58*tongue)*tongueShape;
    const upperLipDepth=upperRim?sourceUpper-creaseAt(upperRim,srcX):spread*.24;
    columns.push({x:center,srcX,upper,lower,sourceUpper,sourceLower,upperLipDepth,
      toothTop,toothBottom,tongueTop:lower-tongueDepth,gap:visibleGap});
  }

  const open=columns.filter(p=>p.gap>.045);
  if(open.length>=2) {
    const peak=open.reduce((largest,p)=>Math.max(largest,p.gap),0);
    const opacity=smooth(clamp(peak/(spread*.095),0,1));
    const silhouette=contourPath(open,p=>p.upper-.23,p=>p.lower+.23);
    const cavity=c.createRadialGradient(cx,cy+peak*.36,spread*.05,cx,cy+peak*.21,spread*.88);
    cavity.addColorStop(0,warmPortrait?'#552823':'#482220');
    cavity.addColorStop(.62,warmPortrait?'#3b1c1d':'#2c1517');
    cavity.addColorStop(1,warmPortrait?'#613228':'#512b27');
    c.save();
    c.globalAlpha=opacity;
    c.fillStyle=cavity;
    c.fill(silhouette);
    c.clip(silhouette);

    const floor=c.createLinearGradient(0,cy+peak*.35,0,cy+peak);
    floor.addColorStop(0,warmPortrait?'#733a35':'#683633');
    floor.addColorStop(1,warmPortrait?'#82473e':'#754039');
    fillContour(c,open.filter(p=>p.lower-p.tongueTop>.10),p=>p.tongueTop,p=>p.lower,floor);

    const enamel=c.createLinearGradient(0,cy-peak*.31,0,cy+spread*.20);
    enamel.addColorStop(0,'#895b4d');
    enamel.addColorStop(.48,warmPortrait?'#c5a18a':'#bfa087');
    enamel.addColorStop(.8,warmPortrait?'#d6b79f':'#c6a68f');
    enamel.addColorStop(1,'#ab846e');
    fillContour(c,open.filter(p=>p.toothBottom-p.upper>.16),p=>p.toothTop,p=>p.toothBottom,enamel);

    // The shadow falls onto the teeth along the same curve as the upper lip.
    c.globalAlpha=opacity*.46;
    fillContour(c,open,p=>p.upper-.24,p=>Math.min(p.lower,p.upper+spread*.032),'#381e1a');
    c.restore();
  }

  for(const p of columns)drawFaceTexture(c,image,p,step,top,bottom,spread);
  moveLowerFace(c,patch,scale,cx,cy,spread,pose);
  return patch;
}
