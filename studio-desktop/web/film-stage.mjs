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
  const s=working.filmScene;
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
  const material=element('select');s.filmMaterials.forEach(m=>{const o=element('option',m.name);o.value=m.id;material.append(o);});
  const ml=element('label','Materials');ml.append(material);shell.append(ml);
  const roughLabel=element('label','Roughness'),rough=num(s.filmMaterials[0].roughness,.03,1,.01);roughLabel.append(rough);shell.append(roughLabel);
  const roughState=()=>{const m=s.filmMaterials.find(m=>m.id===material.value);rough.value=m.roughness;rough.disabled=Boolean(m.roughTexture);roughLabel.firstChild.textContent=m.roughTexture?'Roughness · texture driven':'Roughness';};
  material.onchange=roughState;rough.onchange=()=>{if(rough.checkValidity())s.filmMaterials.find(m=>m.id===material.value).roughness=rough.valueAsNumber;};roughState();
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
    await flush();
    if(current()?.id===project.id&&current().revision!==project.revision)throw Error('The scene changed elsewhere. Reopen the Film stage.');
    const r=await send({action:'commit',project:project.id,revision:project.revision,document:working});project=r.project;
    if(current()?.id===project.id)await open({project,document:working});
    message.textContent='Saved revision '+project.revision;
  }
  button('Save scene',save);
  const gravityButton=button('Bake gravity on selected set object',async()=>{
    await save();const r=await send({action:'filmBakePhysics',project:project.id,revision:project.revision,object:objects.value});
    project=r.project;working=r.document;Object.assign(s,working.filmScene);
    if(current()?.id===project.id)await open(r);
    message.textContent='Bullet physics baked '+r.frames+' frames into this LOM revision.';
  });
  button('Add photographic cloth material',async()=>{
    await save();const r=await send({action:'filmAddMaterial',project:project.id,revision:project.revision});
    project=r.project;working=r.document;Object.assign(s,working.filmScene);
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
  host.append(shell);
}
