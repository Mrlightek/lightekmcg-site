// A view over the same editable film scene. Preview and install use the same mesh compiler.
export function assetWorkspace({host, send, state, commit, download, report, cast=false}) {
  const el=(tag,text,css)=>{
    const item=document.createElement(tag);
    if(text!==undefined)item.textContent=text;
    if(css)item.style.cssText=css;
    return item;
  };
  const details=el('details',undefined,'background:#0c1829;color:#e5edf8;border-radius:14px;border:1px solid #314b66;padding:14px;min-width:0');
  const title=el('summary','Asset studio','cursor:pointer;font-size:19px;font-weight:700');
  const tabs=el('div',undefined,'display:flex;gap:6px;flex-wrap:wrap;margin:14px 0');
  const pane=el('div'),note=el('p','','font-size:13px;color:#9de2ec');
  note.setAttribute('role','status');
  details.append(title,tabs,pane,note);host.append(details);
  let catalog, busy=false, previewTicket=0;
  const fail=e=>{note.textContent=e.message;report(e);};
  function button(parent,text,click){
    const b=el('button',text,'padding:8px 11px;border:1px solid #365572;border-radius:9px;background:#142943;color:#def;cursor:pointer;font-weight:600;white-space:normal');
    b.type='button';b.onclick=()=>Promise.resolve().then(click).catch(fail);
    parent.append(b);return b;
  }
  function grid(width){
    return el('div',undefined,'display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,'+width+'px),1fr))');
  }
  function input(parent,name,kind,value){
    const label=el('label',name,'display:grid;gap:4px;font-size:12px;color:#bdd2eb;align-content:start');
    const v=el(kind==='select'?'select':'input',undefined,'max-width:100%;min-width:0;width:100%;border:1px solid #375579;background:#101e30;color:#f6f8ff;border-radius:7px;padding:7px;box-sizing:border-box');
    if(kind!=='select')v.type=kind;
    v.setAttribute('aria-label',name);
    if(value!==undefined)v.value=value;
    label.append(v);parent.append(label);return v;
  }
  async function save(q){
    if(busy)return;
    busy=true;
    try {
      note.textContent='Preparing assets and validating the revision…';
      await commit(q);
      show('Saved designs');
      note.textContent=cast?'Study updated. Choose Identity to save the editable 3D study.':'Saved to this scene. Render a frame to check lighting and materials.';
    }finally{busy=false;}
  }
  function show(tab,recipe){
    previewTicket++;
    pane.replaceChildren();note.textContent='';
    for(const b of tabs.children){
      b.style.background=b.textContent===tab?'#136899':'#142943';
      b.setAttribute('aria-pressed',String(b.textContent===tab));
    }
    const doc=state(),s=doc.filmScene;
    if(tab==='Photography'){
      const cards=grid(152);pane.append(cards);
      for(const item of catalog.photos){
        const b=button(cards,item.name,()=>save({mode:'photo',key:item.key}));
        const img=el('img',undefined,'width:100%;height:98px;object-fit:cover;border-radius:6px;margin-bottom:7px');
        img.alt='';img.src=item.preview;b.prepend(img);b.title=item.source;
      }
      note.textContent='Poly Haven · CC0 · 1K colour, roughness and OpenGL normal maps. Select to download and embed all three.';
      return;
    }
    if(tab==='Saved designs'){
      const cards=grid(158);pane.append(cards);
      for(const r of s.laiDesigns||[]){
        button(cards,'Vary '+r.name,()=>show('Geometry',r));
      }
      for(const m of s.filmMaterials.filter(m=>m.laiPin))cards.append(el('p',m.name+' · CC0'));
      note.textContent='Variations create a copy. Saved designs travel with this project.';
      return;
    }
    if(tab==='Nevaeh'){
      pane.append(el('p','Fit a new hoop to an Artistry earring, add temple curls and beads where supported, and use measured fabric detail on a matched headwrap. This uses a Poly Haven download on first use.'));
      for(const o of doc.stage3d?.objects||[]){
        if(o.rig?.parts.some(p=>p.name==='head'&&o.rig.materials[p.material]?.traceUnlit)&&!o.rig.anatomyVersion)button(pane,'Detail anatomy · '+o.name,()=>save({mode:'anatomy',actor:o.id}));
        if(o.rig?.anatomyVersion==='artistry-tissue/3')button(pane,'Fit corneas and tissue volume · '+o.name,()=>save({mode:'optical',actor:o.id}));
        if(o.rig?.anatomyVersion==='artistry-volumes/2')button(pane,'Build eyes, teeth and tissue · '+o.name,()=>save({mode:'tissue',actor:o.id}));
        if(o.rig?.anatomyVersion==='artistry-contours/1')button(pane,'Fit facial volumes · '+o.name,()=>save({mode:'volumes',actor:o.id}));
        if(o.rig?.parts.some(p=>p.name==='earring')&&o.rig.parts.some(p=>p.name==='head'&&o.rig.materials[p.material]?.traceUnlit))button(pane,'Style '+o.name,()=>save({mode:'style',actor:o.id}));
      }
      if(!pane.querySelector('button'))note.textContent='Requires a rig with a named head and earring. Use Geometry for individual attachments.';
      return;
    }
    const layout=grid(255),left=el('div'),right=grid(112);
    pane.append(layout);layout.append(left,right);
    const canvas=el('canvas',undefined,'background:radial-gradient(ellipse at 45% 40%,#224564,#081020);border-radius:12px;width:100%;touch-action:none;cursor:grab');
    canvas.width=600;canvas.height=492;canvas.setAttribute('aria-label','Geometry preview');
    const caption=el('p','Building preview…','font-size:12px;color:#a5c8db');
    left.append(canvas,caption);
    const opts=input(right,'Geometry collection','select');
    for(const item of catalog.shapes)opts.add(new Option(item.group+' · '+item.name,item.key));
    const name=input(right,'Asset name','text');name.maxLength=60;
    const measures=grid(66);measures.style.gridColumn='1/-1';right.append(measures);
    const values=['Width','Height','Depth','X','Y','Z'].map(k=>{
      const v=input(measures,k+' (m)','number',0);v.step='.001';return v;
    });
    const level=input(right,'Mesh detail','select');
    for(let i=1;i<=4;i++)level.add(new Option(['Draft','Medium','Fine','High'][i-1],i));
    const surface=input(right,'Asset material','select');
    for(const m of s.filmMaterials.filter(m=>!m.cutout))surface.add(new Option(m.name,m.id));
    const actor=input(right,'Placement','select'),slot=input(right,'Attach to','select');
    actor.add(new Option('World',''));
    for(const o of doc.stage3d?.objects||[])if(o.rig)actor.add(new Option(o.name,o.id));
    actor.onchange=()=>{
      slot.replaceChildren();slot.disabled=!actor.value;
      const rig=doc.stage3d?.objects.find(o=>o.id===actor.value)?.rig;
      rig?.parts.forEach((p,i)=>slot.add(new Option(p.name||'Part '+(i+1),i)));
    };
    const params=()=>({key:opts.value,size:values.slice(0,3).map(v=>v.valueAsNumber),detail:Number(level.value)});
    let geo,yaw=.34,tilt=.17,last;
    function draw(){
      if(!geo)return;
      const ctx=canvas.getContext('2d');ctx.clearRect(0,0,600,492);
      const co=Math.cos(yaw),si=Math.sin(yaw),ct=Math.cos(tilt),st=Math.sin(tilt);
      let span=0;
      const pts=geo.points.map(([x,y,z])=>{
        const a=x*co+z*si,b=z*co-x*si;
        span=Math.max(span,Math.hypot(x,y,z));
        return [a,y*ct-b*st,b*ct+y*st];
      });
      const m=s.filmMaterials.find(m=>m.id===surface.value);
      const rgb=(m?.color||[.38,.68,.89]).map(v=>Math.pow(v,.4545)*245);
      const faces=[];
      for(let i=0;i<geo.indices.length;i+=3){
        const [a,b,c]=geo.indices.slice(i,i+3).map(j=>pts[j]);
        const [x,y,z]=b.map((v,j)=>v-a[j]),[u,v,w]=c.map((n,j)=>n-a[j]);
        const X=y*w-z*v,Y=z*u-x*w,Z=x*v-y*u;
        const light=.19+.81*Math.abs((-.38*X+.56*Y+.73*Z)/(Math.hypot(X,Y,Z)||1));
        faces.push([a[2]+b[2]+c[2],light,a,b,c]);
      }
      const scale=216/span;
      for(const [,light,...tri] of faces.sort((a,b)=>a[0]-b[0])){
        ctx.beginPath();for(const p of tri)ctx.lineTo(300+p[0]*scale,246-p[1]*scale);
        ctx.closePath();ctx.fillStyle='rgb('+rgb.map(v=>Math.round(v*light)).join(',')+')';ctx.fill();
        ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=.65;ctx.stroke();
      }
    }
    canvas.onpointerdown=e=>{last=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);};
    canvas.onpointermove=e=>{if(last){yaw+=(e.clientX-last[0])*.016;tilt+=(e.clientY-last[1])*.016;last=[e.clientX,e.clientY];draw();}};
    canvas.onlostpointercapture=()=>{last=null;};
    async function preview(){
      const ticket=++previewTicket;
      try{
        const r=await send({action:'filmAssetCatalog',geometryPreview:params()});
        if(ticket!==previewTicket)return;
        geo=r.geometry;draw();caption.textContent=r.triangles.toLocaleString()+' triangles · Drag to orbit · Solid preview';
      }catch(e){if(ticket===previewTicket){geo=null;canvas.width=600;fail(e);}}
    }
    function load(r){
      if(!catalog.shapes.some(x=>x.key===r.key)||!Array.isArray(r.size)||r.size.length!==3)throw Error('Invalid geometry recipe.');
      opts.value=r.key;name.value=r.name;level.value=r.detail||2;
      values.forEach((v,i)=>v.value=i<3?r.size[i]:r.position?.[i-3]||0);
      if(s.filmMaterials.some(m=>m.id===r.material&&!m.cutout))surface.value=r.material;
      actor.value=Array.from(actor.options).some(o=>o.value===r.placement)?r.placement:'';
      actor.onchange();if(r.anchor!==undefined&&slot.options[r.anchor])slot.value=r.anchor;
      preview();
    }
    opts.onchange=()=>load(catalog.shapes.find(r=>r.key===opts.value));
    level.onchange=preview;surface.onchange=draw;
    for(const v of values.slice(0,3))v.onchange=preview;
    const recipeData=()=>({...params(),name:name.value,position:values.slice(3).map(v=>v.valueAsNumber),material:surface.value});
    const create=button(right,'Add to scene',()=>save({...recipeData(),mode:'install',actor:actor.value,part:Number(slot.value)}));
    create.style.background='#096999';create.disabled=!s.stageBinding;
    button(left,'Export recipe',()=>download('Studio-Geometry.json',new Blob([JSON.stringify(recipeData())],{type:'application/json'})));
    const file=input(left,'Import geometry recipe','file');file.accept='.json';
    file.onchange=async()=>{try{if(file.files[0].size>16384)throw Error('Choose a Studio geometry recipe.');load(JSON.parse(await file.files[0].text()));}catch(e){fail(e);}};
    if(!s.stageBinding)note.textContent='Bind this scene to a 3D stage to add geometry.';
    load(recipe||catalog.shapes[0]);
  }
  details.ontoggle=async()=>{
    if(!details.open||catalog)return;
    try{
      catalog=await send({action:'filmAssetCatalog',atelier:true});
      for(const name of ['Geometry','Photography','Saved designs','Nevaeh'])button(tabs,name,()=>show(name));
      show('Geometry');
    }catch(e){fail(e);}
  };
}
