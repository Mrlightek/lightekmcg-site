import {bodies,partOptions} from './anatomy-library.mjs';
import {humanComponents,humanAppearance,humanEdit,humanSetPart,newHumanGraph} from './human-character-graph.mjs';
import {previewHuman,humanPreviewAnatomy,compileHuman} from './human-character-painter.mjs';
import {anatomyRegions} from './human-anatomy.mjs';

// Each edit changes the actual composition consumed by compileHuman.
export function composer(root,{commit,description,notify,onPreview,measurements}){
  let graph=humanAppearance(newHumanGraph('adult'),'cinematic'),region='nose',group='face',pending=0;
  root.innerHTML='<summary>Human composer</summary><div class="lc-grid" data-picker></div><canvas width="520" height="520" aria-label="Select anatomy on character"></canvas><div class="lc-grid" data-parts></div><div class="lc-grid" data-properties></div><div class="lc-bar"></div>';
  const find=s=>root.querySelector(s),canvas=find('canvas');
  const picker=find('[data-picker]'),parts=find('[data-parts]'),props=find('[data-properties]');
  function control(container,title,input){
    const label=document.createElement('label');label.textContent=title;
    label.append(input);container.append(label);return input;
  }
  function menu(container,title,values,selected,onchange){
    const node=control(container,title,document.createElement('select'));
    for(const [k,v] of values)node.add(new Option(v,k));
    node.value=selected;node.onchange=()=>onchange(node.value);return node;
  }
  function button(title,fn){
    const b=document.createElement('button');b.type='button';b.textContent=title;
    b.onclick=()=>{try{fn();}catch(e){notify(e.message);}};find('.lc-bar').append(b);
  }
  const foundation=menu(picker,'Foundation',Object.entries(bodies).map(([k,v])=>[k,v.label]),'adult',v=>load(humanAppearance(newHumanGraph(v),style.value)));
  const style=menu(picker,'Rendering',[['painted','Painted'],['cinematic','Cinematic']],'painted',v=>{graph=humanAppearance(graph,v);paint();});
  const view=menu(picker,'Framing',[['face','Face'],['full','Full body']],'face',paint);
  const category=menu(picker,'Components',Object.entries(humanComponents).map(([k,v])=>[k,v.title]),group,v=>{
    group=v;view.value=['face','skin','hair'].includes(v)?'face':'full';populate();paint();
  });
  function paint(){
    cancelAnimationFrame(pending);
    pending=requestAnimationFrame(()=>{
      if(!root.open||!root.isConnected)return;
      try{previewHuman(graph,canvas,{closeup:view.value==='face'});onPreview(canvas);}catch(e){notify(e.message);}
    });
  }
  function params(key){return graph.nodes.find(n=>n.id===key).params;}
  function populate(){
    props.replaceChildren();parts.replaceChildren();
    category.value=group;
    for(const [k,f] of Object.entries(humanComponents[group].fields)){
      const update=v=>{graph=humanEdit(graph,group,k,v);paint();};
      const value=params(group)[k];
      if(f.kind==='select')menu(props,f.label,f.values,value,update);
      else{
        const el=control(props,f.label,document.createElement('input'));el.type=f.kind;
        if(f.kind==='range'){el.min=f.min;el.max=f.max;el.step=f.step;}
        el.value=value;
        const show=()=>{if(el.type==='range')el.parentElement.firstChild.nodeValue=f.label+' · '+el.value;};
        show();el.oninput=()=>{update(el.type==='range'?+el.value:el.value);show();};
      }
    }
    const list=anatomyRegions.filter(r=>r.group===group);
    if(!list.length)return;
    if(!list.some(r=>r.id===region))region=list[0].id;
    if(group==='face'){
      const tray=document.createElement('div');
      tray.style.cssText='display:flex;gap:5px;flex-wrap:wrap;grid-column:1/-1';
      for(const item of list){
        const chip=document.createElement('button');
        chip.type='button';chip.textContent=item.label;
        chip.setAttribute('aria-pressed',String(item.id===region));
        chip.style.cssText='padding:5px 9px;font-size:12px;border-radius:15px;'+(item.id===region?'background:#185282;border-color:#71dcff':'');
        chip.onclick=()=>{region=item.id;populate();};
        tray.append(chip);
      }
      parts.append(tray);
    }else menu(parts,'Anatomy',list.map(r=>[r.id,r.label]),region,v=>{region=v;populate();});
    menu(parts,'Shape',Object.entries(partOptions(region)).map(([k,p])=>[k,p.label]),params(group).parts?.[region]||'classic',v=>{
      graph=humanSetPart(graph,region,v);paint();
    });
  }
  canvas.onclick=e=>{
    const b=canvas.getBoundingClientRect(),x=(e.clientX-b.left)*canvas.width/b.width,y=(e.clientY-b.top)*canvas.height/b.height;
    const dist=r=>Math.hypot((x-r.x)/r.rx,(y-r.y)/r.ry);
    const r=humanPreviewAnatomy(graph,canvas,{closeup:view.value==='face'}).sort((a,b)=>dist(a)-dist(b))[0];
    if(dist(r)>2)return;
    region=r.id;group=r.group;populate();
  };
  function load(source){
    graph=JSON.parse(JSON.stringify(source));foundation.value=graph.template;style.value=graph.appearance||'painted';
    populate();paint();
  }
  function fitFace(values,source=graph){
    for(const key of ['cheeks','jaw','nose','eyes','lips']){
      if(Number.isFinite(values?.[key]))source=humanEdit(source,'face',key,values[key]);
    }
    load(source);
  }
  function suggest(){fitFace(measurements?.(),describeHuman(description()));}
  button('Interpret description',suggest);
  button('Add rigged human',()=>commit(compileHuman(graph),false));
  button('Update human',()=>commit(compileHuman(graph),true));
  root.ontoggle=()=>{if(root.open){populate();paint();}};
  load(graph);
  return {load,suggest,fitFace,paint,graph:()=>graph,sample:(group,k,value)=>load(humanEdit(graph,group,k,value)),
    pick:(x,y)=>{const b=canvas.getBoundingClientRect();canvas.onclick({clientX:b.left+x*b.width,clientY:b.top+y*b.height});}};
}

// Resolve free prose and explicit overrides against the same editable graph.
export function describeHuman(description){
  const text=description.toLowerCase();
  const age=text.match(/\b(\d{1,2})[ -]years?[ -]old/);
  let graph=newHumanGraph(/elder|grandmother/.test(text)?'granny':/child/.test(text)?'child':/\bman\b/.test(text)?'man':'adult');
  const change=(group,key,v)=>{graph=humanEdit(graph,group,key,v);};
  if(age)change('face','age',Math.max(6,Math.min(90,+age[1])));
  const palette={silver:'#c2c2bf',grey:'#979695',teal:'#0c787b',blue:'#305f92',green:'#487255',brown:'#643f30',black:'#231c20',gold:'#dca851',red:'#ad3733',white:'#f0eee5'};
  for(const [color,value] of Object.entries(palette)){
    for(const [word,group,key] of [['hair','hair','hair'],['curls','hair','hair'],['eyes','face','iris'],['headwrap','hair','wrap'],['skin','skin','tone']]){
      if(text.includes(color+' '+word))change(group,key,value);
    }
    if(['in ','wearing '].some(t=>text.includes(t+color))||['dress','shirt','tunic','coat'].some(t=>text.includes(color+' '+t)))change('wardrobe','dress',value);
  }
  for(const [group,component] of Object.entries(humanComponents)){
    for(const [key,f] of Object.entries(component.fields)){
      if(f.kind!=='select')continue;
      const found=f.values.find(([id,label])=>label.length>4&&text.includes(label.toLowerCase())||['curls','locs','bald','goatee','tunic','shorts','madras'].includes(id)&&text.includes(id));
      if(found)change(group,key,found[0]);
    }
  }
  if(/headwrap/.test(text))change('hair','style','wrap');
  if(!/painted/.test(text))graph=humanAppearance(graph,'cinematic');
  for(const {id} of anatomyRegions){
    for(const [profile,{label}] of Object.entries(partOptions(id))){
      if(label.length>=6&&text.includes(label.toLowerCase())&&['jaw','eye_l','eye_r','brow_l','brow_r','nose','mouth','ear'].includes(id))
        graph=humanSetPart(graph,id,profile);
    }
  }
  for(const [,group,k,v] of text.matchAll(/\b(\w+)\.(\w+)\s*=\s*([#\w.-]+)/g)){
    if(group==='part'){graph=humanSetPart(graph,k,v);continue;}
    const fields=Object.entries(humanComponents).find(([id])=>id===group)?.[1].fields;
    const key=Object.keys(fields||{}).find(id=>id.toLowerCase()===k);
    if(!key)throw Error('Unknown component '+group+'.'+k);
    change(group,key,fields[key].kind==='range'?Number(v):v);
  }
  return graph;
}
export function generateHuman(text){return compileHuman(describeHuman(text));}
