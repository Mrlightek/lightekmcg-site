// Local signal processing for auditioning and sampling mixed masters.
// Frequency and image isolation are not individual instrument reconstruction.
const methods=['original','bass','mid','high','center','side','harmonic','percussive'];
export const extractionNames={original:'Full-mix excerpt',bass:'Bass-band excerpt',mid:'Midrange excerpt',high:'High-band excerpt',center:'Center-image excerpt',side:'Side-image excerpt',harmonic:'Harmonic estimate',percussive:'Percussive estimate'};
export function fft(re,im,inverse=false){
 const n=re.length;
 for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
 for(let size=2;size<=n;size<<=1){const theta=(inverse?2:-2)*Math.PI/size,wr0=Math.cos(theta),wi0=Math.sin(theta);for(let off=0;off<n;off+=size){let wr=1,wi=0;for(let j=0;j<size/2;j++){const a=off+j,b=a+size/2,tr=wr*re[b]-wi*im[b],ti=wr*im[b]+wi*re[b];re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti;const w=wr*wr0-wi*wi0;wi=wr*wi0+wi*wr0;wr=w;}}}
 if(inverse)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n;}
}
const median=a=>a.sort((x,y)=>x-y)[a.length>>1];
export function spectralLayer(input,harmonic){
 const n=1024,hop=256,window=Float32Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/n)),count=Math.ceil((input.length+n)/hop);
 const frames=[];
 for(let f=0;f<count;f++){const re=new Float32Array(n),im=new Float32Array(n),off=f*hop-n;for(let i=0;i<n;i++)re[i]=(input[off+i]??0)*window[i];fft(re,im);const mag=Float32Array.from({length:n/2+1},(_,i)=>Math.hypot(re[i],im[i]));frames.push({re,im,mag});}
 const out=new Float32Array(input.length),weight=new Float32Array(input.length);
 for(let f=0;f<count;f++){const {re,im,mag}=frames[f];for(let i=0;i<=n/2;i++){const time=[],freq=[];for(let k=-4;k<=4;k++){time.push(frames[Math.max(0,Math.min(count-1,f+k))].mag[i]);freq.push(mag[Math.max(0,Math.min(n/2,i+k))]);}const h=median(time),p=median(freq),mask=(h*h)/(h*h+p*p+1e-12),m=harmonic?mask:1-mask;re[i]*=m;im[i]*=m;if(i!==0&&i!==n/2){re[n-i]*=m;im[n-i]*=m;}}
 fft(re,im,true);const off=f*hop-n;for(let i=0;i<n;i++){const j=off+i;if(j>=0&&j<input.length){out[j]+=re[i]*window[i];weight[j]+=window[i]**2;}}}
 for(let i=0;i<out.length;i++)out[i]/=Math.max(1e-7,weight[i]);return out;
}
export async function isolateExcerpt(audio,method){
 if(!methods.includes(method))throw Error('Unknown extraction method.');if(method==='original')return audio;
 if(audio.duration>30)throw Error('Trim the excerpt to 30 seconds or less before extraction.');
 if(['harmonic','percussive'].includes(method)&&audio.duration>12)throw Error('Trim to 12 seconds for spectral layer estimation.');
 const C=window.OfflineAudioContext||window.webkitOfflineAudioContext,ctx=new C(2,audio.length,audio.sampleRate),buffer=ctx.createBuffer(2,audio.length,audio.sampleRate);
 const l=audio.getChannelData(0),r=audio.getChannelData(Math.min(1,audio.numberOfChannels-1));
 if(method==='center'||method==='side'){
  const a=buffer.getChannelData(0),b=buffer.getChannelData(1);for(let i=0;i<l.length;i++){const v=(l[i]+(method==='center'?r[i]:-r[i]))*.5;a[i]=v;b[i]=method==='center'?v:-v;}return buffer;
 }
 if(method==='harmonic'||method==='percussive'){for(let k=0;k<2;k++)buffer.getChannelData(k).set(spectralLayer(k?r:l,method==='harmonic'));return buffer;}
 const src=ctx.createBufferSource();src.buffer=audio;
 const ranges={bass:[30,240],mid:[240,2600],high:[2600,15000]},[low,high]=ranges[method];let tail=src;
 for(const [type,freq] of [['highpass',low],['highpass',low],['lowpass',high],['lowpass',high]]){const filter=ctx.createBiquadFilter();filter.type=type;filter.frequency.value=freq;filter.Q.value=.707;tail.connect(filter);tail=filter;}tail.connect(ctx.destination);src.start();return ctx.startRendering();
}
// Make a quiet derived excerpt usable without pretending to remove other instruments.
export function peakMatch(audio,target=.86){let peak=0;for(let c=0;c<audio.numberOfChannels;c++)for(const x of audio.getChannelData(c))peak=Math.max(peak,Math.abs(x));const gain=Math.min(8,target/Math.max(peak,1e-8));for(let c=0;c<audio.numberOfChannels;c++){const a=audio.getChannelData(c);for(let i=0;i<a.length;i++)a[i]*=gain;}return audio;}
