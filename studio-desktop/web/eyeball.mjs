import {clamp} from './project.mjs';
import {resample} from './lower-face.mjs';

function smooth(value) {
  const t=clamp(value,0,1);
  return t*t*(3-2*t);
}

// Inverse projection from the visible sphere into the reference eye.
// The iris texture is one region of this surface, with no local gaze warp.
export function projectEyeSurface(x,y,radius,yaw,pitch) {
  const z=Math.sqrt(Math.max(0,radius*radius-x*x-y*y));
  const y0=y*Math.cos(pitch)-z*Math.sin(pitch);
  const z0=y*Math.sin(pitch)+z*Math.cos(pitch);
  return [x*Math.cos(yaw)-z0*Math.sin(yaw),y0];
}

export function rotateEyePixel(source,output,width,height,index,sample,eye,pose) {
  const {x,y,originX,originY,scale,aperture}=sample;
  const {irisX,irisY,irisRadius,sphereRadius,sclera}=eye;
  const gaze=pose.gaze, down=pose.gazeDown??0;
  if(aperture<=0||Math.abs(gaze)+Math.abs(down)<.012)return;

  const localX=x-irisX,localY=y-irisY;
  const previous=Math.hypot(localX,localY);
  // Limit corrections to the iris and the small strip of sclera it crosses.
  if(previous>irisRadius+4.8)return;

  const [textureX,textureY]=projectEyeSurface(localX,localY,sphereRadius,gaze*.13,down*.087);
  const printed=smooth((irisRadius+.64-Math.hypot(textureX,textureY))/1.22);
  const oldPrint=smooth((irisRadius+.70-previous)/1.32);
  if(!printed&&!oldPrint)return;

  const sampleX=px=>px*scale-originX-.5;
  const sampleY=py=>py*scale-originY-.5;
  const base=[output[index],output[index+1],output[index+2]];
  // Fill the sliver uncovered by the rotating iris from the adjacent
  // original sclera. Keep its upper-lid shadow by sampling the same row.
  if(oldPrint>0 && printed<1) {
    const scleraX=sclera[localX<0?0:1];
    const scleraY=clamp(y,irisY-3.9,irisY+3.8);
    resample(source,output,width,height,sampleX(scleraX),sampleY(scleraY),index);
    for(let channel=0;channel<3;channel++)base[channel]+=(output[index+channel]-base[channel])*oldPrint;
  }
  if(printed>0) {
    // The source portrait has parts of the sphere hidden by the lids.
    // Extend the nearest visible iris texture into that covered cap.
    const safeY=clamp(textureY,-eye.printTop,eye.printBottom);
    resample(source,output,width,height,sampleX(irisX+textureX),sampleY(irisY+safeY),index);
    for(let channel=0;channel<3;channel++)base[channel]+=(output[index+channel]-base[channel])*printed;
  }
  // Keep the eyelid pixels from the original lid animation.
  for(let channel=0;channel<3;channel++) {
    const lid=sample.lid[channel];
    output[index+channel]=lid+(base[channel]-lid)*aperture;
  }
  output[index+3]=sample.lid[3];
}
