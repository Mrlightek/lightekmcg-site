import {bodies,partOptions,validateParts} from './anatomy-library.mjs';
import {anatomyRegions,validateAnatomy,updateAnatomy} from './human-anatomy.mjs';
import {humanSurfaceLayers,validateSurface} from './human-surface.mjs';
import {cloneComposition,validateComposition,connectComposition,evaluateComposition} from './typed-composition.mjs';

// Reusable, versioned human character component inputs. All fields feed the
// same local painter/rig compiler, whether edited through nodes or another UI.
const range=(label,min,max,step,value)=>({kind:'range',label,min,max,step,value});
const color=(label,value)=>({kind:'color',label,value});
const choice=(label,values,value)=>({kind:'select',label,values,value});
export const humanComponents={
 body:{title:'Body & proportions',port:'body',fields:{
    height:range('Height (m)',1.05,2.10,.01,1.58),build:range('Body fullness',.82,1.23,.01,1.14),
    lean:range('Posture',-4,4,.1,1.3),frame:choice('Body frame',[['soft','Soft mature'],['lean','Lean'],['athletic','Broad shoulders'],['child','Child proportions']],'soft')}},
 face:{title:'Face & age',port:'face',fields:{
    age:range('Age',6,90,1,74),cheeks:range('Cheek fullness',.8,1.2,.01,1.06),jaw:range('Jaw width',.85,1.15,.01,1.04),
    eyes:range('Eye aperture',.78,1.18,.01,.88),iris:color('Iris colour','#51382b'),nose:range('Nose width',.78,1.28,.01,1.08),
    lips:range('Lip fullness',.78,1.25,.01,1.02),beard:choice('Facial hair',[['none','None'],['short','Close beard'],['goatee','Goatee']],'none')}},
 skin:{title:'Skin & materials',port:'skin',fields:{
    tone:color('Base complexion','#885039'),warmth:range('Warm undertone',0,1,.02,.62),
    texture:range('Skin detail',0,1,.02,.66)}},
 hair:{title:'Hair & headwear',port:'hair',fields:{
    style:choice('Hair style',[['wrap','Headwrap & silver temples'],['bun','Silver natural bun'],['curls','Natural curls'],['crop','Close-cropped'],['locs','Shoulder-length locs'],['bald','Bald']],'wrap'),
    hair:color('Hair color','#b5aaa0'),wrap:color('Headwrap color','#ae492e'),wrapPattern:choice('Headwrap weave',[['madras','Madras-inspired check'],['woven','Woven stripe'],['solid','Solid cotton']],'madras'),
    detail:range('Hair / fabric detail',0,1,.05,.85)}},
 wardrobe:{title:'Wardrobe',port:'wardrobe',fields:{
    outfit:choice('Silhouette',[['dress','Long dress'],['tunic','Tunic & trousers'],['trousers','Shirt & trousers'],['shorts','Shirt & shorts']],'dress'),dress:color('Garment colour','#255f5c'),accent:color('Textile accent','#d3af6b'),
    pattern:choice('Textile',[['botanical','Botanical print'],['stripe','Woven stripe'],['solid','Solid cotton'],['regalia','Gold inlay'],['tailored','Evening jacket'],['concert','Concert gown']],'botanical'),
    jewellery:choice('Jewellery',[['gold','Gold earrings'],['none','None']],'gold')}},
 light:{title:'Dimensional lighting',port:'light',fields:{
    key:color('Key light','#ffce97'),fill:color('Shadow tint','#384267'),
    strength:range('Key intensity',.2,1,.02,.76),rim:range('Rim intensity',0,1,.02,.42)}},
 motion:{title:'Rig & performance',port:'motion',fields:{
    pace:range('Performance pace',.65,1.35,.05,.85),energy:range('Motion amplitude',.3,1,.05,.55)}}
};
const fieldsDefault=type=>Object.fromEntries(Object.entries(humanComponents[type].fields).map(([k,v])=>[k,v.value]));
function validateFields(type,p){
  const fields=humanComponents[type].fields;
  const optional={body:['frame'],face:['beard'],wardrobe:['outfit']}[type]??[];
  const allowed=new Set([...Object.keys(fields),...(['face','body'].includes(type)?['parts','geometry']:[]),...(['face','body','hair','wardrobe'].includes(type)?['surface']:[])]);
  if(Object.keys(p).some(k=>!allowed.has(k)))throw Error('Unknown character component parameter.');
  if(p.surface!==undefined)validateSurface(type,p.surface);
  if(p.geometry!==undefined)validateAnatomy(type,p.geometry);
  if(p.parts!==undefined)validateParts(p.parts,anatomyRegions.filter(r=>r.group===type).map(r=>r.id));
  for(const [k,f] of Object.entries(fields)){
    if(p[k]===undefined&&optional.includes(k))continue;
    const v=p[k];
    if(f.kind==='range'?typeof v!=='number'||!Number.isFinite(v)||v<f.min||v>f.max:
       f.kind==='color'?typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v):
       !f.values.some(([id])=>id===v))throw Error('Invalid '+f.label+'.');
  }
}
export const humanTypes=Object.freeze({
  ...Object.fromEntries(Object.entries(humanComponents).map(([id,c])=>[id,{inputs:{},outputs:{value:'human.'+c.port},
    validate:p=>validateFields(id,p),evaluate:p=>({value:{...fieldsDefault(id),...p}})}])),
  assemble:{inputs:Object.fromEntries(Object.keys(humanComponents).map(k=>[k,'human.'+k])),
    outputs:{character:'human.rig'},validate:p=>{if(Object.keys(p).length)throw Error('Invalid output parameters.');},
    evaluate:(_,inputs)=>({character:inputs})}
});
export const humanGraphKind='lightek.character-composition';
export function newHumanGraph(template='granny'){
  const nodes=Object.keys(humanComponents).map((type,i)=>({id:type,type,params:fieldsDefault(type),position:[16,16+i*76]}));
  nodes.push({id:'assemble',type:'assemble',params:{},position:[265,184]});
  const b=bodies[template];if(!b)throw Error('Unknown character foundation.');
  const get=type=>nodes.find(n=>n.type===type).params;
  Object.assign(get('body'),{height:b.height,build:b.build,frame:b.frame,lean:template==='granny'?1.3:0});
  Object.assign(get('face'),{age:b.age,beard:b.beard??'none',parts:{...b.parts}});
  Object.assign(get('hair'),{style:b.hair,hair:b.hairColor});
  Object.assign(get('skin'),{tone:b.tone,texture:template==='granny'?.66:.42});
  Object.assign(get('wardrobe'),{outfit:b.outfit,jewellery:b.jewellery,dress:b.dress,pattern:template==='granny'?'botanical':'solid'});
  return {format:humanGraphKind,version:1,appearance:'painted',template,nodes,edges:Object.keys(humanComponents).map(type=>
    ({from:{node:type,port:'value'},to:{node:'assemble',port:type}}))};
}
export function validateHumanGraph(doc,complete=false){
  if(doc?.format!==humanGraphKind||!Object.prototype.hasOwnProperty.call(bodies,doc.template))throw Error('Choose a version 1 human character composition.');
  if(doc.appearance!==undefined&&!['painted','cinematic'].includes(doc.appearance))throw Error('Unknown character rendering profile.');
  if(doc.skinMap!==undefined){
    const m=doc.skinMap;
    if(!m||m.version!==1||m.material!=='skin'||!Number.isInteger(m.size)||m.size<16||m.size>128||
        typeof m.detail!=='string'||m.detail.length!==4*m.size*m.size||!/^[A-Za-z0-9+/]+$/.test(m.detail)||
        !Array.isArray(m.pigment)||m.pigment.length!==3||!m.pigment.every(x=>Number.isInteger(x)&&x>=0&&x<=255))
      throw Error('Invalid skin detail texture.');
  }
  if(doc.librarySelections!==undefined&&(!Array.isArray(doc.librarySelections)||doc.librarySelections.length>9||
    doc.librarySelections.some(r=>!r||!['hair','outfits','accessories','backgrounds','expressions','skin','eyes','motions','poses'].includes(r.category)||
      typeof r.id!=='string'||r.id.length>120||typeof r.key!=='string'||r.key.length>80||typeof r.name!=='string'||r.name.length>120||
      typeof r.prompt!=='string'||r.prompt.length>500||!r.source||!['project','commit','object','version'].every(k=>typeof r.source[k]==='string'&&r.source[k].length<=80)||
      !['native-adaptation','recipe-only'].includes(r.fidelity))||
    new Set(doc.librarySelections.map(r=>r.category)).size!==doc.librarySelections.length))throw Error('Invalid library source selection.');
  validateComposition(doc,humanTypes,{complete,outputId:'assemble'});
  if(doc.nodes.filter(n=>n.type==='assemble').length!==1||!doc.nodes.some(n=>n.id==='assemble'&&n.type==='assemble'))
    throw Error('A character composition needs one rig output.');
  if(doc.nodes.length>32)throw Error('Too many character component variants.');
  return doc;
}
export const evaluateHumanGraph=doc=>{validateHumanGraph(doc,true);return evaluateComposition(doc,humanTypes,'assemble').character;};
export function humanEdit(doc,id,field,value){
  const next=cloneComposition(doc),node=next.nodes.find(n=>n.id===id);
  if(!node||!Object.prototype.hasOwnProperty.call(humanComponents[node.type]?.fields??{},field))throw Error('Select an editable component.');
  node.params[field]=value;return validateHumanGraph(next);
}
export function humanConnect(doc,source,port){
  return validateHumanGraph(connectComposition(doc,humanTypes,source?{node:source,port:'value'}:null,{node:'assemble',port}));
}
// A blank composition is an editable incomplete graph, never a fake render.
export function emptyHumanGraph(template='granny'){
  const next=newHumanGraph(template);
  next.nodes=next.nodes.filter(n=>n.type==='assemble');next.edges=[];
  return validateHumanGraph(next);
}
export function addHumanComponent(doc,type,params){
  if(!Object.prototype.hasOwnProperty.call(humanComponents,type))throw Error('Select a character component.');
  const next=cloneComposition(doc),base=newHumanGraph(doc.template).nodes.find(n=>n.type===type);
  let id=type,suffix=2;while(next.nodes.some(n=>n.id===id))id=type+'_'+suffix++;
  let top=16;while(next.nodes.some(n=>n.type!=='assemble'&&Math.abs(n.position[0]-16)<205&&Math.abs(n.position[1]-top)<70))top+=76;
  const n={id,type,params:cloneComposition(params??base.params),position:[16,top]};
  next.nodes.push(n);return {doc:validateHumanGraph(next),id};
}
export function addHumanVariant(doc,id){
  const node=doc.nodes.find(n=>n.id===id);
  if(!node||node.type==='assemble')throw Error('Select a source component to duplicate.');
  return addHumanComponent(doc,node.type,node.params);
}
export function removeHumanNode(doc,id){
  const next=cloneComposition(doc),node=next.nodes.find(n=>n.id===id);
  if(!node||node.type==='assemble')throw Error('Keep the character output in the graph.');
  next.nodes=next.nodes.filter(n=>n.id!==id);next.edges=next.edges.filter(e=>e.from.node!==id&&e.to.node!==id);
  return validateHumanGraph(next);
}
export function moveHumanNode(doc,id,x,y){
  const next=cloneComposition(doc),node=next.nodes.find(n=>n.id===id);
  if(!node)throw Error('Unknown component.');
  node.position=[Math.max(0,Math.min(4096,x)),Math.max(0,Math.min(4096,y))];return validateHumanGraph(next);
}

// Route direct on-art edits into the connected source node, preserving variants.
export function humanEditAnatomy(doc,id,handle,delta=[0,0]){
 const region=anatomyRegions.find(r=>r.id===id);if(!region)throw Error('Unknown anatomical region.');
 const next=cloneComposition(doc),source=next.edges.find(e=>e.to.node==='assemble'&&e.to.port===region.group)?.from.node;
 const node=next.nodes.find(n=>n.id===source);if(!node)throw Error('Connect '+region.group+' to edit its geometry.');
 node.params.geometry=updateAnatomy(node.params.geometry,id,handle,delta);
 if(!Object.keys(node.params.geometry).length)delete node.params.geometry;
 return validateHumanGraph(next);
}

export function humanSetPart(doc,id,profile,geometry){
 const region=anatomyRegions.find(r=>r.id===id);if(!region||!Object.prototype.hasOwnProperty.call(partOptions(id),profile))throw Error('Unknown anatomical component.');
 const next=cloneComposition(doc),source=next.edges.find(e=>e.to.node==='assemble'&&e.to.port===region.group)?.from.node,node=next.nodes.find(n=>n.id===source);
 if(!node)throw Error('Connect '+region.group+' first.');
 (node.params.parts??={})[id]=profile;
 if(geometry!==undefined){if(geometry===null)delete node.params.geometry?.[id];else (node.params.geometry??={})[id]=cloneComposition(geometry);}
 return validateHumanGraph(next);
}

// Upgrading existing recipes is explicit and undoable; saved artwork is not
// silently regenerated by opening a project.
export function humanAppearance(doc,appearance){
 const next=cloneComposition(doc);next.appearance=appearance;return validateHumanGraph(next);
}

// Surface authoring is a transaction on the connected typed source.
export function humanSurfaceEdit(doc,layer,stroke){
 const group=humanSurfaceLayers[layer]?.[0];if(!group)throw Error('Choose a surface layer.');
 const next=cloneComposition(doc),source=next.edges.find(e=>e.to.node==='assemble'&&e.to.port===group)?.from.node,node=next.nodes.find(n=>n.id===source);
 if(!node)throw Error('Connect the '+group+' component to paint it.');
 const surface=(node.params.surface??={});
 if(stroke===null){delete surface[layer];if(!Object.keys(surface).length)delete node.params.surface;}
 else (surface[layer]??=[]).push(cloneComposition(stroke));
 return validateHumanGraph(next);
}
