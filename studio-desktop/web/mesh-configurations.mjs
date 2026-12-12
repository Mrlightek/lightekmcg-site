import {buildNose,noseFields} from './mesh-nose.mjs';
import {automationDefaults} from './mesh-trace-automation.mjs';
import {buildHead,contourDimensions,headDimensions,headSurfaceControls} from './mesh-head.mjs';
import {constructionFields} from './mesh-trace-construction.mjs';
import {traceSurfaceDefaults} from './mesh-trace-surface.mjs';
import {modelingPrimitives} from './mesh-primitives.mjs';

const hasOwn=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);

const headFields=[...headDimensions,...headSurfaceControls].map(([key])=>key);
const ringFields=contourDimensions.map(([key])=>key);
const noseKeys=[...noseFields.map(([key])=>key),'local','asymmetry'];
const traceFields=constructionFields.map(([key])=>key);
const toolFields=['primitive','size','height','segments','latitude','subdivisions','smoothing','loft-samples','loft-caps'];
const knownFields=(fields,name)=>fields.includes(name);
export const modelingToolFields=toolFields;
export const configurationPresets=['Low','Medium','High'];
const validName=name=>typeof name==='string'&&name.trim()===name&&name.length>0&&name.length<=48;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const compact=(values,parent)=>Object.fromEntries(Object.entries(values).filter(([key,value])=>!equal(value,parent[key])));
const pick=(source,keys)=>Object.fromEntries(keys.map(key=>[key,source[key]]));
const sheetsOf=mesh=>mesh.workplanes?.planes??[];

function validParameter(key,value){
  const [group,a,b,c,other]=key.split('.');
  if(other!==undefined)return false;
  switch(group){
    case 'nose':return b===undefined&&noseKeys.includes(a)&&
      (['local','asymmetry'].includes(a)?typeof value==='boolean':Number.isFinite(value));
    case 'trace':return knownFields(traceFields,a)&&b===undefined&&Number.isFinite(value);
    case 'head':
      if(a==='ring')return /^[0-6]$/.test(b)&&
        (knownFields(ringFields,c)?Number.isFinite(value):c==='relationship'&&validRecord(value));
      return b===undefined&&(a==='structure'?validRecord(value):knownFields(headFields,a)&&Number.isFinite(value));
    case 'sheet':return /^\d+$/.test(a)&&/^\d+$/.test(b)&&hasOwn(automationDefaults,c)&&Number.isFinite(value);
    case 'surface':
      return b===undefined&&hasOwn(traceSurfaceDefaults,a)&&typeof value===typeof traceSurfaceDefaults[a]&&
        (typeof value==='string'?value.length<=32:Number.isFinite(value));
    case 'tool':
      return b===undefined&&toolFields.includes(a)&&
        (a==='primitive'?typeof value==='string'&&hasOwn(modelingPrimitives,value):
         a==='loft-caps'?typeof value==='boolean':Number.isFinite(value));
    default:return false;
  }
}

function validRecord(value){
  if(value===null)return true;
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const fields=['symmetry','transitions','surfaceAsymmetry','asymmetric','tilt','anchor','minWidth','maxWidth',
    'fixed','fixedProfile','neighbor','offset'];
  return Object.entries(value).every(([key,item])=>fields.includes(key)&&
    (typeof item==='boolean'||Number.isFinite(item)||(typeof item==='string'&&item.length<=16)||
      (Array.isArray(item)&&item.length<=4&&item.every(Number.isFinite))));
}

const validated=new WeakSet();
export function validateModelConfigurations(value){
  if(value===undefined)return;
  if(!value||!Array.isArray(value.entries)||value.entries.length>16)
    throw new Error('Invalid model configurations.');
  if(validated.has(value))return;
  const names=new Set();
  for(const entry of value.entries){
    if(!entry||!validName(entry.name)||names.has(entry.name)||!(entry.parent===null||validName(entry.parent))||
      !entry.values||typeof entry.values!=='object'||Array.isArray(entry.values))
      throw new Error('Invalid model configuration.');
    names.add(entry.name);
    if(Object.keys(entry.values).length>1024||Object.entries(entry.values).some(([key,v])=>!validParameter(key,v)))
      throw new Error('Invalid model configuration parameter.');
  }
  if(value.active!==null&&!names.has(value.active))throw new Error('The active model configuration is missing.');
  for(const entry of value.entries)resolveModelConfiguration(value,entry.name);
  validated.add(value);
}

export function resolveModelConfiguration(configurations,name){
  const visited=new Set(),chain=[];
  while(name!==null){
    if(visited.has(name))throw new Error('Model configurations cannot inherit in a cycle.');
    const entry=configurations.entries.find(item=>item.name===name);
    if(!entry)throw new Error('A parent model configuration is missing.');
    visited.add(name);chain.push(entry.values);name=entry.parent;
  }
  return Object.assign({},...chain.reverse());
}

export function modelParameters(mesh){
  const values={};
  const assign=(prefix,source)=>{
    for(const [key,value] of Object.entries(source))if(value!==undefined)values[prefix+key]=value;
  };
  if(mesh.construction)assign('trace.',pick(mesh.construction.params,traceFields));
  if(mesh.traceSurface)assign('surface.',pick({...traceSurfaceDefaults,...mesh.traceSurface},Object.keys(traceSurfaceDefaults)));
  if(mesh.configurationTools)assign('tool.',pick(mesh.configurationTools,toolFields));
  if(mesh.nose)assign('nose.',pick(mesh.nose,noseKeys));
  if(mesh.head){
    assign('head.',{...pick(mesh.head,headFields),structure:mesh.head.structure??null});
    mesh.head.rings.forEach((ring,i)=>assign('head.ring.'+i+'.',{...pick(ring,ringFields),relationship:ring.relationship??null}));
  }
  for(const plane of sheetsOf(mesh))for(const [layer,sheet] of Object.entries(plane.sheets??{})){
    assign('sheet.'+plane.id+'.'+layer+'.',pick({...automationDefaults,...sheet.tracingSettings},Object.keys(automationDefaults)));
  }
  return values;
}

export function storeModelConfiguration(mesh,name,parent,values=modelParameters(mesh)){
  if(!validName(name))throw new Error('Enter a configuration name up to 48 characters.');
  const old=mesh.configurations??{active:null,entries:[]};
  const inherited=resolveModelConfiguration(old,parent);
  const entry={name,parent,values:compact(values,inherited)};
  const entries=old.entries.some(item=>item.name===name)?
    old.entries.map(item=>item.name===name?entry:item):[...old.entries,entry];
  const configurations={active:name,entries};
  validateModelConfigurations(configurations);
  return {...mesh,configurations};
}

export function trackModelConfiguration(previous,next){
  const config=previous?.configurations;
  if(!config?.active||next.configurations!==config)return next;
  const before=modelParameters(previous),after=modelParameters(next);
  const changed=compact(after,before);
  if(!Object.keys(changed).length)return next;
  const entry=config.entries.find(item=>item.name===config.active);
  const inherited=resolveModelConfiguration(config,entry.parent);
  const updated={...entry,values:compact({...entry.values,...changed},inherited)};
  const configurations={...config,entries:config.entries.map(item=>item===entry?updated:item)};
  validateModelConfigurations(configurations);
  return {...next,configurations};
}

export function presetModelParameters(mesh,name){
  const index=configurationPresets.indexOf(name);
  if(index<0)throw new Error('Choose a detail preset.');
  const values=modelParameters(mesh);
  const preset={
    'trace.samples':[24,48,64],'trace.subdivisions':[0,1,1],'trace.smoothing':[.18,.12,.026],
    'nose.samples':[16,24,40],'nose.subdivisions':[1,1,1],'nose.smoothing':[.15,.2,.26],'nose.local':[false,false,false],
    'head.samples':[16,24,36],'head.subdivisions':[0,1,1],'head.smoothing':[.22,.35,.32],
    'surface.interpolation':[1.25,1,.45],
    'tool.segments':[12,24,48],'tool.latitude':[6,12,24],'tool.subdivisions':[0,1,2],
    'tool.loft-samples':[16,24,48],
    resolution:[128,256,640],precision:[.65,1,1.75],simplify:[1.4,1,.65],detail:[22,17,11],
    connect:[0,3,5],density:[.85,1,1.8],dotSize:[1.4,1,.65],pointDensity:[.7,1,1.6]
  };
  for(const key of Object.keys(values)){
    const choice=preset[key]??(key.startsWith('sheet.')?preset[key.split('.').pop()]:null);
    if(choice)values[key]=choice[index];
  }
  return values;
}

const section=(values,prefix)=>Object.fromEntries(Object.entries(values)
  .filter(([key])=>key.startsWith(prefix)).map(([key,value])=>[key.slice(prefix.length),value]));

export async function activateModelConfiguration(mesh,name,rebuildSheet,selectParameters=values=>values){
  const configs=mesh.configurations;
  const values=selectParameters(resolveModelConfiguration(configs,name));
  let next={...mesh,configurations:{...configs,active:name}};
  if(mesh.head){
    const settings=Object.fromEntries([...headFields,'structure'].flatMap(key=>
      hasOwn(values,'head.'+key)?[[key,values['head.'+key]??undefined]]:[]));
    const rings=mesh.head.rings.map((ring,i)=>{
      const changes=section(values,'head.ring.'+i+'.');
      return {...ring,...changes,...(changes.relationship===null?{relationship:undefined}:{})};
    });
    next={...next,...buildHead({...mesh.head,...settings,rings})};
  }
  if(mesh.nose)next=buildNose({...mesh.nose,...section(values,'nose.')},next);
  if(mesh.construction){
    const params={...mesh.construction.params,...section(values,'trace.')};
    if(!equal(params,mesh.construction.params))next.construction={...mesh.construction,params};
  }
  if(mesh.traceSurface)next.traceSurface={...mesh.traceSurface,...section(values,'surface.')};
  if(mesh.workplanes){
    const planes=[];
    // Decode changed sheets one at a time to bound working memory.
    for(const plane of sheetsOf(mesh)){
      let updated=plane;
      for(const [layer,sheet] of Object.entries(plane.sheets??{})){
        const original={...automationDefaults,...sheet.tracingSettings};
        const settings={...original,...section(values,'sheet.'+plane.id+'.'+layer+'.')};
        if(!equal(settings,original)){
          const rebuilt=await rebuildSheet(sheet,settings);
          updated={...updated,sheets:{...updated.sheets,[layer]:rebuilt}};
        }
      }
      planes.push(updated);
    }
    if(planes.some((plane,i)=>plane!==mesh.workplanes.planes[i]))next.workplanes={...mesh.workplanes,planes};
  }
  const tools=section(values,'tool.');
  if(Object.keys(tools).length)next.configurationTools={...mesh.configurationTools,...tools};
  return next;
}

export const cameraDetailBands=['wide','medium','close','extreme'];
export function defaultModelCameraDetail(topology){
  const config=topology?.configurations;
  if(!config?.entries.length||!(topology.construction||topology.head||topology.nose))return null;
  const exact=name=>config.entries.find(entry=>entry.name.toLowerCase()===name)?.name;
  const low=exact('low')??config.active??config.entries[0].name;
  const medium=exact('medium')??low,high=exact('high')??medium;
  const extreme=config.entries.find(entry=>/\bhigh\b.*\bregion\b/i.test(entry.name))?.name??high;
  return {mode:'manual',manual:'',pin:'none',wide:low,medium,close:high,extreme};
}

export function validateModelCameraDetail(object){
  const settings=object.cameraDetail;
  if(settings===undefined)return;
  if(!settings||!object.topology?.configurations?.entries.length||
    !['manual','camera'].includes(settings.mode)||!['none','object','region'].includes(settings.pin))
    throw new Error('Invalid camera detail settings.');
  const names=object.topology.configurations.entries.map(entry=>entry.name);
  if(settings.manual!==''&&!names.includes(settings.manual)||
    cameraDetailBands.some(key=>!names.includes(settings[key])))
    throw new Error('Choose saved model configurations for camera detail.');
  const link=object.topology.construction;
  if(settings.mode==='camera'&&settings.pin==='region'&&link){
    const values=resolveModelConfiguration(object.topology.configurations,settings.extreme);
    if(!(values['sheet.'+link.plane+'.'+link.layer+'.focusSize']>0))
      throw new Error('Choose an extreme close configuration with a detail region before pinning it.');
  }
}
