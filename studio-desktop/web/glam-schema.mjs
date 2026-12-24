import {validateComponents} from './character-components.mjs';
import {validateGlamSculpt} from './glam-sculpt.mjs';
// Versioned, serializable source art recipe. No raster or photo data.
export const glamLandmarks=['eyeLeft','eyeRight','cheekLeft','cheekRight','nose','mouthLeft','mouthRight','chin'];
export const glamColors=['skin','hairLight','hairDark','lip','iris','garment','accent'];
export const glamControls={headWidth:[.88,1.15],eyeSize:[.82,1.2],eyeSpacing:[.85,1.12],noseWidth:[.8,1.2],noseY:[.88,1.12],mouthWidth:[.8,1.2],mouthY:[.88,1.15],chinLength:[.88,1.15],bodyWidth:[.85,1.12],hairVolume:[.85,1.12]};
const range=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
const hex=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
const c0={skin:'#b97146',hairLight:'#c7924b',hairDark:'#493027',lip:'#a04e56',iris:'#593323',garment:'#201c23',accent:'#d5b078'};
export const glamFinishControls={skinPolish:[.25,1.4],hairShine:[.3,1.6],makeup:[.25,1.5],sequinGloss:[.3,1.6]};
export const newGlamFinish=()=>({mode:'relief',skinPolish:.8,hairShine:1.2,makeup:1.05,sequinGloss:1.2});
export function newGlamRecipe(){return {format:'lightek.glam-art',version:1,source:'original-style',palette:{...c0},controls:Object.fromEntries(Object.keys(glamControls).map(k=>[k,1])),wardrobe:'one-shoulder',hair:'side-wave',seed:14833,finish:newGlamFinish()};}
export function validateGlamRecipe(r){
 if(r?.format!=='lightek.glam-art'||r.version!==1||!['original-style','photo-measured'].includes(r.source)||!r.palette||Object.keys(r.palette).length!==glamColors.length||glamColors.some(k=>!hex(r.palette[k]))||!r.controls||Object.keys(r.controls).length!==Object.keys(glamControls).length||Object.entries(glamControls).some(([k,[a,b]])=>!range(r.controls[k],a,b))||!['one-shoulder','sleeveless'].includes(r.wardrobe)||!['side-wave','short-wave',...(r.components?['crop']:[])].includes(r.hair)||!Number.isInteger(r.seed)||r.seed<0||r.seed>2147483647)throw Error('Invalid glamour art recipe.');
 if(r.components!==undefined)validateComponents(r.components);
 if(r.sculpt!==undefined)validateGlamSculpt(r.sculpt);
 if(r.finish!==undefined&&(!r.finish||r.finish.mode!=='relief'||Object.keys(r.finish).length!==5||Object.entries(glamFinishControls).some(([k,[a,b]])=>!range(r.finish[k],a,b))))throw Error('Invalid glamour finish.');
 if(r.source==='photo-measured'){
   const m=r.measurements;if(!m||Object.keys(m).length!==5||!['eyeDistance','faceWidth','noseHeight','mouthWidth','chinHeight'].every(k=>range(m[k],.02,4)))throw Error('Missing reviewed photo measurements.');
 }
 return r;
}
