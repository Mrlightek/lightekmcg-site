// Back-to-front layer order follows the Blender cutout workflow.
export const artworkRoles = {
  upper_arm_R:'Right upper arm', forearm_R:'Right forearm', hand_R:'Right hand',
  thigh_R:'Right thigh', shin_R:'Right shin', foot_R:'Right foot',
  thigh_L:'Left thigh', shin_L:'Left shin', foot_L:'Left foot',
  hips:'Hips', torso:'Torso', upper_arm_L:'Left upper arm',
  forearm_L:'Left forearm', hand_L:'Left hand', head:'Head'
};

export const defaultDepth=role=>Object.keys(artworkRoles).indexOf(role)*2-14;
export const orderedLayers=layers=>Object.keys(artworkRoles).flatMap(role=>layers?.[role]?[layers[role]]:[]);
export const lipMarkLabels=['Left corner','Right corner','Upper inner lip','Lower inner lip'];

const unit=value=>Number.isFinite(value)&&value>=0&&value<=1;
export function validLipMarks(marks) {
  if(!Array.isArray(marks)||marks.length!==4||
    marks.some(point=>!Array.isArray(point)||point.length!==2||!point.every(unit)))return false;
  const [left,right,upper,lower]=marks, width=right[0]-left[0];
  return width>=.015&&width<=.5&&upper[0]>left[0]&&upper[0]<right[0]&&
    lower[0]>left[0]&&lower[0]<right[0]&&lower[1]>=upper[1]&&lower[1]-upper[1]<=width*.45&&
    Math.max(Math.abs(left[1]-upper[1]),Math.abs(right[1]-upper[1]))<=width*.8;
}

export function lipGuide(marks) {
  if(!validLipMarks(marks)){
    throw new Error('Mark the corners from left to right, then the upper and lower inner lips between them.');
  }
  const [left,right,upper,lower]=marks;
  return {lipMarks:marks,
    mouth:[(left[0]+right[0])/2,(upper[1]+lower[1])/2],
    mouthWidth:Math.max(.03,Math.min(.35,right[0]-left[0]))};
}

const range=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
export function validArtwork(layers,validImage) {
  return layers&&typeof layers==='object'&&!Array.isArray(layers)&&Object.entries(layers).every(([role,layer])=>
    Object.prototype.hasOwnProperty.call(artworkRoles,role)&&layer&&validImage(layer.art)&&
    range(layer.x,-.5,.5)&&range(layer.y,-.5,.5)&&range(layer.opacity,0,1)&&range(layer.depth,-100,100));
}
