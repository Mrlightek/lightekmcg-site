// Lightek Originals — Midnight Mas. Original arrangement in canonical Studio note, mixer and FX data.
// Recorded instrument sources only; no imported song, loop, rendered stem or external inference.
import {emptySession,newInstrumentTrack,newNote,validateSession} from './music-session.mjs';
import {defaultTrackFX} from './music-production.mjs';
import {defaultMastering} from './music-mastering.mjs';
export const caribbeanOriginalTitle='Midnight Mas';
export function midnightMas(){
 const s=emptySession();s.tempo=106;s.lengthBeats=136;s.tail=2.25;s.masterDb=-2.5;
 s.markers=[{beat:0,name:'Midnight · introduction'},{beat:16,name:'Engine room enters'},{beat:48,name:'Main road · hook'},{beat:80,name:'The silence · breakdown'},{beat:96,name:'Mas returns · finale'},{beat:128,name:'Last light · outro'}];
 s.mastering={...defaultMastering(),enabled:true,low:1.1,mid:-.6,high:.5,threshold:-14,ratio:1.8,normalize:true,target:-12.5,limiter:true,ceiling:-1.25};
 const add=(patch,name,gain,pan,fx={},eq={})=>{
  const t=newInstrumentTrack(patch);Object.assign(t,{name,gainDb:gain,pan,fx:{...defaultTrackFX(),...fx},...eq});s.tracks.push(t);return t;
 };
 const pan=add('tenor-pan','Tenor steelpan · lead',-1,-.07,{highpass:130,reverb:.25,delay:.11,delayBeats:.75,feedback:.29},{mid:-1.7,high:1.1});
 const bass=add('bass-finger','Finger bass · deep pocket',-7,0,{highpass:31,threshold:-22,ratio:2.6},{low:2.3,mid:-1.7,high:-2,compress:true});
 const guitar=add('clean-guitar','Electric guitar · offbeat',-6,-.43,{highpass:150,reverb:.22,delay:.11,delayBeats:.5,feedback:.22},{mid:1.0,high:1.5});
 const keys=add('upright','Upright · chord voicings',1,.38,{highpass:135,reverb:.25},{low:-3,mid:-.5});
 const strings=add('cello','Cello · cinematic undertow',0,-.27,{highpass:65,reverb:.33,delay:.05},{mid:-1});
 const horn=add('horn-sustain','French horn · answers',8,.26,{highpass:95,reverb:.3},{mid:-1});
 const kick=add('deep-drum','Deep drum · pulse',0,0,{highpass:34,threshold:-15,ratio:2.4},{low:3,mid:-2,compress:true});
 const snare=add('snare-rim','Snare · rim backbeat',8,.03,{highpass:145,reverb:.11,threshold:-20,ratio:2.1},{high:1,compress:true});
 const clap=add('handclap','Hands · hook accent',3,.12,{highpass:180,reverb:.21});
 const conga=add('conga-open','Conga · open and muted',7,-.27,{highpass:100,reverb:.09},{low:.9});
 const bongo=add('bongo-high','Bongos · counter rhythm',10,.38,{highpass:160,reverb:.13},{mid:1.2});
 const iron=add('iron-hammer','Iron · engine room',5,-.38,{highpass:350,reverb:.08},{high:-3,mid:-1});
 const guiro=add('guiro-fast','Scratcher · güiro',12,.5,{highpass:275,reverb:.08},{high:5,mid:12});
 const shaker=add('shaker-down','Shaker · push and pull',12,-.53,{highpass:600,reverb:.05},{high:8,mid:5});
 const hat=add('hat-closed','Hi-hat · pocket',4,.3,{highpass:550,reverb:.04});
 const cow=add('cowbell','Cowbell · response',5,.23,{highpass:350,reverb:.10},{high:-2});
 // Deterministic small performance displacement; notes remain on the editable grid.
 let serial=0;
 const note=(t,midi,beat,length,velocity,articulation,offset=0)=>{
  const v=Math.max(.04,Math.min(1,velocity));const n=newNote(midi,beat,length,v);serial++;
  n.offsetMs=Math.max(-28,Math.min(35,Math.round(offset+Math.sin(serial*2.399)*5)))||0;if(articulation)n.articulation=articulation;t.performance.notes.push(n);
 };
 const percussion=(t,bar,at,len,v,art,offset)=>note(t,60,bar*4+at,len,v,art,offset);
 // D minor i9 – bVImaj7 – iv9 – V7; B theme moves into relative major before the return.
 const chords=[
  {root:38,bass:38,keys:[53,57,60,64],guitar:[65,69,72],cello:50,horn:[62,69]},
  {root:34,bass:34,keys:[53,57,62,65],guitar:[65,69,74],cello:46,horn:[58,65]},
  {root:31,bass:31,keys:[53,57,58,62],guitar:[62,65,70],cello:43,horn:[55,62]},
  {root:33,bass:33,keys:[55,61,64,70],guitar:[64,67,73],cello:45,horn:[57,64]},
  {root:29,bass:29,keys:[53,57,60,64],guitar:[65,69,72],cello:53,horn:[60,65]},
  {root:36,bass:36,keys:[52,55,59,62],guitar:[64,67,71],cello:48,horn:[60,67]}
 ];
 // Each event is [beat, pitch, length, velocity]; repeated themes have deliberate ending variations.
 const A=[
 [[.5,74,.46,.86],[1,77,.37,.78],[1.75,81,.63,.90],[2.5,79,.3,.68],[3,77,.38,.79],[3.5,74,.38,.73]],
 [[0,72,.66,.73],[.875,74,.4,.80],[1.5,77,.68,.84],[2.75,76,.34,.60],[3.25,72,.6,.73]],
 [[.25,67,.32,.69],[.75,70,.42,.72],[1.5,74,.5,.84],[2.25,77,.4,.84],[3,79,.65,.87]],
 [[0,76,.45,.82],[.75,73,.4,.81],[1.5,69,.7,.73],[2.5,73,.4,.75],[3.25,76,.26,.66],[3.75,74,.18,.78]]
 ];
 const B=[
 [[0,81,.58,.90],[.75,79,.32,.76],[1.25,77,.39,.87],[2.25,74,.42,.76],[3,77,.62,.86]],
 [[.5,77,.35,.76],[1,74,.3,.72],[1.5,72,.65,.84],[2.75,74,.4,.86],[3.5,77,.3,.70]],
 [[0,79,.72,.88],[1,77,.34,.72],[1.75,74,.42,.79],[2.5,70,.46,.74],[3.25,74,.61,.81]],
 [[.25,76,.38,.79],[.75,73,.36,.76],[1.5,69,.72,.82],[2.75,73,.3,.66],[3.25,76,.3,.77],[3.75,81,.18,.83]]
 ];
 const intro=[
 [[0,62,1.7,.52],[2.75,69,.6,.55]],
 [[.5,65,1.2,.51],[2.5,74,.7,.68]],
 [[0,67,.65,.58],[1.5,70,.78,.62],[3,74,.55,.65]],
 [[.25,73,.8,.53],[2,76,.6,.65],[3.5,81,.4,.73]]
 ];
 for(let bar=0;bar<34;bar++){
  const base=bar*4,breakdown=bar>=20&&bar<24,hook=bar>=12&&bar<20||bar>=24&&bar<32,introPhase=bar<4,outro=bar>=32;
  const chordIndex=bar>=16&&bar<20?[4,5,1,3][bar%4]:outro?0:bar%4,c=chords[chordIndex],energy=introPhase?.55:breakdown?.57:outro?.68:hook?1:.87;
  const phrase=introPhase?intro[bar]:outro?(bar===32?[[0,74,.95,.84],[1.5,77,.45,.72],[2.5,81,.9,.83]]:[[0,74,2.9,.85]]):breakdown?intro[bar%4]:hook?B[bar%4]:A[bar%4];
  for(const [beat,pitch,len,v] of phrase){let p=pitch;if(bar>=16&&bar<18&&p===73)p=72;note(pan,p,base+beat,len,v*energy,undefined,6);}
  // Sparse lower-octave harmony; steelpan remains a lead instrument, not a loop.
  if(hook&&(bar%2===0))for(const [beat,pitch] of [[1.5,c.guitar[0]],[3.5,c.guitar[1]]])note(pan,pitch,base+beat,.42,.46,undefined,11);
  if(bar===33){note(pan,69,base+.03,2.9,.62);note(pan,77,base+.07,2.7,.57);}
  // Finger bass, strong downbeat and syncopated pushes into each new measure.
  if(!introPhase||bar>=2){
   const bassPattern=breakdown?[[0,c.bass,1.6,.68],[2.5,c.bass+7,.5,.65]]:outro?(bar===33?[[0,38,3.3,.85]]:[[0,38,1.1,.82],[2,33,.65,.69],[3,38,.85,.76]]):hook?[[0,c.bass,.62,.94],[.75,c.bass,.48,.78],[1.5,c.bass+7,.45,.78],[2,c.bass,.72,.91],[3,c.bass+12,.3,.73],[3.5,c.bass,.42,.83]]:[[0,c.bass,.95,.90],[1.5,c.bass+7,.44,.77],[2.25,c.bass,.54,.88],[3.25,c.bass+12,.38,.70],[3.75,chords[(chordIndex+1)%4].bass,.19,.71]];
   for(const [at,p,len,v] of bassPattern)note(bass,p,base+at,len,v*energy,undefined,-3);
  }
  // Clean skank, strummed (milliseconds per string), not block chords at identical ticks.
  if(!introPhase&&!breakdown&&!outro)for(const at of hook?[.5,1.5,2.5,3.5]:[.5,1.5,3.5])c.guitar.forEach((p,i)=>note(guitar,p,base+at,.26,.62*energy-(i*.06),undefined,8+i*7));
  if(bar===33)c.guitar.forEach((p,i)=>note(guitar,p,base,.9,.65-i*.08,undefined,i*9));
  const keyHits=introPhase?[0,2.5]:breakdown?[0]:outro?[0]:hook?[.75,2.75]:[.75,2.5];
  for(const at of keyHits)c.keys.forEach((p,i)=>note(keys,p,base+at,outro?2.5:introPhase?1.0:.64,(introPhase?.58:.68)*energy-i*.025,undefined,i*3));
  // Low orchestral beds and answered brass phrases remain behind the rhythm section.
  if(introPhase||breakdown||hook||bar===33)note(strings,c.cello,base,outro?3.4:3.6,hook?.55:.65,undefined,0);
  if((bar>=2&&bar%4===3)||hook&&bar%4===1||bar===33){for(const [i,p] of c.horn.entries())note(horn,p,base+(bar===33?0:2.5+i*.5),bar===33?3.0:.78,.54*energy,undefined,7);}
  // Drums: slow, grounded syncopation with the steelband engine-room accents.
  if(!introPhase||bar>=2){
   if(!breakdown||bar===23)for(const at of outro?(bar===33?[0]:[0,2]):hook?[0,1,2,3,3.75]:[0,1.5,2.0,3.25])percussion(kick,bar,at,.53,at===0?.98:at===3.75?.6:.88,undefined,-5);
   if(!breakdown&&!outro)for(const at of [1,3])percussion(snare,bar,at,.34,.88*energy,undefined,12);
   if(hook&&!outro)for(const at of [1,3])percussion(clap,bar,at,.27,.67,undefined,20);
   if(!outro)for(const at of [0,.5,1,1.5,2,2.5,3,3.5])percussion(hat,bar,at,.24,(at%1?.65:.40)*energy,at===3.5&&bar%2?'hat-open':'hat-closed',4);
  }
  if(!outro&&(bar>=1)){
   for(const [at,art,v] of [[.5,'conga-muted',.58],[1.25,'conga-open',.78],[2,'conga-muted',.53],[2.75,'conga-open',.87],[3.5,'conga-open',.73]])percussion(conga,bar,at,.42,v*energy,art,7);
   if(!breakdown||bar===23)for(const [at,art,v] of [[.75,'bongo-high',.72],[1.75,'bongo-muted',.52],[2.5,'bongo-low',.80],[3.75,'bongo-high',.69]])percussion(bongo,bar,at,.32,v*energy,art,11);
   for(const at of hook?[.5,1.25,2,2.75,3.5]:introPhase?[2.5]:breakdown?[1.5,3.5]:[.5,1.5,2.75,3.5])percussion(iron,bar,at,.28,(at===2?.72:.58)*energy,undefined,3);
   for(const [at,art,len,v] of [[.25,'guiro-fast',.35,.54],[1.5,'guiro-slow',.70,.64],[2.5,'guiro-fast',.38,.59],[3.5,'guiro-fast',.38,.50]])percussion(guiro,bar,at,len,v*energy,art,9);
   for(const at of [0,.5,1,1.5,2,2.5,3,3.5])percussion(shaker,bar,at,.25,(at%1?.72:.42)*energy,at%1?'shaker-up':'shaker-down',5);
   if(hook||bar%4===3)for(const at of [1.75,3.25])percussion(cow,bar,at,.30,.62*energy,bar%2?'cowbell-muted':'cowbell',8);
  }
  if(bar===33){percussion(kick,bar,0,.8,.99);percussion(iron,bar,0,.8,.82);percussion(conga,bar,0,.5,.80);}
 }
 // Automation values are genuine timeline curves in beats, not a rendered volume change.
 pan.automation={gain:[{beat:0,value:-4},{beat:16,value:-1},{beat:48,value:0},{beat:80,value:-3},{beat:96,value:0},{beat:128,value:-1},{beat:136,value:-5}]};
 strings.automation={gain:[{beat:0,value:4},{beat:16,value:-3},{beat:48,value:2},{beat:80,value:3},{beat:96,value:2},{beat:128,value:2},{beat:136,value:4}]};
 iron.automation={gain:[{beat:0,value:-2},{beat:16,value:5},{beat:48,value:6.5},{beat:80,value:-1},{beat:96,value:6.5},{beat:132,value:6},{beat:136,value:-3}]};
 return validateSession(s);
}
