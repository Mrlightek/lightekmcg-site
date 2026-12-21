import {automationDefaults,automationFields,validateAutomationSettings,traceSignature,traceRaster,traceBoundaries,buildTraceCurves,foregroundPixels,stippleTrace,pigmentTrace,
  referenceSignature,stippleSignature} from './mesh-trace-automation.mjs';
import {changeTracingLayer} from './mesh-tracing.mjs';

export const automationMarkup=`
  <details class="mesh-tool-group" data-trace-automation>
    <summary>Automate tracing</summary>
    <div class="mesh-parameters">
      ${automationFields.map(([key,label,min,max,step,value])=>
        `<label>${label}<input type="number" min="${min}" max="${max}" step="${step}" value="${value}" data-auto-setting="${key}"></label>`).join('')}
    </div>
    <small>A region width of 0 disables local refinement. X and Y are measured from the top left of the reference.</small>
    <div class="mesh-auto-actions">
      <button type="button" data-auto-trace="settings">Apply tracing settings</button>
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
export async function decodeTraceRaster(src,resolution){
  const image=new Image();
  await new Promise((resolve,reject)=>{
    image.onload=resolve;
    image.onerror=()=>reject(new Error('The reference image could not be decoded.'));
    image.src=src;
  });
  const ratio=Math.min(1,resolution/Math.max(image.width,image.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(3,Math.round(image.width*ratio));
  canvas.height=Math.max(3,Math.round(image.height*ratio));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  return traceRaster(pixels.width,pixels.height,pixels.data);
}

function signatures(source,options,dots){
  const region=['focusSize','focusX','focusY'];
  const suffix=keys=>{
    const changed=keys.filter(key=>options[key]!==automationDefaults[key]);
    return changed.length?'/'+traceSignature(changed.map(key=>[key,options[key]])):'';
  };
  return {
    outline:source+'/'+options.boundary+'/'+options.detail+suffix(['resolution','precision','simplify','connect',...region]),
    stipple:source+'/'+options.boundary+'/'+options.density+suffix(['resolution','dotSize',...region]),
    pigment:dots?source+'/'+registration(dots)+suffix(['resolution','pointDensity',...(options.pointDensity>1?['boundary','density','dotSize']:[]),...region]):''
  };
}
function replaceGenerated(sheet,kind,property,items,source){
  const existing=sheet.layers.find(layer=>layer.kind===kind);
  if(existing.locked)throw new Error('Unlock the '+kind+' layer before generating marks.');
  const manual=existing[property].filter(mark=>!mark.generated);
  const capacity=(property==='paths'?128:4000)-manual.length;
  return changeTracingLayer(sheet,kind,{[property]:[...manual,...items.slice(0,capacity)],
    automation:{source}});
}
export async function rebuildConfiguredTracing(sheet,options){
  validateAutomationSettings(options);
  const opts={...automationDefaults,...options},sourceImage=sheet.layers.find(l=>l.kind==='reference').image;
  let next={...sheet,tracingSettings:opts};
  const [outline,stipple,pigment]=['outline','stipple','pigment'].map(kind=>sheet.layers.find(l=>l.kind===kind));
  if(!sourceImage||![outline,stipple,pigment].some(layer=>layer.automation&&!layer.locked))return next;
  const source=referenceSignature(sourceImage),registered=signatures(source,opts,stipple.dots);
  const needsUpdate=(layer,key)=>layer.automation&&!layer.locked&&layer.automation.source!==registered[key];
  const newOutline=needsUpdate(outline,'outline'),newStipple=needsUpdate(stipple,'stipple');
  if(!newOutline&&!newStipple&&!needsUpdate(pigment,'pigment'))return next;
  const raster=await decodeTraceRaster(sourceImage.src,opts.resolution);
  let mask;
  if(newOutline){
    const traced=traceBoundaries(raster,opts);
    mask=traced.mask;
    let paths=buildTraceCurves(raster,sourceImage,traced,opts);
    if(outline.paths.some(path=>!path.generated&&path.closed&&!['hole','detail'].includes(path.feature)))
      paths=paths.filter(path=>path.feature!=='boundary');
    next=replaceGenerated(next,'outline','paths',paths,registered.outline);
  }
  if(newStipple){
    const dots=stippleTrace(raster,sourceImage,mask??foregroundPixels(raster,opts.boundary),opts.density,opts);
    next=replaceGenerated(next,'stipple','dots',dots,registered.stipple);
  }
  if(pigment.automation&&!pigment.locked){
    const input=next.layers.find(l=>l.kind==='stipple').dots;
    const key=signatures(source,opts,input).pigment;
    if(pigment.automation.source!==key)
      next=replaceGenerated(next,'pigment','dots',pigmentTrace(raster,sourceImage,input,opts),key);
  }
  return next;
}

export function mountTraceAutomation(panel,api){
  const get=name=>panel.querySelector('[data-auto-'+name+']');
  const field=key=>panel.querySelector('[data-auto-setting="'+key+'"]');
  let cached,context=null,storedSettings,message='',busy=false,session=0;
  const readSettings=()=>Object.fromEntries(Object.keys(automationDefaults).map(key=>[key,field(key).valueAsNumber]));
  function settings(){
    const options=readSettings();
    validateAutomationSettings(options);
    return options;
  }
  function sync(){
    const sheet=api.sheet(),key=api.key();
    if(context!==key||storedSettings!==sheet?.tracingSettings){
      if(context!==key)message='';
      context=key;storedSettings=sheet?.tracingSettings;
      for(const [name,value] of Object.entries({...automationDefaults,...storedSettings}))field(name).value=value;
    }
    const byKind=kind=>sheet?.layers.find(layer=>layer.kind===kind),image=byKind('reference')?.image;
    const source=referenceSignature(image);
    const input=signatures(source,readSettings(),byKind('stipple')?.dots);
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
  async function execute(action,finish=null){
    if(busy)return;
    const original=api.sheet(),key=api.key(),serial=session;
    const image=original?.layers.find(item=>item.kind==='reference')?.image;
    if(!image)return;
    const source=referenceSignature(image);
    busy=true;sync();
    try{
      const opts=settings();
      if(action==='settings'){
        const next=api.configured()?await rebuildConfiguredTracing(original,opts):{...original,tracingSettings:opts};
        if(serial!==session||key!==api.key()||api.sheet()!==original||!api.visible())
          throw new Error('The working sheet changed. Choose the step again.');
        api.save(next);
        message='Tracing settings applied.';
        api.status('');
        return;
      }
      const inputSources=signatures(source,opts);
      let raster=cached?.src===image.src&&cached.resolution===opts.resolution?cached.raster:null;
      if(!raster&&action!=='transfer'){
        raster=await decodeTraceRaster(image.src,opts.resolution);
        cached={src:image.src,raster,resolution:opts.resolution};
      }
      if(serial!==session||key!==api.key()||api.sheet()!==original||!api.visible())throw new Error('The working sheet changed. Choose the step again.');
      let next=original,paths=null,found=null,dotCount=0,colorCount=0;
      if(action==='pixels'){message=raster.width+' × '+raster.height+' aligned pixels read.';}
      if(['find','outline','all','construct'].includes(action)){
        const key=inputSources.outline;
        if(cached.contourKey!==key){
          cached.contours=traceBoundaries(raster,opts);
          cached.contourKey=key;
        }
        found=cached.contours;
        const boundaries=found.paths.filter(p=>p.type==='boundary').length;
        message=boundaries+' exterior · '+(found.paths.length-boundaries)+' internal contours found.';
        if(action!=='find'){
          paths=buildTraceCurves(raster,image,found,opts);
          next=replaceGenerated(next,'outline','paths',paths,inputSources.outline);
          message=paths.length+' editable Bézier paths built.';
        }
      }
      if(['stipple','all','construct'].includes(action)){
        const dots=stippleTrace(raster,image,found?.mask??foregroundPixels(raster,opts.boundary),opts.density,opts);
        dotCount=dots.length;
        next=replaceGenerated(next,'stipple','dots',dots,inputSources.stipple);
        message=dotCount+' grayscale stipple dots generated.';
      }
      if(action==='pigment'||action==='all'){
        const input=next.layers.find(item=>item.kind==='stipple').dots;
        if(!input.length)throw new Error('Add or generate stipple dots before assigning colors.');
        const dots=pigmentTrace(raster,image,input,opts);
        colorCount=dots.length;
        next=replaceGenerated(next,'pigment','dots',dots,signatures(source,opts,input).pigment);
        message=colorCount+' reference RGB values assigned at the stipple coordinates.';
      }
      if(next!==original)next={...next,tracingSettings:opts};
      if(action==='construct'){
        finish(next);
        message=paths.length+' Bézier paths and '+dotCount+' grayscale stipple dots generated.';
      }else if(action==='transfer'||action==='all'){
        const outline=next.layers.find(item=>item.kind==='outline');
        if(outline.automation?.source!==inputSources.outline){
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
