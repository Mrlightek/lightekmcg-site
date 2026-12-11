import {automationDefaults,traceRaster,traceBoundaries,buildTraceCurves,foregroundPixels,stippleTrace,colorTrace,
  referenceSignature,stippleSignature} from './mesh-trace-automation.mjs';
import {changeTracingLayer} from './mesh-tracing.mjs';

export const automationMarkup=`
  <details class="mesh-tool-group" data-trace-automation>
    <summary>Automate tracing</summary>
    <div class="mesh-parameters">
      <label>Background tolerance<input type="number" min="1" max="255" value="30" data-auto-setting="boundary"></label>
      <label>Feature threshold<input type="number" min="1" max="255" value="17" data-auto-setting="detail"></label>
      <label>Stipple density<input type="number" min=".25" max="2" step=".05" value="1" data-auto-setting="density"></label>
    </div>
    <div class="mesh-auto-actions">
      <button type="button" data-auto-trace="pixels">Read pixels</button>
      <button type="button" data-auto-trace="find">Find contours</button>
      <button type="button" data-auto-trace="outline">Build Bézier paths</button>
      <button type="button" data-auto-trace="stipple">Generate stipple</button>
      <button type="button" data-auto-trace="pigment">Color stipple</button>
      <button type="button" data-auto-trace="transfer">Transfer contours</button>
      <button type="button" data-auto-trace="all">Run all</button>
    </div>
    <output data-auto-result role="status"></output>
    <output data-auto-validity></output>
  </details>`;

const signatureCache=new WeakMap();
function registration(dots){
  if(!signatureCache.has(dots))signatureCache.set(dots,stippleSignature(dots));
  return signatureCache.get(dots);
}
async function decodeTraceRaster(src){
  const image=new Image();
  await new Promise((resolve,reject)=>{
    image.onload=resolve;
    image.onerror=()=>reject(new Error('The reference image could not be decoded.'));
    image.src=src;
  });
  const ratio=Math.min(1,256/Math.max(image.width,image.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(3,Math.round(image.width*ratio));
  canvas.height=Math.max(3,Math.round(image.height*ratio));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  return traceRaster(pixels.width,pixels.height,pixels.data);
}

export function mountTraceAutomation(panel,api){
  const get=name=>panel.querySelector('[data-auto-'+name+']');
  const field=key=>panel.querySelector('[data-auto-setting="'+key+'"]');
  let cached,context=null,storedSettings,message='',busy=false,session=0;
  function settings(){
    const options=Object.fromEntries(Object.keys(automationDefaults).map(key=>[key,field(key).valueAsNumber]));
    for(const [key,min,max] of [['boundary',1,255],['detail',1,255],['density',.25,2]]){
      if(!Number.isFinite(options[key])||options[key]<min||options[key]>max)throw new Error('Tracing settings are outside their displayed limits.');
    }
    return options;
  }
  function sync(){
    const sheet=api.sheet(),key=api.key();
    if(context!==key||storedSettings!==sheet?.tracingSettings){
      if(context!==key)message='';
      context=key;storedSettings=sheet?.tracingSettings;
      for(const [name,value] of Object.entries(storedSettings??automationDefaults))field(name).value=value;
    }
    const byKind=kind=>sheet?.layers.find(layer=>layer.kind===kind),image=byKind('reference')?.image;
    const source=referenceSignature(image);
    const cfg=Object.fromEntries(Object.keys(automationDefaults).map(key=>[key,field(key).valueAsNumber]));
    const input={outline:source+'/'+cfg.boundary+'/'+cfg.detail,
      stipple:source+'/'+cfg.boundary+'/'+cfg.density,
      pigment:sheet?source+'/'+registration(byKind('stipple').dots):''};
    get('validity').textContent=sheet?['outline','stipple','pigment'].map(kind=>{
      const output=byKind(kind).automation;
      const label={outline:'Outline',stipple:'Stipple',pigment:'Color'}[kind];
      const current=output?.source===input[kind];
      const dependency=kind==='pigment'&&byKind('stipple').automation&&byKind('stipple').automation.source!==input.stipple;
      return label+': '+(!output?'manual / empty':current&&!dependency?'source current':'regenerate');
    }).join(' · '):'';
    get('result').textContent=busy?'Working…':message;
    for(const button of panel.querySelectorAll('[data-auto-trace]')){
      const key=button.dataset.autoTrace;
      button.disabled=busy||!image||((key==='transfer'||key==='all')&&api.parametric());
    }
  }
  function replaceGenerated(sheet,kind,property,items,source){
    const existing=sheet.layers.find(layer=>layer.kind===kind);
    if(existing.locked)throw new Error('Unlock the '+kind+' layer before generating marks.');
    return changeTracingLayer(sheet,kind,{[property]:[...existing[property].filter(mark=>!mark.generated),...items],
      automation:{source}});
  }
  async function execute(action,finish=null){
    if(busy)return;
    const original=api.sheet(),key=api.key(),serial=session;
    const image=original?.layers.find(item=>item.kind==='reference')?.image;
    if(!image)return;
    const source=referenceSignature(image);
    busy=true;sync();
    try{
      const opts=settings();
      let raster=cached?.src===image.src?cached.raster:null;
      if(!raster&&action!=='transfer'){
        raster=await decodeTraceRaster(image.src);
        cached={src:image.src,raster};
      }
      if(serial!==session||key!==api.key()||api.sheet()!==original||!api.visible())throw new Error('The working sheet changed. Choose the step again.');
      let next=original,paths=null,found=null,dotCount=0,colorCount=0;
      if(action==='pixels'){message=raster.width+' × '+raster.height+' aligned pixels read.';}
      if(['find','outline','all','construct'].includes(action)){
        const key=opts.boundary+'/'+opts.detail;
        if(cached.contourKey!==key){
          cached.contours=traceBoundaries(raster,opts);
          cached.contourKey=key;
        }
        found=cached.contours;
        const boundaries=found.paths.filter(p=>p.type==='boundary').length;
        message=boundaries+' exterior · '+(found.paths.length-boundaries)+' internal contours found.';
        if(action!=='find'){
          paths=buildTraceCurves(raster,image,found);
          next=replaceGenerated(next,'outline','paths',paths,source+'/'+opts.boundary+'/'+opts.detail);
          message=paths.length+' editable Bézier paths built.';
        }
      }
      if(['stipple','all','construct'].includes(action)){
        const dots=stippleTrace(raster,image,found?.mask??foregroundPixels(raster,opts.boundary),opts.density);
        dotCount=dots.length;
        next=replaceGenerated(next,'stipple','dots',dots,source+'/'+opts.boundary+'/'+opts.density);
        message=dotCount+' grayscale stipple dots generated.';
      }
      if(action==='pigment'||action==='all'){
        const input=next.layers.find(item=>item.kind==='stipple').dots;
        if(!input.length)throw new Error('Add or generate stipple dots before assigning colors.');
        const dots=colorTrace(raster,image,input);
        colorCount=dots.length;
        next=replaceGenerated(next,'pigment','dots',dots,source+'/'+registration(input));
        message=colorCount+' reference RGB values assigned at the stipple coordinates.';
      }
      if(next!==original)next={...next,tracingSettings:opts};
      if(action==='construct'){
        finish(next);
        message=paths.length+' Bézier paths and '+dotCount+' grayscale stipple dots generated.';
      }else if(action==='transfer'||action==='all'){
        const outline=next.layers.find(item=>item.kind==='outline');
        if(outline.automation?.source!==source+'/'+opts.boundary+'/'+opts.detail){
          throw new Error('Regenerate the outline for this reference and settings before transferring.');
        }
        api.transfer(next);
        message=action==='all'?paths.length+' curves · '+dotCount+' stipple dots · '+colorCount+' colors. Curves transferred.':'Generated curves transferred to native geometry.';
      }else if(next!==original)api.save(next);
      api.status('');
    }catch(error){message=error.message;api.status(error.message);if(action==='construct')throw error;}
    finally{busy=false;sync();api.paint();}
  }
  panel.addEventListener('click',event=>{
    const button=event.target.closest('[data-auto-trace]');
    if(!button)return;
    event.stopPropagation();
    execute(button.dataset.autoTrace);
  });
  panel.addEventListener('input',event=>{
    if(event.target.matches('[data-auto-setting]'))sync();
  });
  panel.addEventListener('change',event=>event.stopPropagation());
  return {sync,traceAndBuild:finish=>execute('construct',finish),reset(){session++;context=null;storedSettings=undefined;cached=null;message='';}};
}
