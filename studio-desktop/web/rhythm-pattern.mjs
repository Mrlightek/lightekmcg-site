// A rhythm is a sample-hit pattern, not a piano roll or a hidden musical backing.
import {performancePatches,getPatch} from './acoustic-performance.mjs';
export const rhythmPatches=()=>performancePatches.filter(p=>p.samples.length&&p.samples.every(s=>s.root===null));
const kit=[['kick','Deep drum','deep-drum',.90,0],['snare','Snare','snare-rim',.82,0],['clap','Clap','handclap',.72,0],['hat','Hi-hat','hat-closed',.58,.25],['conga','Conga','conga-open',.78,-.22],['iron','Iron','iron-hammer',.58,-.32],['shaker','Shaker','shaker-down',.6,.35],['bongo','Bongo','bongo-high',.72,.30]];
export const rhythmPresets={
  empty:{name:'Start empty',hits:{}},
  soca:{name:'Soca · engine room',hits:{kick:[0,4,8,12],snare:[4,12],clap:[4,12],hat:[2,6,10,14],conga:[2,5,9,13,15],iron:[2,6,10,14],shaker:[1,3,5,7,9,11,13,15],bongo:[3,7,11,15]}},
  dancehall:{name:'Dancehall · pocket',hits:{kick:[0,6,10],snare:[4,12],clap:[12],hat:[0,2,4,7,8,10,12,15],conga:[3,7,11,15],shaker:[2,6,10,14]}},
  hiphop:{name:'Hip-hop · half-time',hits:{kick:[0,3,7,10,14],snare:[8],clap:[8],hat:[0,2,4,6,8,10,12,13,14,15],shaker:[3,7,11,15]}},
  reggae:{name:'Reggae · one drop',hits:{kick:[8],snare:[8],hat:[2,6,10,14],conga:[3,7,11,15],shaker:[0,2,4,6,8,10,12,14]}}
};
export function newRhythm(preset='empty'){
 const hits=rhythmPresets[preset]?.hits;if(!hits)throw Error('Choose a rhythm preset.');
 return {bars:4,steps:16,swing:0,lanes:kit.map(([id,name,patch,level,pan])=>({id,name,patch,level,pan,mute:false,hits:[...(hits[id]??[])]}))};
}
export function copyRhythm(p){return {...p,lanes:p.lanes.map(l=>({...l,hits:[...l.hits]}))};}
export function validateRhythm(p){
 const num=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
 if(!p||!Number.isInteger(p.bars)||!num(p.bars,1,32)||![16,32].includes(p.steps)||!num(p.swing,0,.6)||!Array.isArray(p.lanes)||!num(p.lanes.length,1,16))throw Error('Invalid rhythm pattern.');
 const ids=new Set();
 for(const l of p.lanes){if(!l)throw Error('Invalid rhythm lane.');const patch=getPatch(l.patch);if(typeof l.id!=='string'||!l.id||ids.has(l.id)||typeof l.name!=='string'||!l.name||l.name.length>50||!(l.patch==='custom'?typeof l.sourceId==='string'&&l.sourceId.length>0:patch?.samples?.every(s=>s.root===null))||!num(l.level,0,1)||!num(l.pan,-1,1)||typeof l.mute!=='boolean'||!Array.isArray(l.hits)||new Set(l.hits).size!==l.hits.length||l.hits.some(h=>!Number.isInteger(h)||!num(h,0,p.steps-1)))throw Error('Invalid rhythm sound or hit.');ids.add(l.id);}
 return p;
}
export const hasRhythm=p=>p?.lanes.some(l=>!l.mute&&l.level>0&&l.hits.length);
export function rhythmEnd(track){return track.rhythm.startBeat+track.rhythm.pattern.bars*4;}
export function toggleRhythmHit(p,lane,step){const l=p.lanes.find(l=>l.id===lane);if(!l||!Number.isInteger(step)||step<0||step>=p.steps)throw Error('Invalid drum pad.');l.hits=l.hits.includes(step)?l.hits.filter(h=>h!==step):[...l.hits,step].sort((a,b)=>a-b);}
export function rhythmEvents(rhythm){
 const p=rhythm.pattern,unit=4/p.steps;return p.lanes.filter(l=>!l.mute&&l.level>0&&l.hits.length).map(l=>({lane:l,notes:Array.from({length:p.bars},(_,bar)=>l.hits.map((step,index)=>{const at=step*unit+(step%2?p.swing*unit*.5:0),beat=rhythm.startBeat+bar*4+at;return {pitch:60,beat,length:Math.min(.72,rhythm.startBeat+p.bars*4-beat),velocity:step%(p.steps/4)===0?.98:.80};})).flat()}));
}
export function changeGrid(p,next){if(![16,32].includes(next))throw Error('Invalid grid.');for(const l of p.lanes)l.hits=[...new Set(l.hits.map(h=>Math.floor(h*next/p.steps)))];p.steps=next;return p;}
export function clearRhythm(p){for(const l of p.lanes)l.hits=[];return p;}
export function changePreset(p,name){const fresh=newRhythm(name);const hits=rhythmPresets[name].hits;for(const l of p.lanes)l.hits=(hits[l.id]??[]).map(h=>h*p.steps/16);return p;}
