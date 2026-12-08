import {validCaptionStyle} from './captions.mjs';
import {isChunkQuality} from './chunk-quality.mjs';
import {directorPrompt} from './storyboard-camera.mjs';

export const identityFields=[
  ['name','Name'],['role','Role / archetype'],['age','Age'],['build','Build / proportions'],
  ['skin','Skin tone'],['face','Facial features'],['hair','Hair'],['wardrobe','Signature wardrobe']
];
export const actingFields=[
  ['demeanor','Demeanor'],['timing','Comedic / dramatic timing'],['gestures','Signature expressions and gestures']
];
export const styleFields=[
  ['render','Render style'],['lighting','Lighting'],['framing','Lens and framing rules'],['negative','Negative constraints']
];
export const views=[
  ['front','Front Full-Body'],['side','Side / 3-Quarter Full-Body'],['close','Close-Up Portrait'],['sheet','Multi-View Character Sheet']
];
export const aspects=['9:16','16:9','4:5','1:1','2.39:1'];
export const presets={
  drama:{name:'Ultra-Photorealistic Live-Action Micro-Drama',aspect:'9:16',
    render:'Photoreal live action. Natural skin texture, realistic materials, subtle grain.',
    lighting:'Motivated practicals and directional soft light. Preserve skin tone and natural contrast.',
    framing:'Eye-level 35–85 mm coverage. Keep faces within the vertical safe area and maintain eyelines.',
    negative:'No toon shading, exaggerated anatomy, waxy skin, wardrobe changes, or inconsistent faces.'},
  spoof:{name:'Stylized 3D Animated Comedy / Spoof',aspect:'16:9',
    render:'Stylized 3D animation. Clear silhouettes, expressive faces, and tactile materials.',
    lighting:'Readable key, soft fill, and restrained rim. Keep facial expressions legible.',
    framing:'24–50 mm for physical comedy. Use close-ups for reaction beats and preserve screen direction.',
    negative:'No photoreal skin rendering, character redesigns, accidental costume swaps, or stiff expressions.'},
  custom:{name:'Custom style',aspect:'16:9',render:'',lighting:'',framing:'',negative:''}
};
export const voicePresets=[['warm','Warm'],['clear','Clear'],['full','Lower & Fuller']];
export const bibleLimit=8, characterLimit=24, libraryBytes=50_000_000;
export const dataBytes=data=>Math.floor(data.slice(data.indexOf(',')+1).length*3/4);
const uid=value=>typeof value==='string'&&/^[a-zA-Z0-9-]{1,60}$/.test(value);
const text=(value,max)=>typeof value==='string'&&value.length<=max;
const own=(record,key)=>Object.prototype.hasOwnProperty.call(record,key);
const assetData=/^data:(image\/(?:png|jpeg|webp)|audio\/[a-z0-9.+-]+);base64,[A-Za-z0-9+/]+={0,2}$/;
export const activeBible=project=>project.seriesBibles?.profiles.find(profile=>profile.id===project.seriesBibles.active);
export const bibleForActor=(project,actor)=>activeBible(project)?.characters.find(entry=>entry.actor===actor);
export const assetPath=(entry,slot)=>'characters/'+entry.id+'/'+slot;
const blankFields=fields=>Object.fromEntries(fields.map(([key])=>[key,'']));

export function newBible(id,name,preset){
  const {name:label,...style}=presets[preset];
  return {id,name:name||label,preset,style,locked:true,characters:[]};
}

export function newBibleCharacter(id,actor){
  return {id,actor:actor?.id??'',identity:{...blankFields(identityFields),name:actor?.name??'New character'},
    acting:blankFields(actingFields),locked:false,views:{},voice:{preset:actor?.voicePreset??(actor?.voice==='deep'?'full':'warm'),
      warmth:0,presence:0,air:0,pitch:0,rate:1}};
}

export function profilePaths(profile){
  return [...new Set(profile.characters.flatMap(entry=>[
    ...Object.values(entry.views),...(entry.voice.reference?[entry.voice.reference]:[])
  ]))];
}

const validRegion=value=>Array.isArray(value)&&value.length===4&&value.every(Number.isFinite)&&
  value[0]>=0&&value[1]>=0&&value[2]>0&&value[3]>0&&value[0]+value[2]<=1.000001&&value[1]+value[3]<=1.000001;
const validRegions=(items,keys)=>items===undefined||(items&&typeof items==='object'&&!Array.isArray(items)&&
  Object.entries(items).every(([key,value])=>keys.includes(key)&&validRegion(value)));

export function validateBibleLibrary(library){
  if(library===undefined)return;
  const invalid=()=>{throw new Error('The series bible library has an invalid profile, character, or asset.');};
  if(!library||!Array.isArray(library.profiles)||library.profiles.length>bibleLimit||
    !library.assets||typeof library.assets!=='object'||Array.isArray(library.assets)||
    (library.active!==null&&!library.profiles.some(profile=>profile?.id===library.active))||
    new Set(library.profiles.map(profile=>profile?.id)).size!==library.profiles.length)invalid();
  const fields=(record,keys,max)=>record&&keys.every(([key])=>text(record[key],max));
  const references=new Map(),characterIds=new Set();
  for(const profile of library.profiles){
    if(!profile||!uid(profile.id)||!text(profile.name,100)||!profile.name.trim()||!own(presets,profile.preset)||
      typeof profile.locked!=='boolean'||(profile.captionStyle!==undefined&&!validCaptionStyle(profile.captionStyle))||(profile.videoBackend!==undefined&&!['headless_blender','pluggable_ai_video'].includes(profile.videoBackend))||(profile.videoQuality!==undefined&&!isChunkQuality(profile.videoQuality))||!fields(profile.style,styleFields,900)||!aspects.includes(profile.style.aspect)||
      !Array.isArray(profile.characters)||profile.characters.length>characterLimit||
      new Set(profile.characters.map(entry=>entry?.id)).size!==profile.characters.length)invalid();
    const linked=new Set();
    for(const entry of profile.characters){
      if(!entry||!uid(entry.id)||characterIds.has(entry.id)||!text(entry.actor,100)||(entry.actor&&linked.has(entry.actor))||
        typeof entry.locked!=='boolean'||!fields(entry.identity,identityFields,400)||!entry.identity.name.trim()||
        !fields(entry.acting,actingFields,400)||!entry.views||typeof entry.views!=='object'||Array.isArray(entry.views)||
        !entry.voice||!voicePresets.some(([key])=>key===entry.voice.preset)||
        !['warmth','presence','air','pitch'].every(key=>Number.isFinite(entry.voice[key])&&Math.abs(entry.voice[key])<=12)||
        !Number.isFinite(entry.voice.rate)||entry.voice.rate<.65||entry.voice.rate>1.5)invalid();
      characterIds.add(entry.id);
      if(entry.actor)linked.add(entry.actor);
      for(const [slot,path] of Object.entries(entry.views)){
        if(!views.some(([key])=>key===slot)||path!==assetPath(entry,slot))invalid();
        references.set(path,'image/');
      }
      if((entry.sheetLayout!==undefined&&(entry.sheetLayout!=='studio-three-panel'||!entry.views.sheet))||
        (entry.visemeView!==undefined&&!views.some(([key])=>key===entry.visemeView))||
        !validRegions(entry.uvRegions,views.map(([key])=>key))||!validRegions(entry.visemeRegions,[...'ABCDEFGHX']))invalid();
      if(entry.rigSource!==undefined&&entry.rigSource!==entry.views.close)invalid();
      if(entry.voice.reference!==undefined){
        if(entry.voice.reference!==assetPath(entry,'voice'))invalid();
        references.set(entry.voice.reference,'audio/');
      }
    }
  }
  let bytes=0;
  for(const [path,kind] of references){
    const asset=library.assets[path];
    if(!asset||typeof asset.data!=='string'||!asset.data.startsWith('data:'+kind)||!assetData.test(asset.data))invalid();
    bytes+=dataBytes(asset.data);
  }
  if(Object.keys(library.assets).some(key=>!references.has(key)))invalid();
  if(bytes>libraryBytes)throw new Error('The series bible assets exceed the 50 MB project limit.');
}

export function portableBible(library,profile){
  const assets=Object.fromEntries(profilePaths(profile).map(path=>[path,library.assets[path]]));
  return {format:'lightek.show-profile',version:1,profile,assets};
}

export function taggedBibleEntries(profile,block){
  return profile.characters.filter(entry=>block.castTags?.[profile.id]?.includes(entry.id));
}

export function compileBibleScene(project,block,shot,seconds){
  const profile=activeBible(project);
  if(!profile)throw new Error('Choose a Series / Show Profile before compiling a prompt.');
  const characters=taggedBibleEntries(profile,block);
  const speaker=profile.characters.find(entry=>entry.actor&&entry.actor===block.actor)?.identity.name
    ??project.actors.find(actor=>actor.id===block.actor)?.name;
  const describe=(fields,record)=>fields.filter(([key])=>record[key].trim()).map(([key,label])=>label+': '+record[key].trim());
  const cast=characters.map(entry=>[...describe(identityFields,entry.identity),...describe(actingFields,entry.acting)].join('\n'));
  const dialogue=block.text.trim();
  const prompt=[
    'SERIES: '+profile.name,'Aspect ratio: '+profile.style.aspect,
    ...describe(styleFields.filter(([key])=>key!=='negative'),profile.style),
    ...(cast.length?['\nCHARACTERS',cast.join('\n\n')]:[]),
    '\nSCENE','Camera: '+shot.name+' ('+shot.focal+' mm)','Duration: '+Number(seconds.toFixed(3))+' s',
    ...directorPrompt(block),
    ...(block.action?.trim()?['Action: '+block.action.trim()]:[]),
    ...(dialogue?['Dialogue'+(speaker?' — '+speaker:'')+': '+dialogue]:[]),
    ...describe(styleFields.filter(([key])=>key==='negative'),profile.style)
  ].join('\n');
  return {profile,characters,prompt};
}
