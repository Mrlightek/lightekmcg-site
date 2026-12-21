// Explicit adapters from the versioned source library to the native graph.
// Selecting a source never turns a text recipe into nonexistent geometry.
import {humanEdit,validateHumanGraph} from './human-character-graph.mjs';
import {cloneComposition} from './typed-composition.mjs';
export function applyCharacterSource(graph,entry){
 const data=entry?.data;
 if(!data||typeof data.category!=='string'||!entry.lomSource)throw Error('Select a versioned character source.');
 const next=cloneComposition(graph),native=data.native;
 let target=null,result=next;
 if(native){
   target=next.edges.find(e=>e.to.port===native.node)?.from.node;
   if(!target)throw Error('Connect a '+native.node+' component first.');
   for(const [field,value] of Object.entries(native.parameters))result=humanEdit(result,target,field,value);
 }
 // Recipe references are portable; material values remain editable and do not
 // mutate the catalog. Store snapshots so a later source revision is explicit.
 result.librarySelections=(result.librarySelections??[]).filter(r=>r.category!==data.category);
 result.librarySelections.push({id:entry.id,category:data.category,key:data.key,name:entry.name,prompt:data.prompt,
     source:entry.lomSource,definition:data.source,appliedNode:target,fidelity:native?'native-adaptation':'recipe-only'});
 return validateHumanGraph(result);
}
export function selectedCPUOptions(graph,seed=31057){
 const keys={hair:'hair',outfits:'outfit',accessories:'accessories',backgrounds:'bg',expressions:'expression',skin:'skin',eyes:'eyes',poses:'pose'};
 const opts={seed,width:512,height:768,transparent:true};
 for(const choice of graph.librarySelections??[])if(keys[choice.category])opts[keys[choice.category]]=choice.key;
 return opts;
}
