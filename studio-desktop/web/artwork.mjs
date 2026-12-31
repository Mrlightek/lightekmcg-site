// Back-to-front layer order follows the Blender cutout workflow.
export const bodyArtworkRoles = {
  upper_arm_R:'Right upper arm', forearm_R:'Right forearm', hand_R:'Right hand',
  thigh_R:'Right thigh', shin_R:'Right shin', foot_R:'Right foot',
  thigh_L:'Left thigh', shin_L:'Left shin', foot_L:'Left foot',
  hips:'Hips', torso:'Torso', upper_arm_L:'Left upper arm',
  forearm_L:'Left forearm', hand_L:'Left hand', head:'Head'
};

// Shared editor, renderer and pose graph. Body roles remain stable for legacy rigs.
export const semanticArtworkRoles={
  garment_skirt:'Skirt / lower gown',garment_bodice:'Bodice',sleeve_upper_L:'Left upper sleeve',sleeve_lower_L:'Left lower sleeve',
  sleeve_upper_R:'Right upper sleeve',sleeve_lower_R:'Right lower sleeve',
  shoe_R:'Right shoe',shoe_L:'Left shoe',hair_back:'Back hair',hair_front:'Front hair',hair_curl:'Hair curl',
  ear_R:'Right ear',ear_L:'Left ear',brow_R:'Right eyebrow',brow_L:'Left eyebrow',
  eye_R:'Right eye',eye_L:'Left eye',iris_R:'Right iris',iris_L:'Left iris',lash_R:'Right lashes',lash_L:'Left lashes',
  nose:'Nose',upper_lip:'Upper lip',lower_lip:'Lower lip',earring_R:'Right earring',earring_L:'Left earring',
  necklace:'Necklace',bracelet_R:'Right bracelet',bracelet_L:'Left bracelet',rings_R:'Right rings',rings_L:'Left rings'
};
export const artworkRoles={...bodyArtworkRoles,...semanticArtworkRoles};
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
    range(layer.x,-.5,.5)&&range(layer.y,-.5,.5)&&range(layer.opacity,0,1)&&range(layer.depth,-100,100)&&
    (layer.jointOverlap===undefined||validImage(layer.jointOverlap))&&
    (layer.occlusionPatches===undefined||Array.isArray(layer.occlusionPatches)&&layer.occlusionPatches.length<=3&&
     new Set(layer.occlusionPatches.map(p=>p?.target)).size===layer.occlusionPatches.length&&
     layer.occlusionPatches.every(p=>p&&p.target!==role&&Object.prototype.hasOwnProperty.call(artworkRoles,p.target)&&validImage(p.art)))&&
    (layer.mask===undefined||validImage(layer.mask))&&(layer.underpaint===undefined||validImage(layer.underpaint))&&
    (layer.controlOnly===undefined||typeof layer.controlOnly==='boolean')&&
    (layer.scaleX===undefined||range(layer.scaleX,.05,4))&&(layer.scaleY===undefined||range(layer.scaleY,.05,4))&&
    (layer.joint===undefined||validateCutoutJoint(layer.joint)));
}

export const cutoutParents={
  head:'torso',torso:'hips',
  upper_arm_R:'torso',forearm_R:'upper_arm_R',hand_R:'forearm_R',
  upper_arm_L:'torso',forearm_L:'upper_arm_L',hand_L:'forearm_L',
  thigh_R:'hips',shin_R:'thigh_R',foot_R:'shin_R',thigh_L:'hips',shin_L:'thigh_L',foot_L:'shin_L',
  garment_skirt:'hips',garment_bodice:'torso',sleeve_upper_L:'upper_arm_L',sleeve_lower_L:'forearm_L',
  sleeve_upper_R:'upper_arm_R',sleeve_lower_R:'forearm_R',shoe_R:'foot_R',shoe_L:'foot_L',
  hair_back:'head',hair_front:'head',hair_curl:'hair_front',ear_R:'head',ear_L:'head',
  brow_R:'head',brow_L:'head',eye_R:'head',eye_L:'head',iris_R:'eye_R',iris_L:'eye_L',lash_R:'eye_R',lash_L:'eye_L',
  nose:'head',upper_lip:'head',lower_lip:'head',earring_R:'head',earring_L:'ear_L',necklace:'torso',
  bracelet_R:'forearm_R',bracelet_L:'forearm_L',rings_R:'hand_R',rings_L:'hand_L'
};
const pivots={head:[.5,.42],torso:[.5,.74],hips:[.5,.76],upper_arm_R:[.33,.5],forearm_R:[.26,.65],
  hand_R:[.25,.77],upper_arm_L:[.67,.5],forearm_L:[.74,.65],hand_L:[.75,.77],
  thigh_R:[.45,.76],shin_R:[.44,.89],foot_R:[.44,.97],thigh_L:[.55,.76],shin_L:[.56,.89],foot_L:[.56,.97]};
export const cutoutPivot=role=>pivots[role]??pivots[cutoutParents[role]]??pivots.head;
const channel=(keys,time)=>{
  const index=keys.findIndex(key=>key.time>time);
  if(index<=0)return index===0?keys[0].rotation:keys[keys.length-1].rotation;
  const a=keys[index-1],b=keys[index],t=(time-a.time)/(b.time-a.time);
  const delta=(b.rotation-a.rotation+540)%360-180;
  return a.rotation+delta*t*t*(3-2*t);
};

export function cutoutChain(layers,role,time){
  const chain=[];
  for(let part=role;part;part=cutoutParents[part]){
    const joint=layers[part]?.joint;
    if(!joint)continue;
    const angle=joint.keys?.length?channel(joint.keys,time):joint.rotation;
    chain.unshift({pivot:joint.pivot,angle:angle*Math.PI/180});
  }
  return chain;
}

export function validateCutoutJoint(joint){
  return joint&&Array.isArray(joint.pivot)&&joint.pivot.length===2&&joint.pivot.every(unit)&&
    range(joint.rotation,-180,180)&&(joint.keys===undefined||Array.isArray(joint.keys)&&joint.keys.length<=180&&
      joint.keys.every((key,i)=>key&&range(key.time,0,60)&&range(key.rotation,-180,180)&&(!i||key.time>joint.keys[i-1].time)));
}
