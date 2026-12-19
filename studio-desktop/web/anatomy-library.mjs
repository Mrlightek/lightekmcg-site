// Authored, reusable anatomical geometry profiles. Each is a rest-space
// component, independent of skin, costume, age, and the other side of a face.
const option=(label,values)=>({label,values});
export const anatomyLibrary=Object.freeze({
 jaw:option('Face contour',{classic:{label:'Soft oval'},angular:{label:'Angular jaw'},round:{label:'Round cheeks / chin'},tapered:{label:'Tapered chin'}}),
 eye_l:option('Eye shape',{classic:{label:'Almond',width:1,top:1,bottom:1,tilt:0},round:{label:'Round',width:.91,top:1.75,bottom:1.35,tilt:0},hooded:{label:'Hooded',width:1.12,top:.55,bottom:.9,tilt:1},upturned:{label:'Upturned',width:1.04,top:1.23,bottom:.88,tilt:-3}}),
 eye_r:option('Eye shape',{}),
 brow_l:option('Eyebrow',{classic:{label:'Soft arch',arch:5,thick:1},straight:{label:'Straight',arch:1,thick:1.7},high:{label:'High arch',arch:10,thick:.85},full:{label:'Full',arch:4,thick:2.3}}),
 brow_r:option('Eyebrow',{}),
 nose:option('Nose',{classic:{label:'Balanced bridge',width:1,depth:1,length:1},broad:{label:'Broad rounded',width:1.27,depth:.72,length:.94},slender:{label:'Narrow bridge',width:.73,depth:1.22,length:1.12},button:{label:'Short button',width:.91,depth:.76,length:.73},aquiline:{label:'Prominent bridge',width:.88,depth:1.4,length:1.22}}),
 mouth:option('Lip contour',{classic:{label:'Balanced',width:1,thick:1,bow:1},full:{label:'Full rounded',width:.95,thick:1.45,bow:.77},thin:{label:'Fine lips',width:1.06,thick:.58,bow:.76},wide:{label:'Wide expressive',width:1.23,thick:.85,bow:1.12},bow:{label:'Defined Cupid’s bow',width:.93,thick:1.12,bow:1.75}}),
 ear:option('Ear shape',{classic:{label:'Natural',width:1,height:1},small:{label:'Small',width:.77,height:.79},long:{label:'Long lobe',width:.84,height:1.22},round:{label:'Rounded',width:1.29,height:.9}}),
});
anatomyLibrary.eye_r.values=anatomyLibrary.eye_l.values;anatomyLibrary.brow_r.values=anatomyLibrary.brow_l.values;
const sculpt=(label,x,y)=>({label,cage:Object.fromEntries([['nw',[-x,-y]],['n',[0,-y]],['ne',[x,-y]],['w',[-x,0]],['e',[x,0]],['sw',[-x,y]],['s',[0,y]],['se',[x,y]]])});
const generic={classic:{label:'Natural'},narrow:sculpt('Slender',-.23,0),full:sculpt('Full',.29,0),long:sculpt('Extended',0,.27),compact:sculpt('Compact',-.10,-.22)};
export function partOptions(region){return anatomyLibrary[region]?.values??generic;}
export function partProfile(params,region){return partOptions(region)[params.parts?.[region]??'classic']??partOptions(region).classic;}
export function validateParts(parts,regions){
 if(!parts||typeof parts!=='object'||Array.isArray(parts))throw Error('Invalid anatomical component selection.');
 for(const [region,val] of Object.entries(parts))if(!regions.includes(region)||!Object.prototype.hasOwnProperty.call(partOptions(region),val))throw Error('Unknown anatomical component.');
}
export function partCage(params,id){return partProfile(params,id).cage??{};}
export const bodies={granny:{label:'Elder woman',age:74,height:1.58,build:1.14,frame:'soft',hair:'wrap',hairColor:'#b5aaa0',outfit:'dress',jewellery:'gold',tone:'#885039',parts:{jaw:'classic',eye_l:'hooded',eye_r:'hooded'},dress:'#255f5c'},
 adult:{label:'Adult woman',age:31,height:1.68,build:1,frame:'lean',hair:'locs',hairColor:'#30221d',outfit:'tunic',jewellery:'gold',tone:'#9a5d3b',parts:{jaw:'tapered',nose:'broad',mouth:'full',brow_l:'high',brow_r:'high',eye_l:'upturned',eye_r:'upturned'},dress:'#8e3e56'},
 man:{label:'Adult man',age:39,height:1.86,build:1.13,frame:'athletic',hair:'crop',hairColor:'#292121',outfit:'trousers',jewellery:'none',tone:'#633d2c',parts:{jaw:'angular',nose:'aquiline',mouth:'wide',brow_l:'full',brow_r:'full',eye_l:'hooded',eye_r:'hooded'},dress:'#354b65',beard:'short'},
 child:{label:'Child',age:9,height:1.29,build:.83,frame:'child',hair:'curls',hairColor:'#30221f',outfit:'shorts',jewellery:'none',tone:'#a96b42',parts:{jaw:'round',nose:'button',mouth:'bow',eye_l:'round',eye_r:'round',ear:'small'},dress:'#be7631'}};
