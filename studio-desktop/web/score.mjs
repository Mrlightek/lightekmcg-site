import {validInstrumentMap} from './instrument-library.mjs';

export const channels = [
  {id:'kick',label:'Kick',color:'#dc8f76',initial:.8},
  {id:'snare',label:'Snare',color:'#d5ac72',initial:.65},
  {id:'hat',label:'Hi-hat',color:'#93bb8e',initial:.42},
  {id:'clap',label:'Clap',color:'#b39bc9',initial:.48},
  {id:'bass',label:'Bass',color:'#7bb5bc',initial:.7},
  {id:'keys',label:'Keys',color:'#ceb497',initial:1}
];
export const drums=channels.slice(0,4);
export const stepsPerBar=16;

const preset=(label,kick,snare,hat,clap,bass)=>({
  label, steps:{kick,snare,hat,clap}, bass:bass.map(([step,pitch])=>({step,pitch}))
});
export const beatPresets={
  'boom-bap':preset('Boom bap',[0,3,8,10],[4,12],[0,2,4,6,8,10,12,14],[],[[0,36],[3,36],[8,39],[10,43],[14,34]]),
  'four-on-floor':preset('Four on the floor',[0,4,8,12],[],[2,6,10,14],[4,12],[[2,36],[6,39],[10,43],[14,34]]),
  'half-time':preset('Half-time',[0,6,11],[8],[0,2,4,6,8,10,12,13,14,15],[8],[[0,36],[6,34],[8,39],[11,36]])
};
export const emptyPattern=()=>({
  steps:Object.fromEntries(drums.map(({id})=>[id,[]])),bass:[],skipBars:[],
  levels:Object.fromEntries(channels.map(({id,initial})=>[id,initial]))
});

export function validatePattern(pattern) {
  const integers=(list,lo,hi,max)=>Array.isArray(list)&&list.length<=max&&
    list.every(value=>Number.isInteger(value)&&value>=lo&&value<=hi)&&new Set(list).size===list.length;
  if(!pattern||!validInstrumentMap(pattern.instruments,pattern.userSamples)||!drums.every(({id})=>integers(pattern.steps?.[id],0,15,16))
      ||!channels.every(({id})=>Number.isFinite(pattern.levels?.[id])&&pattern.levels[id]>=0&&pattern.levels[id]<=1)
      ||!integers(pattern.skipBars,0,49,50)||!Array.isArray(pattern.bass)||pattern.bass.length>256
      ||!pattern.bass.every(note=>note&&Number.isInteger(note.step)&&note.step>=0&&note.step<16&&
        Number.isInteger(note.pitch)&&note.pitch>=24&&note.pitch<=71)
      ||new Set(pattern.bass.map(note=>note.step+':'+note.pitch)).size!==pattern.bass.length) {
    throw new Error('The music pattern contains an invalid step, note, channel level or placement.');
  }
}
