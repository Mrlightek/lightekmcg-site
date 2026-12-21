// Original LOCAL production template; source is an editable scene sequence
// using the shared graphics, production audio and object contracts.
import {blankProject,readProject,fps} from './project.mjs';
import {readSequence} from './sequence.mjs';
import {emptySession,addRecording,importMusicFile,decodeMusicSource,validateSession} from './music-session.mjs';

import {guardianRig,guardianAnchor,guardianOrbArt,guardianDetail,guardianBootArt} from './vault-character.mjs';
import {horizon,prairie,fence,weeds,wetFloor,stoneWings,lantern,ridgePeople} from './vault-world.mjs';

export const sections=[
 {name:'Cold Vault · Intro',start:0,end:10,shot:'Slow dolly-in through weeds and wire into dark stone threshold',directive:'Pulsing blue orb with reflection on wet floor; restrained wordless gospel/R&B warmth.'},
 {name:'Threshold · Verse 1',start:10,end:40,shot:'Lateral parallax pan along split fence and highway',directive:'Hooded Gatekeeper walks at 95 BPM; high-band acoustic attack candidates release dust.'},
 {name:'Golden Fracture · Chorus 1',start:40,end:71,shot:'Crane-up reveal from vault to wide fields',directive:'Vault walls dissolve; warm flare sweeps across the frame on La ilaha illallah and Alhamdulillah harmonies.'},
 {name:'Staff · Interlude',start:71,end:91,shot:'Staff and gloved hand close-up with slow orbit',directive:'Negative space, drifting embers and warm sunrise rim light.'},
 {name:'Open Road · Verse 2',start:91,end:111,shot:'Over-the-shoulder road tracking',directive:'Rear-facing hooded figure sees the open road, lantern, worn boots and distant skyline.'},
 {name:'Beacon · Bridge',start:111,end:131,shot:'Push-in with restrained handheld movement',directive:'Storm clouds part under volumetric light shafts; Gatekeeper becomes a beacon.'},
 {name:'Ridge · Chorus 2',start:131,end:162,shot:'Wide pull-back with bass-driven whip-pans',directive:'Gathering of varied human silhouettes on the ridge at separated depths.'},
 {name:'Afterglow · Outro',start:162,end:180,shot:'Tripod lock-off and optical foreground defocus',directive:'Deep indigo twilight and single steady gold horizon; Alhamdulillah / Lightek shining bright title.'}
];
const TAU=Math.PI*2,clip=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
async function loadImage(url){const image=new Image();image.src=url;await image.decode();return image;}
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

// High-band attacks mark candidate fingerpicking transients. They are NOT
// isolated guitar notes; a human can audition and retime each cue.
export function acousticAttacks(audio){
 const sr=audio.sampleRate,step=Math.round(sr*.025),waves=Array.from({length:audio.numberOfChannels},(_,i)=>audio.getChannelData(i));
 const a=1-Math.exp(-TAU*5100/sr),b=1-Math.exp(-TAU*1200/sr),rows=[];let hi=0,lo=0,sum=0;
 for(let i=0;i<audio.length;i++){let x=0;for(const wave of waves)x+=wave[i];x/=waves.length;hi+=a*(x-hi);lo+=b*(x-lo);sum+=(hi-lo)**2;if((i+1)%step===0){rows.push(Math.sqrt(sum/step));sum=0;}}
 let last=-1;const out=[];for(let i=9;i<rows.length-1;i++){
   const floor=rows.slice(i-8,i).reduce((n,x)=>n+x,0)/8,t=i*step/sr;
   if(t-last>.42&&rows[i]>Math.max(.009,floor*1.75)&&rows[i]>rows[i-1]*1.32){out.push({at:+t.toFixed(3),strength:clip((rows[i]-floor)/.035,.12,.85)});last=t;}
 }return out;
}
const kp=(at,opacity=1,scale=1,offsetY=0,offsetX=0)=>({at,opacity,scale,offsetY,offsetX});
const plane=(id,image,x,y,width,height,depth,performance,extra={})=>({id,image,x,y,width,height,depth,performance,...extra});
const full=(id,img,z,len,extra={})=>plane(id,img,.5,.5,1.24,1.24,z,[kp(0),kp(len)],extra);
const camera=(a,b,len)=>[{at:0,x:a[0],y:a[1],zoom:a[2]},{at:len,x:b[0],y:b[1],zoom:b[2]}];
const focus=(len,a,b,ap=.75)=>[{at:0,depth:a,aperture:ap},{at:len,depth:b,aperture:ap}];
const effect=(kind,amount,rate)=>({planeFX:{kind,amount,rate}});
const light=(kind,at,duration,amount,color)=>({kind,at,duration,amount,color});
const animated=(id,rig,img,len,x,y,height,z,offset=0)=>plane(id,img,x,y,height*.9955,height,z,[kp(0),kp(len,1,1,0,offset)],{characterRig:rig,rigAnchor:guardianAnchor(rig.meta.view==='rear'),motionRate:1});
function shadow(){
 const v=canvas(360,100),c=v.getContext('2d');c.translate(180,50);c.scale(1,.22);const g=c.createRadialGradient(0,0,3,0,0,179);g.addColorStop(0,'#000b');g.addColorStop(.5,'#0005');g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(-180,-240,360,480);return v.toDataURL('image/webp',.9);
}
function skyline(){
 const v=canvas(640,1138),c=v.getContext('2d');c.fillStyle='#535358a6';
 for(let i=0;i<25;i++){const x=300+i*4.1,h=4+Math.sin(i*2.3)**2*13;c.fillRect(x,590-h,3.6,h);}
 c.fillRect(333,568,2,22);return v.toDataURL('image/webp',.9);
}
async function buildAssets(){
 const [gate,hall]=await Promise.all([loadImage('assets/gatekeeper.png'),loadImage('assets/production/gatekeeper-chamber.jpg')]);
 const v=canvas(640,1138);v.getContext('2d').drawImage(hall,0,0,640,1138);
 const blank=canvas(1,1).toDataURL('image/png');
 const standing=guardianRig(gate,{seconds:60}),walking=guardianRig(gate,{walking:true,seconds:60}),rear=guardianRig(gate,{rear:true,seconds:60});
 return {hall:v.toDataURL('image/jpeg',.93),orb:guardianOrbArt(gate),detail:guardianDetail(gate),boots:guardianBootArt(gate),blank,standing,walking,rear,shade:shadow(),walls:stoneWings(),wet:wetFloor(),lantern:lantern(),skyline:skyline()};
}
function shotCard(i,len,A,signal,high){
 const s=sections[i],planes=[],tint=i<2?'#57a7ff':'#f5bc76',pulses=signal.filter(q=>q.at>=s.start&&q.at<s.start+len).map(q=>({...q,at:q.at-s.start}));
 const card={kind:'cinema',heading:s.name,lines:[],seconds:len,planes,camera:camera([.5,.5,1],[.5,.5,1],len),parallax:true,pulses,pulseColor:tint,weather:{haze:.05,embers:.05},lightCues:[],optics:{focus:focus(len,1,1),handheld:0,orbit:0}};
 const add=(...a)=>planes.push(full(...a)),actor=(rig,x,y,h,z,offset=0)=>{const p=animated('gatekeeper',rig,A.blank,len,x,y,h,z,offset);planes.push(p);card.staffGlow={plane:p.id,u:.73,v:.06,color:tint};};
 const world=(look,hy=.53,road=false,ridge=false)=>{add('distant-horizon',horizon(look,{horizonY:hy,cloudiness:look==='storm'?1.2:.93}),.15,len);add('ground-plate',prairie(look,{horizonY:hy,road,ridge}),.60,len);};
 const fg=(cold=false,wire=false,all=false)=>planes.push(plane('foreground-grass',weeds({cold,wire,full:all}),.5,wire?.43:.47,1.02,1.02,1.80,[kp(0),kp(len)],effect('wind',.38,.93)));
 const contact=(x,y,w)=>planes.push(plane('contact-shadow',A.shade,x,y,w,.055,.95,[kp(0),kp(len)]));
 if(i===0){
   add('stone-vault-clean-plate',A.hall,.37,len);add('wet-stone-floor',A.wet,.73,len);add('stone-doorway',A.walls,.94,len);
   planes.push(plane('orb-reflection',A.orb,.5,.795,.29,.083,1.03,[kp(0,.8),kp(len,.8)],effect('reflection',.7,2.8)));
   planes.push(plane('blue-orb',A.orb,.5,.57,.28,.158,1.03,[kp(0,.96),kp(len,1)],effect('orb',.8,.72)));
   card.staffGlow={plane:'blue-orb',u:.5,v:.5,color:tint};fg(true,true);
   card.camera=camera([.50,.51,1.02],[.50,.51,1.34],len);
   card.optics.focus=[{at:0,depth:1.85,aperture:.80},{at:3.5,depth:1.03,aperture:.65},{at:len,depth:1.03,aperture:.62}];card.weather={haze:.18,embers:.05};
 }else if(i===1){
   world('cold',.49,true);add('split-rail-fence-left',fence({horizonY:.49,cold:true}),.86,len);add('split-rail-fence-right',fence({side:'right',horizonY:.49,cold:true,split:false}),.77,len);
   contact(.43,.87,.29);actor(A.walking,.43,.58,.60,1.12,.18);fg(true,false);
   card.camera=camera([.37,.51,1.15],[.66,.51,1.17],len);card.optics.focus=focus(len,1.12,1.12,.62);
   card.lightCues=high.filter(q=>q.at>=s.start&&q.at<s.end).slice(0,65).map(q=>light('dust',q.at-s.start,.70,q.strength*.65,'#ddba92'));
 }else if(i===2){
   world('gold',.49,false);add('central-vault-fracture',A.hall,.40,len,{planeFX:{kind:'dissolve',start:0,end:7.5,amount:1,rate:1}});add('fracturing-vault-walls',A.walls,.91,len,{planeFX:{kind:'dissolve',start:0,end:8,amount:1,rate:1}});
   contact(.50,.86,.29);actor(A.standing,.50,.61,.49,1.05);fg();
   card.camera=camera([.50,.67,1.24],[.50,.43,.98],len);card.optics.focus=focus(len,.94,.98,.43);
   card.lightCues=[light('flare',3.2,4,1,'#ffc788'),light('flare',17.8,4,.85,'#ffce8e')];card.weather={haze:.15,embers:.12};
 }else if(i===3){
   add('sunrise-negative-space',horizon('gold',{sunX:.79,horizonY:.84,cloudiness:.48}),.17,len);
   planes.push(plane('staff-and-original-gloved-grip',A.detail,.56,.64,1.02,1.05,1.15,[kp(0),kp(len)]));
   card.camera=camera([.50,.50,1.02],[.59,.47,1.10],len);card.optics.orbit=.075;card.optics.focus=focus(len,1.15,1.15,.87);
   card.staffGlow={plane:'staff-and-original-gloved-grip',u:.60,v:.065,color:'#e7ba78'};
   card.weather={haze:.08,embers:.28};card.lightCues=[light('flare',6.5,7,.28,'#ffc891')];
 }else if(i===4){
   world('road',.50,true);add('distant-skyline',A.skyline,.30,len);add('road-fence',fence({side:'right',horizonY:.5}),.82,len);
   planes.push(plane('practical-lantern',A.lantern,.75,.702,.102,.079,1.10,[kp(0),kp(len)]));
   planes.push(plane('worn-boots-roadside',A.boots,.79,.83,.15,.074,1.15,[kp(0),kp(len)]));
   // OTS framing: close rear hood and shoulder on left, broad road view
   // and worn original boot material on independently rigged lower limbs.
   actor(A.rear,.12,.78,.92,1.30,.07);fg();
   card.camera=camera([.42,.54,1.00],[.54,.50,1.10],len);card.optics.focus=focus(len,1.30,.55,.50);
   card.weather={haze:.055,embers:.035};
 }else if(i===5){
   world('storm',.60,false);actor(A.standing,.5,.72,.91,1.11);
   card.camera=camera([.50,.48,1.02],[.50,.47,1.28],len);card.optics.handheld=.004;card.optics.focus=focus(len,1.11,1.11,.63);
   card.weather={haze:.19,embers:.18};card.lightCues=[light('shaft',1.0,len-1.05,.88,'#ffe2a2'),light('beacon',5.2,11.8,.58,'#ffc778')];
 }else if(i===6){
   world('ridge',.52,false,true);add('distant-gathering',ridgePeople({bank:0}),.65,len);add('near-ridge-gathering',ridgePeople({bank:1}),.88,len);
   contact(.5,.87,.26);actor(A.standing,.5,.65,.43,1.15);fg();
   card.camera=camera([.50,.50,1.48],[.50,.48,.89],len);card.optics.focus=focus(len,1.15,.82,.65);
   let prev=-10;card.optics.whips=pulses.filter(q=>q.strength>.35&&q.at>3&&q.at<len-1&&q.at-prev>4.5&&(prev=q.at)).slice(0,6).map((q,j)=>({at:q.at,direction:j%2?1:-1,amount:.077}));
   card.lightCues=[light('shaft',1,Math.min(15,len-1),.25,'#f6c78a')];
 }else{
   world('dusk',.48,false);actor(A.rear,.50,.64,.34,1.10);fg(true,false,true);
   card.camera=camera([.5,.5,1],[.5,.5,1],len);card.optics.focus=[{at:0,depth:1.80,aperture:.55},{at:Math.min(11,len),depth:1.10,aperture:1},{at:len,depth:1.10,aperture:1}];
   card.pulses=[];card.weather={haze:.02,embers:0};card.staffGlow.color='#e5ac68';card.endTitle={text:'LIGHTEK SHINING BRIGHT',detail:'ALHAMDULILLAH',at:Math.max(0,len-7)};
 }
 return card;
}
export async function buildVaultToHorizon(file){
 if(!file)throw Error('Choose the stereo master recording.');
 const recording=await importMusicFile(file),audio=await decodeMusicSource(recording);
 return buildVaultFromRecording(recording,audio);
}
export async function buildVaultFromRecording(recording,audio){
 if(recording.duration<164||recording.duration>185)throw Error('Vault to Horizon uses the supplied approximately three-minute master.');
 const signal=bassTransients(audio),high=acousticAttacks(audio),A=await buildAssets(),session=emptySession();
 session.tempo=95;addRecording(session,recording);session.pictureEnabled=true;
 session.markers=phraseMarkers(recording.duration).map(m=>({name:m.name,beat:m.at*95/60}));validateSession(session);
 const total=Math.ceil(recording.duration*fps),clips=[];
 for(let i=0;i<sections.length;i++){
  const s=sections[i],start=s.start*fps,end=i===7?total:s.end*fps,len=(end-start)/fps,card=shotCard(i,len,A,signal,high);
  // Exact section-directed timings; harmony cue offsets require listening
  // approval, not falsely-labelled word recognition.
  const scene=readProject({...blankProject({title:'Light Upon a Familiar Face',show:'Lightek Originals'}),scene:s.name,duration:len,bpm:95,deliveryFrame:'portrait',
    motionGraphics:{version:1,aspect:'9:16',cards:[card]},musicSession:{...session,pictureOffset:start/fps},
    musicVideoDirection:{version:2,template:'vault-to-horizon',section:s.name,startFrame:start,endFrame:end,shot:s.shot,directive:s.directive,sourceLook:i<2?'cold-vault':i===7?'afterglow':'golden-fracture',
      acceptance:'Unreviewed',markers:phraseMarkers(recording.duration).filter(m=>m.at>=start/fps&&m.at<end/fps),
      hookCues:i===2?[{name:'La ilaha illallah',at:3.2,verified:false},{name:'Alhamdulillah',at:17.8,verified:false}]:i===7?[{name:'Alhamdulillah / Lightek shining bright',at:Math.max(0,len-7),verified:false}]:[],
      transientMethod:'Measured low-band bass and high-band attack candidates from master; lyric alignment requires listening.'}});
  clips.push({id:'vault-horizon-'+(i+1),name:s.name,scene,inFrame:0,outFrame:end-start});
 }
 const cut=readSequence({format:'lightek.sequence',version:1,title:'Light Upon a Familiar Face — Vault to Horizon',clips});
 if(new Blob([JSON.stringify(cut)]).size>96e6)throw Error('The editable cut exceeds the Studio storage budget.');
 return cut;
}
