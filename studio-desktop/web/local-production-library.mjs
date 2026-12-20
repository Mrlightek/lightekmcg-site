// Persist reusable recipes in the EXISTING local SQLite Studio resource
// catalog, not browser storage (the native worker uses a new port on launch).
// The saved project remains independent of this catalog; portable files work
// without it. Revision checking prevents silently replacing concurrent edits.
const kinds={anatomy:'anatomy',motion:'animation',effect:'recipe'};
const cache=new Map(),clone=v=>JSON.parse(JSON.stringify(v));
let request=null;
export function configureProductionLibrary(send){request=send;}
const catalogName=kind=>'Lightek production library / '+kind;
function validateCatalog(kind,resource){
 const d=resource?.data;
 if(d?.format!=='lightek.production-library'||d.version!==1||d.category!==kind||!Array.isArray(d.entries)||d.entries.length>64)throw Error('Invalid saved production library.');
 return resource;
}
export async function refreshProductionLibrary(kind){
 if(!request)throw Error('Local resource catalog is unavailable.');
 const result=await request({action:'search',kind:kinds[kind],query:catalogName(kind)});
 if(!Array.isArray(result.resources))throw Error('Local resource catalog did not respond.');
 const item=result.resources.find(r=>r.name===catalogName(kind)&&r.kind===kinds[kind]);
 if(!item){cache.set(kind,null);return [];}
 const {resource}=await request({action:'get',id:item.id});cache.set(kind,validateCatalog(kind,resource));return userLibrary(kind);
}
export function userLibrary(kind){return clone(cache.get(kind)?.data.entries??[]);}
async function write(kind,entries){
 if(entries.length>64)throw Error('Library category is full.');
 const data={format:'lightek.production-library',version:1,category:kind,entries};
 if(JSON.stringify(data).length>1_900_000)throw Error('Catalog exceeds 1.9 MB; export and remove older recipes.');
 const existing=cache.get(kind),fields=existing?{id:existing.id,revision:existing.revision}:{};
 const {resource}=await request({action:'put',kind:kinds[kind],name:catalogName(kind),data,...fields});
 cache.set(kind,validateCatalog(kind,resource));
}
export async function saveLibraryEntry(kind,doc){
 if(!Object.prototype.hasOwnProperty.call(kinds,kind)||!doc||typeof doc.name!=='string'||!doc.name.trim()||doc.name.length>64)throw Error('Enter a reusable library name.');
 await refreshProductionLibrary(kind);
 const entries=userLibrary(kind).filter(v=>v.name!==doc.name);entries.push(clone(doc));await write(kind,entries);
 return clone(doc);
}
export async function removeLibraryEntry(kind,name){
 await refreshProductionLibrary(kind);await write(kind,userLibrary(kind).filter(v=>v.name!==name));
}

export async function characterSourceCatalog(){
 if(!request)throw Error("Local object catalog is unavailable.");
 const result=await request({action:"characterCatalog"});
 if(!Array.isArray(result.resources))throw Error("Character source catalog did not respond.");
 return result.resources;
}

export async function saveCharacterCPURecipe(name,options,sources){
 if(!request)throw Error("Local object catalog is unavailable.");
 return request({action:"put",kind:"recipe",name,data:{options,sources}});
}

export async function localCharacterStills(){
 if(!request)throw Error("Local object catalog is unavailable.");
 return (await request({action:"search",kind:"still",query:""})).stills;
}
export async function fetchCharacterStill(id){
 return request({action:"get",id,include_image:true});
}
export async function generateCharacterStill(id){
 const result=await request({action:"generate",id});
 if(!result.ok||!result.still?.uuid)throw Error(result.message||"The optional local model generator is not ready.");
 return result.still;
}

export async function fetchOriginalCharacterTemplate(){
 if(!request)throw Error("Local object catalog is unavailable.");
 return (await request({action:"characterRigTemplate",id:"chibi:character:original-sample"})).resource;
}
