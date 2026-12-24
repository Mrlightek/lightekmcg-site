// Authored acoustic targets, not measured speaker data. Shared by the speech
// planner, articulator and renderer; extensions never replace old ARPABET phones.
const models={
  AOPEN:{f:[790,1430,2550],a:[.84,.80,.03,.51,1.25,0]},
  EMID:{f:[390,2040,2650],a:[.40,.52,.04,.72,.57,0]},
  OMID:{f:[420,850,2480],a:[.42,.32,.82,.33,.70,0]},
  IBASE:{f:[270,2290,3010],a:[.25,.43,.04,.77,.34,0]},
  UBASE:{f:[300,870,2240],a:[.24,.23,.89,.30,.37,0]},
  EOPEN:{f:[530,1840,2480],a:[.52,.60,.06,.65,.84,0]},
  OOPEN:{f:[570,840,2410],a:[.60,.46,.68,.34,1.2,0]},
  ISHORT:{f:[390,1990,2550],a:[.37,.48,.06,.69,.57,0]},
  USHORT:{f:[440,1020,2240],a:[.36,.35,.57,.36,.65,0]}
};
const variants={
  ANAS:['AOPEN',.76,1],ENAS:['EOPEN',.76,1],ONAS:['OMID',.76,1],ECLNAS:['EMID',.76,1],ONOPEN:['OOPEN',.76,1],
  INAS:['IBASE',.76,1],UNAS:['UBASE',.76,1],
  ALONG:['AOPEN',0,1.6],ILONG:['IBASE',0,1.6],ULONG:['UBASE',0,1.6],
  ANLONG:['AOPEN',.76,1.6],INLONG:['IBASE',.76,1.6],UNLONG:['UBASE',.76,1.6],
  ELONG:['EMID',0,1.35],OLONG:['OMID',0,1.35]
};
const glides={JIE:['ISHORT','EOPEN'],JUO:['USHORT','OMID'],JOU:['OMID','USHORT']};
export const extendedVowels=Object.freeze([...Object.keys(models),...Object.keys(variants),...Object.keys(glides)]);
export const extendedConsonants=Object.freeze(['UVR']);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
export function extendedVowel(phone,progress=0){
  if(own(glides,phone)){
    const [a,b]=glides[phone].map(p=>models[p]),t=Math.min(1,Math.max(0,(progress-.12)/.88));
    return {formants:a.f.map((v,i)=>v+(b.f[i]-v)*t),articulation:a.a.map((v,i)=>v+(b.a[i]-v)*t),nasal:0,length:1.35};
  }
  const v=own(variants,phone)?variants[phone]:[phone,0,1];
  if(!own(models,v[0]))return null;
  const m=models[v[0]],shape=[...m.a];shape[5]=v[1];
  return {formants:[...m.f],articulation:shape,nasal:v[1],length:v[2]};
}
