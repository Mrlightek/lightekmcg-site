import {assetWorkspace} from './asset-workspace.mjs';
// Native cinema is a contextual view of the selected LOM production revision.
const element=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
const num=(value,min,max,step)=>{const e=element('input');e.type='number';e.value=value;e.min=min;e.max=max;e.step=step;return e};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const asBlob=({data,mime})=>{const a=Uint8Array.from(atob(data),c=>c.charCodeAt(0));return new Blob([a],{type:mime});};
export function mountFilmStage({host,send,record,document:doc,flush,open,current,report,downloadFile}){
  const shell=element('section');shell.className='film-stage';
  Object.assign(shell.style,{display:'grid',gap:'10px',border:'1px solid #38516c',borderRadius:'8px',padding:'12px',margin:'10px 0'});
  shell.append(element('h3','Native cinema'));
  const preview=element('img');preview.alt='Rendered production frame';preview.hidden=true;preview.style.width='100%';preview.style.objectFit='contain';shell.append(preview);
  const message=element('p','Edit the scene, then render a frame or the moving shot.');message.setAttribute('role','status');shell.append(message);
  const buttons=element('div');buttons.style.display='flex';buttons.style.flexWrap='wrap';buttons.style.gap='6px';shell.append(buttons);
  let job=null,busy=false,url=null,project=record,working=doc;
  const button=(name,fn,parent=buttons)=>{
    const b=element('button',name);b.type='button';parent.append(b);
    b.onclick=async()=>{try{await fn();}catch(e){message.textContent=e.message;report(e);}};return b;
  };
  const fields=element('div');fields.style.display='grid';fields.style.gridTemplateColumns='repeat(2,minmax(0,1fr))';fields.style.gap='6px';shell.append(fields);
  const control=(name,value,min,max,step,apply)=>{
    const label=element('label',name),input=num(value,min,max,step);
    label.style.display='grid';label.append(input);fields.append(label);
    input.onchange=()=>{if(Number.isFinite(input.valueAsNumber)&&input.checkValidity())apply(input.valueAsNumber);};
    return input;
  };
  let s=working.filmScene;
  control('Focal length (mm)',working.shots.find(x=>x.id===s.shot).focal,12,150,1,v=>{working.shots.find(x=>x.id===s.shot).focal=v;});
  if(s.stageBinding)fields.append(element('p','Stage-bound production: edit the camera, cast and rig in the 3D composer.'));
  else {
  control('Aperture (f-stop)',s.filmCamera.fstop,1.4,22,.1,v=>s.filmCamera.fstop=v);
  control('Dolly start · depth (m)',s.filmCamera.start[2],-100,100,.1,v=>s.filmCamera.start[2]=v);
  control('Dolly end · depth (m)',s.filmCamera.end[2],-100,100,.1,v=>s.filmCamera.end[2]=v);
  }
  control('Exposure (stops)',s.filmGrade.exposure,-4,4,.1,v=>s.filmGrade.exposure=v);
  control('Sky intensity',s.filmEnvironment.strength,0,4,.02,v=>s.filmEnvironment.strength=v);
  for(const l of s.filmLights)control(l.name+' · power',l.power,0,1000,.25,v=>l.power=v);
  const objects=element('select');objects.setAttribute('aria-label','Film geometry');
  s.filmObjects.forEach(o=>{const option=element('option',o.name);option.value=o.id;objects.append(option);});
  const objectPane=element('div');objectPane.style.display='grid';objectPane.style.gap='5px';
  const label=element('label','Set geometry');label.append(objects);objectPane.append(label);
  let edit=element('div');edit.style.display='grid';edit.style.gridTemplateColumns='repeat(3,minmax(0,1fr))';edit.style.gap='5px';objectPane.append(edit);
  function objectFields(){
    edit.replaceChildren();const o=s.filmObjects.find(v=>v.id===objects.value);
    const mat=element('select');s.filmMaterials.forEach(m=>{const opt=element('option',m.name);opt.value=m.id;mat.append(opt);});mat.value=o.material;mat.onchange=()=>o.material=mat.value;const ml=element('label','Assigned material');ml.append(mat);edit.append(ml);
    ['X','Y','Z'].forEach((axis,i)=>{for(const [key,min,max] of [['position',-100,100],['size',.005,100],['rotation',-360,360]]){
        const l=element('label',key+' '+axis),n=num(o[key][i],min,max,.05);l.append(n);l.style.display='grid';edit.append(l);n.onchange=()=>{if(n.checkValidity())o[key][i]=n.valueAsNumber;};
    }});
  }
  objects.onchange=objectFields;objectFields();shell.append(objectPane);
  const surface=element('fieldset');surface.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;border:1px solid #38516c;border-radius:8px;padding:12px';
  surface.append(element('legend','MaterialX · Film surfaces'));shell.append(surface);
  const labelControl=(name,input)=>{
    input.setAttribute('aria-label',name);
    const l=element('label',name);l.style.cssText='display:grid;gap:5px;align-content:start;font-size:12px';
    input.style.cssText='min-width:0;max-width:100%;width:100%;box-sizing:border-box';
    l.append(input);surface.append(l);return input;
  };
  const material=labelControl('Material',element('select'));
  const shelf=element('details');shelf.style.gridColumn='1/-1';
  shelf.append(element('summary','Surface library · 6 collections'));
  surface.prepend(shelf);
  const tabs=element('div'),cards=element('div'),hint=element('p','Select a texture to save an editable copy in this scene.');
  tabs.style.cssText='display:flex;flex-wrap:wrap;gap:5px;margin:12px 0';
  cards.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:8px';
  shelf.append(tabs,cards,hint);
  let loading=false,adding=false;
  async function insertSurface(choice){
    if(adding)return;
    adding=true;
    try{
      await save();
      const r=await send({action:'filmAddMaterial',project:project.id,revision:project.revision,...choice});
      project=r.project;working=r.document;s=working.filmScene;
      material.replaceChildren(...s.filmMaterials.map(m=>new Option(m.name,m.id)));
      material.value=s.filmMaterials.at(-1).id;roughState();objectFields();
      if(current()?.id===project.id)await open(r);
      hint.textContent=choice.actor?'Matched unassigned surfaces. Original artwork retained.':'Saved '+selected().name+' · choose a set object or character surface to assign it.';
    }finally{adding=false;}
  }
  shelf.ontoggle=async()=>{
    if(!shelf.open||loading||tabs.childElementCount)return;
    loading=true;hint.textContent='Preparing local texture previews…';
    try{
      const {surfaces}=await send({action:'filmAssetCatalog',surfaces:true});
      function show(group){
        for(const t of tabs.children)t.setAttribute('aria-pressed',String(t.textContent===group));
        cards.replaceChildren();
        for(const item of surfaces.filter(m=>m.group===group)){
          const card=button(item.name,()=>insertSurface({surface:item.id}),cards);
          card.style.cssText='display:grid;padding:6px;white-space:normal;gap:7px;font-size:12px';
          const img=element('img');img.src=item.preview;img.alt='';
          img.style.cssText='width:100%;height:80px;object-fit:cover;border-radius:5px';
          card.prepend(img);
        }
        hint.textContent=group+' · Base colour previews. Select to save a copy, then render a frame for the full shader.';
      }
      for(const group of new Set(surfaces.map(m=>m.group)))button(group,()=>show(group),tabs);
      show(surfaces[0].group);
    }catch(e){hint.textContent=e.message;report(e);}finally{loading=false;}
  };
  if(s.stageBinding)for(const actor of working.stage3d.objects.filter(o=>o.rig)){
    button('Nevaeh · Match surfaces for '+actor.name,()=>insertSurface({actor:actor.id}),shelf);
  }
  s.filmMaterials.forEach(m=>material.add(new Option(m.name,m.id)));
  const selected=()=>s.filmMaterials.find(m=>m.id===material.value);
  const title=labelControl('Name',element('input'));
  title.maxLength=64;
  title.onchange=()=>{
    const m=selected();m.name=title.value.trim()||m.name;
    material.selectedOptions[0].textContent=m.name;
    objectFields();roughState();
  };
  const maps=element('details');maps.style.gridColumn='1/-1';
  maps.append(element('summary','Texture maps · PNG or JPEG'));
  const mapGrid=element('div');mapGrid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;padding:8px 0';
  maps.append(mapGrid);surface.append(maps);
  const slots={};
  for(const [key,name] of [['texture','Base colour · sRGB'],['roughTexture','Roughness · data'],['normalTexture','Normal · tangent'],['metalTexture','Metalness · data']]){
    const label=element('label',name),select=slots[key]=element('select');
    select.setAttribute('aria-label',name);
    select.style.cssText='display:block;max-width:100%;width:100%';
    select.onchange=()=>{
      if(select.value)selected()[key]=select.value;else delete selected()[key];
      roughState();
    };
    label.append(select);mapGrid.append(label);
  }
  const tile=num(1,.1,20,.1),tileLabel=element('label','UV repeat');
  tileLabel.append(tile);mapGrid.append(tileLabel);
  tile.required=true;tile.onchange=()=>{if(tile.checkValidity())selected().repeat=tile.valueAsNumber;};
  const upload=element('input');upload.type='file';upload.accept='image/png,image/jpeg';
  upload.setAttribute('aria-label','Import texture map');upload.style.maxWidth='100%';maps.append(upload);
  upload.onchange=async()=>{
    const f=upload.files[0];upload.value='';if(!f)return;
    try{
      if(!['image/png','image/jpeg'].includes(f.type)||f.size>10000000)throw Error('Choose a PNG or JPEG under 10 MB.');
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
      let a=s.filmAssets.find(v=>v.sha256===hash);
      if(!a){
        if(s.filmAssets.length>=96)throw Error('The film asset limit is 96.');
        const data=await new Promise((resolve,reject)=>{const fr=new FileReader();fr.onload=()=>resolve(fr.result);fr.onerror=reject;fr.readAsDataURL(f);});
        const image=new Image();image.src=data;await image.decode();
        if(image.width*image.height>20000000)throw Error('Choose a texture below 20 megapixels.');
        const id='map_'+hash.slice(0,32);
        if(s.filmAssets.some(v=>v.id===id))throw Error('Texture ID collision.');
        a={id,name:f.name.slice(0,64),source:'Creator import',license:'Unverified',sha256:hash,data};
        s.filmAssets.push(a);
      }
      roughState();message.textContent=a.name+' is available. Choose its channel above and confirm rights before distribution.';
    }catch(e){message.textContent=e.message;report(e);}
  };
  const shader=labelControl('Shader',element('select'));
  shader.add(new Option('Standard Surface','standard'));shader.add(new Option('OpenPBR Surface','open'));
  const base=labelControl('Base colour',element('input'));base.type='color';
  const metal=labelControl('Metalness',num(0,0,1,.01));
  const rough=labelControl('Roughness',num(.5,.03,1,.01));
  const inputs={};
  const channels=[['specular_ior','Specular IOR',1.5,1.01,3],['coat_weight','Coat',0],['coat_roughness','Coat roughness',.15],['fuzz_weight','Fuzz',0],['transmission_weight','Transmission',0]];
  const defaults=()=>Object.fromEntries(channels.map(([k,,v])=>[k,v]));
  for(const [key,title,v,lo=0,hi=1] of channels){
    const input=inputs[key]=labelControl(title,num(v,lo,hi,.01));
    input.onchange=()=>{if(input.checkValidity()&&selected().openPBR)selected().openPBR[key]=input.valueAsNumber;};
  }
  for(const [key,el] of [['roughness',rough],['metalness',metal],...Object.entries(inputs)]){
    el.required=true;el.step='any';
    if(!inputs[key])el.onchange=()=>{if(el.checkValidity())selected()[key]=el.valueAsNumber;};
  }
  const encode=x=>x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055;
  const decode=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
  base.oninput=()=>{selected().color=base.value.slice(1).match(/../g).map(v=>decode(parseInt(v,16)/255));};
  const summary=element('small');summary.style.gridColumn='1/-1';surface.append(summary);
  const bindings=[];
  if(s.stageBinding){
    const target=labelControl('Character surface',element('select'));
    target.add(new Option('Select a slot',''));
    for(const obj of working.stage3d.objects.filter(o=>o.kind==='character')){
      obj.rig.materials.forEach((m,slot)=>{
        if(!obj.rig.parts.some(p=>p.material===slot))return;
        bindings.push({object:obj.id,slot});
        target.add(new Option(obj.name+' · '+(m.name||'Surface '+(slot+1)),String(bindings.length-1)));
      });
    }
    const assigned=labelControl('Film override',element('select'));
    function updateAssignment(){
      assigned.replaceChildren(new Option('Original surface',''));
      s.filmMaterials.filter(m=>!m.cutout).forEach(m=>assigned.add(new Option(m.name,m.id)));
      assigned.disabled=target.value==='';
      const ref=bindings[target.value];
      assigned.value=s.materialBindings?.find(b=>b.object===ref?.object&&b.slot===ref?.slot)?.material||'';
    }
    target.onchange=updateAssignment;updateAssignment();
    assigned.onchange=()=>{
      const ref=bindings[target.value];if(!ref)return;
      const rows=(s.materialBindings||[]).filter(b=>b.object!==ref.object||b.slot!==ref.slot);
      if(assigned.value)rows.push({...ref,material:assigned.value});
      s.materialBindings=rows;
    };
    surface.refreshBindings=updateAssignment;
  }
  function roughState(){
    const m=selected();
    title.value=m.name;maps.hidden=Boolean(m.cutout);
    tile.value=m.repeat??1;tile.disabled=Boolean(m.cutout);
    for(const [key,el] of Object.entries(slots)){
      el.replaceChildren(new Option('No map',''));
      for(const a of s.filmAssets)if(/^data:image\/(jpeg|png);/.test(a.data))el.add(new Option(a.name,a.id));
      el.value=m[key]||'';
    }
    shader.disabled=Boolean(m.cutout);shader.value=m.openPBR?'open':'standard';
    base.value='#'+m.color.map(v=>Math.round(255*encode(v)).toString(16).padStart(2,'0')).join('');
    base.disabled=Boolean(m.texture||m.cutout);
    rough.value=m.roughness;rough.disabled=Boolean(m.roughTexture||m.cutout);
    metal.value=m.metalness;metal.disabled=Boolean(m.metalTexture||m.cutout);
    for(const [key,input] of Object.entries(inputs)){
      input.parentElement.hidden=input.disabled=!m.openPBR;
      input.parentElement.style.display=m.openPBR?'grid':'none';
      input.value=m.openPBR?.[key]??defaults()[key];
    }
    summary.textContent=m.cutout?'Original artwork · alpha cutout':(m.openPBR?'OpenPBR translates to the renderer’s Principled shader. Fuzz, coat and glass may vary. ':'')+
      'Render a frame to see the film result. Texture maps control disabled fields.';
    surface.refreshBindings?.();
  }
  const prior=new Map();
  shader.onchange=()=>{
    const m=selected();if(m.cutout)return;
    if(shader.value==='open')m.openPBR=prior.get(m.id)||defaults();
    else{prior.set(m.id,m.openPBR);delete m.openPBR;}
    roughState();
  };
  material.onchange=roughState;roughState();
  button('New OpenPBR material',()=>{
    if(s.filmMaterials.length>=96)throw Error('The film material limit is 96.');
    let i=1;while(s.filmMaterials.some(m=>m.id==='pbr_'+i))i++;
    const m={id:'pbr_'+i,name:'OpenPBR '+i,color:[.18,.18,.18],metalness:0,roughness:.4,openPBR:defaults()};
    s.filmMaterials.push(m);material.add(new Option(m.name,m.id));material.value=m.id;roughState();objectFields();
  },surface);
  const asset=element('input');asset.type='file';asset.accept='image/png';asset.setAttribute('aria-label','Replace figure with PNG cutout');
  const al=element('label','Replace character cutout (transparent PNG)');al.append(asset);shell.append(al);
  asset.onchange=async()=>{
    try{
      const f=asset.files[0];if(!f)return;if(f.size>10_000_000)throw Error('Choose a PNG smaller than 10 MB.');
      const data=await f.arrayBuffer(),digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
      const encoded=await new Promise((r,j)=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.onerror=j;fr.readAsDataURL(f);});
      const m=s.filmMaterials.find(m=>m.cutout);if(!m)throw Error('No cutout material in this scene.');
      const a=s.filmAssets.find(a=>a.id===m.cutout);Object.assign(a,{data:encoded,sha256:digest,source:'Creator import',license:'Creator-supplied; confirm production rights'});
      message.textContent='Character updated. Save the scene to commit the change.';
    }catch(e){message.textContent=e.message;report(e);}
  };
  async function save(){
    if(!Array.from(surface.querySelectorAll("input")).every(i=>i.reportValidity()))throw Error("Check the material settings.");
    await flush();
    if(current()?.id===project.id&&current().revision!==project.revision)throw Error('The scene changed elsewhere. Reopen the Film stage.');
    const r=await send({action:'commit',project:project.id,revision:project.revision,document:working});project=r.project;
    if(current()?.id===project.id)await open({project,document:working});
    message.textContent='Saved revision '+project.revision;
  }
  button('Save scene',save);
  const gravityButton=button('Bake gravity on selected set object',async()=>{
    await save();const r=await send({action:'filmBakePhysics',project:project.id,revision:project.revision,object:objects.value});
    project=r.project;working=r.document;s=working.filmScene;
    if(current()?.id===project.id)await open(r);
    message.textContent='Bullet physics baked '+r.frames+' frames into this LOM revision.';
  });
  button('Add photographic cloth material',async()=>{
    await save();const r=await send({action:'filmAddMaterial',project:project.id,revision:project.revision});
    project=r.project;working=r.document;s=working.filmScene;
    if(current()?.id===project.id)await open(r);
    const m=s.filmMaterials.at(-1),option=element('option',m.name);option.value=m.id;material.append(option);material.value=m.id;roughState();objectFields();
    message.textContent='Photographic material added to the LOM scene.';
  });
  async function artifact(file){
    return asBlob(await send({action:'filmArtifact',job:job.job,file}));
  }
  const download=(file,blob)=>{
    if(downloadFile)return downloadFile(blob,file);
    const link=element('a');link.href=URL.createObjectURL(blob);link.download=file;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
  };
  button('Save selected maps',async()=>{
    const ids=new Set(Object.keys(slots).map(k=>selected()[k]).filter(Boolean));
    if(!ids.size)throw Error('No texture maps assigned.');
    for(const id of ids){
      const a=s.filmAssets.find(v=>v.id===id);
      const mime=a.data.slice(5,a.data.indexOf(';'));
      await download(id+(mime==='image/png'?'.png':'.jpg'),asBlob({mime,data:a.data.split(',')[1]}));
    }
  },maps);
  const actions=element('div');actions.style.display='flex';actions.style.flexWrap='wrap';actions.style.gap='6px';shell.append(actions);
  const direction=element('select');
  direction.setAttribute('aria-label','Nevaeh shot direction');
  for(const [value,label] of [['auto','Automatic framing'],['intimate','Intimate'],['establishing','Establishing']]){
    direction.add(new Option(label,value));
  }
  buttons.append(direction);
  async function render(mode,look=null){
    if(busy)return;busy=true;actions.replaceChildren();
    try{
      await save();
      const source={project:project.id,revision:project.revision};
      job=look?(await send({...source,action:'intelligenceRun',
        program:'Nevaeh.directFilm(look: '+JSON.stringify(look)+', mode: '+JSON.stringify(mode)+')'})).result
        :await send({...source,action:'filmStart',mode});
      message.textContent='Rendering locally on CPU…';
      while(job.status==='rendering'){
        await wait(900);job=await send({action:'filmJob',job:job.job});
        message.textContent=job.progress?.frames?'Rendering frame '+job.progress.frame+' / '+job.progress.frames:'Rendering locally on CPU…';
        if(!shell.isConnected)return;
      }
      if(job.status!=='completed')throw Error(job.error||('Render '+job.status));
      const blob=await artifact('preview.png');if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(blob);preview.src=url;preview.hidden=false;
      message.textContent='Rendered '+job.receipt.frames+' frame(s) · '+job.receipt.renderer+' · revision '+job.revision;
      if(look){
        const receipt=job.receipt;
        message.textContent+=' · '+receipt.look+' · '+receipt.focal+' mm · '+receipt.exposure+' EV';
        const takeJob=job.job;
        button('Open as new project',async()=>{
          const take=asBlob(await send({action:'filmArtifact',job:takeJob,file:'take.ltkstudio'}));
          const document=JSON.parse(await take.text());
          if(!Array.from(surface.querySelectorAll("input")).every(i=>i.reportValidity()))throw Error("Check the material settings.");
    await flush();
          const imported=await send({action:'import',document});
          await open({project:imported.project,document});
        },actions);
        for(const file of [...receipt.artifacts,'receipt.json'])button('Save '+file,async()=>download(file,await artifact(file)),actions);
        return;
      }
      for(const file of ['preview.png','master.exr','materials.mtlx','timeline.otio',...(mode==='clip'?['master.mp4']:[])]) button('Save '+file,async()=>download(file,await artifact(file)),actions);
    }finally{busy=false;}
  }
  const stillButton=button('Render frame',()=>render('still'));
  const clipButton=button('Render MP4',()=>render('clip'));
  const directFrame=button('Nevaeh · Direct frame',()=>render('still',direction.value));
  const directClip=button('Nevaeh · Direct clip',()=>render('clip',direction.value));
  const readiness=element('p');
  readiness.setAttribute('role','status');
  shell.append(readiness);
  function reflectReadiness(){
    const state=window.lightekAppState;
    if(!state)return;
    const ready=state.capabilities.includes('filmRender');
    directFrame.disabled=directClip.disabled=stillButton.disabled=clipButton.disabled=gravityButton.disabled=!ready;
    readiness.hidden=ready;
    readiness.textContent=ready?'':state.summary+' · Editing is available. Open Nevaeh → Film Engine Maintenance for details.';
  }
  reflectReadiness();
  const updateState=()=>{
    if(!shell.isConnected){window.removeEventListener('lightek-app-state',updateState);return;}
    reflectReadiness();
  };
  window.addEventListener('lightek-app-state',updateState);
  button('Cancel render',async()=>{if(job&&busy)await send({action:'filmCancel',job:job.job});});
  const verifyButton=button('Test film engines',async()=>{
    verifyButton.disabled=true;
    message.textContent='Running CPU renders, file round trips, motion and geometry checks…';
    try {
      const {engines,repairPlan=[]}=await send({action:'filmInventory',verify:true});
      const results=Object.entries(engines);
      const failed=results.filter(([,v])=>!v.verified);
      message.textContent=[(results.length-failed.length)+'/'+results.length+' passed',
        ...repairPlan.map(step=>'Next Intel build checks '+step.failed.join(', ')+'. Recheck '+step.recheck.join(', ')),
        ...failed.map(([k,v])=>k+' — '+v.reason)].join(' · ');
    } finally {verifyButton.disabled=false;}
  });
  button('Runtime status',async()=>{
    const r=await send({action:'filmInventory'});
    message.textContent=Object.entries(r.engines).map(([k,v])=>k+': '+(v.verified?'verified at build':v.status)+(v.status==='unavailable'&&v.reason?' ('+v.reason+')':'')).join(' · ');
  });
  const studio=element("div");shell.insertBefore(studio,fields);
  assetWorkspace({host:studio,send,state:()=>working,download,report,commit:async atelier=>{
    await insertSurface({atelier});
  }});
  host.append(shell);
}
