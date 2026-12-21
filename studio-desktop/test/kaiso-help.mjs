// Exercise the mounted editor's event handlers with a minimal local DOM.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mountKaisoHelp} from '../web/kaiso-help.mjs';
const methods=JSON.parse(execFileSync('python3',['-c',
  'import lom_procedure as k,json;print(json.dumps(k.language_help()["methods"]))'],{maxBuffer:8*1024*1024}));
class Element extends EventTarget {
  constructor(){super();this.children=[];this.style={};}
  setAttribute(){}
  append(...children){this.children.push(...children);}
  add(item){this.append(item);}
  replaceChildren(...children){this.children=children;}
  get firstChild(){return this.children[0];}
  focus(){}
  click(){this.onclick();}
  setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;}
  setRangeText(text,a,b){this.value=this.value.slice(0,a)+text+this.value.slice(b);}
}
globalThis.document={createElement:()=>new Element()};
globalThis.Option=class {constructor(name){this.value=name;}};
const host=new Element(),code=new Element();
mountKaisoHelp(host,code,methods,{Granny:{kind:'stage',methods:{style:'style',set:'stageEdit'},
  members:{height:{type:'float',min:.05,max:12,value:1.6,editable:true,unit:'m'},
    rig:{type:'component',members:{nodes:{type:'component',count:22}}}}}});
const [,hint,list,docs]=host.children;
function type(text){
  code.value=text;
  code.setSelectionRange(text.length,text.length);
  code.dispatchEvent(Object.assign(new Event('input'),{data:text.at(-1)}));
}
function key(key){
  code.dispatchEvent(Object.assign(new Event('keydown'),{key}));
}
type('scene.light(role: .ri');
assert.equal(list.firstChild.textContent,'.rim');
key('Tab');
assert.equal(code.value,'scene.light(role: .rim');
hint.firstChild.click();
assert(docs.children.some(n=>n.textContent==='role: .rim'));
type('scene.productionStyle { look in look.groups = .mu');
key('Enter');
assert(code.value.endsWith('[.music]'));
type('x.human(design: {"face": .an');
list.firstChild.click();
assert(code.value.endsWith('.angular'));
key('F1');
assert(docs.children.some(n=>n.textContent==='design: {"face": .angular}'));
type('scene.renderSettings(bit_depth: .bits16');
code.dispatchEvent(Object.assign(new Event('click'),{metaKey:true}));
assert(docs.children.some(n=>n.textContent==='bit_depth: .bits16'));
type('x.output(title: .');
assert.equal(list.children.length,0);
console.log('Kaiso editor insertion, case hints, click, Command-click and F1 passed.');

type('Granny.he');
assert.equal(list.firstChild.textContent,'height · float');
assert(hint.firstChild.textContent.includes('1.6 m'));
key('Enter');
assert.equal(code.value,'Granny.height');
key('F1');
assert(docs.children.some(n=>n.textContent==='Granny.set(height: 1.6)'));
type('Granny.ri');
key('Tab');
assert.equal(code.value,'Granny.rig.');
assert.equal(list.firstChild.textContent,'nodes · component');
type('Granny.style(');
assert(!list.children.some(n=>n.textContent==='bind'));
console.log('Member hints, F1, scoped arguments and nested completion passed.');
type('scene.lciNetworkDevice(role: .rou');
assert.equal(list.firstChild.textContent,'.router');
key('Tab');
assert.equal(code.value,'scene.lciNetworkDevice(role: .router');
key('F1');
assert(docs.children.some(n=>n.textContent.includes('auditManagementPlane')));
assert(docs.children.some(n=>n.textContent.includes('connects_segments')));
console.log('LCI enum completion, inherited documentation and relation help passed.');
