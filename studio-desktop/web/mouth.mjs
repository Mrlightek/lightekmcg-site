import {activeTake,clamp} from './project.mjs';

// Source landmarks are the corners and the center of the closed lip seam, in pixels.
const portraits = {
  'assets/nia.webp': [[162,201],[196,206],[233,198]],
  'assets/carter.webp': [[148,180],[184,183],[218,176]]
};

const shape = {
  X: [0,1,0], A: [0,.93,0], B: [.19,1.03,.46], C: [.52,1.03,.75],
  D: [1,1,.74], E: [.59,.84,.12], F: [.31,.66,0], G: [.20,1.04,.9], H: [.48,.93,.46]
};
const rest = shape.X;
const smooth = x => x*x*(3-2*x);
const blend = (a,b,w) => a.map((v,i)=>v+(b[i]-v)*w);

function articulation(take, cue) {
  const pose = shape[cue?.value] || rest;
  if(take.alignment !== 'rhubarb') return [pose[0]*.39,1,0];
  return pose;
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
  const pose=articulation(active,cue), length=cue.end-cue.start;
  const enter=Math.min(.04,length*.34), exit=Math.min(.045,length*.34);
  if(enter>0 && t<cue.start+enter) {
    const prior=previous&&Math.abs(previous.end-cue.start)<.002 ? articulation(active,previous) : rest;
    return blend(blend(prior,pose,.5),pose,smooth((t-cue.start)/enter));
  }
  if(exit>0 && t>cue.end-exit) {
    const following=next&&Math.abs(next.start-cue.end)<.002 ? articulation(active,next) : rest;
    return blend(pose,blend(pose,following,.5),smooth((t-cue.end+exit)/exit));
  }
  return pose;
}

let patch;
function portraitLandmarks(image, actor) {
  if(portraits[actor.art])return portraits[actor.art];
  const [x,y]=actor.mouth.map((v,i)=>v*[image.width,image.height][i]);
  const half=image.width*.085;
  return [[x-half,y-1],[x,y],[x+half,y-1]];
}

export function speakingPortrait(image, actor, pose) {
  const [opening,width,teeth]=pose;
  if(opening<.012 && Math.abs(1-width)<.012)return image;
  const [left,center,right]=portraitLandmarks(image,actor);
  const [cx,cy]=center, spread=(right[0]-left[0])*.5;
  // The original portrait defines every pixel outside this blend region.
  if(!patch)patch = document.createElement('canvas');
  if(patch.width!==image.width)patch.width=image.width;
  if(patch.height!==image.height)patch.height=image.height;
  const c=patch.getContext('2d');
  c.clearRect(0,0,patch.width,patch.height);
  c.drawImage(image,0,0);
  const outer=spread*1.28;
  const xmin=Math.max(0,Math.ceil(cx-outer)), xmax=Math.min(image.width,Math.floor(cx+outer));
  const top=Math.max(0,Math.floor(cy-spread*.37));
  const bottom=Math.min(image.height,Math.ceil(cy+spread*.83));
  if(xmin>=xmax||bottom-top<4)return image;
  const cavity=c.createLinearGradient(0,cy-7,0,cy+spread*.47);
  cavity.addColorStop(0,'#2b1014');
  cavity.addColorStop(.62,'#401a21');
  cavity.addColorStop(1,'#792f36');
  for(let x=xmin;x<xmax;x++) {
    const outX=(x+.5-cx)/spread;
    const taper=smooth(clamp(1-Math.abs(outX)/1.28,0,1));
    const srcX=clamp(cx+(x+.5-cx)/(1+(width-1)*taper),0,image.width-1);
    const u=clamp((srcX-cx)/(srcX<cx?cx-left[0]:right[0]-cx),-1,1);
    const lip=cy+.5*(right[1]-left[1])*u+(.5*(left[1]+right[1])-cy)*u*u;
    const envelope=Math.pow(Math.max(0,1-u*u),.87);
    const gap=opening*spread*.54*envelope;
    const seam=clamp(lip,top+1,bottom-1);
    const upper=clamp(seam-gap*.27,top+1,bottom-1);
    const lower=clamp(seam+gap*.73,upper,bottom-1);
    c.drawImage(image,srcX,top,1,seam-top,x,top,1,upper-top);
    c.drawImage(image,srcX,seam,1,bottom-seam,x,lower,1,bottom-lower);
    if(gap>.22) {
      c.fillStyle=cavity;c.fillRect(x,upper-.35,1,lower-upper+.65);
      const tooth=gap*.28*teeth*Math.pow(envelope,1.5);
      if(tooth>.12){c.fillStyle='#e6cbbb';c.fillRect(x,upper+gap*.105,1,tooth);}
    }
  }
  return patch;
}
