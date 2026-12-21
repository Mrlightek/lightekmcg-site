import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../web/launcher-identity.mjs',import.meta.url),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
function fixture({reducedMotion=false,failFetch=false,failPlay=false}={}){
  const listeners=new Map(),classes=new Set(['reset-mode','creative-launch']);
  const listen=(key,fn)=>listeners.set(key,fn);
  const workspace={classList:{contains:c=>classes.has(c)}};
  const art={dataset:{},closest:()=>workspace,getClientRects:()=>classes.has('creative-launch')?[{}]:[],
    removeAttribute:()=>delete art.dataset.motion};
  const video={dataset:{src:'assets/production/lightek-launcher-ambient.mp4'},paused:true,muted:false,
    addEventListener:(event,fn)=>listen('video:'+event,fn),
    pause(){this.paused=true},
    play(){if(failPlay)return Promise.reject(new Error('autoplay blocked'));this.paused=false;listeners.get('video:playing')();return Promise.resolve()}};
  const button={hidden:true,dataset:{},attrs:{},setAttribute(k,v){this.attrs[k]=v},addEventListener:(e,fn)=>listen('button:'+e,fn)};
  const reduced={matches:reducedMotion,addEventListener:(e,fn)=>listen('reduced:'+e,fn)};
  const document={hidden:false,getElementById:id=>({'creative-launch-art':art,'launch-art-loop':video,'launch-art-motion':button})[id],
    addEventListener:(e,fn)=>listen('document:'+e,fn)};
  const window={matchMedia:()=>reduced,addEventListener:(e,fn)=>listen('window:'+e,fn)};
  let requestCount=0;
  runInNewContext(source,{document,window,MutationObserver:class{constructor(sync){listen('workspace',sync)}observe(){}},
    URL:{createObjectURL:()=> 'blob:local'},fetch:async()=>{requestCount++;return {ok:!failFetch,blob:async()=>({})}}});
  return {art,video,button,document,reduced,classes,listeners,requests:()=>requestCount};
}
const f=fixture();
await tick();assert.equal(f.art.dataset.motion,'playing');assert.equal(f.video.muted,true);assert.equal(f.requests(),1);
f.listeners.get('button:click')();assert.equal(f.video.paused,true);assert.equal(f.art.dataset.motion,undefined);
f.listeners.get('button:click')();assert.equal(f.art.dataset.motion,'playing');assert.equal(f.requests(),1);
f.classes.delete('creative-launch');f.listeners.get('workspace')();assert.equal(f.video.paused,true);
f.classes.add('creative-launch');f.listeners.get('workspace')();assert.equal(f.art.dataset.motion,'playing');
f.document.hidden=true;f.listeners.get('document:visibilitychange')();assert.equal(f.video.paused,true);
f.document.hidden=false;f.listeners.get('document:visibilitychange')();assert.equal(f.art.dataset.motion,'playing');
f.reduced.matches=true;f.listeners.get('reduced:change')();assert.equal(f.video.paused,true);
for(const config of [{reducedMotion:true},{failFetch:true},{failPlay:true}]){
  const f=fixture(config);await tick();assert.equal(f.video.paused,true);assert.equal(f.art.dataset.motion,undefined);
  assert.equal(f.button.attrs['aria-label'],'Play Gatekeeper animation');
  if(config.reducedMotion)assert.equal(f.requests(),0);
}
console.log('Launcher motion: silent, pause/resume, hidden workspace and window, reduced motion, unavailable clip, blocked autoplay passed.');
