import {response,textureSplit,clearVocalSpace,expression} from './lmmi-refrain.mjs';
import {rhythm,gesture} from './lmmi-performance.mjs';
import {musical,visual,exposure,master as masterMix} from './lmmi-intelligence.mjs';
import {dialoguePose} from './lmmi-face.mjs';
import {mixVoices,measure} from './lmmi-voice.mjs';
import {frameStage} from './frame-links.mjs';
import {renderSampleNote} from './instrument-library.mjs';
// Stateless evaluation: seek, preview and offline delivery use the same clock.
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const fract=x=>x-Math.floor(x);
const noise=x=>fract(Math.sin(x*127.1+311.7)*43758.5453);
const smooth=x=>x*x*(3-2*x);
const last=a=>a?.[a.length-1];
export function catalog(doc){
  const groups=Object.create(null);
  // Existing projects kept 1.0 and 1.1 plans as inert metadata.
  if(doc.lmmi&&!['lmmi.multimedia/1.2','lmmi.multimedia/1.3','lmmi.multimedia/1.4','lmmi.multimedia/1.5','lmmi.multimedia/1.6','lmmi.multimedia/1.7','lmmi.multimedia/1.8','lmmi.multimedia/1.9','lmmi.multimedia/1.10','lmmi.multimedia/1.11'].includes(doc.lmmi.schema))return groups;
  for(const row of doc.lmmi?.specifications??[]){
    const kind=row.kind.slice(5);
    (groups[kind]??=[]).push({...row.values,id:row.id});
  }
  return groups;
}
function resolve(rows,id){return id?rows?.find(x=>x.id===id):last(rows);}
export function delivery(doc,clip=true){
  const g=catalog(doc),job=last(g.RenderJob),master=last(g.Master),seq=resolve(g.Sequence,master?.sequenceId);
  const width=seq?.width??(clip?1280:1920),height=seq?.height??(clip?720:1080);
  const fps=seq?seq.fpsNumerator/seq.fpsDenominator:24;
  const rates=['24','25','30','50','60','24000/1001','30000/1001','60000/1001'];
  const rate=rates.find(r=>{const [n,d=1]=r.split('/');return +n/d===fps;});
  if(!rate||seq?.scan&&seq.scan!=='progressive')throw Error('Choose a supported progressive Studio frame rate.');
  if(width%2||height%2||width*height>8294400||width<16||height<16||width>4096||height>4096)
    throw Error('Choose an even raster between 16 px and 4K.');
  if(job&&width*height*32>job.memory*1048576)throw Error('Frame buffers exceed the render memory budget.');
  if(job&&['metal','distributed'].includes(job.device))throw Error('Select auto or CPU for local LMMI delivery.');
  const count=Math.max(1,Math.round(doc.duration*fps)),threads=Math.min(8,job?.workers??2);
  const workspace=last(g.Workspace);
  const batches=[];
  for(let start=0;start<count;start+=threads*4)batches.push([start,Math.min(count,start+threads*4)]);
  return {width,height,fps,rate,count,threads,batches,master,workspace,
    costPerFrame:(workspace?.budget??0)/count,priority:workspace?.priority??5};
}

export function clock(g,t){
  const seq=resolve(g.Sequence,last(g.Master)?.sequenceId);
  const rate=seq?seq.fpsNumerator/seq.fpsDenominator:24;
  let time=t,fade=1,signal='primary';
  for(const edit of g.Edit??[]){
    const s=edit.sequenceId?resolve(g.Sequence,edit.sequenceId):seq,fps=s?s.fpsNumerator/s.fpsDenominator:rate;
    const frame=(t*fps-edit.startFrame)*edit.speed;
    if(frame<0||frame>=edit.outFrame-edit.inFrame)continue;
    time=(edit.inFrame+frame)/fps;
    if(edit.transition!=='cut')fade=clamp(Math.min(frame,edit.outFrame-edit.inFrame-frame)/Math.min(8,(edit.outFrame-edit.inFrame)/2));
  }
  const live=last(g.BroadcastGraph);
  if(live){
    const latency=live.latency/1000,buffer=live.buffer/1000;
    const elapsed=t-(live.outageStart??Infinity);
    time=Math.max(0,time-latency);
    if(elapsed>=0&&elapsed<(live.outageDuration??0)){
      if(elapsed<buffer){signal='buffer';time=Math.max(0,live.outageStart-buffer+elapsed);}
      else if(live.failover==='hotStandby'){signal='standby';time=Math.max(0,t-latency);}
      else if(live.failover==='slate'){signal='slate';fade=0;}
      else {signal='hold';time=Math.max(0,live.outageStart-latency);}
    }
  }
  return {time,fade,signal};
}

function envelope(m,t){
  const d=m.duration??1;
  let f=clamp(Math.min(t/Math.max(.0001,m.easeIn), (d-t)/Math.max(.0001,m.easeOut)));
  if(m.interpolation==='cubic')f=smooth(f);
  if(m.interpolation==='hold')f=t>=0&&t<d?1:0;
  return f*m.weight;
}

export function evaluate(doc,at){
  const g=catalog(doc),state=clock(g,at),t=clamp(state.time,0,doc.duration-1e-7);
  const beat=(g.StoryBeat??[]).filter(b=>t>=b.start&&t<b.start+b.duration).pop();
  const intent=resolve(g.CreativeIntent,beat?.creativeIntentId);
  const progress=beat?clamp((t-beat.start)/beat.duration):clamp(t/doc.duration);
  const weight=beat?Math.pow(Math.sin(Math.PI*progress),.5+2*beat.pace)*beat.intensity:0;
  const intensity=intent&&intent.approval!=='rejected'?intent.intensity*intent.confidence:0;
  const motion=last(g.Motion);
  const shot=(g.Shot??[]).filter(s=>!s.storyBeatId||s.storyBeatId===beat?.id).pop();
  const world=doc.stage3d?{...frameStage(doc.stage3d,t)}:null;
  // Resolve authored links before layering the new motion. The renderer must
  // not resample the same links over these evaluated offsets.
  if(world)delete world.frameLinks;
  let focal=1;
  if(shot){
    focal=({detail:1.35,closeUp:1.2,mediumCloseUp:1.1,medium:1,wide:.85,extremeWide:.72})[shot.size];
    if(shot.movement==='dolly')focal*=1+.16*smooth(progress);
  }
  const ease=last(g.VisualIntelligence)?.shotEase??0;
  const edge=beat?Math.min(beat.duration*progress,beat.duration*(1-progress)):1;
  const shotWeight=1-ease*(1-smooth(clamp(edge/.48)));
  focal=1+(focal-1)*shotWeight;
  focal*=visual(last(g.VisualIntelligence),world,beat?progress:g.StoryBeat?.length?0:progress);
  if(world){
    if(beat)focal*=1+weight*(['conflict','anticipation'].includes(beat.intent)?.16:.075);
    if(intensity){
      const sign=['tense','somber','mysterious'].includes(intent.mood)?-1:1;
      world.light=clamp((world.light??70)+sign*intensity*22,0,100);
    }
    for(const rule of g.DependencyRule??[]){
      const input=u=>u<0?0:rule.source==='motion'?(motion?envelope(motion,u):0):
        rule.source==='intensity'?intensity:Math.exp(-6*fract(u*doc.bpm/60));
      const now=t-rule.delay/48000;
      // Fixed causal quadrature. No history is shared between seeks.
      let sum=0,norm=0;
      for(let i=0;i<16;i++){
        const w=Math.exp(-i/4);
        sum+=input(now-i*rule.smoothing/4000)*w;norm+=w;
      }
      const v=sum/norm;
      const response=rule.curve==='smoothstep'?smooth(v):rule.curve==='exponential'?v*v:rule.curve==='hold'?Number(v>=.5):v;
      const delta=response*rule.scale+rule.offset;
      const dest=rule.destination??'rimGain';
      if(dest==='focal')focal*=clamp(1+delta/100,.2,5);
      else world[dest]=clamp((world[dest]??0)+delta,0,100);
    }
    if(g.Rig)world.objects=world.objects.map(o=>{
      if(!o.rig)return o;
      const yaws={...o.jointYaws};
      let ik=o.ik;
      for(const r of g.Rig){
        const slot=o.rig.nodes.findIndex(n=>n.name===(r.joint??'Head'));
        if(slot<0)continue;
        const m=g.Motion?.find(x=>x.rigId===r.id)??g.Motion?.find(x=>!x.rigId);
        const w=(m?envelope(m,t):1)*r.influence;
        if(r.solver!=='fk'){
          ik=(ik??[]).map(chain=>({...chain,iterations:r.iterations,tolerance:r.tolerance,influence:w*chain.influence}));
          if(r.solver==='ik')continue;
        }
        const origin=yaws[slot]??0,target=r.yaw??6;
        if(m?.interpolation==='slerp'){
          const arc=((target-origin+540)%360)-180;
          yaws[slot]=((origin+w*arc+540)%360)-180;
          continue;
        }
        yaws[slot]=clamp(origin+w*(m?.blend==='additive'?target:target-origin),-180,180);
      }
      return {...o,jointYaws:yaws,ik};
    });
  }
  if(world&&g.GlottalPhonationModel)world.objects=world.objects.map(o=>
    expression(gesture(dialoguePose(o,g.GlottalPhonationModel,doc.lmmiTakes,t),
      g.GlottalPhonationModel,doc.lmmiTakes,t,last(g.VisualIntelligence)?.followThrough),doc,g,t));
  const direction=last(g.VisualIntelligence);
  const recognition=g.StoryBeat?.find(b=>b.intent==='recognition');
  const directed=direction?.recognitionLead&&recognition;
  if(world&&direction?.jawTravel)world.objects=world.objects.map(o=>o.mouth?
    {...o,mouth:{...o.mouth,travel:direction.jawTravel}}:o);
  if(directed){
    const phase=clamp((t-recognition.start)/recognition.duration);
    focal=1+direction.push*smooth(clamp((phase-.4)/.5));
    if(world)world.light=clamp(world.light*2**(.15*smooth(clamp((t-recognition.start-.32)/.33))),0,100);
  }
  const shots=doc.shots.map(s=>{
    let camera=s.camera3d;
    if(shot&&camera){
      const blend=(from,to)=>from==null?to:from+(to-from)*shotWeight;
      camera={...camera,aperture:blend(camera.aperture,shot.aperture),
        focusNear:blend(camera.focusNear,shot.focusDistance),focusFar:blend(camera.focusFar,shot.focusDistance)};
      delete camera.focusObject;
      const drift=(progress-.5)*shotWeight;
      if(shot.movement==='orbit')camera.azimuth+=drift*16;
      if(shot.movement==='crane')camera.elevation+=drift*7;
      if(shot.movement==='handheld')camera.roll=(camera.roll??0)+Math.sin(t*5)*.35+Math.sin(t*11)*.07;
      if(shot.movement==='pan')camera.targetX=(camera.targetX??0)+drift*.4;
      if(shot.movement==='tilt')camera.targetY=(camera.targetY??0)+drift*.25;
    }
    if(directed&&camera)camera={...camera,distance:s.camera3d.distance/focal,
      ...(world?.objects.some(o=>o.id===g.GlottalPhonationModel?.[0]?.actorId)?{focusObject:g.GlottalPhonationModel[0].actorId}:{}),
      targetY:s.camera3d.targetY+.4*(focal-1)};
    return {...s,focal:clamp(s.focal*focal,8,800),camera3d:camera};
  });
  const scene=last(g.Scene),grade=last(g.Grade);
  const layers=[];
  for(const title of g.Typography??[]){
    const layer=resolve(g.Scene,title.sceneId);
    layers.push({text:title.text??doc.title,size:title.size,align:title.alignment,y:.14,weight:title.weight,opacity:layer?.alpha==='opaque'?1:layer?.opacity??1});
  }
  for(const cue of g.Caption??[])if(at>=cue.start&&at<cue.end){
    layers.push({text:cue.text??doc.title,size:32,weight:600,align:'center',y:cue.placement==='top'?cue.safeInset+.05:cue.placement==='center'?.5:.95-cue.safeInset,opacity:1});
  }
  if(state.signal==='slate')layers.push({text:'Stand by',size:46,weight:600,align:'center',y:.5,opacity:1});
  const particles=[];
  for(const emitter of g.Emitter??[]){
    const dyn=last(g.Dynamics),end=Math.floor(t*emitter.rate);
    if(!emitter.rate)continue;
    for(let i=Math.max(0,end-511);i<=end;i++){
      const age=t-i/emitter.rate;
      if(age>=emitter.lifetime)continue;
      const seed=i+emitter.seed;
      const vx=emitter.speed*(noise(seed+1)-.5),vy=emitter.speed*noise(seed+2);
      let x=emitter.shape==='point'?.5:noise(seed),y=.97;
      let dx=vx,dy=-vy;
      const steps=dyn?.substeps??1,dt=age/steps;
      for(let j=0;j<steps;j++){
        const acceleration=dyn?.gravity??0;
        x+=dx*dt*.1;y+=(dy*dt+acceleration*dt*dt/2)*.1;
        dy+=acceleration*dt;
        if(y>.98){y=.98;dy=-Math.abs(dy)*(dyn?.restitution??0);dx*=1-(dyn?.friction??0);}
      }
      particles.push([x,y,1-age/emitter.lifetime]);
    }
  }
  const performer=directed&&world?.objects.find(o=>o.id===g.GlottalPhonationModel?.[0]?.actorId);
  const face=performer?.filmExpressions;
  const acting=face?{time:t,jaw:performer.mouth?.jaw??0,seal:performer.mouth?.seal??0,
    gaze:face['Look out L']?.[0]?.value,smile:face['Smile lift']?.[0]?.value,
    yaw:performer.jointYaws?.[performer.rig.nodes.findIndex(n=>n.name==='Head')]}:null;
  return {doc:{...doc,stage3d:world,shots},time:t,post:{acting,production:last(g.ProductionIntelligence),grade,scene,particles,layers,fade:state.fade,
    experiment:last(g.Experiment),signal:state.signal}};
}

export function gradePixels(data,post){
  const grade=post.grade,scene=post.scene;
  const correction=exposure(data,post.production);
  const gain=2**((grade?.exposure??0)+correction),sat=grade?.saturation??1,contrast=grade?.contrast??1;
  const color=({navy:[14,34,70],gold:[245,178,60],teal:[8,114,120],burgundy:[111,20,54],gray:[128,128,128]})[scene?.color??'navy'];
  const opacity=scene?.opacity??0;
  let sum=0,squared=0,luma=0;
  for(let i=0;i<data.length;i+=4){
    const y=data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722;
    for(let j=0;j<3;j++){
      const a=clamp(((y+(data[i+j]-y)*sat)*gain-128)*contrast+128,0,255),b=color[j];
      const mix=scene?.blend==='multiply'?a*b/255:scene?.blend==='screen'?255-(255-a)*(255-b)/255:
        scene?.blend==='add'?Math.min(255,a+b):scene?.blend==='difference'?Math.abs(a-b):
        scene?.blend==='overlay'?(a<128?2*a*b/255:255-2*(255-a)*(255-b)/255):b;
      data[i+j]=Math.round((a+(mix-a)*opacity)*post.fade);
    }
    const v=(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722)/255;
    const error=v-(post.experiment?.reference??.5);
    sum+=Math.abs(error);squared+=error*error;luma+=v;
  }
  const count=data.length/4,mse=squared/count;
  const avg=luma/count,ref=post.experiment?.reference??.5;
  // Global luma similarity to a constant calibration patch. No image reference is implied.
  const variance=Math.max(0,mse-(avg-ref)**2);
  const ssim=(2*avg*ref+.0001)*.0009/((avg**2+ref**2+.0001)*(variance+.0009));
  const metrics={luma:avg,mae:sum/count,rmse:Math.sqrt(mse),psnr:mse?-10*Math.log10(mse):null,ssim};
  if(post.production){
    metrics.correctionEV=correction;
    metrics.lumaError=avg-post.production.targetLuma;
    metrics.review=Math.abs(metrics.lumaError)>.12?'checkExposure':'withinTolerance';
  }
  const metric=post.experiment?.metric;
  if(metric){
    metrics.metric=metric;
    metrics.result=metric==='preference'?post.experiment.decision:metrics[metric];
  }
  if(post.acting)metrics.acting=post.acting;
  return metrics;
}

export function finish(canvas,post){
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  if(post.grade||post.scene||post.experiment||post.fade!==1){
    const frame=ctx.getImageData(0,0,w,h);
    canvas.lmmiMetrics=gradePixels(frame.data,post);
    ctx.putImageData(frame,0,0);
  }
  ctx.save();
  for(const [x,y,alpha] of post.particles){
    ctx.fillStyle='rgba(255,210,124,'+alpha+')';
    ctx.beginPath();ctx.arc(w*x,h*y,h/360,0,2*Math.PI);ctx.fill();
  }
  for(const layer of post.layers){
    const size=clamp(layer.size*h/720,8,h/4);
    ctx.font=layer.weight+' '+size+'px sans-serif';ctx.textAlign=layer.align;ctx.textBaseline='middle';
    ctx.globalAlpha=layer.opacity;ctx.fillStyle='white';ctx.shadowColor='black';ctx.shadowBlur=4;
    ctx.fillText(layer.text,({left:.06,right:.94,center:.5})[layer.align]*w,layer.y*h,w*.88);
  }
  ctx.restore();
}

const scales={major:[0,2,4,5,7,9,11],minor:[0,2,3,5,7,8,10],dorian:[0,2,3,5,7,9,10],
  phrygian:[0,1,3,5,7,8,10],lydian:[0,2,4,6,7,9,11],mixolydian:[0,2,4,5,7,9,10],
  locrian:[0,1,3,5,6,8,10],chromatic:Array.from({length:12},(_,i)=>i)};
const intervals={major:[0,4,7],minor:[0,3,7],dominant7:[0,4,7,10],major7:[0,4,7,11],
  minor7:[0,3,7,10],diminished:[0,3,6],augmented:[0,4,8],sus2:[0,2,7],sus4:[0,5,7]};

export function events(doc){
  const g=catalog(doc),result=[],seconds=60/doc.bpm;
  const contexts=g.Composition??[null];
  function add(n,c,offset=0,energy=1){
    const instrument=resolve(g.Instrument,n.instrumentId);
    if(instrument&&(n.pitch<instrument.lowKey||n.pitch>instrument.highKey))return;
    const genre=resolve(g.GenreModel,c?.genreModelId);
    const division=c?.division??960;
    const pos=offset+n.startTick/division;
    const accent=Math.abs(pos-Math.round(pos))<.01;
    const swing=(c?.swing??.5)-.5;
    const shifted=pos+(Math.abs(fract(pos)-.5)<.01?swing:0);
    const jitter=genre?(noise(n.pitch+pos)-.5)*genre.humanize/1000:0;
    const start=Math.max(0,shifted*seconds+jitter);
    if(start>=doc.duration)return;
    const factor=({legato:1.08,staccato:.46,ghost:.7})[n.articulation]??1;
    const velocity=n.velocity/127*energy*(n.articulation==='ghost'?.36:n.articulation==='accent'?1.2:1)*
      (genre?.accent!=null?.75+.25*(accent?genre.accent:genre.syncopation):1);
    if(result.length>=32768)throw Error('Split this score into shorter passages.');
    result.push({pitch:n.pitch,start,duration:n.durationTicks/division*seconds*factor,velocity,
      instrument,articulation:n.articulation,channel:n.channel});
  }
  for(const n of g.Note??[])add(n,resolve(contexts,n.compositionId));
  for(const c of contexts){
    const selected=rows=>(rows??[]).filter(row=>resolve(contexts,row.compositionId)===c);
    const harmony=selected(g.Harmony),arrangements=selected(g.Arrangement);
    if(!harmony.length&&!arrangements.length&&!c)continue;
    const meter=(c?.beats??4)*({quarter:1,eighth:.5,half:2,sixteenth:.25}[c?.beatUnit]??1);
    const scale=scales[c?.mode??'major'],tonic=60+Math.max(0,['C','Cs','D','Eb','E','F','Fs','G','Ab','A','Bb','B'].indexOf(c?.tonic));
    const genre=resolve(g.GenreModel,c?.genreModelId);
    const pan=['soca','calypso','chutneySoca','bouyon','kompa'].includes(genre?.genre);
    const backbeat=['dancehall','reggae','dub','ska'].includes(genre?.genre);
    const ppq=c?.division??960;
    for(const section of arrangements.length?arrangements:[{firstBar:1,bars:1,density:.55,energy:.6}]){
      for(let i=0;i<section.bars;i++){
        const begin=(section.firstBar-1+i)*meter;
        if(begin*seconds>=doc.duration)break;
        const chord=harmony[i%harmony.length];
        if(chord){
          const tones=intervals[chord.quality].slice();
          musical(last(g.MusicalIntelligence),chord,tones,meter,ppq,n=>add(n,c,begin,section.energy));
          for(let inv=0;inv<['root','first','second'].indexOf(chord.inversion);inv++)tones.push(tones.shift()+12);
          tones.forEach((x,j)=>add({pitch:chord.root+x+(chord.voicing==='spread'?j*12:chord.voicing==='open'&&j===1?12:0),
            startTick:j*ppq*.012,durationTicks:meter*ppq*.85,velocity:53+chord.tension*20},c,begin,section.energy));
        }
        if(!arrangements.length&&g.Note?.length)continue;
        const steps=Math.ceil(meter*2);
        for(let k=0;k<steps;k++){
          if(backbeat&&k%2===0)continue;
          if(k&&noise(k+13*i)>section.density+(pan&&k%2?.15:0))continue;
          const degree=(k+2*i+(section.section==='chorus'?2:0))%scale.length;
          add({pitch:tonic+scale[degree],velocity:84,startTick:k*.5*ppq,durationTicks:ppq*(pan?.34:.48)},c,begin,section.energy);
        }
      }
    }
  }
  response(doc,g,n=>{
    if(result.length>=32768)throw Error('Reduce local score density.');
    if(!n.instrument||n.pitch>=n.instrument.lowKey&&n.pitch<=n.instrument.highKey)result.push(n);
  });
  return result.sort((a,b)=>a.start-b.start);
}

export function processAudio(doc,output,rate,bank,tracks){
  if(!doc.lmmi)return output;
  const g=catalog(doc);
  if(!Object.keys(g).length)return output;
  let work=0;
  if(doc.music)for(const [index,n] of events(doc).entries()){
    const ins=n.instrument,start=Math.round(n.start*rate);
    const count=Math.min(output.length-start,Math.round(n.duration*rate));
    work+=count;
    if(work>rate*600)throw Error('Reduce simultaneous LMMI voices for local playback.');
    if(ins?.engine==='sampler'){
      const samples=bank?.get(doc.scorePattern?.instruments?.keys);
      renderSampleNote(output,samples,{start,pitch:n.pitch,seconds:n.duration,velocity:n.velocity,level:doc.musicGain,index,rate});
      continue;
    }
    const frequency=(ins?.tuning??440)*2**((n.pitch-69)/12);
    if(frequency>=rate*.48)continue;
    const bloom=last(g.MusicalIntelligence)?.panBloom??0;
    const variant=index%(ins?.roundRobin??1);
    for(let k=0;k<count;k++){
      const t=k/rate,a=2*Math.PI*frequency*t*(n.articulation==='slide'?1-.03*Math.exp(-30*t):1);
      const env=Math.min(1,k/(rate*.004),(count-k)/(rate*.03));
      let value;
      switch(ins?.engine){
        case 'steelpan':{
          const strike=bloom*Math.min(1,n.velocity);
          value=Math.sin(a)+(.49+.23*strike)*Math.sin(2.008*a)*Math.exp(-4*t)
            +(.21+.14*strike)*Math.sin(3.014*a)*Math.exp(-9*t);
          if(strike){
            // A detuned mode beats against the octave after the mallet transient.
            if(frequency*2.02<rate*.46)value+=.22*strike*Math.sin(2.019*a)*Math.exp(-5*t);
            if(frequency*4.12<rate*.46)value+=.3*strike*Math.sin(4.12*a)*Math.exp(-62*t);
          }
          break;
        }
        case 'fm':value=Math.sin(a+2*Math.sin(2*a)*Math.exp(-4*t));break;
        case 'physicalModel':value=Math.sin(a)+.36*Math.sin(2.003*a)*Math.exp(-8*t);break;
        case 'subtractive':value=Math.tanh(2*Math.sin(a));break;
        case 'wavetable':value=2/Math.PI*Math.asin(Math.sin(a));break;
        case 'granular':value=Math.sin(a)*(.5+.5*Math.cos(2*Math.PI*t*25));break;
        default:value=Math.sin(a)+.25*Math.sin(2*a)+.09*Math.sin(3*a);
      }
      output[start+k]+=value*env*n.velocity*doc.musicGain*.26*Math.exp(-(2.4+variant*.04)*t);
    }
  }
  rhythm(output,rate,doc,g);
  clearVocalSpace(doc,g,output,rate);
  const bed=tracks?output.slice():null;
  mixVoices(doc,g,output,rate,bed);
  const policy=last(g.ProductionIntelligence);
  const mixed=g.Edit||g.BroadcastGraph?new Float32Array(output.length):output;
  const backing=tracks?new Float32Array(output.length):null;
  if(mixed!==output){
    for(let i=0;i<mixed.length;i++){
      const state=clock(g,i/rate),p=state.time*rate,k=Math.floor(p);
      if(state.signal==='hold')continue;
      const a=(1-fract(p))*state.fade,b=fract(p)*state.fade;
      mixed[i]=(output[k]??0)*a+(output[k+1]??0)*b;
      if(bed)backing[i]=(bed[k]??0)*a+(bed[k+1]??0)*b;
    }
  }else if(bed)backing.set(bed);
  const fadeSamples=Math.round((policy?.edgeFade??0)*.1*rate);
  for(let i=0;i<Math.min(fadeSamples,Math.floor(mixed.length/2));i++){
    const w=smooth(i/fadeSamples),end=mixed.length-1-i;
    mixed[i]*=w;mixed[end]*=w;
    if(backing){backing[i]*=w;backing[end]*=w;}
  }
  let gain=1;
  if(policy?.levelMode==='loudness'){
    if(rate!==48000)throw Error('Use 48 kHz for gated loudness mastering.');
    const m=measure(mixed,mixed,rate);
    gain=10**(Math.min(6,policy.targetLufs-m.loudnessLufs,policy.ceiling-m.truePeakDbtp)/20);
    for(let i=0;i<mixed.length;i++)mixed[i]*=gain;
  }else masterMix(mixed,policy,value=>{gain=value;});
  if(tracks){
    const dialogue=new Float32Array(mixed.length);
    for(let i=0;i<mixed.length;i++){
      backing[i]*=gain;
      dialogue[i]=mixed[i]-backing[i];
    }
    const report=measure(mixed,mixed,rate);
    const warnings=[];
    if(report.truePeakDbtp>(policy?.ceiling??0)+.01)warnings.push('Peak above ceiling');
    if(policy?.levelMode==='loudness'&&Math.abs(policy.targetLufs-report.loudnessLufs)>1)
      warnings.push('Check loudness target and peak headroom');
    if(!mixed.some(x=>Math.abs(x)>.0001))warnings.push('Silent mix');
    if([backing,dialogue].some(stem=>stem.some(x=>Math.abs(x)>1)))warnings.push('Stem overload');
    if(last(g.AcousticIntelligence)?.transientTrim)Object.assign(tracks,textureSplit(backing));
    Object.assign(tracks,{backing,dialogue,mix:mixed,report:{lufs:report.loudnessLufs,peak:report.truePeakDbtp,gain,warnings}});
  }
  return mixed;
}
