import {mountFilmStage} from "./film-stage.mjs";
// The editor is a working projection of a durable LOM revision.
// Serialize writes, reject stale revisions, and never discard an unsaved draft.
export class ObjectSession {
  constructor(send,read,validate,onSaved,onError){
    Object.assign(this,{send,read,validate,onSaved,onError,record:null,pending:Promise.resolve(),generation:0,saved:0,timer:null});
  }
  changed(){
    this.generation++;
    clearTimeout(this.timer);
    this.timer=setTimeout(()=>this.flush().catch(this.onError),450);
  }
  async flush(force=false){
    clearTimeout(this.timer);this.timer=null;
    const job=async()=>{
      if(!force&&this.generation===this.saved)return this.record;
      const generation=this.generation,document=this.validate(this.read());
      // Freeze the projection before the HTTP request; later edits get another revision.
      const body=JSON.parse(JSON.stringify(document));
      const result=await this.send(this.record?{action:'commit',project:this.record.id,revision:this.record.revision,document:body}:{action:'import',document:body});
      this.record=result.project;this.saved=generation;
      if(this.generation===generation)this.onSaved(this.record);
      return this.record;
    };
    const result=this.pending.then(job);
    this.pending=result.catch(()=>{});
    return result;
  }
  async bind(document,record=null){
    await this.flush();
    clearTimeout(this.timer);
    const next=record??(await this.send({action:'import',document:this.validate(document)})).project;
    while(this.generation!==this.saved)await this.flush();
    this.record=next;this.generation=0;this.saved=0;
    return next;
  }
  async recover(){
    clearTimeout(this.timer);await this.pending;
    if(this.generation===this.saved)return;
    const generation=this.generation,document=JSON.parse(JSON.stringify(this.validate(this.read())));
    const result=await this.send({action:'import',document});
    this.record=result.project;this.saved=generation;
    if(this.generation===generation)this.onSaved(this.record);
  }
  reset(){clearTimeout(this.timer);this.record=null;this.generation=0;this.saved=0;}
}

export function installObjectBrowser({send,current,open,flush,recover,exportCopy,report,validate,downloadFile}){
  const button=document.createElement('button');
  button.type='button';button.id='lom-projects';button.textContent='My projects';
  document.getElementById('open').before(button);
  const dialog=document.createElement('dialog');dialog.id='lom-browser';dialog.setAttribute('aria-label','Local projects and objects');
  dialog.innerHTML='<div class="lom-head"><div><h2>My projects</h2><p>Stored locally in Lightek Object Engine</p></div><button data-lom="close">Close</button></div><div class="lom-actions"><button data-lom="import">Import project file</button><button data-lom="copy">Export project copy</button><button data-lom="refresh">Refresh</button><button data-lom="film">Film stage template</button><button data-lom="film-assets">Import film assets</button><button data-lom="film-anatomy">Refine anatomy</button><button data-lom="recover" hidden>Save unsaved draft separately</button></div><div class="lom-layout"><nav aria-label="Stored projects" class="lom-projects"></nav><section class="lom-detail"><h3>Choose a project</h3></section></div><p class="lom-status" role="status" aria-live="polite"></p>';
  document.body.append(dialog);
  // AppKit WKWebView on the Intel Big Sur baseline predates native dialog.
  if(!dialog.showModal){
    dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');
    dialog.style.position='fixed';dialog.style.top='50%';dialog.style.left='50%';
    dialog.style.transform='translate(-50%,-50%)';dialog.style.zIndex='10000';dialog.style.margin='0';
    dialog.hidden=true;
    dialog.showModal=()=>{dialog.hidden=false;dialog.setAttribute('open','');};
    dialog.close=()=>{dialog.hidden=true;dialog.removeAttribute('open');};
  }
  const style=document.createElement('style');
  style.textContent='#lom-browser{width:min(960px,92vw);height:min(690px,88vh);padding:22px;background:#101b2b;color:#e2ebf8;border:1px solid #36516b;border-radius:12px;box-shadow:0 20px 80px #0009}#lom-browser::backdrop{background:#050910bf}#lom-browser h2,#lom-browser h3{margin:0 0 8px}#lom-browser p{margin:4px 0;color:#a4b7cd}#lom-browser button,#lom-browser input,#lom-browser select{font:inherit}#lom-browser button{cursor:pointer}#lom-browser .lom-head{display:flex;justify-content:space-between;align-items:center}#lom-browser .lom-actions{display:flex;gap:8px;margin:16px 0;flex-wrap:wrap}#lom-browser .lom-layout{display:grid;grid-template-columns:minmax(180px,28%) 1fr;gap:18px;height:calc(100% - 160px);min-height:0}#lom-browser .lom-projects,#lom-browser .lom-detail{overflow:auto;min-width:0}#lom-browser .lom-projects button,#lom-browser .lom-objects button{text-align:left;display:block;width:100%;margin:4px 0;white-space:normal;overflow-wrap:anywhere}#lom-browser .lom-projects button[aria-current=true]{border-color:#70bcfc;background:#19344e}#lom-browser .lom-filter,#lom-browser .lom-controls{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}#lom-browser .lom-fields label{display:grid;grid-template-columns:1fr 2fr;gap:10px;margin:8px 0;align-items:center}#lom-browser .lom-fields input{width:100%;min-width:0}#lom-browser .lom-status{margin-top:12px;overflow-wrap:anywhere}#lom-browser .lom-links{padding-left:18px;overflow-wrap:anywhere}#lom-browser small{display:block;color:#93abc6}';
  document.head.append(style);
  const nav=dialog.querySelector('.lom-projects'),detail=dialog.querySelector('.lom-detail'),status=dialog.querySelector('.lom-status');
  let selected=null, busy=false, filter='',search='',offset=0;
  const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
  const msg=t=>status.textContent=t;
  const run=fn=>async()=>{if(busy)return;busy=true;try{await fn();}catch(e){msg(e.message);report(e);}finally{busy=false;}};
  const btn=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=run(fn);return b;};
  const call=(action,extra={})=>send({action,project:selected.id,...extra});
  async function list(prefer=current()?.id){
    const {projects}=await send({action:'list'});nav.replaceChildren();
    for(const p of projects){
      const b=btn(p.title,async()=>{selected=p;filter='';search='';offset=0;await list(p.id);});
      b.append(el('small',p.kind+' · revision '+p.revision));b.setAttribute('aria-current',String(p.id===prefer));nav.append(b);
    }
    selected=projects.find(p=>p.id===prefer)??projects[0]??null;
    if(selected)await objects();else detail.replaceChildren(el('p','Create or import a production to begin.'));
  }
  async function objects(){
    const result=await call('query',{type:filter,query:search,offset,limit:100});
    const history=await call('history');selected=history.project;
    detail.replaceChildren(el('h3',selected.title),el('p',selected.kind+' · revision '+selected.revision+' · '+result.total+' matching objects'));
    const controls=el('div',undefined,'lom-controls');
    if(['Studio.Project','Editorial.Sequence','Narrative.Series'].includes(selected.kind)){
      controls.append(btn('Open production',async()=>{const data=await call('open');await open(data);dialog.close();}));
      controls.append(btn('Create variation',async()=>{const title=prompt('Name this independent variation',selected.title+' · variation');if(!title)return;const data=await call('fork',{revision:selected.revision,title});await list(data.project.id);msg('Independent variation created.');}));
      if(result.types.some(t=>t.type==='Composition.Procedure'))controls.append(btn('Procedural composition',composition));
      if(history.canUndo){
        controls.append(btn('Undo revision',async()=>{const data=await call('undo',{revision:selected.revision});if(current()?.id===selected.id)await open(data);await list(data.project.id);msg('Previous revision restored.');}));
      }
      if(history.redo)controls.append(btn('Redo revision',async()=>{const data=await call('redo',{revision:selected.revision});if(current()?.id===selected.id)await open(data);await list(data.project.id);msg('Revision reapplied.');}));
    }
    detail.append(controls);
    if(selected.kind==='Studio.Project'){
      const snapshot=await call('open');
      if(snapshot.document.filmScene)mountFilmStage({host:detail,send,record:snapshot.project,document:snapshot.document,flush,open,current,report,downloadFile});
    }
    const filters=el('div',undefined,'lom-filter'),types=el('select');types.setAttribute('aria-label','Object type');types.append(new Option('All object types',''));
    for(const t of result.types)types.append(new Option(t.type+' ('+t.count+')',t.type));
    types.value=filter;types.onchange=run(async()=>{filter=types.value;offset=0;await objects();});
    const input=el('input');input.type='search';input.placeholder='Find an object';input.value=search;input.setAttribute('aria-label','Find an object');
    const find=btn('Find',async()=>{search=input.value;offset=0;await objects();});input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();find.click();}};
    filters.append(types,input,find);detail.append(filters);
    const items=el('div',undefined,'lom-objects');for(const item of result.objects){const b=btn(item.name,()=>inspect(item.id));b.append(el('small',item.type));items.append(b);}detail.append(items);
    const pages=el('div',undefined,'lom-controls');
    if(offset)pages.append(btn('Previous',async()=>{offset=Math.max(0,offset-100);await objects();}));
    if(result.total>offset+100)pages.append(btn('Next',async()=>{offset+=100;await objects();}));detail.append(pages);
  }
  async function composition(){
    const state=await call('readGraph'),graph=JSON.parse(JSON.stringify(state.graph));
    selected=state.project;
    detail.replaceChildren(btn('Back to objects',objects),el('h3',graph.name),el('p','Typed dependency graph · edit parameters or input connections and preview the actual evaluation.'));
    const cards=el('div',undefined,'lom-objects');
    const controls=el('div',undefined,'lom-controls');
    let draft=null;
    const review=el('section');const code=el('textarea');code.value=state.program;code.rows=12;code.setAttribute('aria-label','Lightek source');code.style.width='100%';code.style.boxSizing='border-box';code.style.fontFamily='monospace';
    const clear=()=>{draft=null;review.replaceChildren();};
    code.oninput=()=>{clear();};
    for(const node of graph.nodes){
      const card=el('section');card.style.cssText='padding:12px;margin:8px 0;border:1px solid #36516b;border-radius:8px;background:#142339';
      card.append(el('h3',node.id),el('small',node.type));
      for(const [port,from] of Object.entries(node.inputs)){
        const label=el('label','Input · '+port),input=el('select');input.setAttribute('aria-label',node.id+' '+port);
        for(const n of graph.nodes.filter(x=>x.id!==node.id))input.append(new Option(n.id+' · '+n.type,n.id));
        input.value=from;input.onchange=()=>{node.inputs[port]=input.value;clear();};label.append(input);card.append(label);
      }
      const label=el('label','Parameters'),params=el('textarea');params.rows=node.type==='Object.Source'?4:3;params.value=JSON.stringify(node.params,null,2);params.setAttribute('aria-label',node.id+' parameters');params.style.width='100%';
      params.oninput=()=>{clear();};node._read=()=>JSON.parse(params.value);label.append(params);card.append(label);
      if(node.type==='Object.Source')card.append(btn('Preview source rebase',async()=>{
        const history=await send({action:'history',project:node.params.project});
        const commit=prompt('Source commit (leave the latest to rebase onto it)',history.project.head);if(!commit)return;
        const request={action:'previewRebase',revision:selected.revision,node:node.id,sourceCommit:commit};
        const result=await call(request.action,request);showReview(result,{...request,action:'applyRebase'});
      }));
      cards.append(card);
    }
    function showReview(result,request){
      validate(result.document);draft={result,request};review.replaceChildren(el('h3','Evaluation preview'),el('p',result.document.actors.length+' characters · '+result.document.shots.length+' camera cuts · '+result.document.duration+' seconds'));
      const list=el('ul');
      for(const t of result.trace){const previous=state.trace?.find(x=>x.id===t.id);list.append(el('li',t.id+' · '+t.output+' · '+(previous?.fingerprint===t.fingerprint?'unchanged':'re-evaluated')));}
      review.append(list,btn('Apply evaluated revision',async()=>{
        if(!draft)return;
        await flush();
        const result=await call(draft.request.action,{...draft.request,receipt:draft.result.receipt});
        validate(result.document);
        if(current()?.id===result.project.id)await open(result);
        selected=result.project;await composition();msg('Procedural production revision committed.');
      }));
      code.value=result.program;msg('Preview ready. Apply to commit this revision.');
    }
    controls.append(btn('Preview node changes',async()=>{
      const clean={...graph,nodes:graph.nodes.map(n=>({id:n.id,type:n.type,params:n._read(),inputs:n.inputs}))};
      const request={revision:selected.revision,graph:clean,mode:'update'};
      showReview(await call('previewGraph',request),{...request,action:'applyGraph'});
    }),btn('Preview Lightek source',async()=>{
      const request={revision:selected.revision,program:code.value,mode:'update'};
      showReview(await call('previewProgram',request),{...request,action:'applyProgram'});
    }));
    const section=el('details');section.append(el('summary','Lightek source'),code);
    detail.append(cards,section,controls,review);
  }
  async function inspect(id){
    const item=await call('inspect',{object:id});
    detail.replaceChildren(btn('Back to objects',objects),el('h3',item.name),el('p',item.type),el('small',item.id));
    const fields=el('div',undefined,'lom-fields'),edits={};
    const editable=['Studio.Project','Editorial.Sequence','Narrative.Series'].includes(selected.kind);
    for(const [key,value] of Object.entries(item.fields)){
      const label=el('label',key),input=el('input');input.value=String(value??'');input.setAttribute('aria-label',key);
      if(typeof value==='boolean'){input.type='checkbox';input.checked=value;}
      if(typeof value==='number'){input.type='number';input.step='any';}
      input.disabled=!editable||value===null||!item.editableFields.includes(key);
      input.onchange=()=>{const next=typeof value==='boolean'?input.checked:typeof value==='number'?Number(input.value):input.value;if(next!==value)edits[key]=next;else delete edits[key];};
      label.append(input);fields.append(label);
    }
    detail.append(fields);
    const target=current();
    if(item.type==='Character.Instance'&&target?.kind==='Studio.Project'&&target.id!==selected.id){
      detail.append(btn('Reuse in open production',async()=>{
        const payload={project:target.id,revision:target.revision,sourceProject:selected.id,sourceCommit:selected.head,
          sourceObject:item.id,sourceVersion:item.version};
        const preview=await send({action:'previewReuse',...payload});
        validate(preview.document);
        const result=await send({action:'reuse',...payload,newId:preview.newId});
        await open(result);await list(result.project.id);msg('Character copied from the pinned source revision.');
      }));
    }
    if(item.inheritance){
      const p=item.inheritance.source;
      detail.append(el('h3','Pinned inheritance'),el('p',p.kind+' · source object '+p.object),el('small','Commit '+p.commit+' · version '+p.version));
      const fields=el('pre',JSON.stringify(item.inheritance.overrides,null,2));fields.style.whiteSpace='pre-wrap';detail.append(fields);
    }
    if(item.lineage?.length)detail.append(el('p','Derived from pinned source object '+item.lineage[0].source_object));
    if(editable&&item.editableFields.length)detail.append(btn('Apply object changes',async()=>{
      if(!Object.keys(edits).length){msg('No changes to apply.');return;}
      const payload={object:item.id,version:item.version,revision:selected.revision,set:edits};
      const preview=await call('previewPatch',payload);validate(preview.document);
      const result=await call('patch',payload);
      if(current()?.id===selected.id)await open(result);
      selected=result.project;msg('Object changes committed to the production.');await inspect(item.id);
    }));
    detail.append(el('h3','Relationships'));
    const links=el('ul',undefined,'lom-links');for(const edge of item.relationships){const li=el('li',edge.relation+' · '+edge.type+' · ');li.append(btn(edge.name,()=>inspect(edge.target)));links.append(li);}detail.append(links);
  }
  button.onclick=run(async()=>{let problem='';try{await flush();}catch(e){problem=e.message;}dialog.querySelector('[data-lom=recover]').hidden=!problem;dialog.showModal();await list();msg(problem||'');});
  dialog.querySelector('[data-lom=close]').onclick=()=>dialog.close();
  dialog.querySelector('[data-lom=recover]').onclick=run(async()=>{await recover();dialog.querySelector('[data-lom=recover]').hidden=true;await list();msg('Unsaved draft saved as a separate local production.');});
  dialog.querySelector('[data-lom=film]').onclick=run(async()=>{await flush();const r=await send({action:'filmPreset'});await list(r.project.id);msg('Editable native film stage created. Render a frame to review it.');});
  dialog.querySelector('[data-lom=film-assets]').onclick=run(async()=>{const r=await send({action:'filmAssetCatalog'});await list(r.project.id);msg('Rights-cleared production assets registered in LOM.');});
  dialog.querySelector('[data-lom=film-anatomy]').onclick=run(async()=>{const r=await send({action:'filmSubdivideAnatomy'});await list(r.catalog.id);msg('OpenSubdiv: '+r.vertices+' → '+r.refinedVertices+' vertices. Original retained.');});
  dialog.querySelector('[data-lom=refresh]').onclick=run(async()=>{await flush();await list(selected?.id);});
  dialog.querySelector('[data-lom=import]').onclick=()=>{dialog.close();document.getElementById('project-file').click();};
  dialog.querySelector('[data-lom=copy]').onclick=run(async()=>{await exportCopy();msg('Portable project copy requested.');});
  return {open:()=>button.click()};
}
