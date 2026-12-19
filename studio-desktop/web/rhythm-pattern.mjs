// A rhythm is a sample-hit pattern, not a piano roll or a hidden musical backing.
import {performancePatches,getPatch,articulations} from './acoustic-performance.mjs';
import {validateTrackProduction} from './music-production.mjs';
export const rhythmPatches=()=>performancePatches.filter(p=>p.samples.length&&p.samples.every(s=>s.root===null));
export const allRhythmPatches=()=>performancePatches.filter(p=>p.samples.length);
export const maxLanes=32,maxBars=128;
export const phraseBars=p=>p.phraseBars??1;
export const laneHits=(p,l)=>l.events?[...new Set(l.events.map(n=>Math.min(phraseBars(p)*p.steps-1,Math.floor(n.beat*p.steps/4+1e-7))))]:l.hits;
const clone=x=>JSON.parse(JSON.stringify(x));
const num=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
const patchRoot=id=>getPatch(id)?.samples?.find(s=>s.root!==null)?.root??60;
export const defaultPitch=l=>l.pitch??patchRoot(l.patch);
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
export function copyRhythm(p){return clone(p);}
export function validateRhythm(p){
 if(!p||!Number.isInteger(p.bars)||!num(p.bars,1,maxBars)||!Number.isInteger(phraseBars(p))||!num(phraseBars(p),1,p.bars)||![16,32].includes(p.steps)||!num(p.swing,0,.6)||!Array.isArray(p.lanes)||!num(p.lanes.length,0,maxLanes))throw Error('Invalid rhythm pattern.');
 const ids=new Set();let events=0;
 for(const l of p.lanes){
  if(!l)throw Error('Invalid rhythm lane.');const patch=getPatch(l.patch);
  if(typeof l.id!=='string'||!l.id||ids.has(l.id)||typeof l.name!=='string'||!l.name||l.name.length>100||!(l.patch==='custom'?typeof l.sourceId==='string'&&l.sourceId.length>0:patch?.samples?.length)||!num(l.level,0,1)||!num(l.pan,-1,1)||typeof l.mute!=='boolean'||!Array.isArray(l.hits)||new Set(l.hits).size!==l.hits.length||l.hits.some(h=>!Number.isInteger(h)||!num(h,0,p.steps*phraseBars(p)-1)))throw Error('Invalid rhythm sound or hit.');
  ids.add(l.id);
  if(l.pitch!==undefined&&(!Number.isInteger(l.pitch)||!num(l.pitch,0,127)))throw Error('Invalid sound pitch.');
  if(l.length!==undefined&&!num(l.length,.03125,64))throw Error('Invalid trigger length.');
  if(l.patch==='custom'){
   if(l.trimIn!==undefined&&!num(l.trimIn,0,300))throw Error('Invalid sample start.');
   if(l.trimOut!==undefined&&(!num(l.trimOut,.01,300)||l.trimOut<=(l.trimIn??0)))throw Error('Invalid sample end.');
   if(l.rate!==undefined&&!num(l.rate,.5,2))throw Error('Invalid sample speed.');
  }
  if(l.mix){
   if(!num(l.mix.gainDb,-48,12)||!['low','mid','high'].every(k=>num(l.mix[k],-18,18))||typeof l.mix.compress!=='boolean')throw Error('Invalid rhythm lane mixer.');
   validateTrackProduction(l.mix);
  }
  if(l.events!==undefined){
   if(!Array.isArray(l.events))throw Error('Invalid rhythm events.');
   for(const n of l.events)if(++events>16384||!n||!Number.isInteger(n.pitch)||!num(n.pitch,0,127)||!num(n.beat,0,phraseBars(p)*4-1e-8)||!num(n.length,.03125,64)||!num(n.velocity,.01,1)||(n.offsetMs!==undefined&&!num(n.offsetMs,-80,80))||(n.articulation!==undefined&&(!patch||!articulations(l.patch).some(a=>a.id===n.articulation))))throw Error('Invalid rhythm event.');
  }
 }
 return p;
}
export const hasRhythm=p=>p?.lanes.some(l=>!l.mute&&l.level>0&&laneHits(p,l).length);
export function rhythmEnd(track){return track.rhythm.startBeat+track.rhythm.pattern.bars*4;}
export function stepEvents(p,l,step){const unit=4/p.steps;return l.events?.filter(n=>Math.floor(n.beat/unit+1e-7)===step)??[];}
function hitNote(p,l,step){
 const unit=4/p.steps;
 return {pitch:defaultPitch(l),beat:step*unit+(step%2?p.swing*unit*.5:0),length:Math.min(l.length??.72,Math.max(.03125,phraseBars(p)*4-step*unit)),velocity:step%(p.steps/4)===0?.98:.80};
}
export function materializeLane(p,l){if(!l.events)l.events=l.hits.map(step=>hitNote(p,l,step));l.hits=[];return l.events;}
export function toggleRhythmHit(p,lane,step){
 const l=p.lanes.find(l=>l.id===lane);if(!l||!Number.isInteger(step)||step<0||step>=p.steps*phraseBars(p))throw Error('Invalid drum pad.');
 if(l.events){const existing=stepEvents(p,l,step);l.events=existing.length?l.events.filter(n=>!existing.includes(n)):[...l.events,hitNote(p,l,step)].sort((a,b)=>a.beat-b.beat);}
 else l.hits=l.hits.includes(step)?l.hits.filter(h=>h!==step):[...l.hits,step].sort((a,b)=>a-b);
}
export function rhythmEvents(rhythm){
 const p=rhythm.pattern,phrase=phraseBars(p)*4;
 return p.lanes.filter(l=>!l.mute&&l.level>0&&laneHits(p,l).length).map(l=>{
  const base=l.events??l.hits.map(step=>hitNote(p,l,step)),notes=[];
  for(let bar=0;bar<p.bars;bar+=phraseBars(p))for(const n of base){const at=bar*4+n.beat;if(at>=p.bars*4)continue;notes.push({...n,beat:rhythm.startBeat+at,length:Math.max(.03125,Math.min(n.length,p.bars*4-at))});}
  return {lane:l,notes};
 });
}
export function changeGrid(p,next){if(![16,32].includes(next))throw Error('Invalid grid.');for(const l of p.lanes)if(!l.events)l.hits=[...new Set(l.hits.map(h=>Math.floor(h*next/p.steps)))];p.steps=next;return p;}
export function clearRhythm(p){for(const l of p.lanes){l.hits=[];if(l.events)l.events=[];}return p;}
export function clearLane(l){l.hits=[];if(l.events)l.events=[];}
export function changePreset(p,name){newRhythm(name);const hits=rhythmPresets[name].hits;for(const l of p.lanes){if(!Object.prototype.hasOwnProperty.call(hits,l.id)&&!kit.some(k=>k[0]===l.id))continue;delete l.events;l.hits=Array.from({length:phraseBars(p)},(_,b)=>(hits[l.id]??[]).map(h=>b*p.steps+h*p.steps/16)).flat();}return p;}
export function resizePhrase(p,bars,{repeat=true}={}){
 if(!Number.isInteger(bars)||!num(bars,1,maxBars))throw Error('Choose 1–128 phrase bars.');
 const old=phraseBars(p);if(old===bars)return p;
 for(const l of p.lanes){
  if(l.events){const original=l.events;l.events=Array.from({length:repeat?Math.ceil(bars/old):1},(_,i)=>original.map(n=>({...n,beat:n.beat+i*old*4}))).flat().filter(n=>n.beat<bars*4);}
  else{const oldHits=l.hits;l.hits=Array.from({length:repeat?Math.ceil(bars/old):1},(_,i)=>oldHits.map(h=>h+i*old*p.steps)).flat().filter(h=>h<bars*p.steps);}
 }
 p.phraseBars=bars;p.bars=Math.max(p.bars,bars);return p;
}
export function newRhythmLane(p,patch='cowbell',label=null,id=crypto.randomUUID()){
 if(p.lanes.length>=maxLanes)throw Error('A rhythm supports up to '+maxLanes+' sounds.');
 const rec=getPatch(patch);if(!rec)throw Error('Choose a recorded instrument.');
 const l={id,name:(label??rec.instrument).slice(0,100),patch,level:.75,pan:0,mute:false,hits:[]};p.lanes.push(l);return l;
}
export function duplicateRhythmLane(p,laneId,id=crypto.randomUUID()){
 if(p.lanes.length>=maxLanes)throw Error('A rhythm supports up to '+maxLanes+' sounds.');
 const l=p.lanes.find(l=>l.id===laneId);if(!l)throw Error('Select a sound.');const copy={...clone(l),id,name:(l.name+' copy').slice(0,100)};p.lanes.splice(p.lanes.indexOf(l)+1,0,copy);return copy;
}
export function deleteRhythmLane(p,id){const at=p.lanes.findIndex(l=>l.id===id);if(at<0)return;p.lanes.splice(at,1);}
const curveAt=(points,beat)=>{if(beat<=points[0].beat)return points[0].value;for(let i=1;i<points.length;i++){if(beat<=points[i].beat){const a=points[i-1],b=points[i];return a.value+(b.value-a.value)*(beat-a.beat)/(b.beat-a.beat);}}return points[points.length-1].value;};
// Import the actual authored performances, not the rendered master or fabricated notes.
export function rhythmFromSession(session,{fromBar=0,bars=Math.ceil((session.lengthBeats??0)/4),trackIds=null}={}){
 const from=fromBar*4,to=from+bars*4;
 const lanes=session.tracks.filter(t=>t.performance&&(!trackIds||trackIds.includes(t.id))).map((t,i)=>{
  const mix={gainDb:t.gainDb,low:t.low,mid:t.mid,high:t.high,compress:t.compress,...(t.fx?{fx:clone(t.fx)}:{})};
  if(t.automation)mix.automation=Object.fromEntries(Object.entries(t.automation).filter(([,v])=>v.length).map(([key,v])=>[key,[{beat:0,value:curveAt(v,from)},...v.filter(q=>q.beat>from&&q.beat<to).map(q=>({...q,beat:q.beat-from})),{beat:bars*4,value:curveAt(v,to)}]]));
  return {id:'phrase-'+i,name:t.name,patch:t.performance.patch,level:1,pan:t.pan,mute:t.mute,hits:[],mix,...(t.performance.patch==='custom'?{sourceId:t.performance.sourceId,pitch:t.performance.root}:{}),events:t.performance.notes.filter(n=>n.beat>=from&&n.beat<to).map(({id,...n})=>({...n,beat:n.beat-from,length:Math.min(n.length,to-n.beat)}))};
 });
 return validateRhythm({bars,phraseBars:bars,steps:32,swing:0,lanes});
}
export function layerRhythm(p,other,idFactory=()=>crypto.randomUUID()){
 if(p.lanes.length+other.lanes.length>maxLanes)throw Error('Remove unused sounds before adding this section.');
 const n=Math.max(phraseBars(p),phraseBars(other));resizePhrase(p,n);const source=copyRhythm(other);changeGrid(source,p.steps);resizePhrase(source,n);
 p.bars=Math.max(p.bars,source.bars,n);p.lanes.push(...source.lanes.map(l=>({...l,id:idFactory()})));return validateRhythm(p);
}
