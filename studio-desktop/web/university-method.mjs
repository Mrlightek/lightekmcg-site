// These controls author ordinary VM instructions. The University service grades the recipe.
export const tools={
  graphics:[['matte','Blend both samples'],['rgba','Count the alpha channel']],
  cad:[['offset','Apply the prop offset'],['margin','Reserve both margins']],
  motion:[['hold','Clamp the playhead'],['round','Round to nearest beat']],
  pipeline:[['partial','Include the final partial chunk'],['limit','Clamp the verified prefix']],
  production:[['clamp','Clamp handles at source edges']]
};

export function studioRecipe(course, outputs, flags={}) {
  const steps=[], result={};
  const enabled=key=>flags[key]!==false;
  const step=(op,a,b)=>{
    const ref={ref:5+steps.length};
    steps.push({op,a,b});
    return ref;
  };
  const [a,b,c,d,e]=Array.from({length:5},(_,ref)=>({ref}));
  const has=key=>outputs.includes(key);
  if(course==='graphics'){
    result.pixel=enabled('matte')?step('div',step('add',step('mul',a,c),step('mul',b,step('sub',255,c))),255):a;
    if(has('bytes'))result.bytes=step('mul',step('mul',d,e),enabled('rgba')?4:3);
    if(has('proxy_bytes'))result.proxy_bytes=step('mul',step('mul',step('div',d,2),step('div',e,2)),enabled('rgba')?4:3);
  }else if(course==='cad'){
    result.world=enabled('offset')?step('add',a,b):a;
    if(has('spare')||has('widen')){
      const width=step('sub',c,d);
      result.spare=enabled('margin')?step('sub',width,step('mul',2,e)):width;
      if(has('widen'))result.widen=step('max',0,step('sub',0,result.spare));
    }
  }else if(course==='motion'){
    result.held=enabled('hold')?step('max',a,step('min',b,c)):c;
    if(has('snap')){
      const value=result.held;
      const tick=enabled('round')?step('div',step('add',value,step('div',d,2)),d):step('div',value,d);
      result.snap=step('mul',tick,d);
    }
    if(has('cut'))result.cut=step('max',a,step('sub',b,e));
  }else if(course==='pipeline'){
    result.count=step(enabled('partial')?'ceil_div':'div',b,c);
    if(has('space'))result.space=step('mul',b,d);
    if(has('resume')){
      const prefix=step('mul',c,e);
      result.resume=step('add',a,enabled('limit')?step('min',b,prefix):prefix);
    }
  }else if(course==='production'){
    result.length=step('sub',b,a);
    if(has('left')||has('right')){
      const left=step('sub',a,c),right=step('add',b,c);
      result.left=enabled('clamp')?step('max',0,left):left;
      result.right=enabled('clamp')?step('min',d,right):right;
    }
    if(has('milliseconds'))result.milliseconds=step('div',step('mul',1000,result.length),e);
  }
  return {steps,outputs:outputs.map(name=>result[name])};
}

export const operandText=value=>typeof value==='number'?String(value):value?'r'+value.ref:'';
export const editableRecipe=({steps,outputs})=>({
  steps:steps.map(({op,a,b})=>({op,a:operandText(a),b:operandText(b)})),
  outputs:outputs.map(operandText)
});
