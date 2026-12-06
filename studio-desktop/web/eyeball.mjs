import {clamp} from './project.mjs';

function smooth(value) {
  const t=clamp(value,0,1);
  return t*t*(3-2*t);
}

// Inverse projection from the visible sphere into the reference eye.
export function projectEyeSurface(x,y,radius,yaw,pitch) {
  const z=Math.sqrt(Math.max(0,radius*radius-x*x-y*y));
  const y0=y*Math.cos(pitch)-z*Math.sin(pitch);
  const z0=y*Math.sin(pitch)+z*Math.cos(pitch);
  return [x*Math.cos(yaw)-z0*Math.sin(yaw),y0];
}

// Trace the visible aperture on the source portrait. The painter's lash and
// lid lines sit outside this matte and remain in the original artwork.
export function eyeAperture(lids,x,y) {
  const index=lids.findIndex(point=>x<point[0]);
  if(index<1)return null;
  const [left,upperLeft,lowerLeft]=lids[index-1];
  const [right,upperRight,lowerRight]=lids[index];
  const t=(x-left)/(right-left);
  const upper=upperLeft+(upperRight-upperLeft)*t;
  const lower=lowerLeft+(lowerRight-lowerLeft)*t;
  const depth=Math.min(y-upper,lower-y);
  if(depth<=0)return null;
  return {alpha:smooth(depth/.84),light:smooth((y-upper)/4.4)};
}

// Shade a single clean eyeball surface. Its pupil and iris replace the
// painted eye inside the matte so a second source highlight cannot bleed in.
export function shadeEyePixel(output,index,x,y,aperture,eye,pose) {
  const localX=x-eye.irisX,localY=y-eye.irisY;
  const [u,v]=projectEyeSurface(localX,localY,eye.sphereRadius,pose.gaze*.13,(pose.gazeDown??0)*.087);
  const radius=Math.hypot(u,v)/eye.irisRadius;
  const ink=1-smooth((radius-.92)/.14);
  const pupil=1-smooth((radius-.43)/.075);
  const limbus=1-smooth((radius-.72)/.30);
  const angle=Math.atan2(v,u);
  const grain=(Math.sin(angle*27+radius*9)+Math.sin(angle*43-radius*15))*1.7*limbus;
  const shade=.72+.28*aperture.light;
  const irisLight=(19+16*Math.max(-.70,v/eye.irisRadius))*limbus+grain;
  const corner=Math.min(1,Math.abs((x-eye.x)/eye.w));
  // A single soft catchlight stays over the iris and under the lid matte.
  const hx=localX-eye.glint-pose.gaze*.72, hy=localY+2.8;
  const glow=hx*hx/1.7+hy*hy/1.17;
  const glint=ink*(Math.exp(-glow)*182+Math.exp(-glow*.23)*21);
  for(let channel=0;channel<3;channel++) {
    const sclera=(eye.white[channel]-corner*31)*(.69+.31*aperture.light);
    const iris=(eye.brown[channel]+irisLight*[1,.62,.25][channel])*(1-pupil)+[18,13,15][channel]*pupil;
    const color=sclera+(iris*shade-sclera)*ink+glint;
    output[index+channel]+=(color-output[index+channel])*aperture.alpha;
  }
}
