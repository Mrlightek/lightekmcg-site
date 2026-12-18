import {extendedVowel} from './lmmi-caribbean-phones.mjs';
// Procedural vocal-tract study: bounded, authored articulator targets, a 1-D
// variable-area acoustic guide, and a small pressure reservoir. Not a biomechanical
// simulation, voice clone, learned model, or measured human anatomy.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
// jaw opening, lip opening, rounding, tongue constriction position (throat->lip),
// constriction area (cm²), velum opening; values are design parameters.
const vowels={
  AA:[.86,.84,.08,.39,1.25,0],AE:[.73,.75,.04,.65,1.1,0],AH:[.52,.57,.08,.48,1.6,0],
  AO:[.60,.46,.68,.34,1.2,0],EH:[.52,.60,.06,.65,.84,0],ER:[.40,.44,.13,.59,.53,0],
  IH:[.37,.48,.06,.69,.57,0],IY:[.25,.43,.04,.77,.34,0],UH:[.36,.35,.57,.36,.65,0],
  UW:[.24,.23,.89,.30,.37,0]
};
const glides={AY:['AA','IY'],AW:['AA','UW'],EY:['EH','IY'],OW:['AO','UW'],OY:['AO','IY']};
const consonants={
  M:[.22,.025,.05,.96,.045,.85],N:[.27,.46,.04,.84,.045,.85],NG:[.30,.48,.04,.57,.045,.85],
  L:[.35,.48,.04,.84,.46,0],R:[.33,.40,.12,.59,.50,0],W:[.23,.20,.9,.33,.43,0],Y:[.26,.48,.04,.77,.40,0],
  F:[.22,.13,.05,.96,.16,0],V:[.22,.13,.05,.96,.16,0],TH:[.26,.30,.03,.91,.17,0],DH:[.26,.30,.03,.91,.17,0],
  S:[.22,.38,.03,.84,.14,0],Z:[.22,.38,.03,.84,.14,0],SH:[.28,.32,.45,.73,.17,0],ZH:[.28,.32,.45,.73,.17,0],
  HH:[.48,.50,.04,.45,2.0,0],UVR:[.45,.54,.05,.23,.19,0],
  P:[.25,.025,.03,.96,.045,0],B:[.25,.025,.03,.96,.045,0],
  T:[.28,.42,.03,.84,.045,0],D:[.28,.42,.03,.84,.045,0],
  K:[.32,.43,.05,.57,.045,0],G:[.32,.43,.05,.57,.045,0],
  CH:[.30,.31,.4,.75,.045,0],JH:[.30,.31,.4,.75,.045,0],
  REST:[.37,.45,.05,.48,1.6,0]
};
const stops=new Set(['P','B','T','D','K','G','CH','JH']);
export function articulatorTarget(phone,progress=0){
  if(!Number.isFinite(progress)||progress<0||progress>1)throw new Error('Invalid articulation progress.');
  let values;
  const extended=extendedVowel(phone,progress);
  if(extended)values=extended.articulation;
  else if(own(glides,phone)){
    const [a,b]=glides[phone].map(p=>vowels[p]),t=clamp((progress-.18)/.82,0,1);
    values=a.map((x,i)=>mix(x,b[i],t));
  }else if(own(vowels,phone))values=vowels[phone];
  else if(own(consonants,phone)){
    values=[...consonants[phone]];
    if(stops.has(phone)){
      const boundary=phone==='CH'||phone==='JH'?.45:.64;
      const opening=clamp((progress-boundary)*6,0,1);
      values[4]=mix(values[4],phone==='CH'||phone==='JH'?.21:1.1,opening);
      if(phone==='P'||phone==='B')values[1]=mix(values[1],.45,opening);
    }
  }else throw new Error('Unknown articulation phone: '+phone);
  const [jaw,lips,rounding,tongue,constriction,velum]=values;
  return {jaw,lips,rounding,tongue,constriction,velum};
}
export function blendArticulators(a,b,t){
  if(!Number.isFinite(t)||t<0||t>1)throw new Error('Invalid articulation blend.');
  return Object.fromEntries(Object.keys(a).map(k=>[k,mix(a[k],b[k],t)]));
}
export const anatomyRevision=2;
export const anatomyRate=48000;
export function tractSectionCount(resonance){
  if(!Number.isFinite(resonance)||resonance<.75||resonance>1.3)throw new Error('Invalid tract resonance.');
  return Math.round(24/resonance);
}
export function tractAreas(shape,sections){
  if(!Number.isInteger(sections)||sections<12||sections>40||!shape||
    !['jaw','lips','rounding','tongue','velum'].every(k=>Number.isFinite(shape[k])&&shape[k]>=0&&shape[k]<=1)||
    !Number.isFinite(shape.constriction)||shape.constriction<.04||shape.constriction>8)throw new Error('Invalid tract geometry.');
  const areas=new Float64Array(sections);
  for(let i=0;i<sections;i++){
    const x=i/(sections-1),base=1.3+shape.jaw*3.1*Math.sin(Math.PI*x/2);
    const contact=Math.exp(-.5*((x-shape.tongue)/.095)**2);
    const oral=mix(base,shape.constriction,contact);
    const lipArea=.045+shape.lips*3.8*(1-.65*shape.rounding);
    areas[i]=clamp(mix(oral,lipArea,Math.pow(x,11)),.045,8);
  }
  // Put a closure at the nearest section rather than missing it between samples.
  const index=Math.round(shape.tongue*(sections-1));
  areas[index]=clamp(Math.min(areas[index],shape.constriction),.045,8);
  return areas;
}
// Power-normalized pressure waves: each junction is a two-port orthogonal
// scattering transform. Boundary reflection and per-step loss keep it passive.
// One round trip traverses twice the section count at the internal sample rate.
export function createTractGuide(sections){
  if(!Number.isInteger(sections)||sections<12||sections>40)throw new Error('Invalid tract section count.');
  let right=new Float64Array(sections),left=new Float64Array(sections),nextRight=new Float64Array(sections),nextLeft=new Float64Array(sections);
  const r=new Float64Array(sections-1),t=new Float64Array(sections-1),targetR=new Float64Array(sections-1);
  t.fill(1);let rad=.2,radTarget=.2,priorLip=0;
  const loss=.997;
  return {
    setAreas(areas){
      if(areas.length!==sections||!areas.every(a=>Number.isFinite(a)&&a>=.045&&a<=8))throw new Error('Invalid tract section areas.');
      for(let i=0;i<r.length;i++)targetR[i]=(areas[i]-areas[i+1])/(areas[i]+areas[i+1]);
      radTarget=clamp(.65*areas.at(-1)/3,.025,.72);
    },
    reset(){right.fill(0);left.fill(0);nextRight.fill(0);nextLeft.fill(0);priorLip=0;},
    step(input){
      // Smooth geometry transitions independently of the phoneme clock.
      for(let i=0;i<r.length;i++){
        r[i]+=(targetR[i]-r[i])*.025;t[i]=Math.sqrt(Math.max(0,1-r[i]*r[i]));
        nextLeft[i]=loss*(r[i]*right[i]+t[i]*left[i+1]);
        nextRight[i+1]=loss*(t[i]*right[i]-r[i]*left[i+1]);
      }
      rad+=(radTarget-rad)*.025;
      nextRight[0]=loss*(input+.78*left[0]);
      nextLeft[sections-1]=loss*(-.88*right[sections-1]);
      const lip=right[sections-1]*rad;
      const output=lip-.82*priorLip;priorLip=lip;
      [right,nextRight]=[nextRight,right];[left,nextLeft]=[nextLeft,left];
      return output;
    }
  };
}
// Dimensionless pressure envelope; closure stores pressure, reopening releases
// it. Bounded state deliberately avoids modelling real pulmonary pressures.
export function advanceAirPressure(previous,opening,drive){
  if(![previous,opening,drive].every(Number.isFinite))throw new Error('Invalid airflow state.');
  const flow=clamp(opening,0,1),effort=clamp(drive,0,1);
  const target=effort*(1-.65*flow);
  const pressure=clamp(previous+(target-previous)*(flow>.15?.012:.003),0,1);
  return {pressure,flow:pressure*flow};
}
