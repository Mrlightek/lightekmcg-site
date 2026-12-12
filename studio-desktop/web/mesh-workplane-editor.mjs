import {constructionGuides,setTraceConstruction} from './mesh-trace-construction.mjs';
import {changeTracingLayer,useTracingOutline} from './mesh-tracing.mjs';
import {drawTracing,mountTracing,tracingMarkup} from './mesh-tracing-editor.mjs';
import {add,scale,sub} from './mesh-topology.mjs';
import {planeAxes,planeUnits,newWorkplanes,newWorkplane,validateWorkplanes,
  meshBoundsFrame,resolveWorkplane,planePoint,planeCoordinates,planeIntersection,snapPlaneCoordinates} from './mesh-workplanes.mjs';

export const workplaneMarkup=`
  <details class="mesh-tool-group" data-workplanes-panel>
    <summary>Graph paper</summary>
    <fieldset><legend>Construction planes</legend>
      <button type="button" data-wp-add>Add plane</button>
      <button type="button" data-wp-remove>Remove plane</button>
      <button type="button" data-wp-face>Face plane</button>
      <label>Plane <select data-wp-active></select></label>
      <label>Units <select data-wp-unit><option>m</option><option>cm</option><option>mm</option><option>in</option></select></label>
      <div data-wp-fields hidden>
        <div class="mesh-parameters">
          <label>Orientation <select data-wp="axes"><option>XY</option><option>XZ</option><option>YZ</option></select></label>
          <label>Grid spacing <input type="number" step="any" data-wp="spacing"></label>
          <label>Parallel planes <input type="number" min="1" max="8" step="1" data-wp="count"></label>
          <label>Plane interval <input type="number" step="any" data-wp="interval"></label>
          <label>Working layer <select data-wp-layer></select></label>
        </div>
        <label>Attach to <select data-wp="target"></select></label>
        <label>Normal anchor <select data-wp="anchor"><option value="-0.5">Minimum</option><option value="0">Center</option><option value="0.5">Maximum</option></select></label>
        <div class="mesh-parameters">
          ${['X','Y','Z'].map((axis,i)=>`<label>Offset ${axis}<input type="number" step="any" data-wp-origin="${i}"></label>`).join('')}
          ${['X','Y','Z'].map((axis,i)=>`<label>Rotate ${axis} (°)<input type="number" step="1" data-wp-rotation="${i}"></label>`).join('')}
        </div>
      </div>
    </fieldset>
    <fieldset data-wp-place-panel hidden><legend>Place on paper</legend>
      <label>Tool <select data-wp-tool><option value="">Select</option><option value="vertex">Vertex</option><option value="edge">Edge chain</option><option value="contour">Bézier knots</option></select></label>
      <label><input type="checkbox" data-wp-snap checked> Snap on plane</label>
      <label><input type="checkbox" data-wp-labels checked> Measurement labels</label>
      <div class="mesh-parameters">
        <label>U coordinate <input type="number" step="any" data-wp-u value="0"></label>
        <label>V coordinate <input type="number" step="any" data-wp-v value="0"></label>
      </div>
      <button type="button" data-wp-place>Place at U,V</button>
      <button type="button" data-wp-finish>End chain or contour</button>
      <output data-wp-coordinate></output>
    </fieldset>
    ${tracingMarkup}
    <fieldset data-wp-image-panel hidden><legend>Reference image</legend>
      <label>Image <input type="file" data-wp-file accept="image/png,image/jpeg,image/webp"></label>
      <button type="button" data-wp-clear-image>Remove image</button>
      <div class="mesh-parameters" data-wp-image-controls hidden>
        <label>Image width<input type="number" step="any" data-wp-image="width"></label>
        <label>Image U<input type="number" step="any" data-wp-image="u"></label>
        <label>Image V<input type="number" step="any" data-wp-image="v"></label>
        <label>Opacity<input type="range" min="0" max="1" step=".01" data-wp-image="opacity"></label>
      </div>
    </fieldset>
  </details>`;

const round=n=>Math.round(n*1e6)/1e6;
function readImage(source){
  return new Promise((resolve,reject)=>{
    const image=new Image();
    image.onload=()=>resolve(image);
    image.onerror=()=>reject(new Error('Studio could not read that reference image.'));
    image.src=source;
  });
}

async function localImage(file){
  if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>20e6)throw new Error('Choose a PNG, JPEG or WebP reference up to 20 MB.');
  const url=URL.createObjectURL(file);
  try{
    const image=await readImage(url),factor=Math.min(1,850/Math.max(image.width,image.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.width*factor));
    canvas.height=Math.max(1,Math.round(image.height*factor));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    let src=canvas.toDataURL('image/png');
    if(src.length>1400000)src=canvas.toDataURL('image/jpeg',.84);
    return {src,aspect:image.width/image.height};
  }finally{URL.revokeObjectURL(url);}
}

function affineTile(ctx,image,source,dest){
  const [a,b,c]=dest, [s,t,u]=source;
  const sx=t[0]-s[0], sy=t[1]-s[1], tx=u[0]-s[0], ty=u[1]-s[1], k=sx*ty-sy*tx;
  const dx=b[0]-a[0],dy=b[1]-a[1],ex=c[0]-a[0],ey=c[1]-a[1];
  const m=(dx*ty-ex*sy)/k,n=(dy*ty-ey*sy)/k,p=(ex*sx-dx*tx)/k,q=(ey*sx-dy*tx)/k;
  ctx.save();
  ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(c[0],c[1]);ctx.closePath();ctx.clip();
  ctx.transform(m,n,p,q,a[0]-m*s[0]-p*s[1],a[1]-n*s[0]-q*s[1]);
  ctx.drawImage(image,0,0);
  ctx.restore();
}

export function mountWorkplanes(panel,api){
  const get=selector=>panel.querySelector(selector);
  const unit=get('[data-wp-unit]'),activeMenu=get('[data-wp-active]'),layerMenu=get('[data-wp-layer]'),tool=get('[data-wp-tool]');
  const snapped=get('[data-wp-snap]'),labels=get('[data-wp-labels]'),cache=new Map();
  let active=-1,layer=0,context=0,hover=null,measured=null;
  const state=()=>api.mesh().workplanes??newWorkplanes();
  const activePlane=()=>state().planes[active];
  const convert=n=>round(n/planeUnits[state().units]);
  const targets=()=>({bounds:meshBoundsFrame(api.mesh()),...api.targets()});
  const sheet=()=>activePlane()?.sheets?.[layer];
  const referenceLayer=()=>sheet()?.layers.find(item=>item.kind==='reference');
  const referenceImage=()=>sheet()?referenceLayer()?.image:activePlane()?.image;
  const saveSheet=next=>update({sheets:{...activePlane().sheets,[layer]:next}});
  function changeImage(image){
    if(!sheet()){update({image});return;}
    if(referenceLayer()?.locked)throw new Error('Unlock the Original reference layer before changing its image.');
    saveSheet(changeTracingLayer(sheet(),'reference',{image}));
  }
  let drawingZoom=245;
  const tracing=mountTracing(get('[data-tracing-panel]'),{
    sheet,key:()=>activePlane()?activePlane().id+':'+layer:null,seed:()=>activePlane()?.image,
    convert,metres:n=>n*planeUnits[state().units],save:saveSheet,paint:api.paint,status:api.status,visible:api.visible,
    parametric:()=>!!(api.mesh().head||api.mesh().nose),
    linked:()=>api.mesh().construction,
    configured:()=>!!api.mesh().configurations?.active,
    appearance:()=>api.mesh().traceSurface,
    surfaceAvailable:()=>!!api.mesh().faces.length&&!!(api.mesh().construction||api.mesh().traceSurface?.anchor),
    surfaceAppearance(update){api.surfaceAppearance(update);sync();api.paint();},
    appliedSmoothing:()=>api.mesh().constructionSmoothing,
    refinedFaces:()=>api.mesh().constructionLocalFaces??0,
    construct(value,params,stage){
      const current=state(),plane=activePlane();
      if(!plane)throw new Error('Choose a tracing plane first.');
      const workplanes={...current,planes:current.planes.map(p=>p===plane?{...p,sheets:{...p.sheets,[layer]:value}}:p)};
      validateWorkplanes(workplanes);
      api.construction(setTraceConstruction({...api.mesh(),workplanes},plane.id,layer,params,stage),stage);
      tracing.stop();sync();api.paint();
    },
    detach(){api.detachConstruction();sync();api.paint();},
    start(){tool.value='';api.finish();},
    threshold:()=>Math.max(.003,16/drawingZoom),
    transfer(value){
      const frame=workingFrame(),current=state(),plane=activePlane();
      if(!frame||!plane)throw new Error('Select the construction plane before transferring contours.');
      const workplanes={...current,planes:current.planes.map(p=>p===plane?{...p,sheets:{...p.sheets,[layer]:value}}:p)};
      validateWorkplanes(workplanes);
      api.geometry(useTracingOutline({...api.mesh(),workplanes},value,p=>planePoint(frame,p[0],p[1]),'generated',plane.id+':'+layer));
      tracing.stop();sync();api.paint();
    },
    geometry(value,scope){
      const frame=workingFrame();
      if(!frame)throw new Error('Choose an available attachment for this plane.');
      api.geometry(useTracingOutline(api.mesh(),value,p=>planePoint(frame,p[0],p[1]),scope));
      tracing.stop();api.paint();
    }
  });
  function sync(){
    const current=state(), planes=current.planes;
    if(active>=planes.length||active<0)active=planes.length?0:-1;
    const plane=activePlane();
    unit.value=current.units;
    activeMenu.replaceChildren(...planes.map((p,i)=>new Option(p.axes+' plane '+p.id,i)));
    activeMenu.value=String(active);
    for(const key of ['fields','place-panel','image-panel'])get('[data-wp-'+key+']').hidden=!plane;
    get('[data-wp-remove]').disabled=!plane;
    get('[data-wp-face]').disabled=!plane;
    if(!plane){tracing.sync();return;}
    layer=Math.min(layer,plane.count-1);
    layerMenu.replaceChildren(...Array.from({length:plane.count},(_,i)=>new Option('Layer '+(i+1),i)));
    layerMenu.value=String(layer);
    const attachment=get('[data-wp="target"]');
    attachment.replaceChildren(new Option('Mesh origin','local'),new Option('Mesh bounds','bounds'),
      ...api.targetLabels().map(([key,label])=>new Option(label,key)));
    if(!Array.from(attachment.options).some(option=>option.value===plane.target)){
      attachment.add(new Option('Detached component',''+plane.target));
    }
    for(const key of ['axes','count','anchor','target'])get('[data-wp="'+key+'"]').value=String(plane[key]);
    for(const key of ['spacing','interval'])get('[data-wp="'+key+'"]').value=String(convert(plane[key]));
    for(let i=0;i<3;i++){
      get('[data-wp-origin="'+i+'"]').value=String(convert(plane.origin[i]));
      get('[data-wp-rotation="'+i+'"]').value=String(plane.rotation[i]);
    }
    const image=referenceImage(),locked=!!referenceLayer()?.locked;
    get('[data-wp-image-controls]').hidden=!image;
    if(image)for(const key of ['width','u','v','opacity']){
      const input=get('[data-wp-image="'+key+'"]');
      input.value=String(key==='opacity'?image[key]:convert(image[key]));
      input.disabled=locked;
    }
    get('[data-wp-file]').disabled=locked;
    get('[data-wp-clear-image]').disabled=!image||locked;
    tracing.sync();
    // Reference images are editor-only. Parametric meshes accept guides, not added vertices.
    get('[data-wp-place-panel]').hidden=!!(api.mesh().head||api.mesh().nose);
  }
  function save(next){
    validateWorkplanes(next);
    api.commit({...api.mesh(),workplanes:next});
    sync();api.paint();
  }
  function update(patch){
    save({...state(),planes:state().planes.map((p,i)=>i===active?{...p,...patch}:p)});
  }
  function run(handler){
    api.status('');
    try{handler();}catch(error){api.status(error.message);sync();}
  }
  function place(u,v){
    const plane=activePlane();
    if(!plane||!tool.value)throw new Error('Choose a graph-paper placement tool.');
    if(!Number.isFinite(u)||!Number.isFinite(v))throw new Error('Enter valid U and V coordinates.');
    const frame=resolveWorkplane(plane,targets(),layer);
    if(!frame)throw new Error('Choose an available attachment for this plane.');
    if(snapped.checked)[u,v]=snapPlaneCoordinates(u,v,plane.spacing);
    measured=api.place(tool.value,planePoint(frame,u,v),plane.id+':'+layer);
    api.status('');api.paint();
  }
  function workingFrame(){
    const plane=activePlane();
    return plane&&resolveWorkplane(plane,targets(),layer);
  }
  function hit(point){
    const plane=activePlane(),frame=workingFrame();
    if(!frame)return null;
    const {origin,direction}=api.ray(point);
    const world=planeIntersection(frame,origin,direction);
    if(!world)return null;
    let [u,v]=planeCoordinates(frame,world);
    if(snapped.checked)[u,v]=snapPlaneCoordinates(u,v,plane.spacing);
    return {uv:[u,v],world:planePoint(frame,u,v)};
  }
  function settings(input){
    const p=activePlane(),key=input.dataset.wp,factor=planeUnits[state().units];
    if(key){
      const value=key==='axes'||key==='target'?input.value:key==='spacing'||key==='interval'?input.valueAsNumber*factor:input.valueAsNumber;
      update({[key]:value});return;
    }
    for(const vector of ['origin','rotation']){
      if(input.dataset['wp'+(vector==='origin'?'Origin':'Rotation')]!==undefined){
        const k=Number(input.getAttribute('data-wp-'+vector));
        update({[vector]:p[vector].map((n,i)=>i===k?input.valueAsNumber*(vector==='origin'?factor:1):n)});return;
      }
    }
    const property=input.dataset.wpImage;
    const image=referenceImage();
    if(property&&image)changeImage({...image,[property]:input.valueAsNumber*(property==='opacity'?1:factor)});
  }
  panel.addEventListener('change',event=>run(()=>{
    const input=event.target;
    if(input===get('[data-wp-file]'))return;
    if(input===unit){
      const from=planeUnits[state().units],to=planeUnits[input.value];
      if(from!==to){
        for(const key of ['wp-u','wp-v','trace-u','trace-v','trace-size']){
          const field=get('[data-'+key+']');
          if(Number.isFinite(field.valueAsNumber))field.value=String(round(field.valueAsNumber*from/to));
        }
      }
      save({...state(),units:input.value});
    }else if(input===activeMenu){active=Number(input.value);layer=0;sync();api.paint();}
    else if(input===layerMenu){layer=Number(input.value);sync();api.paint();}
    else if(input===tool){if(tool.value)tracing.stop();measured=null;api.finish();api.paint();}
    else if(input===labels||input===snapped)api.paint();
    else settings(input);
  }));
  panel.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    run(()=>{
      const current=state();
      if(button.matches('[data-wp-add]')){
        if(current.planes.length>=8)throw new Error('Use up to eight construction plane sets per mesh.');
        const next=newWorkplane(current.nextId);
        const previous=active;active=current.planes.length;layer=0;
        try{save({...current,nextId:current.nextId+1,planes:[...current.planes,next]});}catch(error){active=previous;throw error;}
      }else if(button.matches('[data-wp-face]')){
        const frame=workingFrame();
        if(!frame)throw new Error('Choose an available attachment for this plane.');
        api.face(frame);
      }else if(button.matches('[data-wp-remove]')){
        save({...current,planes:current.planes.filter((_,i)=>i!==active)});
      }else if(button.matches('[data-wp-place]')){
        const factor=planeUnits[current.units];
        place(...['u','v'].map(k=>get('[data-wp-'+k+']').valueAsNumber*factor));
      }else if(button.matches('[data-wp-finish]')){measured=null;api.finish();api.paint();}
      else if(button.matches('[data-wp-clear-image]'))changeImage(undefined);
    });
  });
  get('[data-wp-file]').addEventListener('change',async event=>{
    const input=event.target,file=input.files[0],plane=activePlane(),version=context,imageLayer=layer;
    input.value='';
    if(!file||!plane)return;
    try{
      const result=await localImage(file);
      if(version!==context||plane.id!==activePlane()?.id||imageLayer!==layer||!api.visible())return;
      changeImage({...result,width:1,u:0,v:0,opacity:.45});
    }catch(error){api.status(error.message);}
  });

  function drawReference(ctx,frame,reference,screen,perspective,layerOpacity=1){
    if(!reference)return;
    if(!cache.has(reference.src)){
      if(cache.size>=8)cache.delete(cache.keys().next().value);
      cache.set(reference.src,null);
      readImage(reference.src).then(image=>{cache.set(reference.src,image);if(api.visible())api.paint();}).catch(()=>{});
    }
    const image=cache.get(reference.src);
    if(!image)return;
    const rows=perspective?5:1,wide=reference.width,tall=wide/reference.aspect;
    const point=(u,v)=>screen(planePoint(frame,reference.u+(u-.5)*wide,reference.v+(.5-v)*tall));
    ctx.save();ctx.globalAlpha=reference.opacity*layerOpacity;
    for(let i=0;i<rows;i++)for(let j=0;j<rows;j++){
      const x=i/rows,y=j/rows,x1=(i+1)/rows,y1=(j+1)/rows;
      const corners=[[x,y],[x1,y],[x1,y1],[x,y1]];
      const target=corners.map(([u,v])=>point(u,v));
      if(target.some(api.clipped))continue;
      const source=corners.map(([u,v])=>[u*image.width,v*image.height]);
      for(const triangle of [[0,1,2],[0,2,3]])affineTile(ctx,image,triangle.map(i=>source[i]),triangle.map(i=>target[i]));
    }
    ctx.restore();
  }
  function tracingView(axes){
    const plane=state().planes.find(p=>p.axes===axes&&p.sheets?.[0]);
    const frame=plane&&resolveWorkplane(plane,targets());
    if(!frame)return null;
    const image=plane.sheets[0].layers.find(layer=>layer.kind==='reference')?.image;
    return {plane,frame,image};
  }
  function draw(ctx,screen,view){
    drawingZoom=view.zoom;
    const current=state();
    if(!current.planes.length)return false;
    const reference=targets(),frameList=[];
    current.planes.forEach((plane,index)=>{
      for(let i=0;i<plane.count;i++){
        if(view.registered&&(plane.axes!==view.registered||i!==0||!plane.sheets?.[0]))continue;
        const frame=resolveWorkplane(plane,reference,i);
        if(frame)frameList.push({plane,index,layer:i,frame,live:index===active&&i===layer});
      }
    });
    if(!view.registered&&tracing.showGuides())for(const {plane,frame,label} of constructionGuides(api.mesh()))
      frameList.push({plane,frame,label});
    frameList.sort((a,b)=>screen(a.frame.origin)[2]-screen(b.frame.origin)[2]);
    for(const {plane,layer:i,frame,live,label} of frameList){
      const [u,v]=planeCoordinates(frame,view.center),size=Math.min(view.perspective?view.distance*.55:6,(label?220:520)/view.zoom);
      const nominal=plane.spacing,step=nominal*Math.max(1,Math.ceil((live?12:24)/(nominal*view.zoom)));
      const value=plane.sheets?.[i];
      if(value){
        const reference=value.layers.find(layer=>layer.kind==='reference')?.image;
        drawTracing(ctx,value,frame,screen,{zoom:view.zoom,reference,clipped:api.clipped,
          active:live&&!view.registered,registered:!!view.registered,outlinesOnly:view.outlinesOnly,
          selected:item=>view.registered?null:tracing.selected(item,live),
          drawReference:(image,opacity)=>drawReference(ctx,frame,image,screen,view.perspective,opacity)});
        if(view.outlinesOnly)continue;
      }else if(live)drawReference(ctx,frame,plane.image,screen,view.perspective);
      const line=(a,b)=>{
        const start=screen(a),end=screen(b);
        if(api.clipped(start)||api.clipped(end))return;
        ctx.moveTo(start[0],start[1]);ctx.lineTo(end[0],end[1]);
      };
      ctx.beginPath();ctx.lineWidth=1;
      ctx.strokeStyle=label?'#b1855950':live?'#5d829295':'#3c677a4d';
      for(let k=Math.ceil((u-size)/step);k<=Math.floor((u+size)/step);k++)
        line(planePoint(frame,k*step,v-size),planePoint(frame,k*step,v+size));
      for(let k=Math.ceil((v-size)/step);k<=Math.floor((v+size)/step);k++)
        line(planePoint(frame,u-size,k*step),planePoint(frame,u+size,k*step));
      ctx.stroke();
      ctx.lineWidth=live?2:1;ctx.beginPath();ctx.strokeStyle=label?'#bc936272':live?'#65cddd':'#55768e';
      line(planePoint(frame,-size,0),planePoint(frame,size,0));
      line(planePoint(frame,0,-size),planePoint(frame,0,size));ctx.stroke();
      if(labels.checked){
        const center=screen(frame.origin);
        ctx.font=(live?'600 13px':'12px')+' system-ui';ctx.fillStyle=label?'#e6bf92':live?'#a9e8ed':'#82a2b4';
        if(!api.clipped(center))ctx.fillText(label??(plane.axes+' '+plane.id+'.'+(i+1)+(live?' · U/V origin':'')),center[0]+6,center[1]-6);
        if(live){
          const major=step*Math.max(1,Math.ceil(58/(step*view.zoom)));
          for(let k=Math.ceil(-size/major);k<=Math.floor(size/major);k++)if(k){
            for(const [axis,u,v] of [['U',k*major,0],['V',0,k*major]]){
              const at=screen(planePoint(frame,u,v));
              if(!api.clipped(at))ctx.fillText(axis+' '+convert(k*major),at[0]+5,at[1]-4);
            }
          }
        }
      }
    }
    return true;
  }
  function cursor(ctx,screen){
    const units=state().units;
    const coordinates=hover?'U/V '+hover.uv.map(convert).join(', ')+' '+units+' · XYZ '+hover.world.map(convert).join(', '):'';
    const length=measured?'Edge length '+convert(Math.hypot(...sub(...measured)))+' '+units:'';
    get('[data-wp-coordinate]').textContent=[coordinates,length].filter(Boolean).join(' · ');
    if(length&&labels.checked){
      const middle=screen(scale(add(...measured),.5));
      if(!api.clipped(middle)){
        ctx.fillStyle='#ffd5a1';ctx.font='600 13px system-ui';
        ctx.fillText(length,middle[0]+9,middle[1]-8);
      }
    }
    if(!hover||(!tool.value&&!tracing.active()))return;
    const p=screen(hover.world);
    if(api.clipped(p))return;
    ctx.beginPath();ctx.arc(p[0],p[1],4.5,0,Math.PI*2);
    ctx.fillStyle='#f8c586';ctx.fill();
  }
  return{
    sync,draw,cursor,workingFrame,tracingView,
    selectTracingPlane(plane){active=state().planes.indexOf(plane);layer=0;sync();},
    reset(){context++;active=state().planes.length?0:-1;layer=0;tool.value='';hover=null;measured=null;tracing.reset();api.finish();sync();},
    clearMeasurement(){measured=null;},
    move(point){
      const enabled=tool.value||tracing.active();
      hover=enabled&&point?hit(point):null;
      return !!enabled;
    },
    click(point){
      if(tracing.active()){
        const value=hit(point);
        if(!value)api.status('Face the working plane to trace.');
        else tracing.click([...value.uv,0],Math.max(.003,16/drawingZoom));
        return true;
      }
      if(!tool.value||api.mesh().head)return false;
      run(()=>{const value=hit(point);if(!value)throw new Error('Choose a view facing the working plane or rotate Perspective.');place(...value.uv);});
      return true;
    }
  };
}
