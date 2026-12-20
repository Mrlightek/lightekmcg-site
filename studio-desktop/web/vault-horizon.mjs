// Original LOCAL production template; source is an editable scene sequence
// using the shared graphics, production audio and object contracts.
import {blankProject,readProject,fps} from './project.mjs';
import {readSequence} from './sequence.mjs';
import {emptySession,addRecording,importMusicFile,decodeMusicSource,validateSession} from './music-session.mjs';

export const sections=[
 {name:'Cold Vault · Intro',start:0,end:10,look:'vault',lens:'Dolly in',camera:[[.50,.48,1.06],[.50,.48,1.20]],subject:[.50,.67,.49,.39],haze:.45},
 {name:'Threshold · Verse 1',start:10,end:40,look:'threshold',lens:'Lateral pan',camera:[[.43,.50,1.13],[.57,.50,1.20]],subject:[.44,.69,.69,.50],haze:.32},
 {name:'Golden Fracture · Chorus 1',start:40,end:71,look:'gold',lens:'Crane reveal',camera:[[.50,.57,1.20],[.50,.46,.99]],subject:[.50,.67,.63,.48],haze:.45},
 {name:'Staff · Interlude',start:71,end:91,look:'gold',lens:'Staff close-up',camera:[[.59,.49,1.65],[.65,.51,1.80]],subject:[.47,.69,.97,.70],haze:.22},
 {name:'Open Road · Verse 2',start:91,end:111,look:'road',lens:'Road tracking',camera:[[.44,.52,1.04],[.53,.51,1.14]],subject:[.37,.68,.59,.43],haze:.28},
 {name:'Beacon · Bridge',start:111,end:131,look:'storm',lens:'Climactic push',camera:[[.50,.49,1.0],[.50,.50,1.27]],subject:[.50,.65,.72,.53],haze:.47},
 {name:'Ridge · Chorus 2',start:131,end:162,look:'ridge',lens:'Pull back',camera:[[.50,.51,1.30],[.50,.47,.92]],subject:[.50,.66,.60,.44],haze:.25},
 {name:'Afterglow · Outro',start:162,end:180,look:'twilight',lens:'Tripod hold',camera:[[.50,.50,1.02],[.50,.50,1.02]],subject:[.50,.67,.55,.40],haze:.18}
];
const W=720,H=1280,TAU=Math.PI*2;
const clip=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)), mix=(a,b,t)=>a+(b-a)*t;
const noise=(i,j=0)=>{let v=Math.imul(i+83,0x1e35a7bd)^Math.imul(j+371,0x45d9f3b);v=Math.imul(v^(v>>>16),0x45d9f3b);return ((v^(v>>>16))>>>0)/4294967295;};
function smoothNoise(x,y){const i=Math.floor(x),j=Math.floor(y),s=x-i,t=y-j,u=s*s*(3-2*s),v=t*t*(3-2*t);return mix(mix(noise(i,j),noise(i+1,j),u),mix(noise(i,j+1),noise(i+1,j+1),u),v);}
function fbm(x,y){return smoothNoise(x,y)*.53+smoothNoise(x*2.07,y*2.07)*.26+smoothNoise(x*4.09,y*4.09)*.14+smoothNoise(x*8.11,y*8.11)*.07;}
function canvas(w=W,h=H){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function line(c,x1,y1,x2,y2,color,width){c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();}
const rgba=(r,g,b,a)=>'rgba('+r+','+g+','+b+','+a+')';
const palettes={
 threshold:{top:[21,31,53],bottom:[191,140,82],cloud:[28,38,63],earth:'#2c3034',field:'#626548',light:'#e7aa60'},
 gold:{top:[38,53,76],bottom:[243,176,98],cloud:[58,55,62],earth:'#51342c',field:'#a67a49',light:'#ffd796'},
 road:{top:[45,63,83],bottom:[224,170,106],cloud:[63,65,73],earth:'#4a3b35',field:'#887349',light:'#f6c47a'},
 storm:{top:[9,19,37],bottom:[145,124,100],cloud:[22,29,48],earth:'#202a32',field:'#555348',light:'#ffdb9c'},
 ridge:{top:[39,47,75],bottom:[233,162,94],cloud:[47,47,69],earth:'#332e37',field:'#796340',light:'#ffcc87'},
 twilight:{top:[8,15,38],bottom:[133,79,66],cloud:[23,30,60],earth:'#161e32',field:'#403b40',light:'#e6a063'}
};
function sky(p,look){
 const low=canvas(480,854),c=low.getContext('2d'),img=c.createImageData(low.width,low.height),a=img.data;
 for(let y=0;y<low.height;y++)for(let x=0;x<low.width;x++){
   const u=x/low.width,v=y/low.height,base=clip(v/.60),sun=Math.exp(-((u-.64)**2/.031+(v-.49)**2/.009)),f=fbm(u*4.8+2,v*11.7+3);
   const cloud=clip((f-.38)*3.0)*clip((.66-v)*5)*clip((v+.12)*5);
   const edge=clip((fbm(u*9.6,v*21)-.53)*2.3)*cloud,sunTint=[255,207,145];
   for(let k=0;k<3;k++){
      const col=mix(p.top[k],p.bottom[k],base**1.35);
      a[(y*low.width+x)*4+k]=clip(mix(mix(col,sunTint[k],sun*.62),p.cloud[k],cloud*.88)+edge*17+sun*7+(noise(x,y)-.5)*3,0,255);
   }a[(y*low.width+x)*4+3]=255;
 }
 c.putImageData(img,0,0);const out=canvas(),o=out.getContext('2d');o.imageSmoothingQuality='high';o.drawImage(low,0,0,W,H);
 // Distant mountain silhouettes in warm atmospheric perspective.
 for(let k=0;k<3;k++){o.beginPath();o.moveTo(0,H);for(let x=0;x<=W;x+=4){const y=H*(.548+k*.036)-(30+k*13)*fbm(x/(90+k*32)+k*11,5+k);o.lineTo(x,y);}o.lineTo(W,H);o.fillStyle=['#3d4659aa','#494653df','#3d3a44'][k];o.fill();}
 return out.toDataURL('image/jpeg',.89);
}
function ground(p,look){
 const out=canvas(),c=out.getContext('2d'),h=H*.57,road=look==='road'||look==='threshold';const g=c.createLinearGradient(0,h,0,H);g.addColorStop(0,p.field);g.addColorStop(.29,p.earth);g.addColorStop(1,'#0b1018');
 c.fillStyle=g;c.beginPath();c.moveTo(0,H);for(let x=0;x<=W;x+=5)c.lineTo(x,h-fbm(x/76,7)*31);c.lineTo(W,H);c.fill();
 // Perspective-scaled stubble and reflected light. A separate plate avoids
 // moving the horizon when the camera drifts.
 for(let i=0;i<55000;i++){const d=noise(i,3),y=h+(H-h)*d*d,x=noise(i,5)*W,s=.2+4*d*d;
   c.fillStyle=noise(i,8)>.55?rgba(218,166,95,.08+.20*(1-d)):rgba(7,9,14,.17+.28*d);c.fillRect(x,y,s*(1+noise(i,1)*3),.4+s*.18);
 }
 if(road){
   c.beginPath();c.moveTo(W*.535,h-3);c.bezierCurveTo(W*.47,h+95,W*.56,h+247,W*.10,H);c.lineTo(W*.88,H);c.bezierCurveTo(W*.65,h+190,W*.56,h+84,W*.55,h-3);c.closePath();const r=c.createLinearGradient(0,h,0,H);r.addColorStop(0,'#aa8b67');r.addColorStop(.3,'#645650');r.addColorStop(1,'#232935');c.fillStyle=r;c.fill();c.save();c.clip();
   for(let i=0;i<18000;i++){const y=h+noise(i,12)*(H-h),x=noise(i,13)*W,s=1+(y-h)/180;c.fillStyle=noise(i,15)>.5?'#c7a17d31':'#11192666';c.fillRect(x,y,s*2,s*.3);}c.restore();
   for(let k=1;k<12;k++){const d=(k/12)**2,y=h+620*d,x=W*(.22+.255*(1-d)),w=1+9*d,post=7+84*d;line(c,x,y-post,x+2*d,y,'#211e20',w);if(k>1){const prev=((k-1)/12)**2,py=h+620*prev,px=W*(.22+.255*(1-prev));line(c,px,py-(7+84*prev)*.72,x,y-post*.72,'#29272b',1+3*d);line(c,px,py-(7+84*prev)*.42,x,y-post*.42,'#332e2e',1+2*d);}}
 }
 return out.toDataURL('image/webp',.87);
}
function grass(look){
 const cv=canvas(),c=cv.getContext('2d'),vault=look==='vault',dark=vault||look==='twilight'||look==='storm';
 for(let i=0;i<380;i++){const edge=noise(i,1)<.5,x=edge?W*noise(i,2)*.34:W*(.66+noise(i,2)*.34),y=H*(.86+noise(i,9)*.16),l=30+noise(i,6)**2*190,bend=(noise(i,7)-.35)*l*.54;
   const col=dark?['#0b121e','#182333','#253a4c']:['#231d1d','#42352d','#66503b'];c.strokeStyle=col[i%3];c.lineWidth=1+noise(i,8)*2.5;c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+bend*.3,y-l*.58,x+bend,y-l);c.stroke();
   if(i%6===0){c.fillStyle=dark?'#293743':'#957344';for(let k=0;k<4;k++){c.beginPath();c.ellipse(x+bend+k*.7,y-l+k*5,1.8+k*.35,6,.3,0,TAU);c.fill();}}
 }
 // Foreground out of focus naturally during the drift.
 return cv.toDataURL('image/webp',.9);
}
function aperture(look){
 const out=canvas(),c=out.getContext('2d'),cold=look==='threshold',color=cold?'#101b2a':'#151b29';
 for(let side of [0,1]){c.save();if(side){c.translate(W,0);c.scale(-1,1);}const g=c.createLinearGradient(0,0,W*.31,0);g.addColorStop(0,'#05080e');g.addColorStop(.65,color);g.addColorStop(1,'#536277');c.fillStyle=g;
 c.beginPath();c.moveTo(0,0);c.lineTo(W*.37,0);c.lineTo(W*.23,H*.34);c.lineTo(W*.22,H*.70);c.lineTo(W*.40,H);c.lineTo(0,H);c.closePath();c.fill();c.save();c.clip();
 for(let i=0;i<12000;i++){let x=noise(i,22)*W*.4,y=noise(i,25)*H;c.fillStyle=i%3?'#0002':'#9eb5cc15';c.fillRect(x,y,2+noise(i,20)*8,.5+noise(i,21)*2);}
 for(let y=60;y<H;y+=154){line(c,0,y,W*.34,y-12,'#02070c',4);line(c,0,y+4,W*.34,y-8,'#8596aa29',2);}c.restore();c.restore();}
 return out.toDataURL('image/webp',.91);
}
function lighting(look){
 const out=canvas(),c=out.getContext('2d'),cold=look==='vault'||look==='threshold',storm=look==='storm';
 const x= W*(cold?.50:.66),y=H*(cold?.52:.44);
 const radiance=c.createRadialGradient(x,y,0,x,y,W*(cold?.42:.58));
 radiance.addColorStop(0,cold?'#659eef58':'#ffe6a96e');radiance.addColorStop(.25,cold?'#2d77d534':'#ffd49b46');radiance.addColorStop(1,'#0000');
 c.fillStyle=radiance;c.fillRect(0,0,W,H);
 if(storm||look==='gold'||look==='ridge'){
   c.save();c.globalCompositeOperation='screen';const base=storm?.23:.14;
   for(let i=0;i<8;i++){
    const xx=W*(.58+noise(i,41)*.15),yy=H*(.24+noise(i,42)*.15),far=W*(.14+noise(i,43)*.88);
    const g=c.createLinearGradient(xx,yy,far,H*.75);
    g.addColorStop(0,rgba(255,223,171,base*.3));g.addColorStop(.42,rgba(255,216,146,base*(.4+noise(i,44)*.6)));g.addColorStop(1,'#0000');
    c.fillStyle=g;c.beginPath();c.moveTo(xx-3,yy);c.lineTo(xx+6,yy);c.lineTo(far+40,H*.85);c.lineTo(far-35,H*.85);c.closePath();c.fill();
   }c.restore();
 }
 if(cold){const pos=H*.81;const g=c.createRadialGradient(W*.5,pos,0,W*.5,pos,W*.24);g.addColorStop(0,'#a7e2ff95');g.addColorStop(.18,'#287bdc80');g.addColorStop(1,'#1b4aa800');c.save();c.translate(0,pos);c.scale(1,.19);c.translate(0,-pos);c.fillStyle=g;c.fillRect(0,0,W,H*2);c.restore();}
 if(look==='twilight'){const y=H*.545,g=c.createLinearGradient(0,y-8,0,y+8);g.addColorStop(0,'#0000');g.addColorStop(.5,'#ffc77c85');g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(0,y-8,W,16);}
 return out.toDataURL('image/webp',.92);
}
function contactShadow(){
 const cv=canvas(600,160),c=cv.getContext('2d');c.save();c.translate(300,80);c.scale(1,.20);
 const g=c.createRadialGradient(0,0,3,0,0,295);g.addColorStop(0,'#000b');g.addColorStop(.45,'#02040a83');g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(-300,-350,600,700);c.restore();return cv.toDataURL('image/webp',.92);
}
function silhouettes(){
 const out=canvas(),c=out.getContext('2d');
 for(let i=0;i<17;i++){const x=(.10+i*.05+noise(i,81)*.028)*W,y=H*(.642+noise(i,82)*.026),h=22+noise(i,83)*28;
   c.fillStyle='#393436d0';c.beginPath();c.ellipse(x,y-h*.86,h*.12,h*.15,0,0,TAU);c.fill();c.beginPath();c.moveTo(x-h*.1,y-h*.74);c.quadraticCurveTo(x-h*.29,y-h*.70,x-h*.29,y-h*.48);c.lineTo(x-h*.17,y);c.lineTo(x+h*.17,y);c.lineTo(x+h*.29,y-h*.48);c.quadraticCurveTo(x+h*.29,y-h*.70,x+h*.1,y-h*.74);c.closePath();c.fill();}
 return out.toDataURL('image/webp',.9);
}
async function loadImage(url){const image=new Image();image.src=url;await image.decode();return image;}
async function sourcePlates(){
 const [gate,hall]=await Promise.all([loadImage('assets/gatekeeper.png'),loadImage('assets/production/gatekeeper-chamber.jpg')]);
 const g=canvas(720,Math.round(gate.height/gate.width*720));g.getContext('2d').drawImage(gate,0,0,g.width,g.height);
 const b=canvas(),c=b.getContext('2d');c.drawImage(hall,0,0,W,H);
 // Grade only the background; the approved regalia artwork remains untouched.
 const image=c.getImageData(0,0,W,H);
 for(let i=0;i<image.data.length;i+=4){const [r,g,b]=image.data.slice(i,i+3),lum=.2126*r+.7152*g+.0722*b;
   image.data[i]=lum*.43;image.data[i+1]=lum*.66;image.data[i+2]=clip(lum*.98+11,0,255);}
 c.putImageData(image,0,0);
 return {guardian:g.toDataURL('image/webp',.95),vault:b.toDataURL('image/jpeg',.91),threshold:aperture('threshold'),ridge:silhouettes()};
}
// Measured low-frequency attack envelope, not a claim of isolated stems.
// 45 ms RMS over a 35–120 Hz bandpass, adaptive local baseline and refractory.
export function bassTransients(audio){
 const sr=audio.sampleRate,step=Math.round(sr*.045),waves=Array.from({length:audio.numberOfChannels},(_,i)=>audio.getChannelData(i)),rows=[];
 const a=1-Math.exp(-TAU*120/sr),b=1-Math.exp(-TAU*35/sr);let lo=0,deep=0,sum=0;
 for(let i=0;i<audio.length;i++){const x=waves.reduce((n,w)=>n+w[i],0)/waves.length;lo+=a*(x-lo);deep+=b*(x-deep);sum+=(lo-deep)**2;if((i+1)%step===0){rows.push(Math.sqrt(sum/step));sum=0;}}
 let last=-1;const out=[];
 for(let i=7;i<rows.length-1;i++){const before=rows.slice(Math.max(0,i-18),i),floor=before.reduce((n,v)=>n+v,0)/before.length,prev=(rows[i-1]+rows[i-2])*.5,t=i*step/sr;
   if(t-last>.28&&rows[i]>.018&&rows[i]>floor*1.28&&rows[i]>prev*1.16&&rows[i]>=rows[i+1]*.9){out.push({at:+t.toFixed(3),strength:clip((rows[i]-Math.max(prev,floor*.65))/.10,.12,.92)});last=t;}
 }return out;
}
export const phraseMarkers=(duration,bpm=95)=>Array.from({length:Math.ceil(duration/(16*60/bpm))},(_,i)=>({name:'Phrase '+(i+1),at:+(i*16*60/bpm).toFixed(3)})).filter(x=>x.at<duration);
const kp=(at,opacity=1,scale=1,offsetY=0,offsetX=0)=>({at,opacity,scale,offsetY,offsetX});
const plane=(id,image,x,y,width,height,depth,performance)=>({id,image,x,y,width,height,depth,performance});
const full=(id,img,z,len,alpha=1)=>plane(id,img,.5,.5,1.14,1.14,z,[kp(0,alpha),kp(len,alpha)]);
function aspectSubject(g,s,len){
 const [x,y,w]=s;return plane('gatekeeper',g,x,y,w,w*W/H*(1312/1199),1.05,[kp(0),kp(len)]);
}
export async function buildVaultToHorizon(file){
 if(!file)throw Error('Choose the stereo master recording.');
 const recording=await importMusicFile(file),audio=await decodeMusicSource(recording);
 return buildVaultFromRecording(recording,audio);
}
// Testable offline authoring core; runtime uses the same audio decoder and canvas.
export async function buildVaultFromRecording(recording,audio){
 if(recording.duration<164||recording.duration>185)throw Error('Vault to Horizon uses the supplied approximately three-minute master.');
 const signal=bassTransients(audio),plates=await sourcePlates(),shadow=contactShadow(),session=emptySession();
 session.tempo=95;addRecording(session,recording);session.pictureEnabled=true;
 // The exact master remains the only soundtrack, no MIDI or fabricated stems.
 session.markers=sections.filter(s=>s.start<recording.duration).map(s=>({name:s.name,beat:s.start*95/60}));
 validateSession(session);
 const total=Math.ceil(recording.duration*fps),clips=[];
 for(let i=0;i<sections.length;i++){
   const s=sections[i],start=s.start*fps,end=i===sections.length-1?total:s.end*fps,len=(end-start)/fps,tint=s.look==='vault'?'#5dafff':'#ffbb71';
   const list=[];
   if(s.look==='vault')list.push(full('vault',plates.vault,.2,len));else{
      const p=palettes[s.look];list.push(full('sky',sky(p,s.look),.12,len),full('terrain',ground(p,s.look),.54,len));
      if(s.look==='threshold')list.push(plane('vault-threshold',plates.threshold,.5,.5,1.18,1.18,.76,[kp(0,.97),kp(len,.35)]));
      if(s.look==='ridge')list.push(full('ridge-gathering',plates.ridge,.69,len));
      if(i===2)list.push(plane('fracturing-vault',plates.threshold,.5,.5,1.18,1.18,.76,[kp(0,.92),kp(Math.min(9,len),0),kp(len,0)]));
   }
   const subject=aspectSubject(plates.guardian,s.subject,len);
   list.push(full('light-shafts',lighting(s.look),.62,len),plane('contact-shadow',shadow,subject.x,subject.y+subject.height*.49,subject.width*1.18,.06,subject.depth,[kp(0),kp(len)]),subject,plane('foreground-grass',grass(s.look),.5,.5,1.14,1.14,1.7,[kp(0,1,1,0,-.015),kp(len,1,1,-.004,.015)]));
   const [a,b]=s.camera,card={kind:'cinema',heading:s.name,lines:[],seconds:len,planes:list,
      camera:[{at:0,x:a[0],y:a[1],zoom:a[2]},{at:len,x:b[0],y:b[1],zoom:b[2]}],
      parallax:true,staffGlow:{plane:'gatekeeper',u:.70,v:.065,color:tint},weather:{haze:s.haze,embers:.19},pulseColor:tint,
      pulses:signal.filter(p=>p.at>=start/fps&&p.at<end/fps).map(p=>({...p,at:p.at-start/fps})),
      ...(s.look==='twilight'?{endTitle:{text:'LIGHTEK',detail:'LIGHT UPON A FAMILIAR FACE',at:Math.max(0,len-7)}}:{})};
   const scene=readProject({...blankProject({title:'Light Upon a Familiar Face',show:'Lightek Originals'}),scene:s.name,duration:len,bpm:95,deliveryFrame:'portrait',
      motionGraphics:{version:1,aspect:'9:16',cards:[card]},musicSession:{...session,pictureOffset:start/fps},
      musicVideoDirection:{version:1,template:'vault-to-horizon',section:s.name,startFrame:start,endFrame:end,shot:s.lens,sourceLook:s.look,
        performance:'Original kneeling Gatekeeper art; only optical layers drift. Walking and separate cape articulation are pending.',
        markers:phraseMarkers(recording.duration).filter(m=>m.at>=start/fps&&m.at<end/fps),transientMethod:'35–120 Hz adaptive low-band attack RMS · not an isolated kick stem'}});
   clips.push({id:'vault-horizon-'+(i+1),name:s.name,scene,inFrame:0,outFrame:end-start});
 }
 const cut=readSequence({format:'lightek.sequence',version:1,title:'Light Upon a Familiar Face — Vault to Horizon',clips});
 if(new Blob([JSON.stringify(cut)]).size>96e6)throw Error('The editable cut exceeds the Studio storage budget.');
 return cut;
}
