const bodyControls=[
  ['chest','Chest',-1,1.5,0,.01],['waist','Waist',-1,1.5,0,.01],
  ['hips','Hips',-1,1.5,0,.01],['bust','Bust projection',-1,1.5,0,.01]
];
const garmentControls=[
  ['waist','Garment waist',.72,1.3,1,.01],['hips','Garment hips',.82,1.45,1,.01],
  ['fit_offset','Fit offset',-.35,.8,.05,.01],['length','Length',.35,1.7,1,.01],
  ['thickness','Thickness',.001,.07,.008,.001],['ruching','Gathering',0,2,1,.01],
  ['flare','Flare',.87,2.1,1,.01],['scale','Overall garment scale',.2,3,1,.01]
];
const viewControls=[
  ['offset_x','Horizontal offset',-2,2,0,.01],['offset_y','Vertical offset',-2,2,0,.01],
  ['zoom','Crop zoom',.15,6,1,.01],['rotation','Rotation (°)',-180,180,0,1]
];
const pbrControls=[['roughness','Roughness',.02,1,.48,.01],
  ['metallic','Metallic',0,1,0,.01],['detail','Fine surface detail',0,.3,.045,.005]];
const styles=[['','Keep existing / none'],['TOP','Shirt'],['JACKET','Jacket'],['PANTS','Pants'],
  ['DRESS','Dress'],['RACERBACK','Racerback maxi'],['HALTER','Fringed halter'],['RUCHED','Ruched mini'],
  ['MERMAID','Mermaid gown'],['BLAZER','Tailored blazer'],['VEST','Tailored waistcoat'],['SLIM_PANTS','Tailored trousers']];
const fabrics=[['WOOL','Suit wool'],['COTTON','Cotton'],['DENIM','Denim'],['SATIN','Satin'],['LEATHER','Leather'],['KNIT','Knit']];
const views=[['FRONT','Front'],['LEFT','Left side'],['RIGHT','Right side'],['BACK','Back']];
const slider=([id,label,min,max,value,step])=>
  `<label>${label}<span class="ct-range"><input name="${id}" aria-label="${label}" type="range" min="${min}" max="${max}" value="${value}" step="${step}"><output>${value}</output></span></label>`;
const options=items=>items.map(([value,label])=>`<option value="${value}">${label}</option>`).join('');
const sliders=rows=>`<div class="ct-controls">${rows.map(slider).join('')}</div>`;
const numbers=(data,rows)=>Object.fromEntries(rows.map(([key])=>[key,Number(data.get(key))]));

export const fromBase64=encoded=>Uint8Array.from(atob(encoded),char=>char.charCodeAt(0));

export function mountCharacterTools(root,{api,toData,stage,download,openSetup,getProject}){
  root.innerHTML=`<div class="portrait-prep-card character-tools-card">
    <header><div><p>Cast &amp; Rig</p><h2 id="character-tools-title">3D Character Workshop</h2></div>
      <button type="button" data-command="close">Close</button></header>
    <p>Build a rig locally with Blender and the Lightek add-on 3.4.23. The baked mesh can be posed and rendered in Studio.</p>
    <form>
      <div class="ct-controls">
        <label>Character name<input name="name" required maxlength="64" value="New Character"></label>
        <label>New character face shape<select name="profile" aria-label="New character face shape">${options([['DEFINED','Defined jaw'],['SOFT','Soft oval'],['ROUND','Round cheeks']])}</select></label>
        <label>Existing Creator rig (.blend, optional)<input type="file" name="source" accept=".blend"></label>
        <label>Rig name in source (optional)<input name="rig" maxlength="100" placeholder="Required if the file has multiple rigs"></label>
      </div>
      <fieldset id="ct-body"><legend>Body shape</legend>${sliders(bodyControls)}</fieldset>
      <fieldset id="ct-outfit"><legend>Outfit tailoring</legend>
        <div class="ct-controls">
          <label>Outfit<select name="style" aria-label="Outfit">${options(styles)}</select></label>
          <label>Fabric<select name="fabric" aria-label="Fabric">${options(fabrics)}</select></label>
          <label>Fabric color<input type="color" name="color" value="#213b56"></label>
          <label>Trim color<input type="color" name="trim" value="#9c7d4e"></label>
        </div>
        ${sliders(garmentControls.map(([key,...rest])=>['outfit-'+key,...rest]))}
      </fieldset>
      <fieldset><legend>Photo UV &amp; PBR</legend>
        <label class="inline"><input name="mirrorSide" type="checkbox" checked> Mirror a single side photo to the other side</label>
        ${sliders(pbrControls)}
        <div class="ct-views">${views.map(([view,label])=>`<details><summary>${label} photo</summary>
          <div data-view="${view}"><input type="file" name="${view}-image" aria-label="${label} photo" accept="image/png,image/jpeg">
          ${sliders(viewControls.map(([key,...rest])=>[view+'-'+key,...rest]))}
          <label class="inline"><input type="checkbox" name="${view}-mirror"> Mirror this photo</label></div></details>`).join('')}</div>
      </fieldset>
      <p id="ct-status" role="status"></p>
      <div class="actions">
        <button type="submit">Bake &amp; Add to Stage</button>
        <button type="button" data-command="download" hidden>Save Editable Blender Copy</button>
        <button type="button" data-command="maps" hidden>Save Face PBR Maps</button>
        <button type="button" data-command="setup">Blender &amp; Add-on Setup</button>
      </div>
    </form></div>`;
  let restore, currentFile, running=false;
  const form=root.querySelector('form');
  const note=root.querySelector('#ct-status');
  const submit=form.querySelector('[type=submit]');
  const save=root.querySelector('[data-command=download]');
  const maps=root.querySelector('[data-command=maps]');
  const setStatus=message=>{note.textContent=message;};
  function close(){
    root.hidden=true;
    restore?.focus();
  }
  root.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
    if(event.key!=='Tab')return;
    const controls=[...root.querySelectorAll('input,select,summary,button')].filter(node=>
      !node.disabled&&node.getClientRects().length);
    if(!controls.length)return;
    const edge=event.shiftKey?controls[0]:controls[controls.length-1];
    if(document.activeElement===edge){
      event.preventDefault();
      (event.shiftKey?controls[controls.length-1]:controls[0]).focus();
    }
  });
  form.addEventListener('input',event=>{
    const input=event.target;
    if(input.type==='range')input.nextElementSibling.value=input.value;
  });
  root.querySelector('[data-command=close]').addEventListener('click',close);
  root.querySelector('[data-command=setup]').addEventListener('click',()=>{
    close();
    openSetup();
  });
  async function saveOutput(key,extension,type){
    try{
      const encoded=currentFile?.[key];
      if(encoded)await download(new Blob([fromBase64(encoded)],{type}),currentFile.name+extension);
    }catch(error){setStatus(error.message);}
  }
  save.addEventListener('click',()=>saveOutput('blend','.blend','application/octet-stream'));
  maps.addEventListener('click',()=>saveOutput('maps','-Face-PBR.zip','application/zip'));
  const encode=async(file,limit)=>{
    if(file.size>limit)throw new Error('A selected character source exceeds its file size limit.');
    return (await toData(file)).split(',')[1];
  };
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(running)return;
    const project=getProject();
    running=true;submit.disabled=true;
    setStatus('Building and baking the character locally…');
    try{
      const data=new FormData(form);
      const source=data.get('source');
      const photos={};
      for(const [view] of views){
        const image=data.get(view+'-image');
        if(!image?.size)continue;
        photos[view]={image:await encode(image,6_000_000),mirror:data.has(view+'-mirror')};
        for(const [key] of viewControls)photos[view][key]=Number(data.get(view+'-'+key));
      }
      const name=data.get('name').trim();
      const recipe={name,rig:data.get('rig'),profile:data.get('profile'),mirrorSide:data.has('mirrorSide'),
        source:source?.size?await encode(source,30_000_000):null,photos,
        body:numbers(data,bodyControls),pbr:numbers(data,pbrControls),
        outfit:{...Object.fromEntries(garmentControls.map(([key])=>[key,Number(data.get('outfit-'+key))])),
          style:data.get('style'),fabric:data.get('fabric'),color:data.get('color'),trim:data.get('trim')}};
      const result=await api('character/author',JSON.stringify(recipe)).then(response=>response.json());
      currentFile={blend:result.blend,maps:result.maps,name:name.replace(/[^a-z0-9._ -]+/gi,'-')};
      save.hidden=false;maps.hidden=!result.maps;
      await stage(name,fromBase64(result.glb).buffer,project);
      setStatus('Character added. Pose it in the 3D inspector or save the editable Blender copy.');
      close();
    }catch(error){setStatus(error.message);}
    finally{running=false;submit.disabled=false;}
  });
  return {open(){
    restore=document.activeElement;
    root.hidden=false;
    root.querySelector('[name=name]').focus();
  }};
}
