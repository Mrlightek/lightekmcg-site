import {traceSurfaceDefaults} from './mesh-trace-surface.mjs';
import {constructionDefaults,constructionFields} from './mesh-trace-construction.mjs';
import {automationMarkup,mountTraceAutomation} from './mesh-trace-automation-editor.mjs';
import {planePoint} from './mesh-workplanes.mjs';
import {sampleContour,smoothContour} from './mesh-contours.mjs';
import {tracingLayers,newTracingSheet,changeTracingLayer,addTracingDot,addTracingKnot,editTracingKnot} from './mesh-tracing.mjs';

const constructionMarkup=`
  <details class="mesh-tool-group" data-trace-construction>
    <summary>Construct a mesh from this trace</summary>
    <div class="mesh-head-grid">${constructionFields.map(([key,label,min,max,step])=>`
      <div class="mesh-head-field">
        <label>${label}<input type="range" min="${min}" max="${max}" step="${step}" data-construction-range="${key}"></label>
        <input aria-label="${label} value" type="number" min="${min}" max="${max}" step="${step}" data-construction-number="${key}">
      </div>`).join('')}
    </div>
    <div class="mesh-auto-actions">
      <button type="button" data-build-trace="trace">Trace &amp; build</button>
      <button type="button" data-build-trace="profiles">Construction contours</button>
      <button type="button" data-build-trace="loft">Loft contours</button>
      <button type="button" data-build-trace="finish">Subdivide &amp; smooth</button>
      <button type="button" data-build-trace="detach">Detach construction</button>
    </div>
    <label><input type="checkbox" data-construction-guides checked> Show construction planes</label>
    <output data-construction-status role="status"></output>
    <fieldset data-construction-surface hidden>
      <legend>Trace surface</legend>
      <label>Appearance <select data-surface-field="appearance">
        <option value="clay">Uncolored mesh</option>
        <option value="smooth">Interpolated pigment</option>
        <option value="points">Pointillist pigment</option>
        <option value="values">Stipple values</option>
      </select></label>
      <label>Lighting <select data-surface-field="light">
        <option value="studio">Lit material</option>
        <option value="reference">Unlit reference color</option>
      </select></label>
      <label>Internal tracing paths <select data-surface-field="detailPaths">
        <option value="off">Hide on surface</option>
        <option value="all">All open paths</option>
        <option value="drawn">Hand-drawn open paths</option>
      </select></label>
      <label>Trace line thickness <input type="range" min=".4" max="3" step=".05" data-surface-field="detailWidth"></label>
      <label>Trace line color <input type="color" data-surface-field="detailColor"></label>
      <label>Trace relief <input type="range" min="0" max="1" step=".01" data-surface-field="detailRelief"></label>
      <label>Pigment interpolation strength <input type="range" min=".25" max="2" step=".05" data-surface-field="interpolation"></label>
      <label>Surface value strength <input type="range" min="0" max="1" step=".01" data-surface-field="valueStrength"></label>
    </fieldset>
  </details>`;

function mountConstruction(panel,api,automation){
  const field=(type,key)=>panel.querySelector('[data-construction-'+type+'="'+key+'"]');
  const status=panel.querySelector('[data-construction-status]');
  const guides=panel.querySelector('[data-construction-guides]');
  const attached=()=>api.linked()&&api.key()===api.linked().plane+':'+api.linked().layer;
  let context,prior,busy=false;
  function write(p){
    for(const [key] of constructionFields)for(const type of ['range','number'])field(type,key).value=p[key];
  }
  const read=()=>Object.fromEntries(constructionFields.map(([key])=>[key,field('number',key).valueAsNumber]));
  function sync(){
    const recipe=api.linked(),linked=attached(),key=api.key();
    if(prior!==recipe||context!==key){
      write(linked?recipe.params:constructionDefaults);
      context=key;prior=recipe;
    }
    for(const element of panel.querySelectorAll('[data-build-trace], [data-construction-range], [data-construction-number]')){
      element.disabled=busy||api.parametric()||(element.dataset.buildTrace==='detach'?!linked:!!recipe&&!linked);
    }
    panel.querySelector('[data-build-trace="trace"]').disabled||=!api.sheet()?.layers.some(l=>l.kind==='reference'&&l.image);
    guides.disabled=!recipe;
    const surface=panel.querySelector('[data-construction-surface]');
    surface.hidden=!api.surfaceAvailable()||!!recipe&&!linked;
    const style={...traceSurfaceDefaults,...api.appearance()};
    const pigment=['smooth','points'].includes(style.appearance);
    for(const input of surface.querySelectorAll('[data-surface-field]')){
      const name=input.dataset.surfaceField;
      input.value=style[name];
      input.disabled=(name==='light'&&style.appearance==='clay')||(name==='interpolation'&&style.appearance!=='smooth')||
        (name==='valueStrength'&&(style.light==='reference'||!pigment))||
        (name.startsWith('detail')&&(!pigment||(name!=='detailPaths'&&style.detailPaths==='off')||
          (name==='detailRelief'&&style.light==='reference')));
    }
    status.textContent=linked?recipe.stage==='profiles'?'Four linked construction contours':recipe.stage==='loft'?
      'Closed native loft':'Closed native surface · Smoothing applied '+Math.round(api.appliedSmoothing()*1000)/10+'%'+
      (api.refinedFaces()?' · '+api.refinedFaces()+' faces refined locally':''):'';
  }
  function fail(error){
    write(attached()?api.linked().params:constructionDefaults);
    api.status(error.message);
    status.textContent=error.message;
  }
  panel.addEventListener('input',event=>{
    const key=event.target.dataset.constructionRange??event.target.dataset.constructionNumber;
    if(key)field(event.target.dataset.constructionRange?'number':'range',key).value=event.target.value;
  });
  panel.addEventListener('change',event=>{
    event.stopPropagation();
    if(event.target===guides){api.paint();return;}
    const field=event.target.dataset.surfaceField;
    if(field){
      try{
        api.surfaceAppearance({[field]:event.target.type==='range'?event.target.valueAsNumber:event.target.value});
        api.status('');
      }catch(error){fail(error);}
      return;
    }
    const key=event.target.dataset.constructionRange??event.target.dataset.constructionNumber;
    if(!key||!attached())return;
    try{api.construct(api.sheet(),read(),api.linked().stage);api.status('');}
    catch(error){fail(error);}
  });
  panel.addEventListener('click',async event=>{
    const action=event.target.closest('[data-build-trace]')?.dataset.buildTrace;
    if(!action||busy)return;
    event.stopPropagation();
    try{
      if(action==='detach')api.detach();
      else if(action==='trace'){
        const params=read();
        busy=true;sync();
        await automation.traceAndBuild(sheet=>api.construct(sheet,params,'finish'));
        busy=false;sync();
      }else api.construct(api.sheet(),read(),action);
      api.status('');
    }catch(error){busy=false;sync();fail(error);}
  });
  return {sync,showGuides:()=>guides.checked,reset(){context=undefined;prior=undefined;guides.checked=true;}};
}

export const tracingMarkup=`
  <fieldset data-tracing-panel hidden><legend>Backlit tracing paper</legend>
    <button type="button" data-trace-add>Add tracing sheet to layer</button>
    <div data-trace-controls hidden>
      <label><input type="checkbox" data-trace-backlight> Backlight</label>
      <label>Layer <select data-trace-layer></select></label>
      <label><input type="checkbox" data-trace-visible> Visible</label>
      <label><input type="checkbox" data-trace-lock> Locked</label>
      <label>Layer opacity <input type="range" min="0" max="1" step=".01" data-trace-opacity></label>
      <div class="mesh-bar">
        <button type="button" data-trace-up>Raise layer</button><button type="button" data-trace-down>Lower layer</button>
      </div>
      <div data-trace-edit>
        <label>Trace tool <select data-trace-tool>
          <option value="">Off</option><option value="select">Select marks</option><option value="dot">Point</option>
          <option data-outline-tool value="line">Line</option><option data-outline-tool value="bezier">Bézier curve</option>
        </select></label>
        <div class="mesh-parameters">
          <label>U <input type="number" step="any" data-trace-u value="0"></label>
          <label>V <input type="number" step="any" data-trace-v value="0"></label>
          <label>Pen size <input type="number" step="any" data-trace-size></label>
          <label data-trace-tone-row>Gray value <input type="range" min="0" max="255" step="1" value="58" data-trace-tone></label>
          <label data-trace-color-row>Ink color <input type="color" value="#33846b" data-trace-color></label>
          <label data-trace-handle-row>Control <select data-trace-handle>
            <option value="p">Knot</option><option value="in">In handle</option><option value="out">Out handle</option>
          </select></label>
        </div>
        <div class="mesh-bar">
          <button type="button" data-trace-place>Place at U,V</button>
          <button type="button" data-trace-apply>Apply to selected mark</button>
          <button type="button" data-trace-delete>Delete mark</button>
        </div>
        <div class="mesh-bar" data-trace-path-buttons>
          <button type="button" data-trace-end>End path</button><button type="button" data-trace-close>Close path</button>
        </div>
      </div>
      <label>Transfer <select data-trace-scope><option value="all">All outline marks</option><option value="closed">Closed paths only</option></select></label>
      <button type="button" data-trace-geometry>Use outline as geometry</button>
      ${automationMarkup}
      ${constructionMarkup}
    </div>
  </fieldset>`;

const pathInk='#192630';
const hex=n=>n.toString(16).padStart(2,'0');
const optionText=layer=>tracingLayers[layer.kind]+(layer.visible?'':' (hidden)')+(layer.locked?' (locked)':'');

export function mountTracing(panel,api){
  const get=key=>panel.querySelector('[data-trace-'+key+']');
  const automation=mountTraceAutomation(panel.querySelector('[data-trace-automation]'),api);
  const construction=mountConstruction(get('construction'),api,automation);
  let kind='outline',context=null,selection=null,continuing=-1;
  const layer=()=>api.sheet()?.layers.find(layer=>layer.kind===kind);
  function sync(){
    const key=api.key(),sheet=api.sheet();
    if(context!==key){context=key;selection=null;continuing=-1;get('tool').value='';}
    panel.hidden=key===null;
    get('add').hidden=!!sheet;
    get('controls').hidden=!sheet;
    automation.sync();construction.sync();
    if(!sheet)return;
    const layers=sheet.layers,current=layer(),i=layers.indexOf(current);
    get('backlight').checked=sheet.backlight;
    get('layer').replaceChildren(...[...layers].reverse().map(item=>new Option(optionText(item),item.kind)));
    get('layer').value=kind;
    get('visible').checked=current.visible;
    get('lock').checked=current.locked;
    get('opacity').value=current.opacity;
    get('up').disabled=i===layers.length-1;
    get('down').disabled=i===0;
    get('edit').hidden=kind==='reference';
    get('geometry').disabled=api.parametric();
    get('tone-row').hidden=kind!=='stipple';
    get('color-row').hidden=kind!=='pigment';
    get('handle-row').hidden=kind!=='outline';
    get('path-buttons').hidden=kind!=='outline';
    for(const option of get('tool').querySelectorAll('[data-outline-tool]'))option.disabled=kind!=='outline';
    if(kind!=='outline'&&['line','bezier'].includes(get('tool').value))get('tool').value='dot';
    if(get('size').value==='')get('size').value=api.convert(.009);
    for(const key of ['apply','delete'])get(key).disabled=!mark()||current.locked;
    get('close').disabled=current.locked||kind!=='outline'||(current.paths[pathIndex()]?.knots.length??0)<3;
  }
  function pathIndex(){return continuing>=0?continuing:selection?.path??-1;}
  function mark(){
    const l=layer();
    if(selection?.dot!==undefined)return l?.dots?.[selection.dot];
    if(selection?.path!==undefined)return l?.paths?.[selection.path]?.knots[selection.knot];
    return null;
  }
  const control=()=>get('handle').value;
  function loadMark(){
    const picked=mark();
    if(!picked)return;
    const p=selection.dot!==undefined?picked.p:picked[control()];
    get('u').value=api.convert(p[0]);get('v').value=api.convert(p[1]);
    if(selection.dot!==undefined){
      get('size').value=api.convert(2*picked.radius);
      if(kind==='stipple')get('tone').value=picked.ink;
      if(kind==='pigment')get('color').value=picked.ink;
    }else get('size').value=api.convert(layer().paths[selection.path].width);
  }
  function commit(update){
    api.save(changeTracingLayer(api.sheet(),kind,update));sync();api.paint();
  }
  function writable(){
    const l=layer();
    if(!l||l.kind==='reference')throw new Error('Select a drawing layer.');
    if(l.locked)throw new Error('Unlock this layer before editing its marks.');
    if(!l.visible)throw new Error('Show this layer before editing its marks.');
    return l;
  }
  const ink=()=>kind==='pigment'?get('color').value:kind==='stipple'?get('tone').valueAsNumber:pathInk;
  function nearest(p,threshold){
    const l=layer();
    let hit=null,distance=threshold;
    const test=(q,info)=>{
      const d=Math.hypot(p[0]-q[0],p[1]-q[1]);
      if(d<distance){distance=d;hit=info;}
    };
    l.dots?.forEach((dot,i)=>test(dot.p,{dot:i}));
    l.paths?.forEach((path,i)=>path.knots.forEach((knot,j)=>{
      test(knot.p,{path:i,knot:j,control:'p'});
      if(path.kind==='bezier'&&selection?.path===i&&selection.knot===j){
        test(knot.in,{path:i,knot:j,control:'in'});test(knot.out,{path:i,knot:j,control:'out'});
      }
    }));
    return hit;
  }
  function place(p,radius){
    const tool=get('tool').value;
    if(!tool)throw new Error('Choose a trace tool first.');
    if(tool==='select'){
      if(!layer()?.visible)throw new Error('Show this layer before selecting marks.');
      selection=nearest(p,radius);
      get('handle').value=selection?.control??'p';
      loadMark();sync();api.paint();return;
    }
    const l=writable();
    const size=api.metres(get('size').valueAsNumber);
    if(tool==='dot'){selection={dot:l.dots.length};commit(addTracingDot(l,p,size/2,ink()));}
    else{
      const result=addTracingKnot(l,tool,p,continuing,size,1);
      continuing=result.index;selection={path:result.index,knot:result.knot};
      get('handle').value='p';commit(result.layer);
    }
    loadMark();
  }
  function coords(){return [api.metres(get('u').valueAsNumber),api.metres(get('v').valueAsNumber),0];}
  function run(callback){
    api.status('');
    try{callback();}catch(error){api.status(error.message);sync();}
  }

  panel.addEventListener('change',event=>{event.stopPropagation();run(()=>{
    const input=event.target;
    if(input===get('backlight'))api.save({...api.sheet(),backlight:input.checked});
    else if(input===get('layer')){kind=input.value;selection=null;continuing=-1;get('tool').value='';}
    else if(input===get('visible'))commit({visible:input.checked});
    else if(input===get('lock'))commit({locked:input.checked});
    else if(input===get('opacity'))commit({opacity:input.valueAsNumber});
    else if(input===get('tool')){continuing=-1;if(input.value)api.start();}
    else if(input===get('handle'))loadMark();
    sync();api.paint();
  });});
  panel.addEventListener('click',event=>{
    event.stopPropagation();
    const button=event.target.closest('button');
    if(!button)return;
    run(()=>{
      const sheet=api.sheet();
      if(button===get('add')){api.save(newTracingSheet(api.seed()));return;}
      if(button===get('up')||button===get('down')){
        const layers=[...sheet.layers],i=layers.indexOf(layer()),j=i+(button===get('up')?1:-1);
        [layers[i],layers[j]]=[layers[j],layers[i]];api.save({...sheet,layers});return;
      }
      if(button===get('geometry')){api.geometry(sheet,get('scope').value);return;}
      if(button===get('place')){place(coords(),api.threshold());return;}
      if(button===get('end')){continuing=-1;return;}
      const l=writable();
      if(button===get('close')){
        const i=pathIndex(),path=l.paths[i];
        if(!path||path.knots.length<3)throw new Error('A closed path needs at least three knots.');
        let closed={...path,generated:false,closed:true};
        if(path.kind==='bezier')closed=smoothContour(closed);
        continuing=-1;commit({paths:l.paths.map((p,j)=>i===j?closed:p)});return;
      }
      if(!mark())throw new Error('Select a mark on the active layer.');
      if(button===get('apply')){
        if(selection.dot!==undefined){
          commit({dots:l.dots.map((dot,i)=>i===selection.dot?{p:coords(),radius:api.metres(get('size').valueAsNumber)/2,ink:ink(),generated:false}:dot)});
        }else{
          const next=editTracingKnot(l,selection.path,selection.knot,control(),coords());
          commit({paths:next.paths.map((p,i)=>i===selection.path?{...p,width:api.metres(get('size').valueAsNumber)}:p)});
        }
      }else if(button===get('delete')){
        const selected=selection;selection=null;continuing=-1;
        if(selected.dot!==undefined)commit({dots:l.dots.filter((_,i)=>i!==selected.dot)});
        else commit({paths:l.paths.map((path,i)=>{
          if(i!==selected.path)return path;
          const knots=path.knots.filter((_,j)=>j!==selected.knot);
          return {...path,generated:false,knots,closed:path.closed&&knots.length>=3};
        }).filter(path=>path.knots.length)});
      }
    });
  });
  return {sync,showGuides:construction.showGuides,
    reset(){automation.reset();construction.reset();context=null;selection=null;continuing=-1;kind='outline';get('size').value='';get('tool').value='';},
    stop(){get('tool').value='';continuing=-1;},
    active:()=>api.sheet()&&kind!=='reference'&&!!get('tool').value,
    click(p,radius){run(()=>place(p,radius));},
    selected:(item,live)=>live&&kind===item.kind?selection:null
  };
}

export function drawTracing(ctx,sheet,frame,screen,{zoom,reference,selected,clipped,drawReference,active,registered=false,outlinesOnly=false}){
  const map=p=>screen(planePoint(frame,p[0],p[1]));
  const textInk=registered?'#ffd295':'#174c60';
  const stroke=(points,color,width,close=false,fill=false)=>{
    const projected=points.map(map);
    if(!projected.length||projected.some(clipped))return;
    ctx.beginPath();ctx.moveTo(projected[0][0],projected[0][1]);
    for(const [x,y] of projected.slice(1))ctx.lineTo(x,y);
    if(close)ctx.closePath();
    if(fill){ctx.fillStyle=color;ctx.fill();}
    else{ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke();}
  };
  if(sheet.backlight&&!outlinesOnly){
    const wide=reference?.width??1.6,tall=reference?wide/reference.aspect:1.3;
    const u=reference?.u??0,v=reference?.v??0;
    const bounds=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>[u+x*wide*.515,v+y*tall*.515]);
    stroke(bounds,'#edf3f0',1,true,true);
  }
  for(const layer of sheet.layers){
    if(!layer.visible||layer.opacity===0||registered&&layer.kind!==(outlinesOnly?'outline':'reference'))continue;
    ctx.save();ctx.globalAlpha=layer.opacity;
    if(layer.kind==='reference')drawReference(layer.image,layer.opacity);
    const picked=selected(layer);
    layer.paths?.forEach((path,i)=>{
      const count=Math.max(12,path.knots.length*12);
      const points=path.kind==='bezier'&&path.knots.length>1?
        Array.from({length:count+1},(_,j)=>sampleContour(path,j/count)):path.knots.map(k=>k.p);
      stroke(points,registered?textInk:pathInk,Math.max(registered?1.9:.7,path.width*zoom),path.closed);
      if(path.knots.length===1){
        const p=map(path.knots[0].p);
        ctx.fillStyle=pathInk;ctx.fillRect(p[0]-2,p[1]-2,4,4);
      }
      if(picked?.path===i){
        const knot=path.knots[picked.knot];
        if(knot){
          const controls=path.kind==='bezier'?['p','in','out']:['p'];
          if(controls.length>1)stroke([knot.in,knot.p,knot.out],textInk,1);
          ctx.fillStyle=textInk;
          controls.forEach(key=>{const p=map(knot[key]);ctx.fillRect(p[0]-3,p[1]-3,6,6);});
        }
      }
    });
    layer.dots?.forEach((dot,i)=>{
      const p=map(dot.p);
      if(clipped(p))return;
      const sides=Array.from({length:12},(_,j)=>[
        dot.p[0]+Math.cos(j*Math.PI/6)*dot.radius,dot.p[1]+Math.sin(j*Math.PI/6)*dot.radius
      ]);
      const mark=layer.kind==='stipple'?'#'+hex(dot.ink).repeat(3):dot.ink;
      stroke(sides,mark,1,true,true);
      if(picked?.dot===i)stroke(sides,'#148ba5',1.5,true);
    });
    ctx.restore();
  }
  const region=sheet.tracingSettings;
  if(active&&reference&&region?.focusSize>0&&sheet.layers.find(layer=>layer.kind==='reference').visible){
    const half=region.focusSize/200;
    const extents=(center)=>[Math.max(0,center/100-half),Math.min(1,center/100+half)];
    const [left,right]=extents(region.focusX??50),[top,bottom]=extents(region.focusY??50);
    const bounds=[[left,top],[right,top],[right,bottom],[left,bottom]].map(([x,y])=>[
      reference.u+(x-.5)*reference.width,reference.v+(.5-y)*reference.width/reference.aspect
    ]);
    ctx.save();ctx.setLineDash([5,4]);stroke(bounds,'#37b2c4',2,true);ctx.restore();
  }
}
