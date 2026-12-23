// Exercises the real artistic finish, not an image or benchmark score mock.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const {createCanvas,Image,Path2D}=createRequire(import.meta.url)('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Image=Image;globalThis.Path2D=Path2D;
const {compileGlamCharacter,validateGlamRecipe}=await import('../web/glam-character.mjs');
const {newGlamFinish}=await import('../web/glam-schema.mjs');
const output=process.argv[2];if(!output)throw Error('Choose evidence directory');
const recipe=JSON.parse(readFileSync(join(output,'recipe.json'))),fresh=JSON.parse(readFileSync(join(output,'rig.chibirig')));
assert.deepEqual(recipe.finish,newGlamFinish());
assert.throws(()=>validateGlamRecipe({...recipe,finish:{...recipe.finish,skinPolish:80}}),/Invalid glamour finish/);
assert.throws(()=>validateGlamRecipe({...recipe,finish:{...recipe.finish,mode:'unknown'}}),/Invalid glamour finish/);
const classic=JSON.parse(JSON.stringify(recipe));delete classic.finish;
const v1=await compileGlamCharacter(classic);
assert.equal(v1.receipt.finish,'classic');
assert.equal(v1.rig.parts.length,fresh.parts.length);
assert.deepEqual(v1.rig.bones,fresh.bones);
assert.equal(v1.rig.meta.glamRecipe.finish,undefined);
const png=x=>Buffer.from(x.split(',')[1],'base64'),hash=x=>createHash('sha256').update(png(x)).digest('hex');
const map=r=>new Map(r.parts.map(p=>[p.name,hash(p.art)]));
const old=map(v1.rig),now=map(fresh);
const changed=[...now.keys()].filter(n=>now.get(n)!==old.get(n));
for(const n of ['head','eye_l','eye_r','mouth','nose','hair_back','hair_front','hair_curl','dress_bodice','dress_skirt','sleeve_upper_l'])assert.ok(changed.includes(n),'unchanged refinement '+n);
// Change actual artistic controls and exercise the renderer again.
const high={...recipe,finish:{mode:'relief',skinPolish:1.4,hairShine:.4,makeup:.25,sequinGloss:.3}},altered=await compileGlamCharacter(high),alt=map(altered.rig);
for(const n of ['head','eye_l','hair_front','dress_bodice'])assert.notEqual(alt.get(n),now.get(n),'finish control did not change '+n);
assert.equal(alt.get('leg_l'),now.get('leg_l'),'finish controls unexpectedly changed leg art');
assert.deepEqual(altered.rig.bones,fresh.bones);
writeFileSync(join(output,'classic.png'),png(v1.art));writeFileSync(join(output,'finish-variant.png'),png(altered.art));
// Backward compatibility check when the exact previous local actor is available.
let legacyExact=null;
if(process.env.GLAM_LEGACY_ACTOR){
 const prev=JSON.parse(readFileSync(process.env.GLAM_LEGACY_ACTOR)).character;
 assert.deepEqual(prev.chibiRig.meta.glamRecipe,classic);
 const prevMap=map(prev.chibiRig);
 const mismatches=[...old.keys()].filter(n=>old.get(n)!==prevMap.get(n));
 assert.deepEqual(mismatches,[],'classic plates changed');
 legacyExact=true;
}
const receipt={technical:'pass',finish:'analytic-relief',classicRecipeAccepted:true,classicExact:legacyExact,changedParts:changed,finishControlsRender:true,boneHierarchyPreserved:true,sourcePixelsCopied:0,artistic:'human comparison required; no cinematic-quality claim'};
writeFileSync(join(output,'finish-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
