import assert from 'node:assert/strict';
import {desktopStage} from '../web/desktop-stage.mjs';
import {parameterEditor} from '../web/kaiso-board.mjs';
globalThis.document={createElement:()=>({})};
const events=[];
const snapshot={document:{stage3d:{},duration:2/24}};
const options={snapshot,time:4.5,active:()=>true,loadArt:async()=>{},prepareSceneDetail:async()=>{},
  stage:(canvas,doc,t)=>{assert.equal(doc,snapshot.document);events.push([canvas.width,canvas.height,t]);},
  png:async()=>new Blob(['png']),makeMix:async()=>new Blob(['pcm']),progress:()=>{},
  api:async(path,data)=>{
    events.push(path);
    if(path.includes('png-frames'))assert.equal(new DataView(await data.arrayBuffer()).getUint32(0),3);
    return {json:async()=>({job:'x'}),blob:async()=>new Blob(['video'])};
  }};
assert.equal(await (await desktopStage(options)).text(),'png');
assert.deepEqual(events.splice(0),[[1920,1080,4.5]]);
assert.equal(await (await desktopStage({...options,mode:'clip'})).text(),'video');
assert.deepEqual(events.splice(0),['render',[1280,720,0],'render/x/png-frames?start=0',[1280,720,1/24],'render/x/png-frames?start=1','render/x/finish-png?fps=24&count=2']);
await assert.rejects(desktopStage({...options,mode:'clip',active:()=>false}),/cancelled/);
assert.equal(events.pop(),'render/x/cancel');
globalThis.Option=class{constructor(text,value){Object.assign(this,{text,value});}};
const selects=[];
function el(tag){
  const e={style:{},append(){},setAttribute(){},options:[],add(o){this.options.push(o);}};
  if(tag==='select')selects.push(e);
  return e;
}
const link={kind:'Scene.Link',inputs:{},required:['source','target'],optional:[],fields:{},enums:{}};
const params={source:{bind:'granny',channel:'expression',key:'Cheek lift',slot:null},target:{bind:'granny',channel:'jointYaws',key:'Head',slot:5}};
const members={faceCheekLift:{frame:params.source},yawHead:{frame:params.target,writable:true}};
const editor=parameterEditor(link,params,el,()=>{},{methods:{link},objects:{Granny:{members:{frames:{members}}}}});
assert.deepEqual(editor.read(),params);
assert.deepEqual(selects[1].options.map(o=>o.text),['Choose a frame property','Granny.frames.yawHead']);
console.log('Frame property choices, still, clip transport and cancellation passed.');
selects.length=0;
const shot={id:'master',kind:'shot',methods:{link:'link'},members:{focal:{editable:true}}};
const target={category:'shot',bind:'master',field:'focal'};
const props=parameterEditor(link,{source:target,target},el,()=>{},{methods:{link},objects:{Master:shot}});
assert.deepEqual(props.read(),{source:target,target});
assert.equal(selects[1].options[1].text,'Master.focal');
const note={kind:'LMMI.Note',binding:'specification',inputs:{},required:[],optional:['instrumentId'],
  fields:{instrumentId:{type:'ref',target:'LMMI.Instrument'}},enums:{}};
const plan=parameterEditor(note,{},el,()=>{},{objects:{},methods:{}},{nodes:[
  {id:'pan',type:'LMMI.Instrument',params:{}},{id:'different',type:'LMMI.Sequence',params:{}}
]});
assert.deepEqual(selects.at(-1).options.map(o=>o.value),['','pan']);
selects.at(-1).value='pan';
assert.deepEqual(plan.read(),{instrumentId:'pan'});
console.log('Studio specification picker accepts matching types.');
