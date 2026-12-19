// Local acoustic kit: original recordings and hashes in assets/instruments/provenance.json.
const patch=(id,label,channels,roots)=>({id,label,channels,samples:roots.map((root,i)=>({root,path:'assets/instruments/'+id+'-'+i+'.mp3'}))});
export const instrumentLibrary=[
  patch('contrabass','Bowed double bass',['bass','keys'],[28,45,52]),
  patch('cello','Cello section',['bass','keys'],[36,60,74]),
  patch('tuba','Tuba',['bass','keys'],[29,41,53]),
  patch('upright','Upright piano',['bass','keys'],[48,60,84]),
  patch('bass-drum','Orchestral bass drum',['kick'],[null,null]),
  patch('snare','Orchestral snare',['snare'],[null,null]),
  patch('triangle','Muted triangle',['hat'],[null]),
  patch('claves','Wood claves',['clap'],[null])
];
export const instrumentsFor=channel=>instrumentLibrary.filter(p=>p.channels.includes(channel));
export function validUserSamples(samples){
  return samples===undefined||(samples&&typeof samples==='object'&&!Array.isArray(samples)&&
    Object.entries(samples).every(([channel,s])=>['kick','snare','hat','clap','bass','keys'].includes(channel)&&
      s&&typeof s.name==='string'&&s.name.length>0&&s.name.length<=100&&Number.isInteger(s.root)&&s.root>=0&&s.root<=127&&
      typeof s.data==='string'&&s.data.length<=3_000_000&&/^data:audio\/wav;base64,[A-Za-z0-9+/=]+$/.test(s.data)));
}
export function validInstrumentMap(map,userSamples){
  return validUserSamples(userSamples)&&(map===undefined||(map!==null&&typeof map==='object'&&!Array.isArray(map)&&
    Object.entries(map).every(([channel,id])=>['kick','snare','hat','clap','bass','keys'].includes(channel)&&
      (id==='synth'||id==='user-'+channel&&Boolean(userSamples?.[channel])||instrumentsFor(channel).some(p=>p.id===id)))));
}
export async function prepareInstrumentBank(pattern,decode){
  if(!validInstrumentMap(pattern?.instruments,pattern?.userSamples))throw Error('Invalid instrument assignment.');
  const ids=new Set(Object.values(pattern?.instruments??{}).filter(id=>id!=='synth'));
  const bank=new Map();
  await Promise.all([...ids].map(async id=>{
    const patch=id.startsWith('user-')?{label:pattern.userSamples[id.slice(5)].name,samples:[{
      root:['kick','snare','hat','clap'].includes(id.slice(5))?null:pattern.userSamples[id.slice(5)].root,path:pattern.userSamples[id.slice(5)].data
    }]}:instrumentLibrary.find(p=>p.id===id);
    const samples=await Promise.all(patch.samples.map(async sample=>{
      const audio=await decode(sample.path),wave=audio.getChannelData(0);
      let peak=0;for(const x of wave)peak=Math.max(peak,Math.abs(x));
      if(!Number.isFinite(peak)||peak<.0001)throw Error('Unreadable instrument: '+patch.label);
      return {...sample,wave,rate:audio.sampleRate,gain:Math.min(6,.75/peak)};
    }));
    bank.set(id,samples);
  }));
  return bank;
}
export function renderSampleNote(target,samples,{start,pitch,seconds,velocity,level,index,rate=48000}){
  if(!samples?.length)throw Error('The selected instrument recording is unavailable.');
  const drum=samples[0].root===null;
  const s=drum?samples[index%samples.length]:samples.reduce((a,b)=>Math.abs(a.root-pitch)<=Math.abs(b.root-pitch)?a:b);
  const ratio=s.rate/rate*(drum?1:2**((pitch-s.root)/12));
  const length=Math.min(target.length-start,Math.floor((s.wave.length-1)/ratio),
    Math.round(rate*(drum?3:seconds+.18)));
  const attack=.004*rate,release=(drum?.04:.16)*rate;
  for(let i=0;i<length;i++){
    const p=i*ratio,a=Math.floor(p),f=p-a;
    const env=Math.min(1,i/attack,(length-i)/release);
    target[start+i]+=(s.wave[a]*(1-f)+s.wave[a+1]*f)*s.gain*level*velocity*env;
  }
}
