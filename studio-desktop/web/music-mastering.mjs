// Deterministic offline mastering. Loudness is a K-weighted gated estimate;
// limiter is a sample-peak lookahead limiter, not a certified true-peak meter.
export const defaultMastering=()=>({enabled:false,low:0,mid:0,high:0,threshold:-18,ratio:2,normalize:false,target:-14,limiter:true,ceiling:-1});
export function validateMastering(m){
 if(m===undefined)return;
 if(!m||!['enabled','normalize','limiter'].every(k=>typeof m[k]==='boolean'))throw Error('Invalid mastering controls.');
 for(const [k,a,b] of [['low',-12,12],['mid',-12,12],['high',-12,12],['threshold',-36,0],['ratio',1,12],['target',-24,-8],['ceiling',-6,-.1]])if(!Number.isFinite(m[k])||m[k]<a||m[k]>b)throw Error('Invalid mastering '+k+'.');
}
export function connectMaster(out,gain,destination,m){
 if(!m?.enabled){gain.connect(destination);return;}
 let tail=gain;
 for(const [type,hz,value] of [['lowshelf',100,m.low],['peaking',1000,m.mid],['highshelf',7500,m.high]]){
   if(!value)continue;const eq=out.createBiquadFilter();eq.type=type;eq.frequency.value=hz;eq.gain.value=value;eq.Q.value=.707;tail.connect(eq);tail=eq;
 }
 if(m.ratio>1){const compressor=out.createDynamicsCompressor();compressor.threshold.value=m.threshold;compressor.ratio.value=m.ratio;compressor.attack.value=.015;compressor.release.value=.18;tail.connect(compressor);tail=compressor;}
 tail.connect(destination);
}
const db=x=>20*Math.log10(Math.max(1e-12,x));
const lufs=e=>-.691+10*Math.log10(Math.max(1e-12,e));
export function analyzeMaster(audio){
 const planes=Array.from({length:audio.numberOfChannels},(_,c)=>audio.getChannelData(c)),n=audio.length;
 let peak=0,sum=0,over=0;
 // Exact standard 48 kHz K-weighting filter coefficients. Session renders at 48 kHz.
 const coeffs=[[1.53512485958697,-2.69169618940638,1.19839281085285,-1.69065929318241,.73248077421585],[1,-2,1,-1.99004745483398,.99007225036621]];
 const state=planes.map(()=>[[0,0],[0,0]]),hop=Math.max(1,Math.round(audio.sampleRate*.1)),blocks=[];let energy=0,count=0;
 for(let i=0;i<n;i++){
  let total=0;
  for(let ch=0;ch<planes.length;ch++){let x=planes[ch][i];peak=Math.max(peak,Math.abs(x));sum+=x*x;if(Math.abs(x)>1)over++;
   for(let k=0;k<2;k++){const [b0,b1,b2,a1,a2]=coeffs[k],z=state[ch][k],y=b0*x+z[0];z[0]=b1*x-a1*y+z[1];z[1]=b2*x-a2*y;x=y;}total+=x*x;
  }
  energy+=total;count++;if(count===hop||i===n-1){blocks.push({energy,count});energy=0;count=0;}
 }
 const windows=[];for(let i=0;i+3<blocks.length;i++){const slice=blocks.slice(i,i+4);windows.push(slice.reduce((s,b)=>s+b.energy,0)/slice.reduce((s,b)=>s+b.count,0));}
 if(!windows.length)windows.push(blocks.reduce((s,b)=>s+b.energy,0)/Math.max(1,n));
 const absolute=windows.filter(e=>lufs(e)>-70),avg=a=>a.reduce((s,x)=>s+x,0)/Math.max(1,a.length);
 const relative=lufs(avg(absolute))-10,gated=absolute.filter(e=>lufs(e)>relative);
 return {peakDb:db(peak),rmsDb:db(Math.sqrt(sum/Math.max(1,n*planes.length))),loudness:lufs(avg(gated)),clippedSamples:over};
}
export function applyMastering(audio,m){
 if(!m?.enabled)return audio;
 const planes=Array.from({length:audio.numberOfChannels},(_,c)=>audio.getChannelData(c));
 const metrics=m.normalize?analyzeMaster(audio):null,boost=metrics&&metrics.loudness>-70?10**(Math.max(-24,Math.min(18,m.target-metrics.loudness))/20):1;
 const ceiling=10**(m.ceiling/20),look=Math.max(1,Math.round(audio.sampleRate*.005)),release=1-Math.exp(-1/(audio.sampleRate*.08));
 // Sliding queue is bounded to the lookahead, not the whole song.
 const q=new Int32Array(look+2),v=new Float64Array(look+2),size=q.length;let head=0,tail=0,seen=-1,gain=1;
 const add=i=>{let p=0;for(const a of planes)p=Math.max(p,Math.abs(a[i]*boost));while(head!==tail&&v[(tail+size-1)%size]<=p)tail=(tail+size-1)%size;q[tail]=i;v[tail]=p;tail=(tail+1)%size;};
 for(let i=0;i<audio.length;i++){
  if(m.limiter){while(head!==tail&&q[head]<i)head=(head+1)%size;while(seen<Math.min(audio.length-1,i+look))add(++seen);const max=head===tail?0:v[head];const target=Math.min(1,ceiling/Math.max(1e-12,max));gain=target<gain?target:gain+(target-gain)*release;}
  for(const a of planes)a[i]*=boost*gain;
 }
 return audio;
}
