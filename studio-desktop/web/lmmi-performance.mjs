// Pitch-synchronous overlap-add on voiced nuclei. Keep closures and source time.
export function vowelMelody(raw,take,notes,song){
  if(!take.phones)throw Error('Singing a melody requires an aligned performance.');
  const rate=take.rate,out=raw.slice();
  const vowel=/^(aa|ae|ah|ao|aw|ay|eh|er|ey|ih|iy|ow|oy|uh|uw)$/;
  let start=0,note=0,group;
  const spans=[];
  for(const [phone,end] of take.phones){
    const nucleus=vowel.test(phone);
    if(!nucleus&&!(song.legato&&/^(m|n|ng|l|r|w|y)$/.test(phone)))group=null;
    else{
      if(!group){group={a:start,end,targets:[]};spans.push(group);}
      group.end=end;
      if(nucleus&&note<notes.length)group.targets.push({midi:notes[note++],at:start});
      if(!song.legato)group=null;
    }
    start=end;
  }
  for(const {a,end,targets} of spans){
    if(!targets.length)continue;
    let cursor=0;
    function trajectory(t){
      while(cursor+1<targets.length&&t>=targets[cursor+1].at-.064*rate)cursor++;
      const target=targets[cursor],prior=targets[cursor-1]??target;
      const u=Math.max(0,Math.min(1,1+(t-target.at)/(.064*rate)));
      const midi=prior.midi+(target.midi-prior.midi)*u*u*(3-2*u);
      return 440*2**((midi-69)/12);
    }
    // Track the first strong autocorrelation peak in overlapping 40 ms windows.
    const hop=Math.round(rate*.01),periods=[];
    for(let center=a;center<end;center+=hop){
      let best=.48,period=0;
      const lo=Math.max(a,center-2*hop),hi=Math.min(end,center+2*hop);
      const stride=Math.max(1,Math.floor(rate/8000));
      for(let lag=Math.floor(rate/380);lag<=rate/75;lag+=stride){
        let xy=0,power=1e-9;
        for(let k=lo;k<hi-lag;k+=stride){
          const x=raw[k],y=raw[k+lag];xy+=x*y;power+=x*x+y*y;
        }
        const score=2*xy/power-.09*lag*75/rate;
        if(score>best){best=score;period=lag;}
      }
      periods.push(period);
    }
    const periodAt=i=>periods[Math.floor((i-a)/hop)];
    const marks=[];
    for(let i=a;i<end;){
      const p=periodAt(i);
      if(!p){i+=hop;continue;}
      let mark=i;
      const radius=Math.floor(p*(marks.length?.18:.5));
      for(let j=Math.max(a,i-radius);j<Math.min(end,i+radius);j++)
        if(Math.abs(raw[j])>Math.abs(raw[mark]))mark=j;
      marks.push({mark,p});i=mark+p;
    }
    if(marks.length<3)continue;
    const sum=new Float32Array(end-a),norm=new Float32Array(end-a);
    let index=0;
    for(let t=a;t<end;){
      while(index+1<marks.length&&t>(marks[index].mark+marks[index+1].mark)/2)index++;
      const {mark,p}=marks[index],pos=Math.round(t);
      const hz=trajectory(t);
      const seconds=Math.max(0,(t-targets[cursor].at)/rate);
      const cents=song.vibratoDepthCents*Math.sin(2*Math.PI*song.vibratoRateHz*seconds)*(song.legato?Math.max(0,Math.min(1,(seconds-.22)*9)):Math.min(1,seconds*5));
      const onset=1-Math.min(1,seconds/.085);
      const approach=(song.onsetGlide??0)*onset*onset;
      const sourceOffset=Math.max(-160,Math.min(160,1200*Math.log2(rate/(p*hz))));
      const glide=song.legato?(-44*approach+4*Math.sin(13*t/rate)):approach*sourceOffset;
      const step=rate/(hz*2**((cents+glide)/1200));
      if(Math.abs(mark-t)<p&&periodAt(pos)){
        for(let j=-p;j<=p;j++){
          const k=pos+j-a;
          if(k<0||k>=sum.length||mark+j<a||mark+j>=end)continue;
          const weight=.5+.5*Math.cos(Math.PI*j/p);
          sum[k]+=weight*raw[mark+j];norm[k]+=weight;
        }
      }
      t+=step;
    }
    for(let i=0;i<sum.length;i++){
      const fade=Math.min(1,i/hop,(sum.length-1-i)/hop,norm[i]*3);
      if(norm[i]>0)out[a+i]+=(song.legato||1)*fade*(sum[i]/norm[i]-out[a+i]);
    }
  }
  return out;
}

// Meter-relative patterns with damped drum partials and seeded high-pass noise.
export function rhythm(output,rate,doc,g){
  const amount=g.MusicalIntelligence?.at(-1)?.percussion;
  if(!amount||!doc.music)return;
  const beat=60/doc.bpm,comp=g.Composition?.at(-1);
  const genre=g.GenreModel?.find(v=>v.id===comp?.genreModelId)??g.GenreModel?.at(-1);
  const island=['soca','calypso','chutneySoca'].includes(genre?.genre);
  const meter=comp?.beats??4;
  const unit=beat*({half:2,eighth:.5,sixteenth:.25}[comp?.beatUnit]??1);
  if(!Number.isFinite(unit)||unit<=0)throw Error('Invalid percussion tempo');
  let seed=71;
  function hit(start,kind,gain){
    const first=Math.round(start*rate),length=Math.round(rate*[.24,.115,.07][kind]);
    let previous=0;
    for(let i=0;i<length&&first+i<output.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const t=i/rate,x=seed/2147483648-1,hiss=(x-previous)*.5;previous=x;
      const tone=kind===0?Math.sin(2*Math.PI*(54*t+1.9*(1-Math.exp(-42*t))))*Math.exp(-21*t):
        kind===1?(.48*Math.sin(2*Math.PI*202*t)+.52*hiss)*Math.exp(-46*t):hiss*Math.exp(-76*t);
      output[first+i]+=tone*amount*doc.musicGain*gain*Math.min(1,i/(rate*.001),(length-i)/(rate*.005));
    }
  }
  for(let k=0;k*unit<doc.duration;k++){
    const b=k%meter,t=k*unit;
    if(b%2===0)hit(t,0,.66);
    if(b%2===1)hit(t,1,.45);
    if(island&&b%2===0)hit(t+.75*unit,0,.35);
    hit(t+(comp?.swing??.5)*unit,2,b%2?.29:.21);
    if(island&&b%2===1)hit(t+.75*unit,2,.16);
  }
}

// Analytic damped response to phrase starts. Seeking doesn't integrate prior frames.
export function gesture(actor,cues,takes,time,amount){
  if(!amount||!actor.rig)return actor;
  let head=0,lag=0;
  for(const cue of cues){
    const take=takes?.[cue.id];
    if(cue.actorId!==actor.id||!take?.phones||time<cue.start||time>cue.start+take.phones.at(-1)[1]/take.rate+1)continue;
    let pause=0,end=0;
    for(const [phone,next] of take.phones){
      const dt=time-cue.start-end/take.rate;
      if(dt<0)break;
      if(phone==='pau')pause+=(next-end)/take.rate;
      else{
        if(pause>.095||end===0){
          head+=Math.sin(8*dt)*Math.exp(-3.8*dt);
          lag+=Math.sin(13*dt)*Math.exp(-4.5*dt);
        }
        pause=0;
      }
      end=next;
    }
  }
  const rolls={...actor.jointRolls};
  const weights={Head:5*head,Neck:1.7*head,Chest:1.1*head,Pendant:-3*lag,
    'Hoop.L':-8*lag,'Hoop.R':-7*lag,'Temple.L':-3*lag,'Temple.R':-3*lag};
  const joints=new Set(actor.rig.skins.flatMap(s=>s.joints));
  actor.rig.nodes.forEach(({name},i)=>{
    if(joints.has(i)&&Object.hasOwn(weights,name))rolls[i]=(rolls[i]??(actor.pose?.joint===i?actor.pose.turn:0))+amount*weights[name];
  });
  return {...actor,jointRolls:rolls};
}
