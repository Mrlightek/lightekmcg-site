// Destructive edits are avoided: effect, section and automation values live in the session document.
export const defaultTrackFX=()=>({highpass:0,reverb:0,delay:0,delayBeats:.75,feedback:.28,threshold:-18,ratio:3});
const valid=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
export function validateTrackProduction(t){
 if(t.fx!==undefined){const f=t.fx;if(!f||!['highpass','reverb','delay','delayBeats','feedback','threshold','ratio'].every(k=>Number.isFinite(f[k])))throw Error('Invalid track effects.');for(const [k,a,b] of [['highpass',0,2000],['reverb',0,1],['delay',0,1],['delayBeats',.125,2],['feedback',0,.65],['threshold',-48,0],['ratio',1,12]])if(!valid(f[k],a,b))throw Error('Invalid track '+k+'.');}
 if(t.automation!==undefined){if(!t.automation||typeof t.automation!=='object')throw Error('Invalid track automation.');for(const [key,points] of Object.entries(t.automation)){if(!['gain','pan'].includes(key)||!Array.isArray(points)||points.length>64||points.some((p,i)=>!p||!valid(p.beat,0,1200)||!valid(p.value,key==='gain'?-48:-1,key==='gain'?12:1)||(i>0&&p.beat<=points[i-1].beat)))throw Error('Invalid automation points.');}}
}
export function validateArrangement(s){
 if(s.lengthBeats!==undefined&&!valid(s.lengthBeats,0,1200))throw Error('Invalid arrangement length.');
 if(s.markers!==undefined&&(!Array.isArray(s.markers)||s.markers.length>64||s.markers.some((m,i)=>!m||typeof m.name!=='string'||!m.name.trim()||m.name.length>60||!valid(m.beat,0,1200)||(i>0&&m.beat<=s.markers[i-1].beat))))throw Error('Invalid arrangement sections.');
 if(s.tail!==undefined&&!valid(s.tail,0,5))throw Error('Invalid effect tail.');
}
export function valueAt(points,time,fallback){
 if(!points?.length)return fallback;
 if(time<=points[0].beat)return points[0].value;
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];if(time<=b.beat)return a.value+(b.value-a.value)*(time-a.beat)/(b.beat-a.beat);}
 return points[points.length-1].value;
}
export function applyAutomation(param,points,fallback,tempo,from,seconds,transform=x=>x){
 const clock=60/tempo,start=from/clock,end=(from+seconds)/clock;
 param.setValueAtTime(transform(valueAt(points,start,fallback)),0);
 for(const p of points??[])if(p.beat>start&&p.beat<end)param.linearRampToValueAtTime(transform(p.value),p.beat*clock-from);
 if(points?.length)param.linearRampToValueAtTime(transform(valueAt(points,end,fallback)),seconds);
}
export function setAutomationPoint(track,key,beat,value){
 if(!['gain','pan'].includes(key))throw Error('Unknown automation parameter.');
 track.automation??={};const p=track.automation[key]??=[],i=p.findIndex(x=>Math.abs(x.beat-beat)<.00001);
 if(i>=0)p[i]={beat,value};else p.push({beat,value});p.sort((a,b)=>a.beat-b.beat);track.automation[key]=p;validateTrackProduction(track);
}
export function getSection(s,index){
 const marker=s.markers?.[index];if(!marker)throw Error('Select a section.');
 const from=marker.beat*60/(s.tempo??90),next=s.markers[index+1],end=next?next.beat*60/(s.tempo??90):null;return {from,end,name:marker.name};
}
// Stereo early reflections and decorrelated decay. Generated DSP room, not a generated instrument.
export function makeRoom(out,seconds=1.9){
 const rate=out.sampleRate,n=Math.round(rate*seconds),b=out.createBuffer(2,n,rate);
 let seed=0xe48d2b3;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296*2-1;};
 for(let ch=0;ch<2;ch++){
  const a=b.getChannelData(ch);let low=0;
  for(let i=Math.round(rate*.015);i<n;i++){const t=i/rate;low=.76*low+.24*rand();a[i]=low*Math.exp(-5*t/seconds)*Math.min(1,(t-.015)*65)*.34;}
  for(const [at,amp] of [[.027,.52],[.041,.39],[.063,.26],[.089,.19],[.13,.12]])a[Math.round(rate*(at+ch*.003))]+=amp*(ch===0?1:.87);
 }
 return b;
}
export function createRoomBus(out,destination){
 const input=out.createGain(),conv=out.createConvolver(),filter=out.createBiquadFilter(),wet=out.createGain();
 conv.buffer=makeRoom(out);filter.type='highpass';filter.frequency.value=160;wet.gain.value=.7;
 input.connect(conv);conv.connect(filter);filter.connect(wet);wet.connect(destination);return input;
}
export function connectTrackEffects(out,input,master,track,room,tempo){
 const f=track.fx??defaultTrackFX();let tail=input;
 if(f.highpass>0){const hp=out.createBiquadFilter();hp.type='highpass';hp.frequency.value=f.highpass;hp.Q.value=.707;tail.connect(hp);tail=hp;}
 if(f.reverb>0&&room){const send=out.createGain();send.gain.value=f.reverb;tail.connect(send);send.connect(room);}
 if(f.delay>0){
   const filter=out.createBiquadFilter();filter.type='lowpass';filter.frequency.value=2800;const hp=out.createBiquadFilter();hp.type='highpass';hp.frequency.value=180;
   const d=out.createDelay(4),fb=out.createGain(),wet=out.createGain();d.delayTime.value=f.delayBeats*60/tempo;fb.gain.value=f.feedback;wet.gain.value=f.delay;
   tail.connect(hp);hp.connect(filter);filter.connect(d);d.connect(fb);fb.connect(d);d.connect(wet);wet.connect(master);
 }
 tail.connect(master);
}
