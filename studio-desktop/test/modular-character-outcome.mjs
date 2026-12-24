import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Image=Image;globalThis.Path2D=Path2D;
const {compileGlamCharacter,newGlamRecipe,validateGlamRecipe}=await import('../web/glam-character.mjs');
const {newComponents,bodyProfiles,selectBody,componentAsset,applyComponent,componentKinds}=await import('../web/character-components.mjs');
const {drawChibi,chibiArtSources,chibiMatrices,validateChibiRig}=await import('../web/chibi-rig.mjs');
const {defaultRig,blankProject,readProject,validateActor}=await import('../web/project.mjs');
const out=process.argv[2];if(!out)throw Error('Choose an evidence folder.');mkdirSync(out,{recursive:true});
const base={...newGlamRecipe(),components:newComponents()};
const copy=x=>JSON.parse(JSON.stringify(x)),hash=x=>createHash('sha256').update(x).digest('hex'),png=x=>Buffer.from(x.split(',')[1],'base64'),save=(name,x)=>writeFileSync(join(out,name),x);
const img=async src=>{const im=new Image();im.src=src;await im.decode();return im;};
const parts=x=>new Map(x.rig.parts.map(p=>[p.name,p]));
const results=[];
const variations=[
 ['feminine-petite','evening','heels','side-wave','#201c23','#333c4d','#b69146'],
 ['feminine-classic','cocktail','boots','short-wave','#5a2754','#333c4d','#572a27'],
 ['feminine-full','casual','sneakers','side-wave','#296c78','#343956','#e8e1ce'],
 ['masculine-slim','casual','sneakers','crop','#425f75','#323744','#e5dbce'],
 ['masculine-athletic','formal','loafers','crop','#263c58','#26354b','#75452d'],
 ['masculine-broad','street','boots','crop','#666035','#23282b','#332424'],
];
function customize(v){
 const [body,outfit,shoe,hair,garment,bottomColor,shoeColor]=v,r=copy(base);selectBody(r,body);
 Object.assign(r.components,{outfit,shoes:shoe,bottomColor,shoeColor,jewelry:body.startsWith('feminine'),lashes:body.startsWith('feminine')});
 r.hair=hair;r.palette.garment=garment;
 if(body.startsWith('masculine')){r.components.faceShape='angular';r.palette.hairLight='#573823';r.palette.hairDark='#221814';r.palette.lip='#925949';r.controls.eyeSize=.88;r.controls.headWidth=1.09;r.controls.chinLength=1.10;r.finish.makeup=.25;}
 return r;
}
const sheet=createCanvas(1440,1500),ctx=sheet.getContext('2d');ctx.fillStyle='#171c24';ctx.fillRect(0,0,1440,1500);ctx.font='bold 27px sans-serif';ctx.fillStyle='#f4f6fa';ctx.fillText('Lightek Studio · native modular character compiler',30,45);
ctx.font='17px sans-serif';ctx.fillStyle='#a9b6c7';ctx.fillText('Six reusable body profiles · independent wardrobe, shoes, face and hair',30,76);
for(let i=0;i<variations.length;i++){
 const recipe=customize(variations[i]),res=await compileGlamCharacter(recipe),p=parts(res),col=i%3,row=Math.floor(i/3),x=20+col*480,y=105+row*690;
 validateChibiRig(res.rig);
 assert.deepEqual(res.rig.meta.glamRecipe,recipe);
 assert.ok(p.has('shoe_l')&&p.has('shoe_r')&&p.has('head')&&p.has('torso'));
 assert.ok(res.rig.bones.find(b=>b.name==='shoe_l').parent==='foot_l');
 assert.ok(p.has('dress_skirt')===['evening','cocktail'].includes(recipe.components.outfit));
 if(p.has('trouser_upper_l'))assert.equal(res.rig.bones.find(b=>b.name==='trouser_upper_l').parent,'leg_l');
 if(p.has('trouser_waist')){const waist=p.get('trouser_waist'),tmp=createCanvas(1024,1536),wg=tmp.getContext('2d');wg.drawImage(await img(waist.art),waist.x,waist.y,waist.w,waist.h);assert.ok([900,925,943,949].every(y=>wg.getImageData(520,y,1,1).data[3]>245),'waist gap');}
 const mapping=chibiMatrices(res.rig,1.25);assert.ok(mapping.get('shoe_l').every(Number.isFinite));
 const images=new Map();for(const art of chibiArtSources(res.rig))images.set(art,await img(art));
 const motion=createCanvas(512,768);drawChibi(motion.getContext('2d'),res.rig,images,512,768,1.25);
 const rest=createCanvas(512,768);drawChibi(rest.getContext('2d'),res.rig,images,512,768,0);
 assert.notEqual(hash(motion.toBuffer('image/png')),hash(rest.toBuffer('image/png')));
 save(recipe.components.body+'.png',png(res.art));save(recipe.components.body+'-motion.png',motion.toBuffer('image/png'));
 ctx.fillStyle='#242d3b';ctx.fillRect(x,y,440,660);ctx.drawImage(await img(res.art),x+15,y+8,410,615);
 ctx.fillStyle='#fff';ctx.font='bold 18px sans-serif';ctx.fillText(bodyProfiles[recipe.components.body].label,x+17,y+634);ctx.fillStyle='#a9b6c7';ctx.font='15px sans-serif';ctx.fillText(recipe.components.outfit+' · '+recipe.components.shoes,x+17,y+655);
 results.push({recipe,res});
 console.log(recipe.components.body,res.receipt.parts+' layers');
}
save('LS-Modular-Character-Review.png',sheet.toBuffer('image/png'));
const a=results[0],b=results[4],before=parts(a.res);
let swapped=applyComponent(a.recipe,componentAsset(b.recipe,'clothes'),validateGlamRecipe);
swapped=applyComponent(swapped,componentAsset(b.recipe,'shoes'),validateGlamRecipe);
const changed=await compileGlamCharacter(swapped),after=parts(changed);
const stable=[...before.keys()].filter(n=>!/^dress_|^sleeve_|^shoe_|^earring_|^necklace|^nose_ring/.test(n));
for(const k of stable){assert.ok(after.has(k),k);assert.deepEqual(before.get(k),after.get(k),'Independent layer changed '+k);}
assert.notEqual(hash(png(before.get('shoe_l').art)),hash(png(after.get('shoe_l').art)));
assert.ok(after.has('shirt')&&!after.has('dress_skirt'));
const transferred=applyComponent(b.recipe,componentAsset(a.recipe,'clothes'),validateGlamRecipe);
const fitted=await compileGlamCharacter(transferred);assert.notEqual(parts(fitted).get('dress_skirt').w,before.get('dress_skirt').w,'Same outfit must fit different body widths');
const exported=componentKinds.map(kind=>componentAsset(a.recipe,kind));
for(const asset of exported){save(asset.kind+'.ltkcomponent',JSON.stringify(asset,null,2));assert.deepEqual(applyComponent(a.recipe,JSON.parse(readFileSync(join(out,asset.kind+'.ltkcomponent'))),validateGlamRecipe),a.recipe);}
assert.throws(()=>applyComponent(a.recipe,{...exported[3],values:{...exported[3].values,outfit:'unknown'}},validateGlamRecipe),/Invalid/);
const actor={id:'modular-demo',name:'Modular character',art:changed.art,mouth:[.5,.24],mouthWidth:.12,voice:'warm',x:.5,depth:1.05,rig:defaultRig(),chibiRig:changed.rig,layerMode:'depth'};
validateActor(actor);const project=blankProject({title:'Modular character motion'});project.duration=3;project.actors=[actor];project.shots=[{id:'master',name:'Master',start:0,focal:35,target:actor.id}];readProject(project);
save('LS-Modular-Character.ltkactor',JSON.stringify({format:'lightek.actor',version:1,character:actor}));
save('LS-Modular-Character.ltkstudio',JSON.stringify(project));save('swap-before.png',png(a.res.art));save('swap-after.png',png(changed.art));save('reused-outfit.png',png(fitted.art));
const review=createCanvas(1200,700),g=review.getContext('2d');g.fillStyle='#171c24';g.fillRect(0,0,1200,700);g.fillStyle='#fff';g.font='bold 24px sans-serif';g.fillText('Same face and hair · outfit transferred from another body',24,35);
for(const [i,[label,art]] of [['Original',a.res.art],['Clothes & shoes swapped',changed.art],['Same dress on broader body',fitted.art]].entries()){g.drawImage(await img(art),i*400+0,54,400,600);g.font='18px sans-serif';g.fillStyle='#f6f7fb';g.fillText(label,i*400+22,682);}
save('LS-Component-Reuse-Review.png',review.toBuffer('image/png'));
const receipt={schema:'ls.modular-character/1',renderProvider:'Canvas2D / native LS painter',profiles:results.map(({recipe,res})=>({profile:recipe.components.body,outfit:recipe.components.outfit,shoes:recipe.components.shoes,parts:res.receipt.parts,bones:res.receipt.bones,imageSHA256:hash(png(res.art))})),stableLayers:stable,componentRoundTrips:exported.length,wardrobeFittedAcrossBodyWidths:true,shoeParentVerified:true,animatedFrames:results.length,actorAndProjectValidated:true,limitations:'Authored 2D/2.5D stylized plates; not photographic likeness or 3D reconstruction.'};
save('receipt.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
