import {prepareLook} from './look-material.mjs';
import {validateChibiRig} from './chibi-rig.mjs';
import {loadPortrait} from './portrait-prep.mjs';

function canvas(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
export async function lookRenderer(study,shelf=[]){
  const [w,h]=study.sourceSize,shade=prepareLook(study,shelf);
  const original=new Map();
  for(const p of study.chibiRig.parts){
    const image=await loadPortrait(p.art);
    if(image.width!==p.w||image.height!==p.h)throw Error('Check artwork dimensions');
    const surface=canvas(p.w,p.h),ctx=surface.getContext('2d');
    ctx.drawImage(image,0,0);
    original.set(p.name,{surface,ctx,pixels:ctx.getImageData(0,0,p.w,p.h).data});
  }
  function draw(isolated=null,clay=false){
    const frame=canvas(w,h),ctx=frame.getContext('2d');
    for(const p of study.chibiRig.parts){
      if(isolated?isolated!==p.name:study.edits[p.name]?.visible===0)continue;
      const {ctx:local,surface,pixels}=original.get(p.name);
      local.putImageData(new ImageData(shade(p,pixels,clay),p.w,p.h),0,0);
      ctx.drawImage(surface,p.x,p.y);
    }
    return frame;
  }
  function pick(x,y){
    return [...study.chibiRig.parts].reverse().find(p=>x>=p.x&&x<p.x+p.w&&y>=p.y&&y<p.y+p.h&&
      original.get(p.name).pixels[((y-p.y)*p.w+x-p.x)*4+3]);
  }
  function asset(select){
    draw();
    const parts=study.chibiRig.parts.filter(p=>select(p)&&study.edits[p.name]?.visible!==0).map(p=>({...p,art:original.get(p.name).surface.toDataURL()}));
    if(!parts.length)throw Error('Make a selected layer visible first.');
    const keys=new Set(['root',...parts.map(p=>p.bone)]);
    const bones=study.chibiRig.bones.filter(b=>keys.has(b.name)).map(b=>({...b,parent:b.parent&&!keys.has(b.parent)?'root':b.parent}));
    const rig=validateChibiRig({...study.chibiRig,bones,parts});
    const frame=canvas(w,h);
    for(const p of parts)frame.getContext('2d').drawImage(original.get(p.name).surface,p.x,p.y);
    return {rig,art:frame.toDataURL()};
  }
  return {draw,pick,asset};
}

export async function lookWorkshop({root,study,source,save,add,close,shelf=[],tools,bake}){
  const painter=await lookRenderer(study,shelf);
  const panel=document.createElement('section');
  panel.style.cssText='position:absolute;inset:0;overflow:auto;background:#0e1726;color:#eef5ff;padding:22px;z-index:3';
  panel.innerHTML=`<button data-back style="float:right">Back to performance</button>
  <h2>Reference look</h2><div style="display:flex;gap:22px;flex-wrap:wrap">
  <div style="flex:3;min-width:310px"><div data-stage style="background:#292f3a"></div>
  <p><button data-source>Show source</button> <button data-solo>Isolate layer</button> <button data-clay>Clay relief</button> <button data-still>Save PNG</button></p>
  <p data-info></p>
  <fieldset data-library><legend>Project materials</legend>
  <button data-bake>Extract texture</button> <select aria-label="Saved texture" data-texture></select>
  <p data-sample></p><div data-maps></div></fieldset>
  <details data-tools><summary>LMMI tool library</summary>
  <p data-chain></p><input type="search" placeholder="Find a tool or control" aria-label="Search tools">
  <div data-results style="max-height:280px;overflow:auto"></div></details></div><div style="flex:1;min-width:275px">
  <label>Layer <select data-part></select></label>
  <p><label><input type="checkbox" data-visible> Visible</label></p><div data-sliders></div><div data-shape></div>
  <p><button data-reset>Reset layer</button> <button data-commit>Save look</button></p>
  <p><button data-actor>Add group to scene</button> <button data-object>Add layer to scene</button></p>
  <p role="status"></p></div></div>`;
  const get=s=>panel.querySelector(s),select=get('[data-part]'),status=get('[role=status]');
  const parts=study.chibiRig.parts;
  let clay=false,solo=false,reference=false,dirty=false;
  const part=()=>parts[select.selectedIndex];
  const settings=()=>study.edits[part().name]??={};
  const src=await loadPortrait(source);
  for(const p of parts)select.add(new Option(p.name+' · '+p.material,p.name));
  const inputs=[];
  for(const [name,label] of Object.entries({exposure:'Exposure (EV)',light:'Key light direction',sheen:'Surface sheen',warmth:'Warmth'})){
    const field=document.createElement('label');
    field.style.cssText='display:block;margin:15px 0';
    field.innerHTML=label+' <output style="float:right"></output><input style="width:100%;box-sizing:border-box" type="range" min="'+(name==='exposure'?-2:-1)+'" max="'+(name==='exposure'?2:1)+'" step=".01" aria-label="'+label+'">';
    const input=field.querySelector('input'),value=field.querySelector('output');
    input.oninput=()=>{settings()[name]=+input.value;value.textContent=input.value;changed();};
    inputs.push(()=>{value.textContent=input.value=settings()[name]??0;});
    get('[data-sliders]').append(field);
  }
  get('[data-clay]').hidden=!study.face;
  if(study.face){
    const face=study.face.group+'_face';
    const fields=get('[data-shape]');
    fields.innerHTML='<p>Portrait depth · inspect under side light or in clay</p>';
    for(const [name,label] of Object.entries({nose:'Nose projection',cheek:'Cheek volume',brow:'Brow ridge',jaw:'Chin projection'})){
      const field=document.createElement('label');
      field.style.cssText='display:block;margin:8px 0';
      field.innerHTML=label+' <output style="float:right"></output><input type="range" style="width:100%;box-sizing:border-box" min=".35" max="1.8" step=".01" aria-label="'+label+'">';
      const input=field.querySelector('input'),value=field.querySelector('output');
      input.oninput=()=>{
        select.value=face;
        const form=settings();form[name]=+input.value;
        if(!clay&&!form.light)form.light=.6;
        solo=false;changed();sync();
      };
      inputs.push(()=>{value.textContent=input.value=study.edits[face]?.[name]??1;});
      fields.append(field);
    }
  }
  function render(){
    const frame=reference?src:painter.draw(solo?part().name:null,clay);
    frame.style.cssText='display:block;width:100%;cursor:crosshair';
    frame.onclick=e=>{
      const r=frame.getBoundingClientRect(),p=painter.pick(Math.floor((e.clientX-r.left)*frame.width/r.width),Math.floor((e.clientY-r.top)*frame.height/r.height));
      if(p&&!solo){select.value=p.name;sync();}
    };
    get('[data-stage]').replaceChildren(frame);
    get('[data-clay]').textContent=clay?'Surface colours':'Clay relief';
    get('[data-source]').textContent=reference?'Show Studio render':'Show source';
    get('[data-solo]').textContent=solo?'Show all':'Isolate layer';
    get('[data-info]').textContent=(reference?'Source':clay?'Estimated facial relief':solo?'Isolated layer':'Studio render')+' · '+study.sourceSize.join(' × ')+' · '+parts.length+' layers · Select a feature in the picture.';
    get('[data-actor]').textContent='Add '+part().group+' to scene';
  }
  const textures=get('[data-texture]');
  get('[data-library]').hidden=!bake;
  get('[data-tools]').hidden=!tools;
  if(tools){
    get('[data-chain]').textContent=tools.workflow.join(' · ');
    const search=get('[data-tools] input');
    const rows=[...tools.modules.map(t=>t.join(' · ')),
      ...tools.operations.map(t=>t.program+' — '+t.description+(t.requires.length?' · Uses '+t.requires.join(', '):'')),
      ...tools.bindings.map(t=>t.domain+' · '+t.selector+' (schema binding) — '+t.description+' · '+t.controls.join(', '))];
    search.oninput=()=>get('[data-results]').replaceChildren(...rows
      .filter(t=>t.toLowerCase().includes(search.value.toLowerCase()))
      .map(t=>{const p=document.createElement('p');p.textContent=t;return p;}));
    search.oninput();
  }
  const paintMaps=[];
  for(const [name,label,min,max,initial] of [['detail','Fine detail',0,2,1],['repeat','Tile repeats',.25,8,2],['pigment','Pigment tint',0,1,0]]){
    const row=document.createElement('label'),slider=document.createElement('input'),value=document.createElement('output');
    Object.assign(slider,{type:'range',min,max,step:'.01'});
    slider.setAttribute('aria-label',label);
    row.style.display='block';row.append(label,slider,value);get('[data-maps]').append(row);
    slider.oninput=()=>{settings()[name]=+slider.value;value.textContent=slider.value;changed();};
    paintMaps.push(()=>value.textContent=slider.value=settings()[name]??initial);
  }
  function refresh(){
    textures.replaceChildren(new Option(part().name.endsWith('_nose')?'Inherit face surface':'Original surface',''));
    shelf.forEach((m,i)=>{if(m.material===part().material)textures.add(new Option(m.layer+' · Ref '+(m.source+1),i));});
    textures.value=settings().texture??'';
    const m=shelf[settings().texture];
    get('[data-maps]').hidden=!m;
    get('[data-sample]').textContent=m?m.rect[2]+' px sample · mirrored detail and slopes · RGB '+m.pigment.join(', '):'Only compatible materials are listed.';
    for(const f of paintMaps)f();
  }
  textures.onchange=()=>{
    if(textures.value==='')delete settings().texture;
    else settings().texture=Number(textures.value);
    refresh();changed();
  };
  function sync(){refresh();for(const f of inputs)f();get('[data-visible]').checked=settings().visible!==0;render();}
  function changed(){dirty=true;reference=false;status.textContent='Unsaved material edit';render();}
  async function commit(){
    if(!dirty)return;
    const submitted=JSON.stringify(study.edits);
    await save(JSON.parse(submitted));
    dirty=submitted!==JSON.stringify(study.edits);
    status.textContent=dirty?'Newer edits pending':'Saved in LOM';
  }
  const action=fn=>async()=>{try{await fn();}catch(e){status.textContent=e.message;}};
  get('[data-visible]').onchange=e=>{settings().visible=+e.target.checked;solo=false;changed();};
  get('[data-bake]').onclick=action(async()=>{
    const button=get('[data-bake]'),layer=select.selectedIndex;
    button.disabled=true;
    try{
      await commit();if(dirty)return;
      const slot=await bake(layer);
      refresh();status.textContent='Saved '+shelf[slot].layer+' to project materials. Select it on a compatible layer.';
    }finally{button.disabled=false;}
  });
  get('[data-commit]').onclick=action(commit);
  get('[data-reset]').onclick=()=>{delete study.edits[part().name];changed();sync();};
  get('[data-source]').onclick=()=>{reference=!reference;render();};
  get('[data-clay]').onclick=()=>{reference=solo=false;clay=!clay;render();};
  get('[data-solo]').onclick=()=>{solo=!solo;reference=false;render();};
  get('[data-back]').onclick=action(async()=>{await commit();if(!dirty)panel.remove();});
  get('[data-still]').onclick=()=>{const a=document.createElement('a');a.href=painter.draw(solo?part().name:null,clay).toDataURL();a.download='Studio-Look.png';a.click();};
  for(const type of ['actor','object'])get('[data-'+type+']').onclick=action(async()=>{
    await commit();if(dirty)return;
    const p=part(),group=type==='actor';
    await add(painter.asset(q=>group?q.group===p.group:q.name===p.name),group?p.group:p.name);
    panel.remove();close();
  });
  select.onchange=sync;
  root.append(panel);sync();
}

// Optional local still intake. No timing or motion is inferred here.
export function referencePicker(root,submit){
  const dialog=document.createElement('dialog');
  dialog.style.cssText='background:#111d2e;color:white;width:min(840px,90vw);border:1px solid #587690;border-radius:12px';
  dialog.innerHTML=`<h2>New reference still</h2>
    <input type="file" accept="image/gif,image/jpeg,image/png">
    <p>Use automatic portrait tracing or click around an object to mark its outline. Mark a broad area first, then smaller details. GIFs use their first frame.</p>
    <canvas style="width:100%;max-height:48vh;object-fit:fill;cursor:crosshair"></canvas>
    <p><select><option>cloth</option><option>skin</option><option>metal</option><option>stone</option><option>sky</option><option>gold</option><option>hair</option><option>emission</option></select>
    <button data-outline>Finish outline</button> <button data-undo>Undo</button> <button data-build>Build look</button> <button data-cancel>Cancel</button></p>
    <output></output>`;
  root.appendChild(dialog);dialog.showModal();
  const get=s=>dialog.querySelector(s),view=get('canvas'),ctx=view.getContext('2d'),status=get('output');
  let original=null,points=[],regions=[];
  function paint(){
    if(!original)return;
    ctx.drawImage(original,0,0);ctx.strokeStyle='#78f3e5';ctx.lineWidth=2;
    for(const outline of [...regions.map(r=>r.outline),points]){
      ctx.beginPath();for(const [x,y] of outline){ctx.lineTo(x,y);ctx.fillStyle='#fff';ctx.fillRect(x-2,y-2,4,4);}
      if(outline!==points)ctx.closePath();ctx.stroke();
    }
    status.textContent=regions.length+' regions · '+points.length+' points';
  }
  get('input').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    try{
      const bitmap=await createImageBitmap(file);
      const s=Math.min(1,1700/Math.max(bitmap.width,bitmap.height));
      if(Math.min(bitmap.width,bitmap.height)*s<64)throw Error('Use a larger image.');
      original=canvas(Math.round(bitmap.width*s),Math.round(bitmap.height*s));
      const c=original.getContext('2d');c.fillStyle='#151921';c.fillRect(0,0,original.width,original.height);
      c.drawImage(bitmap,0,0,original.width,original.height);bitmap.close();
      view.width=original.width;view.height=original.height;points=[];regions=[];paint();
    }catch(err){status.textContent=err.message;}
  };
  view.onclick=e=>{
    if(!original||points.length>=256)return;
    const b=view.getBoundingClientRect();
    points.push([Math.round((e.clientX-b.left)*view.width/b.width),Math.round((e.clientY-b.top)*view.height/b.height)]);paint();
  };
  get('[data-undo]').onclick=()=>{if(points.length)points.pop();else points=regions.pop()?.outline??[];paint();};
  get('[data-outline]').onclick=()=>{
    if(points.length<3||regions.length>=30){status.textContent='Mark at least three points, up to 30 regions.';return;}
    regions.push({name:'part'+(regions.length+1),group:'Subject',material:get('select').value,outline:points});points=[];paint();
  };
  get('[data-cancel]').onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  get('[data-build]').onclick=async e=>{
    if(!original||points.length){status.textContent='Choose a still and finish any open outline.';return;}
    e.target.disabled=true;status.textContent='Building independent layers…';
    try{await submit({reference:original.toDataURL(),recipe:regions.length?{regions}:null});dialog.close();}
    catch(err){status.textContent=err.message;}finally{e.target.disabled=false;}
  };
}
