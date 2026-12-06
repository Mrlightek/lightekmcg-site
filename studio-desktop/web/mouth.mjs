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

export function speakingPortrait(image, actor, pose) {
  const [opening,width,teeth,rounding,bite,tongue]=pose;
  if(opening<.012 && Math.abs(1-width)<.012)return image;
  const landmarks=portraitLandmarks(image,actor);
  // Nevaeh's portrait has a visible inner upper-lip edge. Extend its own
  // texture over the opening to keep that volume in the seated dialogue shot.
  const fullUpperLip=actor.art==='assets/nia.webp';
  const left=landmarks[0], right=landmarks[landmarks.length-1];
  const cx=(left[0]+right[0])*.5, spread=(right[0]-left[0])*.5;
  const cy=creaseAt(landmarks,cx);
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
  const cavity=c.createLinearGradient(0,cy-4,0,cy+spread*.43);
  cavity.addColorStop(0,fullUpperLip?'#542728':'#241416');
  cavity.addColorStop(.62,fullUpperLip?'#422122':'#31171c');
  cavity.addColorStop(1,fullUpperLip?'#744039':'#5c2b30');
  for(let x=xmin;x<xmax;x++) {
    const outX=(x+.5-cx)/spread;
    const taper=smooth(clamp(1-Math.abs(outX)/1.28,0,1));
    const widthChange=fullUpperLip&&width<1?(width-1)*1.44:width-1;
    const srcX=clamp(cx+(x+.5-cx)/(1+widthChange*taper),0,image.width-1);
    const u=clamp((srcX-cx)/spread,-1,1);
    const lip=creaseAt(landmarks,srcX);
    // Let the opening taper into Nevaeh's original lip corners. An opaque
    // cavity that reaches the corners makes small phonemes read like liner.
    const edge=u/(1-.08*Number(fullUpperLip)-.22*rounding);
    const envelope=Math.pow(Math.max(0,1-edge*edge),(.87+.43*Number(fullUpperLip))*(1-.28*rounding));
    const gap=opening*spread*(.43+.18*rounding)*envelope;
    const innerLip=fullUpperLip?Math.min(gap*.46,spread*.082)*envelope:0;
    const seam=clamp(lip,top+1,bottom-1);
    // Let the jaw carry the opening, with a small lift at the upper lip.
    const upper=clamp(seam-gap*(.045+.38*rounding),top+1,bottom-1);
    const lower=clamp(upper+gap,upper,bottom-1);
    // The closed-lip crease is already painted in the source. Exclude it from
    // both stretched edges as the mouth opens so it cannot show through twice.
    const clearance = spread*.112*envelope*smooth(clamp(gap/3,0,1));
    const sourceUpper = Math.max(top+1,seam-clearance*.34);
    const sourceLower = Math.min(bottom-1,seam+clearance);
    if(gap>.22) {
      c.fillStyle=cavity;
      if(fullUpperLip)c.globalAlpha=smooth(clamp((gap-.2)/2.2,0,1));
      c.fillRect(x,upper-.75,1,lower-upper+1.5);
      c.globalAlpha=1;
      const side=Math.abs(u);
      const profile=Math.sqrt(Math.max(0,1-(side/.74)**2));
      // The two center incisors are broader than their neighbors. Shade the
      // contacts lightly so the upper row reads as teeth rather than a stripe.
      const slot=side<.245?side/.245:(side-.245)/.19;
      const edge=Math.abs(slot-Math.round(slot));
      const corner=smooth(clamp(edge/.13,0,1));
      const visibleGap=Math.max(0,gap-innerLip);
      const exposure=fullUpperLip
        ?smooth(clamp((visibleGap-spread*.05)/(spread*.14),0,1)):1;
      const toothExposure=exposure+(1-exposure)*bite;
      const toothTop=upper+innerLip+Math.min(visibleGap*.14,2)*(1-bite);
      const tooth=Math.min(visibleGap*(.36+.64*bite),spread*.127,lower-toothTop)
        *teeth*toothExposure*profile*(.82+.18*corner);
      if(tongue>.015) {
        // In the L pose the raised tip sits behind the teeth and blends
        // into the lower interior toward the edges.
        const tip=Math.pow(Math.max(0,1-(u/.39)**2),.56);
        const height=visibleGap*.76*tongue*tip;
        if(height>.15) {
          const tongueTop=lower-height;
          const tissue=c.createLinearGradient(0,tongueTop,0,lower);
          tissue.addColorStop(0,fullUpperLip?'#b55a56':'#a55754');
          tissue.addColorStop(1,'#673537');
          c.fillStyle=tissue;
          c.fillRect(x,tongueTop,1,height);
        }
      }
      if(tooth>.18) {
        const enamel=c.createLinearGradient(0,toothTop,0,toothTop+tooth);
        enamel.addColorStop(0,'#8e6556');
        enamel.addColorStop(.56,corner<.25?'#b08a74':'#c0a08a');
        enamel.addColorStop(1,'#9b705e');
        c.fillStyle=enamel;
        c.fillRect(x,toothTop,1,tooth);
      }
    }
    // Translate the upper lip as a band at its original height. Absorb the
    // small displacement above the lip instead of compressing its contour.
    const lipBand = Math.min(spread*.24,sourceUpper-top-1,upper-top-1);
    if(lipBand>1) {
      c.drawImage(image,srcX,top,1,sourceUpper-lipBand-top,x,top,1,upper-lipBand-top+.35);
      c.drawImage(image,srcX,sourceUpper-lipBand,1,lipBand,x,upper-lipBand,1,lipBand+.15);
    } else {
      c.drawImage(image,srcX,top,1,sourceUpper-top,x,top,1,upper-top+.15);
    }
    if(innerLip>.15) {
      const textureHeight=Math.min(spread*.074,sourceUpper-top);
      const textureTop=Math.max(top,sourceUpper-textureHeight-spread*.024);
      // Overlap the cavity edge to avoid a second dark line at the join.
      c.drawImage(image,srcX,textureTop,1,textureHeight,x,upper-.45,1,innerLip+.45);
    }
    c.drawImage(image,srcX,sourceLower,1,bottom-sourceLower,x,lower-.15,1,bottom-lower+.15);
  }
  return patch;
}
