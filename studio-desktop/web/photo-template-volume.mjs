// Deterministic 3D template adapter. The raster illustration template and
// volumetric template are separate authoring assets, not a reconstructed
// three-dimensional model of the raster artwork.
import {newGlamRecipe,glamControls} from './glam-schema.mjs';
import {glamourVolumeProject} from './glam-volume.mjs';
import {validateRig,poseRigForObject} from './stage3d-assets.mjs';
import {validateTemplatePreset} from './photo-template.mjs';
const limit=(k,x)=>Math.max(glamControls[k][0],Math.min(glamControls[k][1],x));
const scaleRGB=(hex,f)=>'#'+[1,3,5].map(i=>Math.min(255,Math.round(parseInt(hex.slice(i,i+2),16)*f)).toString(16).padStart(2,'0')).join('');
export async function compileTemplateVolume(preset,intake,id='photo-template-volume',name='Photo palette · 3D evening dress'){
 const {proportion_sliders:s}=validateTemplatePreset(preset),p=intake.swatches,recipe=newGlamRecipe();
 recipe.palette={...recipe.palette,skin:p.skin_tone.display,hairLight:scaleRGB(p.hair_base.display,1.28),hairDark:scaleRGB(p.hair_base.display,.47),garment:p.dress_primary.display,accent:p.dress_accent.display,lip:p.lip_tone.display};
 recipe.controls.headWidth=limit('headWidth',s.head_scale/1.65);
 recipe.controls.eyeSize=limit('eyeSize',s.eye_scale/1.35);
 recipe.controls.chinLength=limit('chinLength',1+(s.jaw_width-.5)*.25);
 recipe.controls.hairVolume=limit('hairVolume',s.hair_volume/1.25);
 const doc=await glamourVolumeProject(recipe,id,name);
 const object=doc.stage3d.objects[0],rig=object.rig;
 const boneScales={torso:[1,Math.max(.9,Math.min(1.1,s.torso_length/.85)),1],thigh_L:[1,Math.max(.8,Math.min(1.2,s.leg_length/.72)),1],thigh_R:[1,Math.max(.8,Math.min(1.2,s.leg_length/.72)),1]};
 for(const [joint,scale] of Object.entries(boneScales)){const n=rig.nodes.find(n=>n.name===joint);if(!n||n.matrix)throw Error('Template has no compatible TRS joint: '+joint);n.scale=scale;}
 // MaterialX payloads use AP1; LS native stage material RGB is linear
 // Rec.709 for rendering. Use the matching converted swatch, not AP1
 // triples interpreted as sRGB. Material texture maps remain template art.
 for(const m of rig.materials)if(/warm metal|polished gold/i.test(m.name??'')){m.base=[...p.metal_gold.rec709,1];m.metallic=1;m.roughness=.18;}
 object.clip=0;validateRig(rig);
 const posed=poseRigForObject(object,0);let min=Infinity,max=-Infinity;
 for(const part of posed)for(let i=1;i<part.positions.length;i+=3){min=Math.min(min,part.positions[i]);max=Math.max(max,part.positions[i]);}
 if(!Number.isFinite(min)||!(max>min))throw Error('Invalid morphed template extent.');
 rig.fit.bottom=(min-rig.fit.center[1])/rig.fit.size;
 doc.duration=8;doc.shots=[0,45,90,180].map((azimuth,i)=>({...doc.shots[0],id:'template-view-'+i,name:'Template view '+azimuth,start:i*2,focal:48,camera3d:{azimuth,elevation:2,distance:3.8,targetX:0,targetY:object.height*.51,targetZ:0}}));
 doc.reconstruction.photoTemplate={schema:'photo-template-volume/1',source:'photo swatches + native evening dress rig',photoPixelsCopied:0,templateId:'stylized_chibi_v1',actualControls:recipe.controls,boneScales,unsupported:['heel_height_cm'],colorProvider:intake.colorProvider,artistic:'requires human review',surfaces:'inferred template, not measured hidden anatomy'};
 return doc;
}
