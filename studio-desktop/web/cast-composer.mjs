import {bodies,partOptions} from './anatomy-library.mjs';
import {humanComponents,humanAppearance,humanEdit,humanSetPart,newHumanGraph} from './human-character-graph.mjs';
import {previewHuman,humanPreviewAnatomy,compileHuman} from './human-character-painter.mjs';
import {anatomyRegions} from './human-anatomy.mjs';

// Each edit changes the actual composition consumed by compileHuman.
export function composer(root,{commit,description,notify}){
  let graph=newHumanGraph('adult'),region='nose',group='face',pending=0;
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
  const foundation=menu(picker,'Foundation',Object.entries(bodies).map(([k,v])=>[k,v.label]),'adult',v=>load(newHumanGraph(v)));
  const style=menu(picker,'Rendering',[['painted','Painted'],['cinematic','Cinematic']],'painted',v=>{graph=humanAppearance(graph,v);paint();});
  const view=menu(picker,'Framing',[['face','Face'],['full','Full body']],'face',paint);
  const category=menu(picker,'Components',Object.entries(humanComponents).map(([k,v])=>[k,v.title]),group,v=>{
    group=v;view.value=['face','skin','hair'].includes(v)?'face':'full';populate();paint();
  });
  function paint(){
    cancelAnimationFrame(pending);
    pending=requestAnimationFrame(()=>{
      if(!root.open||!root.isConnected)return;
      try{previewHuman(graph,canvas,{closeup:view.value==='face'});}catch(e){notify(e.message);}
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
    menu(parts,'Anatomy',list.map(r=>[r.id,r.label]),region,v=>{region=v;populate();});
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
  function suggest(){
    const text=description().toLowerCase();
    const age=text.match(/\b(\d{1,2})[ -]years?[ -]old/);
    graph=newHumanGraph(/elder|grandmother/.test(text)?'granny':/child/.test(text)?'child':/\bman\b/.test(text)?'man':'adult');
    if(age)graph=humanEdit(graph,'face','age',Math.max(6,Math.min(90,+age[1])));
    if(/silver|grey hair/.test(text))graph=humanEdit(graph,'hair','hair','#c2c2bf');
    if(/teal/.test(text))graph=humanEdit(graph,'wardrobe','dress','#0c787b');
    if(/headwrap/.test(text))graph=humanEdit(graph,'hair','style','wrap');
    if(/cinematic/.test(text))graph=humanAppearance(graph,'cinematic');
    load(graph);
  }
  button('Interpret description',suggest);
  button('Add rigged human',()=>commit(compileHuman(graph),false));
  button('Update human',()=>commit(compileHuman(graph),true));
  root.ontoggle=()=>{if(root.open){populate();paint();}};
  return {load,suggest};
}
