import {decodeLayer} from './chibi-layered.mjs';
import {templateCoverage,validateTemplateProfile,validateTemplatePreset,validateFaceMorphs,validateTemplateAdaptation} from './photo-template.mjs';
import {builtinPhotoTemplates} from './photo-template-profile.mjs';
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const words=v=>[...new Map(v.split(',').map(s=>s.trim()).filter(Boolean).map(s=>[s.toLowerCase(),s])).values()];
export function searchBuiltins(query='',category=''){
 const q=query.trim().toLowerCase().split(/\s+/);return builtinPhotoTemplates.filter(t=>(!category||t.category===category)&&q.every(w=>[t.name,t.wardrobe,...t.keywords].join(' ').toLowerCase().includes(w)));
}
export async function builtinTemplateArt(template){
 const im=new Image();im.src=template.url;await im.decode();const c=canvas(im.naturalWidth,im.naturalHeight);c.getContext('2d').drawImage(im,0,0);return c.toDataURL('image/png');
}
export async function templatePackage({art,profile,preset,faceMorphs,adaptation={},metadata,variantOf=null}){
 validateTemplateProfile(profile);preset=validateTemplatePreset(preset);faceMorphs=validateFaceMorphs(faceMorphs);adaptation=validateTemplateAdaptation(adaptation);
 const im=await decodeLayer(art),[w,h]=profile.design;if(Math.abs(im.naturalWidth/im.naturalHeight-w/h)>.025)throw Error('Artwork and profile aspect ratios must match.');
 const ratio=Math.min(1,220/Math.max(im.naturalWidth,im.naturalHeight)),c=canvas(Math.round(im.naturalWidth*ratio),Math.round(im.naturalHeight*ratio));c.getContext('2d').drawImage(im,0,0,c.width,c.height);
 const name=metadata.name.trim(),wardrobe=metadata.wardrobe.trim(),description=metadata.description.trim(),keywords=words(metadata.keywords);
 if(!name||name.length>90||!wardrobe||wardrobe.length>120||description.length>600||keywords.length>20||keywords.some(v=>v.length>40))throw Error('Enter a name, wardrobe and up to 20 short keywords.');
 // Intake photo, guide, sampled colors and generated rig are NOT library
 // dependencies. Original template artwork and authored profile are sufficient.
 // Drop imported descriptive photo paths and original intake swatch values.
 const {source_intake,...portablePreset}=preset;
 return {schema:'lightek.photo-template-package/1',name,category:templateCoverage(profile),wardrobe,description,keywords,art,thumbnail:c.toDataURL('image/png'),profile,preset:portablePreset,faceMorphs,adaptation,variantOf};
}
export async function verifyTemplatePackage(p){
 if(p?.schema!=='lightek.photo-template-package/1')throw Error('Choose an LS illustration template package.');
 return templatePackage({art:p.art,profile:p.profile,preset:p.preset,faceMorphs:p.faceMorphs,adaptation:p.adaptation??{},metadata:{name:p.name,wardrobe:p.wardrobe,description:p.description,keywords:p.keywords.join(',')},variantOf:p.variantOf??null});
}
