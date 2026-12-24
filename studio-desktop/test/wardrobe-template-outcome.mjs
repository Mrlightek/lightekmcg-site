import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D}=require('@napi-rs/canvas');
Object.assign(globalThis,{document:{createElement:()=>createCanvas(1,1)},Image,Path2D});
const {buildWardrobeBase,wardrobeForm,newWardrobeRecipe,extractWardrobe,applyWardrobe,stippleWardrobe,materialScalarMap,stipplePigment,garmentSlots,shoeSlots,validateWardrobe,bodySlots}=await import('../web/wardrobe-template.mjs');
const {validateRig,poseRigForObject}=await import('../web/stage3d-assets.mjs');
const {readProject}=await import('../web/project.mjs');
const out=process.argv[2];mkdirSync(out,{recursive:true});
const preset=JSON.parse(readFileSync(new URL('../web/assets/production/photo-template-preset.json',import.meta.url)));
const recipe=newWardrobeRecipe(preset),base=await buildWardrobeBase(preset,async n=>JSON.parse(readFileSync(new URL("../web/assets/production/wardrobe-body-v1/"+n,import.meta.url)))),source=base.stage3d.objects[0];
const asset=extractWardrobe(source.rig,recipe),clone=JSON.parse(JSON.stringify(asset));
assert.ok(JSON.stringify(asset).length<2_000_000);
const maps=await stippleWardrobe(recipe);assert.deepEqual(maps,await stippleWardrobe(recipe));
const second=await applyWardrobe(source,clone,{pigment:false});
for(const p of source.rig.parts.filter(p=>![...garmentSlots,...shoeSlots].includes(p.name))){
 const q=second.rig.parts.find(v=>v.name===p.name);assert.deepEqual({...q,material:p.material},p);
 assert.deepEqual(second.rig.materials[q.material],source.rig.materials[p.material]);
}
const form=wardrobeForm(base),o=form.stage3d.objects[0];
form.stage3d.objects[0]=await applyWardrobe(o,asset,{pigment:true,shape:true});readProject(form);
const changed=JSON.parse(JSON.stringify(asset));changed.name='Emerald and silver evening';changed.recipe={...changed.recipe,primary:'#123d34',accent:'#d1d7de',shoe:'#c3cbd1',pigment:'#864b30',bodyShape:'longline'};
const variant=wardrobeForm(base);variant.stage3d.objects[0]=await applyWardrobe(variant.stage3d.objects[0],changed,{pigment:true,shape:true});readProject(variant);
assert.notEqual(variant.stage3d.objects[0].rig.materials.at(-3).baseMap,form.stage3d.objects[0].rig.materials.at(-3).baseMap);
const rig=form.stage3d.objects[0].rig;assert.ok(validateRig(rig)>1000);
const a=poseRigForObject(form.stage3d.objects[0],0),b=poseRigForObject(form.stage3d.objects[0],1.2);assert.ok(a.some((p,i)=>p.positions.some((v,j)=>Math.abs(v-b[i].positions[j])>1e-5)));
const invalid={...asset,contract:'different-body'};assert.throws(()=>validateWardrobe(invalid,source.rig));
const save=(n,v)=>writeFileSync(join(out,n),JSON.stringify(v));
save('LS-Wardrobe-Template.ltkwardrobe',asset);save('LS-Wardrobe-Variant.ltkwardrobe',changed);save('LS-Wardrobe-Fitting.ltkstudio',form);save('LS-Wardrobe-Variant.ltkstudio',variant);
for(const [key,channel] of [['roughness',1],['metalness',2]])writeFileSync(join(out,key+'.png'),Buffer.from((await materialScalarMap(maps.surfaceMap,channel)).split(',')[1],'base64'));
for(const [key,url] of Object.entries(maps))writeFileSync(join(out,'cloth-'+key+'.png'),Buffer.from(url.split(',')[1],'base64'));
for(const [key,url] of Object.entries(stipplePigment(recipe)))writeFileSync(join(out,'skin-'+key+'.png'),Buffer.from(url.split(',')[1],'base64'));
let fullActorPreserved=null;if(process.argv[3]){const original=JSON.parse(readFileSync(process.argv[3])).stage3d.objects[0];const fitted=await applyWardrobe(original,asset);for(const p of original.rig.parts.filter(p=>![...garmentSlots,...shoeSlots].includes(p.name))){const q=fitted.rig.parts.find(v=>v.name===p.name);assert.deepEqual({...q,material:p.material},p);assert.deepEqual(fitted.rig.materials[q.material],original.rig.materials[p.material]);}fullActorPreserved=true;}
const receipt={fullActorPreserved,schema:'ls.wardrobe-wdd/1',parts:asset.parts.length,bodyParts:bodySlots.length,triangles:validateRig(rig),deterministicMaps:true,nonWardrobeGeometryAndMaterialsUnchanged:true,actualRigMotion:true,secondBodyShape:true,incompatibleFamilyRejected:true,presetSource:'built-in reviewed scaffolding, no source photo',liveClothPhysics:false};
save('receipt.json',receipt);console.log(JSON.stringify(receipt));
