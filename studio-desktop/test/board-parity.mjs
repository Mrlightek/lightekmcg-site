// Headless controls, real board callbacks and real LOM catalog.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {mountBoard,addOperation,parameterEditor} from '../web/kaiso-board.mjs';
const {help,graph,source,graphs}=JSON.parse(fs.readFileSync(0));
const controls=new Map();
globalThis.Option=class{constructor(text,value){Object.assign(this,{text,value:String(value)});}};
function el(tag,text){
  return {tag,text,style:{},options:[],children:[],value:'',
    append(...items){this.children.push(...items);},replaceChildren(){this.children=[];},
    add(item){this.options.push(item);},setAttribute(name,value){if(name==='aria-label')controls.set(value,this);},
    checkValidity(){return true;},get valueAsNumber(){return Number(this.value);},
    getContext(){return {clearRect(){},beginPath(){},moveTo(){},bezierCurveTo(){},stroke(){}};}};
}
const pin=graph.nodes[0].params;
for(const [selector,m] of Object.entries(help.methods)){
  const added=addOperation(graph,help,selector,pin);
  const node=added.nodes.find(n=>!graph.nodes.some(before=>before.id===n.id));
  assert.equal(node.type,m.kind);
  assert.deepEqual(Object.keys(node.inputs).sort(),Object.keys(m.inputs).sort());
  const editor=parameterEditor(m,node.params,el,()=>{},help);
  assert.deepEqual(editor.read(),node.params,selector);
  for(const field of [...m.required,...m.optional]){
    if(field in m.inputs||field==='template'&&selector==='productionStyle')continue;
    assert(controls.has(m.kind+' '+field),selector+'.'+field);
  }
}
if(graphs){
  for(const g of graphs)for(const n of g.nodes){
    const m=Object.values(help.methods).find(method=>method.kind===n.type);
    const {read}=parameterEditor(m,n.params,el,()=>{},help);
    assert.deepEqual(read(),n.params,n.type);
  }
  process.exit(0);
}
const result={...graph,nodes:graph.nodes.map(n=>{
  const m=Object.values(help.methods).find(m=>m.kind===n.type);
  const params=parameterEditor(m,n.params,el,()=>{},help).read();
  assert.deepEqual(params,n.params,n.id);
  return {...n,params};
})};
if(!source){console.log(JSON.stringify(result));process.exit(0);}
let draft={...result,nodes:result.nodes.filter(n=>n.type!==help.methods.link.kind)};
draft.nodes.at(-1).inputs.scene='scene';
const buttons=new Map();
const board=mountBoard(el('main'),{help,pin,fresh:false,read:()=>draft,preview:g=>draft=g,el,
  btn:(name,fn)=>{buttons.set(name,fn);return el('button',name);},report:e=>{throw e;}});
board.draw(draft);
const choose=(key,name)=>{
  const input=controls.get(key);
  input.value=input.options.find(o=>o.text==='Granny.frames.'+name).value;
};
for(const [from,to,scale] of [['faceCheekLift','yawHead',4],['yawHead','rollHead',-.5],['faceCheekLift','faceSmileLift',.75]]){
  choose('Frame source',from);choose('Frame target',to);
  controls.get('Scale').value=scale;
  await buttons.get('Connect')();
  board.draw(draft);
}
console.log(JSON.stringify(draft));
