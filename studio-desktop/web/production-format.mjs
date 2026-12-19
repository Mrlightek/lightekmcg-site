const string=(v,limit)=>typeof v==='string'&&v.trim()&&v.length<=limit;
const finite=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
const jsonObject=v=>v&&typeof v==='object'&&!Array.isArray(v);

export const blankBible=(title='Untitled show')=>({key:'local/show_bible',kind:'show_bible',version:'1.0.0',
  title,body:{series:title,logline:'',characters:[],world:'',visual_motifs:[],style_notes:'',episodes:[]}});

export function readBible(value) {
  if(!jsonObject(value)||(value.kind??value.type)!=='show_bible'||(value.body!==undefined&&!jsonObject(value.body)))
    throw new Error('Choose a show-bible document.');
  const title=value.title??String(value.key??'').split('/').pop().replace(/_/g,' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
  if(!string(title,100)||JSON.stringify(value).length>64_000)throw new Error('A show bible needs a title and must fit within 64 KB.');
  return {...value,kind:'show_bible',title,body:value.body??{}};
}

export function readPack(value){
  if(value?.kind!=='production_template'||!string(value.title,100)||!Array.isArray(value.segments)||
    !value.segments.length||value.segments.length>150||JSON.stringify(value).length>1_000_000)
    throw new Error('Choose a production pack with a title and up to 150 segments.');
  for(const segment of value.segments){
    if(!segment||!string(segment.name,150)||!finite(segment.duration_seconds,1,600)||
      (segment.setup?.coverage!==undefined&&(!Array.isArray(segment.setup.coverage)||segment.setup.coverage.length>48||
        segment.setup.coverage.some(shot=>!shot||!string(shot.name,100)||!finite(shot.start_seconds,0,segment.duration_seconds)||
        !finite(shot.lens,14,135)||!Array.isArray(shot.location)||shot.location.length!==3||!shot.location.every(v=>finite(v,-150,150))))))
      throw new Error('A production segment has invalid timing or camera coverage.');
  }
  return value;
}

export function validateProduction(project){
  if(project.showBible!==undefined)readBible(project.showBible);
  if(project.productionPack!==undefined)readPack(project.productionPack);
  const starter=project.productionStarter;
  if(starter!==undefined){
    const sceneIds=new Set(Array.isArray(project.creativeCanvas?.scenes)?project.creativeCanvas.scenes.map(scene=>scene?.id):[]);
    if(!starter||!string(starter.key,100)||!Number.isInteger(starter.revision)||starter.revision<1||
      !Number.isInteger(starter.episode)||!finite(starter.episode,1,999)||!finite(starter.plannedSeconds,1,60)||
      !['not-required','awaiting-reviewed-source'].includes(starter.recap)||
      !Array.isArray(starter.sections)||!starter.sections.length||starter.sections.length>48||
      starter.sections.some(section=>!section||!sceneIds.has(section.scene)||!['opening','story','closing','score','location'].includes(section.role))||
      new Set(starter.sections.map(section=>section.scene)).size!==starter.sections.length||
      !Array.isArray(starter.reusableSequences)||![0,2].includes(starter.reusableSequences.length)||
      starter.reusableSequences.some((item,index)=>!item||item.role!==['opening','closing'][index]||!string(item.revision,100))||
      !Array.isArray(starter.provenance)||starter.provenance.length>8||
      starter.provenance.some(item=>!string(item,200)))
      throw new Error('The production starter has invalid sequence links or provenance.');
  }
}
