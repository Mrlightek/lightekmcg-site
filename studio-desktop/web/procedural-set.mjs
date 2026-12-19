import {blankSet,placeProp,propPresets,validateSet} from './measured-set.mjs';

export const setRecipes={
  interior:'Furnished interior',
  street:'Open road',
  park:'Open park',
  quay:'Night ferry quay',
  coast:'Windward coast',
  castara:'Castara village verandah · dusk'
};

const fixed=value=>Math.round(value*100)/100;
function randomFor(seed) {
  let state=seed>>>0;
  return ()=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return state/4294967296;
  };
}

export function generateSet(recipe,seed) {
  if(recipe==='castara')return {showChair:false,weather:{kind:'clear',intensity:0,wind:0}};
  if(recipe==='coast')return {showChair:false,weather:{kind:'clear',intensity:0,wind:20}};
  if(recipe==='quay')return {showChair:false,weather:{kind:'rain',intensity:18,wind:12}};
  const random=randomFor(seed);
  if(recipe==='street'){
    return {ground:{surface:'road',roadWidth:Math.round(45+random()*45),
      color:random()<.5?'#55545b':'#4b5359',seed}};
  }
  if(recipe==='park'){
    return {ground:{surface:'grass',color:random()<.5?'#687d49':'#546f47',seed}};
  }
  if(recipe!=='interior')throw new Error('Choose a procedural set recipe.');
  const level=blankSet();
  level.name='Generated interior';
  level.width=fixed(5+random()*3);
  level.depth=fixed(4+random()*2);
  level.height=fixed(2.7+random()*.6);
  level.doorway.x=fixed((random()<.5?-1:1)*(.95+random()*.78));
  const colors=[['#927867','#55463d'],['#a99783','#65534a'],['#8b9385','#4d4c44']];
  [level.wallColor,level.floorColor]=colors[Math.floor(random()*colors.length)];
  const layout=random()<.5?['desk','chair','bench']:['bench','chair','desk'];
  for(const [index,kind] of layout.entries()){
    level.props.push(placeProp(level,{...propPresets[kind],kind,id:'generated-'+index}));
  }
  return {measuredSet:validateSet(level)};
}
