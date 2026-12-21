// View state only. All edits go through previewGraph and the existing LOM receipt.
export function starter(pin,{methods,starters,graphVersion},style){
  const m=methods.productionStyle;
  if(!Object.values(m.enums.template).includes(style))throw Error('Unknown recipe');
  return {version:graphVersion,name:'Production',output:'film',nodes:[
    {id:'original',type:methods.project.kind,inputs:{},params:pin},
    {id:'look',type:m.kind,inputs:{project:'original'},params:starters[style]},
    {id:'film',type:methods.output.kind,inputs:{scene:'look'},params:{title:style.replaceAll('_',' ')}}
  ]};
}

export function insertBeforeOutput(graph,type,params,port='project'){
  const nodes=graph.nodes.slice(),index=nodes.findIndex(n=>n.id===graph.output);
  const out=nodes[index];
  if(!out?.inputs.scene)throw Error('Choose a scene output first.');
  let i=1;
  while(nodes.some(n=>n.id==='step'+i))i++;
  const id='step'+i;
  nodes.splice(index,1,{id,type,inputs:{[port]:out.inputs.scene},params},
    {...out,inputs:{...out.inputs,scene:id}});
  return {...graph,nodes};
}

export function mountBoard(host,{help,pin,fresh,read,preview,el,btn,report,focusNode}){
  const {methods,objects}=help;
  const header=el('div',undefined,'lom-controls');
  const monitor=el('section'),strip=el('div',undefined,'lom-controls');
  const board=el('div'),toolbar=el('div',undefined,'lom-controls');
  board.style.cssText='overflow:auto;background:#0b1627 radial-gradient(#284363 1px,transparent 1px) 0 0/16px 16px;border-radius:10px;margin:10px 0';
  host.append(header,monitor,strip,board,toolbar);
  const pretty=s=>s.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase());
  if(fresh){
    header.append(el('strong','Start from a recipe'));
    for(const [name,style] of Object.entries(methods.productionStyle.enums.template)){
      header.append(btn(pretty(name),()=>preview(starter(pin,help,style))));
    }
  }
  const fields=frameFields(objects);
  const select=(label,items)=>{
    const s=el('select');s.setAttribute('aria-label',label);s.style.maxWidth='100%';
    for(const [value,text] of items)s.add(new Option(text,value));
    return s;
  };
  if(fields.some(f=>f.info.writable)){
    const options=fields.map((f,i)=>[i,f.title]);
    const src=select('Frame source',options),dst=select('Frame target',options.filter(([i])=>fields[i].info.writable));
    dst.selectedIndex=Math.min(1,dst.options.length-1);
    const number=(label,value)=>{
      const e=el('input');e.type='number';e.step='any';e.value=value;e.style.width='5rem';e.setAttribute('aria-label',label);return e;
    };
    const scale=number('Scale',1),offset=number('Offset',0);
    toolbar.append(el('strong','Frame link'),src,el('span','×'),scale,el('span','+'),offset,el('span','→'),dst,
      btn('Connect',()=>{
        if(![scale,offset].every(n=>Number.isFinite(n.valueAsNumber)))throw Error('Enter scale and offset.');
        return preview(insertBeforeOutput(read(),methods.link.kind,{source:fields[src.value].info.frame,
          target:fields[dst.value].info.frame,scale:scale.valueAsNumber,offset:offset.valueAsNumber}));
      }),btn('Disconnect',()=>preview(insertBeforeOutput(read(),methods.unlink.kind,{target:fields[dst.value].info.frame}))));
  }
  const recipes=[];
  for(const [name,m] of Object.entries(methods)){
    if(m.inputs?.project&&m.output==='scene'&&m.enums.style&&m.required.every(k=>k==='style')){
      for(const [label,style] of Object.entries(m.enums.style))recipes.push({name,label,style,type:m.kind});
    }
  }
  const recipe=select('Recipe node',recipes.map(({name,label},i)=>[i,pretty(name)+' · '+pretty(label)]));
  toolbar.append(recipe,btn('Add recipe',()=>{
    const r=recipes[recipe.value];return preview(insertBeforeOutput(read(),r.type,{style:r.style}));
  }));
  const positions=new Map();
  function draw(graph){
    board.replaceChildren();toolbar.hidden=!graph.nodes.length;
    if(!graph.nodes.length)return;
    const surface=el('div');
    surface.style.cssText='position:relative;height:320px;width:'+Math.max(620,graph.nodes.length*196)+'px';
    const wires=el('canvas');wires.width=Math.max(620,graph.nodes.length*196);wires.height=320;
    surface.append(wires);board.append(surface);
    const boxes=new Map();
    const repaint=()=>{
      const ctx=wires.getContext('2d');ctx.clearRect(0,0,wires.width,wires.height);
      ctx.strokeStyle='#6bcbf8';ctx.lineWidth=2;
      for(const n of graph.nodes)for(const [i,from] of Object.values(n.inputs).entries()){
        const a=boxes.get(from),b=boxes.get(n.id);if(!a||!b)continue;
        const x=a.offsetLeft+a.offsetWidth,y=a.offsetTop+28,u=b.offsetLeft,v=b.offsetTop+54+i*23;
        ctx.beginPath();ctx.moveTo(x,y);ctx.bezierCurveTo(x+50,y,u-50,v,u,v);ctx.stroke();
      }
    };
    for(const [i,n] of graph.nodes.entries()){
      const card=el('section'),title=el('strong',n.id);
      const [x,y]=positions.get(n.id)??[12+i*196,15+i%2*36];
      card.style.cssText='position:absolute;box-sizing:border-box;width:155px;padding:9px;background:#142a44;border:1px solid #4589bd;border-radius:9px;overflow:hidden;left:'+x+'px;top:'+y+'px';
      title.style.cssText='display:block;cursor:move;touch-action:none';
      title.onpointerdown=e=>{
        const dx=e.clientX-card.offsetLeft,dy=e.clientY-card.offsetTop;title.setPointerCapture(e.pointerId);
        title.onpointermove=p=>{
          const left=Math.max(0,Math.min(wires.width-155,p.clientX-dx)),top=Math.max(0,Math.min(wires.height-card.offsetHeight,p.clientY-dy));
          card.style.left=left+'px';card.style.top=top+'px';positions.set(n.id,[left,top]);repaint();
        };
        title.onlostpointercapture=()=>{title.onpointermove=null;};
      };
      const socket=el('span','◉');
      socket.style.cssText='float:right;cursor:grab;color:#70dcff';
      socket.title='Drag to a compatible input';socket.draggable=true;
      socket.ondragstart=e=>e.dataTransfer.setData('application/x-kaiso-node',n.id);
      card.append(socket,title,el('small',n.type));
      if(focusNode){
        card.dataset.node=n.id;
        const inspect=el('button','Inspect');inspect.type="button";inspect.dataset.inspect=n.id;
        inspect.onclick=()=>{for(const b of boxes.values())b.classList.remove('active-node');card.classList.add('active-node');focusNode(n.id);};
        card.append(inspect);
      }
      if(n.type===methods.productionStyle.kind&&n.params.style)card.append(el('small',n.params.style.replaceAll('_',' ')));
      if(n.params.target?.channel)card.append(el('small',n.params.target.channel+' · '+n.params.target.key));
      for(const [port,from] of Object.entries(n.inputs)){
        const input=select(n.id+' · '+port,inputsFor(graph,n,port,methods).map(other=>[other.id,other.id]));
        input.value=from;
        input.ondragover=e=>e.preventDefault();
        input.ondrop=e=>{
          e.preventDefault();
          const id=e.dataTransfer.getData('application/x-kaiso-node');
          if(!inputsFor(graph,n,port,methods).some(other=>other.id===id))return report(Error('Choose a compatible upstream node.'));
          input.value=id;input.onchange();
        };
        input.onchange=async()=>{
          const value=input.value;input.value=from;
          try{
            const edited=read();edited.nodes.find(node=>node.id===n.id).inputs[port]=value;
            await preview(edited);
          }catch(e){report(e);}
        };
        card.append(input);
      }
      if(n.id!==graph.output&&Object.keys(n.inputs).length===1){
        card.append(btn('Remove',()=>{
          const next=read(),item=next.nodes.find(x=>x.id===n.id);
          next.nodes=next.nodes.filter(x=>x!==item);
          for(const other of next.nodes)for(const [port,id] of Object.entries(other.inputs)){
            if(id===item.id)other.inputs[port]=Object.values(item.inputs)[0];
          }
          return preview(next);
        }));
      }
      boxes.set(n.id,card);surface.append(card);
    }
    repaint();
  }
  let revision=0,playhead=0,stop=()=>{};
  async function show(doc){
    stop();
    const generation=++revision;
    monitor.replaceChildren();strip.replaceChildren();
    if(!doc)return;
    const [{stage,loadArt},{preparePlayback},{frameStage}]=await Promise.all([
      import('./scene.mjs'),import('./sound.mjs'),import('./frame-links.mjs')]);
    await loadArt(doc);
    if(generation!==revision)return;
    const {delivery,catalog,clock:sampleClock}=await import('./lmmi-engine.mjs');
    const registry=catalog(doc);
    const plan=delivery(doc),fps=plan.fps;
    const canvas=el('canvas'),scrub=el('input'),clock=el('small');
    canvas.width=640;canvas.height=Math.round(640*plan.height/plan.width);canvas.style.width='100%';
    scrub.type='range';scrub.min=0;scrub.max=Math.max(0,doc.duration-1/fps);scrub.step=1/fps;scrub.value=0;
    scrub.style.width='100%';scrub.setAttribute('aria-label','Storyboard time');
    const readings=el('section'),stats=el('small');
    if(doc.lmmi){
      readings.append(el('small',plan.width+' × '+plan.height+' · '+plan.rate+' fps · '+(plan.master?.codec??'h264')+' · '+plan.threads+' encoder threads'));
      const w=plan.workspace;
      if(w)readings.append(el('small',w.phase+' · '+w.review+' · '+w.currency+' '+plan.costPerFrame.toFixed(2)+' per frame · priority '+plan.priority));
      readings.append(stats);
      if(registry.ProductionIntelligence){
        const inspect=el('button','Review mix and audition stems');
        inspect.type='button';
        const panel=el('section');
        readings.append(inspect,panel);
        inspect.onclick=async()=>{
          inspect.disabled=true;
          panel.replaceChildren(el('small','Measuring mix…'));
          try{
            const {performanceStems,wav}=await import('./sound.mjs');
            const tracks=await performanceStems(doc);
            if(generation!==revision)return;
            const {lufs,peak,warnings}=tracks.report;
            panel.replaceChildren(el('small',lufs.toFixed(1)+' LUFS · estimated '+peak.toFixed(2)+' dBTP · '+
              (warnings.join(' · ')||'Within mix limits')));
            for(const [name,key] of [['Full mix','mix'],['Timed dialogue','dialogue'],['Ducked backing','backing'],
              ['Tonal estimate','tonal'],['Percussion estimate','percussive']]){
              if(!tracks[key])continue;
              const audio=el('audio'),url=URL.createObjectURL(wav(tracks[key]));
              audio.src=url;audio.controls=true;audio.setAttribute('aria-label',name);
              panel.append(el('small',name),audio);
              const dispose=new MutationObserver(()=>{
                if(!monitor.contains(audio)||!monitor.isConnected){
                  audio.pause();URL.revokeObjectURL(url);dispose.disconnect();
                }
              });
              dispose.observe(document.body,{subtree:true,childList:true});
            }
          }catch(error){
            panel.replaceChildren(el('small',error.message));inspect.disabled=false;
          }
        };
      }
      if(registry.GlottalPhonationModel){
        const {renderVoice}=await import('./lmmi-voice.mjs');
        const {wav}=await import('./sound.mjs');
        for(const cue of registry.GlottalPhonationModel){
          if(cue.text==='…')continue;
          const {output,report:r}=renderVoice(doc.lmmiTakes?.[cue.id],cue,registry);
          const profile=doc.lmmiTakes?.[cue.id]?.cadence;
          if(profile){
            readings.append(el('small','Trinidad cadence study · '+profile.phrases+
              ' measured phrases · '+profile.registerHz+' Hz register · '+profile.pauseMs+
              ' ms reference pause · synthetic performance'));
            readings.append(el('small',profile.credit));
          }
          const player=el('audio');
          player.controls=true;
          player.setAttribute('aria-label','Solo '+cue.id);
          const url=URL.createObjectURL(wav(output));
          player.src=url;
          const dispose=new MutationObserver(()=>{
            if(!monitor.contains(player)||!monitor.isConnected){
              player.pause();URL.revokeObjectURL(url);dispose.disconnect();
            }
          });
          readings.append(el('small',cue.text),player,el('small',
            r.provider+' · '+r.timbre+' · '+r.loudnessLufs.toFixed(1)+' LUFS · estimated peak '+
            r.truePeakDbtp.toFixed(1)+' dBTP · '+Math.round(r.centroidHz)+' Hz centroid '+
            r.warnings.join(' · ')));
          dispose.observe(document.body,{subtree:true,childList:true});
        }
      }
    }
    const label=ref=>fields.find(({info:{frame:f}})=>f.bind===ref.bind&&f.channel===ref.channel&&f.slot===ref.slot&&f.key===ref.key)?.title??ref.key;
    const rows=(doc.stage3d?.frameLinks??[]).map(({source,target})=>{
      const row=el('small'),value=el('strong');
      row.append(label(source)+' → '+label(target)+'  ',value);
      readings.append(row);return value;
    });
    const seek=t=>{
      playhead=Math.max(0,Math.min(+scrub.max,Math.round(Number(t)*fps)/fps));
      scrub.value=playhead;clock.textContent=playhead.toFixed(2)+' s';
      stage(canvas,doc,playhead);
      let index=0;
      const state=sampleClock(registry,playhead);
      if(doc.lmmi){
        const metrics=canvas.lmmiMetrics;
        stats.textContent='Source '+state.time.toFixed(3)+' s · '+state.signal+
          (metrics?' · mean luma '+metrics.luma.toFixed(3):'')+
          (metrics?.review?' · '+metrics.correctionEV.toFixed(2)+' EV · '+metrics.review:'')+
          (metrics?.metric?' · '+metrics.metric+' '+(typeof metrics.result==='number'?metrics.result.toFixed(4):metrics.result??'perfect match'):'');
      }
      if(rows.length)frameStage(doc.stage3d,state.time,(_s,_d,v)=>rows[index++].textContent=v.toFixed(3));
    };
    let playing=null,serial=0;
    const play=el('button','Play');play.type='button';
    stop=()=>{
      serial++;
      if(playing)playing.stop();
      playing=null;play.textContent='Play';
    };
    play.onclick=async()=>{
      if(playing){stop();return;}
      const attempt=++serial;
      try{
        const begin=await preparePlayback(doc);
        if(serial!==attempt||generation!==revision||!canvas.isConnected)return;
        playing=begin(playhead>=+scrub.max?0:playhead);play.textContent='Pause';
        const tick=now=>{
          if(serial!==attempt)return;
          if(generation!==revision||!canvas.isConnected||canvas.closest('dialog:not([open])')){stop();return;}
          try{
            const at=playing.time(now);
            if(Math.round(at*fps)!==Math.round(playhead*fps))seek(at);
            if(at>=doc.duration)stop();else requestAnimationFrame(tick);
          }catch(error){stop();report(error);}
        };
        requestAnimationFrame(tick);
      }catch(error){stop();report(error);}
    };
    scrub.oninput=()=>{try{stop();seek(scrub.value);}catch(e){report(e);}};
    monitor.append(canvas,scrub,play,clock,readings);
    strip.style.cssText='display:flex;flex-wrap:nowrap;overflow:auto';
    seek(Math.min(playhead,Number(scrub.max)));
    for(const shot of doc.shots){
      const tile=el('section'),thumb=el('canvas');
      tile.style.cssText='flex:0 0 152px;padding:6px;border:1px solid #38516c;border-radius:8px';
      thumb.width=144;thumb.height=81;
      const jump=btn(shot.name+' · '+shot.start+'s',()=>{stop();seek(shot.start);});
      jump.prepend(thumb);
      const focal=el('input');focal.type='number';focal.value=shot.focal;focal.style.width='4rem';
      const field=Object.values(objects).find(o=>o.kind==='shot'&&o.id===shot.id)?.members.focal;
      tile.append(jump);
      if(field?.editable){
        focal.min=field.min;focal.max=field.max;focal.step='any';focal.required=true;
        focal.setAttribute('aria-label',shot.name+' focal length');
        tile.append(focal,btn('Set '+field.unit,()=>{
          if(!focal.checkValidity())throw Error('Check the focal length.');
          return preview(insertBeforeOutput(read(),methods.stageEdit.kind,{category:'shot',bind:shot.id,focal:focal.valueAsNumber}));
        }));
      }
      strip.append(tile);
      await new Promise(resolve=>requestAnimationFrame(resolve));
      if(generation!==revision)return;
      stage(thumb,doc,shot.start);
    }
  }
  return {draw,time:()=>playhead,show:doc=>show(doc).catch(report)};
}

// Use the validator's accepted input types, including polymorphic object nodes.
export function inputsFor(graph,node,port,methods){
  const schema=new Map(Object.values(methods).map(m=>[m.kind,m]));
  const accepted=schema.get(node.type)?.accepts[port]??[];
  const prior=graph.nodes.slice(0,graph.nodes.indexOf(node));
  return prior.filter(n=>{
    let source=n;
    while(source.type==='Object.Inherit'){
      const parent=prior.findIndex(candidate=>candidate.id===source.inputs.base);
      if(parent<0||parent>=prior.indexOf(source))return false;
      source=prior[parent];
    }
    const output=schema.get(source.type)?.output??source.params.kind;
    return n.id===node.inputs[port]||accepted.includes(output)||
      (accepted.includes('object')&&!['scene','project','environment','document'].includes(output));
  });
}

function frameFields(objects){
  const fields=[];
  for(const [name,obj] of Object.entries(objects)){
    for(const [key,info] of Object.entries(obj.members.frames?.members??{})){
      fields.push({title:name+'.frames.'+key,info});
    }
  }
  return fields;
}

function propertyFields(objects){
  const fields=[];
  for(const [name,obj] of Object.entries(objects)){
    function add(scope,path){
      if(!scope.methods?.link)return;
      for(const [key,info] of Object.entries(scope.members)){
        if(!info.editable)continue;
        const ref={category:obj.kind,bind:obj.id,field:key};
        if(scope.slot!==undefined)Object.assign(ref,{slot:scope.slot,material:scope.label});
        fields.push({title:path+'.'+key,info:{...info,frame:ref,writable:true}});
      }
    }
    add(obj,name);
    for(const [part,material] of Object.entries(obj.members.rig?.members.materials?.members??{})){
      add(material,name+'.rig.materials.'+part);
    }
  }
  return fields;
}

export function parameterEditor(method,params,el,changed,help,graph){
  const form=el('section');
  const fields=new Map();
  const keys=new Set([...Object.keys(params),...method.required,...method.optional]);
  for(const key of keys){
    if(Object.prototype.hasOwnProperty.call(method.inputs,key)||key==='template'&&method.kind==='Production.Style')continue;
    const value=params[key],spec=method.fields[key]??{};
    const label=el('label',key+(spec.unit?' · '+spec.unit:''));
    label.title=spec.note??method.description;
    label.style.cssText='display:grid;grid-template-columns:1fr 2fr;gap:4px;margin:6px 0';
    const cases=method.enums[key],required=method.required.includes(key);
    let input,read;
    const endpoint=help&&[help.methods.link?.kind,help.methods.unlink?.kind].includes(method.kind)&&['source','target'].includes(key);
    if(endpoint&&help.objects){
      const current=params.target??params.source;
      const choices=current?(current.channel?frameFields:propertyFields)(help.objects):
        [...frameFields(help.objects),...propertyFields(help.objects)];
      const options=choices.filter(f=>key==='source'||f.info.writable);
      input=el('select');
      input.add(new Option('Choose a frame property',''));
      let selected='';
      for(const {title,info} of options){
        const frame=info.frame;
        const option=new Option(title,JSON.stringify(frame));
        option.title=info.note||info.description||title;
        input.add(option);
        if(value&&['bind','channel','slot','key','field','category','material'].every(k=>(frame[k]??null)===(value[k]??null)))selected=option.value;
      }
      if(value&&!selected){
        selected=JSON.stringify(value);
        input.add(new Option('Pinned · '+value.bind+' · '+(value.key??value.field),selected));
      }
      input.value=selected;
      read=()=>JSON.parse(input.value);
    }else if(cases&&!method.lists.includes(key)){
      input=el('select');input.add(new Option(required?'Choose…':'Default',''));
      for(const [name,raw] of Object.entries(cases))input.add(new Option('.'+name,JSON.stringify(raw)));
      if(value!==undefined&&!Object.values(cases).some(v=>JSON.stringify(v)===JSON.stringify(value)))
        input.add(new Option(JSON.stringify(value),JSON.stringify(value)));
      input.value=value===undefined?'':JSON.stringify(value);
      read=()=>JSON.parse(input.value);
    }else if(typeof value==='number'||spec.type==='float'||spec.type==='int'){
      input=el('input');input.type='number';input.step=spec.type==='int'?1:'any';
      if(spec.min!=null)input.min=spec.min;
      if(spec.max!=null)input.max=spec.max;
      input.value=value??'';
      read=()=>{if(!input.checkValidity())throw Error('Check '+key);return input.valueAsNumber;};
    }else if(method.binding&&spec.type==='ref'){
      input=el('select');input.add(new Option('Unassigned',''));
      const ids=new Set((graph?.nodes??[]).filter(n=>n.type===spec.target).map(n=>n.params.id??n.id));
      for(const obj of Object.values(help?.objects??{}))if(obj.kind===spec.target)ids.add(obj.id);
      if(value)ids.add(value);
      for(const id of ids)input.add(new Option(id,id));
      input.value=value??'';read=()=>input.value;
    }else if(method.kind==='LMMI.GlottalPhonationModel'&&key==='actorId'&&help?.objects){
      input=el('select');input.add(new Option('Default',''));input.add(new Option('No facial rig','unbound'));
      for(const [name,obj] of Object.entries(help.objects)){
        if(Object.values(obj.methods??{}).includes('lmmiPerformance'))input.add(new Option(name,obj.id));
      }
      if(value&&!Array.from(input.options).some(o=>o.value===value))input.add(new Option(value,value));
      input.value=value??'';read=()=>input.value;
    }else if(method.binding&&key==='bind'&&help?.objects){
      input=el('select');
      input.add(new Option(method.binding==='lens'?'All shots':'Choose a rig',''));
      for(const [name,obj] of Object.entries(help.objects)){
        if(obj.methods&&Object.values(obj.methods).some(m=>help.methods[m]?.kind===method.kind))
          input.add(new Option(name,obj.id));
      }
      if(value&&!Array.from(input.options).some(o=>o.value===value))input.add(new Option(value,value));
      input.value=value??'';read=()=>input.value;
    }else if(method.binding&&key==='id'){
      input=el('input');input.value=value??'';input.placeholder='Node identifier';read=()=>input.value;
    }else if(typeof value==='string'||spec.type==='string'){
      input=el('input');input.value=value??'';input.placeholder=spec.default??'';read=()=>input.value;
    }else{
      input=el('textarea');input.rows=value===undefined?1:3;
      input.value=value===undefined?'':JSON.stringify(value,null,2);input.placeholder='JSON value';
      read=()=>JSON.parse(input.value);
    }
    if(method.binding&&input.type==='number')input.placeholder=method.binding==='processor'?String(spec.default):'Unchanged';
    input.style.minWidth='0';input.setAttribute('aria-label',method.kind+' '+key);
    input.oninput=changed;input.onchange=changed;
    fields.set(key,()=>input.value===''&&value!==''?undefined:read());
    label.append(input);form.append(label);
  }
  return {form,read:()=>Object.fromEntries([...fields].map(([k,get])=>[k,get()]).filter(([,v])=>v!==undefined))};
}

// Allow incomplete multi-input graphs while editing. LOM checks all ports before preview.
export function addOperation(graph,help,selector,pin){
  const method=help.methods[selector];
  if(!method||graph.nodes.length>=64)throw Error('Choose an operation on a graph with fewer than 64 nodes.');
  const next=JSON.parse(JSON.stringify(graph));
  let id=selector,index=1;
  while(next.nodes.some(n=>n.id===id))id=selector+(++index);
  const node={id,type:method.kind,inputs:{},params:{}};
  if(selector==='project'||selector==='object')Object.assign(node.params,pin);
  if(selector==='output')node.params.title=next.name;
  const out=next.nodes.find(n=>n.id===next.output);
  const i=out&&method.output!=='document'?next.nodes.indexOf(out):next.nodes.length;
  next.nodes.splice(i,0,node);
  for(const port of Object.keys(method.inputs)){
    const options=inputsFor(next,node,port,help.methods);
    node.inputs[port]=options[options.length-1]?.id??'';
  }
  if(method.output==='document')next.output=id;
  else if(out&&method.output==='scene')out.inputs.scene=id;
  return next;
}
