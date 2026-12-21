// Translate the CAD rig into Studio's Stage coordinate system before projecting.
import {cameraPose, dot, lensKits, subtract} from './web/stage3d-cinema.mjs';

const stagePoint=([x,y,z])=>[x,z,-y];
const degrees=radians=>radians*180/Math.PI;
export const presets={
  wide_24:lensKits.prime24[1],standard_35:lensKits.prime35[1],portrait_85:lensKits.prime85[1]
};

export function verifyProjection(camera,anchor,aspect) {
  const target=stagePoint(camera.target_mm),seed=subtract(stagePoint(camera.position_mm),target);
  const distance=Math.hypot(...seed);
  if(!distance)throw new Error('Degenerate verification camera');
  const pose=cameraPose({targetX:target[0],targetY:target[1],targetZ:target[2],distance,
    azimuth:degrees(Math.atan2(seed[0],seed[2])),elevation:degrees(Math.asin(seed[1]/distance))},
    {move:'locked'},0,0);
  const offset=subtract(stagePoint(anchor),pose.origin),depth=dot(offset,pose.forward);
  if(depth<=0)throw new Error('Verification anchor is behind the camera');
  const zoom=camera.focal_length_mm*camera.scale/36/depth;
  return {focal_um:Math.round(camera.focal_length_mm*camera.scale*1000),
    frame_ppm:[dot(offset,pose.right)*zoom,dot(offset,pose.up)*zoom*aspect].map(x=>Math.round((x+.5)*1e6))};
}
