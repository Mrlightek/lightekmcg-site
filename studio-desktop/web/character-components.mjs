// Native, versioned components. Geometry is fitted to the shared rest-space
// body and skeleton at compile time, not stretched from a finished portrait.
export const bodyProfiles=Object.freeze({
 'feminine-petite':{label:'Feminine · petite',width:.85,shape:'curved'},
 'feminine-classic':{label:'Feminine · classic',width:1,shape:'curved'},
 'feminine-full':{label:'Feminine · full',width:1.12,shape:'curved'},
 'masculine-slim':{label:'Masculine · slim',width:.88,shape:'straight'},
 'masculine-athletic':{label:'Masculine · athletic',width:1.04,shape:'straight'},
 'masculine-broad':{label:'Masculine · broad',width:1.12,shape:'straight'}
});
export const outfits=Object.freeze({'evening':'Gold-leaf evening dress','cocktail':'Sleeveless cocktail dress','casual':'T-shirt & trousers','formal':'Tailored suit','street':'Jacket & trousers'});
export const shoes=Object.freeze({'heels':'Gold strap heels','sneakers':'Sneakers','loafers':'Loafers','boots':'Ankle boots'});
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const color=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
export function newComponents(){return {body:'feminine-classic',outfit:'evening',shoes:'heels',bottomColor:'#333c4d',shoeColor:'#bd9450',jewelry:true,lashes:true,faceShape:'soft'};}
export function validateComponents(c){
 if(!c||Object.keys(c).length!==8||!own(bodyProfiles,c.body)||!own(outfits,c.outfit)||!own(shoes,c.shoes)||!color(c.bottomColor)||!color(c.shoeColor)||typeof c.jewelry!=='boolean'||typeof c.lashes!=='boolean'||!['soft','angular'].includes(c.faceShape))throw Error('Invalid character component recipe.');
 return c;
}
export function selectBody(recipe,body){
 if(!own(bodyProfiles,body))throw Error('Unknown body profile.');
 recipe.components.body=body;recipe.controls.bodyWidth=bodyProfiles[body].width;return recipe;
}
export const faceKeys=['headWidth','eyeSize','eyeSpacing','noseWidth','noseY','mouthWidth','mouthY','chinLength'];
export const componentKinds=['body','face','hair','clothes','shoes'];
// Components are stored as small portable recipes; no source photo or pixels.
export function componentAsset(r,kind){
 const c=validateComponents(r.components);
 const values={
  body:{body:c.body,width:r.controls.bodyWidth},
  face:{controls:Object.fromEntries(faceKeys.map(k=>[k,r.controls[k]])),skin:r.palette.skin,iris:r.palette.iris,lip:r.palette.lip,lashes:c.lashes,shape:c.faceShape},
  hair:{style:r.hair,volume:r.controls.hairVolume,light:r.palette.hairLight,dark:r.palette.hairDark},
  clothes:{outfit:c.outfit,top:r.palette.garment,bottom:c.bottomColor,accent:r.palette.accent,jewelry:c.jewelry},
  shoes:{style:c.shoes,color:c.shoeColor}
 };
 if(!componentKinds.includes(kind))throw Error('Unknown component type.');
 return {format:'lightek.character-component',version:1,kind,values:values[kind]};
}
export function applyComponent(r,asset,validate){
 if(asset?.format!=='lightek.character-component'||asset.version!==1||!componentKinds.includes(asset.kind)||!asset.values)throw Error('Invalid component asset.');
 const result=JSON.parse(JSON.stringify(r)),c=result.components,v=asset.values;
 if(!c)throw Error('Choose a modular character first.');
 if(asset.kind==='body'){c.body=v.body;result.controls.bodyWidth=v.width;}
 if(asset.kind==='face'){for(const k of faceKeys)result.controls[k]=v.controls?.[k];Object.assign(result.palette,{skin:v.skin,iris:v.iris,lip:v.lip});c.lashes=v.lashes;c.faceShape=v.shape;}
 if(asset.kind==='hair'){result.hair=v.style;result.controls.hairVolume=v.volume;Object.assign(result.palette,{hairLight:v.light,hairDark:v.dark});}
 if(asset.kind==='clothes'){Object.assign(c,{outfit:v.outfit,bottomColor:v.bottom,jewelry:v.jewelry});Object.assign(result.palette,{garment:v.top,accent:v.accent});}
 if(asset.kind==='shoes'){c.shoes=v.style;c.shoeColor=v.color;}
 return validate(result);
}
