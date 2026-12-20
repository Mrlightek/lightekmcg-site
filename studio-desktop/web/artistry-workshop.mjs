// Original character artistry: editable vector source -> local baked depth rig.
// The canvas edits the same typed surfaces the LOM worker validates/compiles.
const copy=x=>JSON.parse(JSON.stringify(x));
const E=(tag,props={},...children)=>{const el=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(k==='text')el.textContent=v;else if(k==='class')el.className=v;else if(k in el)el[k]=v;else el.setAttribute(k,v);}el.append(...children);return el};
const button=(text,fn)=>E('button',{text,type:'button',onclick:fn});
const field=(label,el)=>E('label',{},E('span',{text:label}),el);
const identity=[1,0,0,1,0,0];
const mul=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
const at=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
const inverse=m=>{const d=m[0]*m[3]-m[1]*m[2];return [m[3]/d,-m[1]/d,-m[2]/d,m[0]/d,(m[2]*m[5]-m[3]*m[4])/d,(m[1]*m[4]-m[0]*m[5])/d]};
function local(l){const [x,y]=l.pivot,[sx,sy]=l.scale,[tx,ty]=l.offset,a=l.rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return [c*sx,s*sx,-s*sy,c*sy,x+tx-c*sx*x+s*sy*y,y+ty-s*sx*x-c*sy*y]}
function matrices(d){const map=new Map(d.surfaces.map(l=>[l.id,l])),out=new Map([['root',identity]]);function get(k,seen=[]){if(out.has(k))return out.get(k);if(!map.has(k)||seen.includes(k))throw Error('Invalid surface hierarchy.');const l=map.get(k),m=mul(get(l.parent,[...seen,k]),local(l));out.set(k,m);return m;}for(const l of d.surfaces)get(l.id);return out;}
const tokens=d=>d.match(/[MLCQZ]|[-+]?(?:\d*\.\d+|\d+\.?\d*)/g)??[];
function points(d){const t=tokens(d),r=[];for(let i=0;i<t.length;){const c=t[i++],n={M:2,L:2,C:6,Q:4,Z:0}[c];if(n===undefined||i+n>t.length)throw Error('Use M, L, C, Q, Z path commands.');for(let j=0;j<n;j+=2)r.push({i:i+j,x:Number(t[i+j]),y:Number(t[i+j+1]),control:j<n-2});i+=n;}return {t,r};}
function brush(c,v){if(typeof v==='string')return v;let g;if(v.kind==='linear')g=c.createLinearGradient(...v.coords);else{
    // Elliptic pigment field: geometric mean radius for immediate canvas edit;
    // the local worker renders the exact elliptical field on review/bake.
    const [x,y,rx,ry]=v.coords;g=c.createRadialGradient(x,y,0,x,y,Math.sqrt(rx*ry));
  }for(const [p,k] of v.stops)g.addColorStop(p,k);return g;}
function paint(c,s){const p=new Path2D(s.d);c.save();c.globalAlpha=s.opacity??1;c.lineJoin='round';c.lineCap='round';if(s.feather)c.filter='blur('+s.feather+'px)';if(s.fill){c.fillStyle=brush(c,s.fill);c.fill(p);}if(s.stroke){c.strokeStyle=brush(c,s.stroke);c.lineWidth=s.width??1;c.stroke(p);}c.restore();}
function uid(prefix,items){let i=1;while(items.some(x=>x.id===prefix+i))i++;return prefix+i;}
export async function openArtistryWorkshop({send,source,commit,download,setup}){
 let d=copy(source),selected=d.surfaces.find(l=>l.id==='head')?.id??d.surfaces[0]?.id,shapeId='',variant='',mode='point',zoom=false,undo=[],redo=[],busy=false,drag=null,exact=null;
 const root=E('section',{class:'artistry-workshop',role:'dialog','aria-modal':'true','aria-label':'Character artistry workshop'});
 const status=E('output',{class:'artistry-status',role:'status'}),name=E('input',{value:d.name,maxLength:100,'aria-label':'Character name'});
 const preview=E('canvas',{width:720,height:920,'aria-label':'Editable character art canvas',tabIndex:0});
 const layers=E('select',{'aria-label':'Anatomical surface',size:13}),shape=E('select',{'aria-label':'Paint path'}),expression=E('select',{'aria-label':'Expression shape'}),inspector=E('div',{class:'artistry-fields'}),paintInspector=E('div',{class:'artistry-fields'});
 const view=E('div',{class:'artistry-view'},preview);
 const sidebar=E('aside',{class:'artistry-side'}),properties=E('aside',{class:'artistry-side'});
 const row=E('div',{class:'artistry-controls'}),left=E('div',{class:'artistry-controls'}),head=E('header',{},E('h2',{text:'Character artistry'}),name);
 const modeSelect=E('select',{'aria-label':'Canvas tool'},...['point','move','draw'].map((v,i)=>E('option',{value:v,text:['Sculpt curve points','Move surface','Draw a paint path'][i]})));modeSelect.onchange=()=>{mode=modeSelect.value;draw()};
 const msg=s=>{status.textContent=s};const layer=()=>d.surfaces.find(p=>p.id===selected);const list=()=>variant?layer()?.variants?.[variant]:layer()?.shapes;const item=()=>list()?.find(x=>x.id===shapeId);
 const record=()=>{undo.push(copy(d));if(undo.length>30)undo.shift();redo=[];exact=null;};
 const mutate=fn=>{record();fn();renderPanel();draw();};
 const close=()=>{if(busy)return;root.remove();};root.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();close();}};
 async function run(fn){if(busy)return;busy=true;root.classList.add('artistry-busy');try{await fn();}catch(e){msg(e.message??String(e));}finally{busy=false;root.classList.remove('artistry-busy');}}
 function viewMatrix(){let [w,h]=d.canvas;let x=0,y=0;if(zoom){x=w*.26;y=h*.025;w*=.50;h*=.37;}const k=Math.min(preview.width/w,preview.height/h);return [k,0,0,k,(preview.width-w*k)/2-x*k,(preview.height-h*k)/2-y*k];}
 function draw(){
  const c=preview.getContext('2d');c.setTransform(...identity);c.clearRect(0,0,preview.width,preview.height);
  const bg=c.createRadialGradient(preview.width*.48,preview.height*.33,10,preview.width*.5,preview.height*.5,preview.width*.8);bg.addColorStop(0,'#304450');bg.addColorStop(1,'#101926');c.fillStyle=bg;c.fillRect(0,0,preview.width,preview.height);
  const m=viewMatrix(),world=matrices(d);c.save();c.transform(...m);
  if(exact){c.drawImage(exact,0,0,...d.canvas);}
  else for(const l of [...d.surfaces].sort((a,b)=>a.z-b.z)){c.save();c.transform(...world.get(l.id));const shapes=l.id===selected&&variant?l.variants?.[variant]??l.shapes:l.shapes;
    if(l.clipBase&&shapes[0])c.clip(new Path2D(shapes[0].d));for(const s of shapes)paint(c,s);c.restore();}
  c.restore();
  const l=layer(),s=item();if(l&&mode!=='draw'&&!exact){
    const wm=mul(m,world.get(l.id));c.save();c.transform(...wm);c.strokeStyle='#8adfee';c.lineWidth=1.3/m[0];
    if(s){c.stroke(new Path2D(s.d));if(mode==='point'){for(const p of points(s.d).r){c.beginPath();c.fillStyle=p.control?'#e6ba76':'#a4edff';c.arc(p.x,p.y,4/m[0],0,Math.PI*2);c.fill();c.stroke();}}}
    else {c.beginPath();c.arc(...l.pivot,7/m[0],0,Math.PI*2);c.stroke();}
    c.restore();
  }
  if(drag?.draw&&drag.pts.length){c.setTransform(...identity);c.strokeStyle='#f4d394';c.lineWidth=2;c.beginPath();for(const [i,p] of drag.pts.entries()){const [x,y]=at(mul(m,world.get(selected)),...p);i?c.lineTo(x,y):c.moveTo(x,y);}c.stroke();}
 }
 function updateSelect(el,entries,value){el.replaceChildren(...entries.map(([v,label])=>E('option',{value:v,text:label})));el.value=value??'';}
 function setLayer(id){selected=id;variant='';shapeId='';renderPanel();draw();}
 function number(label,value,min,max,step,onChange){return field(label,E('input',{type:'number',value,min,max,step,onchange:e=>{const n=Number(e.target.value);if(Number.isFinite(n)&&n>=min&&n<=max)mutate(()=>onChange(n));else{msg('Value outside range.');renderPanel();}}}));}
 function input(label,value,onChange){return field(label,E('input',{value,maxLength:100,onchange:e=>mutate(()=>onChange(e.target.value))}));}
 function col(label,v,fn){return field(label,E('input',{type:'color',value:v,onchange:e=>mutate(()=>fn(e.target.value))}));}
 function renderPanel(){
   const l=layer();updateSelect(layers,d.surfaces.slice().sort((a,b)=>b.z-a.z).map(x=>[x.id,x.name]),selected);
   updateSelect(expression,[['','Rest appearance'],...Object.keys(l?.variants??{}).map(v=>[v,v])],variant);
   if(shapeId&&!list()?.some(s=>s.id===shapeId))shapeId='';
   updateSelect(shape,[['','Whole surface'],...(list()??[]).map(s=>[s.id,s.id.replaceAll('_',' ')])],shapeId);
   inspector.replaceChildren();paintInspector.replaceChildren();if(!l)return;
   inspector.append(input('Surface name',l.name,v=>l.name=v),number('Pivot X',l.pivot[0],0,d.canvas[0],1,v=>l.pivot[0]=v),number('Pivot Y',l.pivot[1],0,d.canvas[1],1,v=>l.pivot[1]=v),
    number('Width scale',l.scale[0],.3,2.5,.01,v=>l.scale[0]=v),number('Height scale',l.scale[1],.3,2.5,.01,v=>l.scale[1]=v),number('Rotation',l.rotation,-180,180,1,v=>l.rotation=v),
    number('Depth',l.depth,0,1,.01,v=>l.depth=v),number('Layer order',l.z,-100,100,1,v=>l.z=v));
   const par=E('select',{'aria-label':'Attach surface to'},E('option',{value:'root',text:'Character root'}),...d.surfaces.filter(x=>x.id!==l.id).map(x=>E('option',{value:x.id,text:x.name})));par.value=l.parent;par.onchange=()=>{const old=l.parent;l.parent=par.value;try{matrices(d)}catch(e){l.parent=old;msg('A surface cannot attach to its own descendant.');renderPanel();return;}l.parent=old;mutate(()=>l.parent=par.value)};inspector.append(field('Attached to',par));
   l.finish??={grain:0,weave:0};inspector.append(number('Pigment grain',l.finish.grain,0,1,.05,v=>l.finish.grain=v),number('Fabric weave',l.finish.weave,0,1,.05,v=>l.finish.weave=v));
   const p=item();if(!p)return;
   paintInspector.append(number('Opacity',p.opacity??1,0,1,.01,v=>p.opacity=v),number('Soft pigment edge',p.feather??0,0,25,.5,v=>p.feather=v));
   paintInspector.append(number('Sculpt height',p.lift??0,-60,60,.1,v=>p.lift=v),number('Sculpt softness',p.softness??5,.8,60,.1,v=>p.softness=v));
   for(const key of ['fill','stroke']){
     const v=p[key];if(v===undefined)continue;
     if(typeof v==='string')paintInspector.append(col(key==='fill'?'Pigment':'Stroke color',v,x=>p[key]=x));
     else {for(const [i,s] of v.stops.entries())paintInspector.append(col((key==='fill'?'Pigment ':'Stroke ')+(i+1),s[1],x=>s[1]=x));}
   }
   if(p.stroke)paintInspector.append(number('Stroke width',p.width??1,.1,100,.5,v=>p.width=v));
   const ta=E('textarea',{value:p.d,rows:4,'aria-label':'Editable path source'});ta.onchange=()=>{try{points(ta.value);new Path2D(ta.value);mutate(()=>p.d=ta.value);}catch(e){msg(e.message);ta.value=p.d;}};paintInspector.append(field('Path coordinates',ta));
 }
 layers.onchange=()=>setLayer(layers.value);shape.onchange=()=>{shapeId=shape.value;renderPanel();draw()};expression.onchange=()=>{variant=expression.value;shapeId='';exact=null;renderPanel();draw()};
 function addLayer(){
  if(d.surfaces.length>=30)return msg('The character supports up to 30 surfaces.');
  const newId=uid('surface',d.surfaces);mutate(()=>{d.surfaces.push({id:newId,name:'New surface',parent:'root',pivot:[d.canvas[0]/2,d.canvas[1]/2],depth:.5,z:Math.min(100,Math.max(0,...d.surfaces.map(l=>l.z))+1),offset:[0,0],scale:[1,1],rotation:0,shapes:[],finish:{grain:0,weave:0}});selected=newId;variant='';shapeId='';mode='draw';modeSelect.value=mode});
 }
 function duplicate(){const l=layer();if(!l)return;mutate(()=>{const n=copy(l);n.id=uid('surface',d.surfaces);n.name=l.name+' copy';delete n.variants;n.offset[0]+=12;n.z=Math.min(100,l.z+1);d.surfaces.push(n);selected=n.id;variant='';});}
 function removeLayer(){const l=layer();if(!l)return;if(d.surfaces.some(x=>x.parent===l.id))return msg('Detach child surfaces before deleting this one.');mutate(()=>{d.surfaces=d.surfaces.filter(x=>x!==l);selected=d.surfaces[0]?.id;variant='';});}
 const pigment=E('input',{type:'color',value:'#ad7958','aria-label':'New paint color'}),filled=E('input',{type:'checkbox',checked:true,'aria-label':'Fill drawn contour'});
 left.append(button('Add surface',addLayer),button('Duplicate',duplicate),button('Delete surface',removeLayer));
 sidebar.append(E('h3',{text:'Anatomical surfaces'}),layers,left,field('Expression',expression),field('Paint path',shape),button('Delete selected path',()=>{const s=item();if(s)mutate(()=>list().splice(list().indexOf(s),1))}),E('h3',{text:'Draw a new contour'}),field('Pigment',pigment),field('Filled shape',filled),E('p',{text:'Choose Draw, then drag on the canvas to create a contour. Edit its control points or pigment afterward.'}));
 properties.append(E('h3',{text:'Surface'}),inspector,E('h3',{text:'Paint path'}),paintInspector);
 function coords(e){const r=preview.getBoundingClientRect();return [(e.clientX-r.left)*preview.width/r.width,(e.clientY-r.top)*preview.height/r.height]}
 preview.onpointerdown=e=>{if(busy)return;const m=viewMatrix(),wm=matrices(d),l=layer(),s=item(),pos=coords(e);
   if(!l)return msg('Add a surface before drawing.');
   const inv=inverse(mul(m,wm.get(l.id)));const pt=at(inv,...pos);
   if(mode==='draw'){record();drag={draw:true,pts:[pt],inv};}
   else if(mode==='move'){record();const parent=inverse(mul(m,wm.get(l.parent)));drag={move:true,parent,start:at(parent,...pos),offset:[...l.offset]};}
   else {
     const hit=s&&points(s.d).r.map(p=>({...p,dist:Math.hypot(...at(mul(m,wm.get(l.id)),p.x,p.y).map((v,i)=>v-pos[i]))})).sort((a,b)=>a.dist-b.dist)[0];
     if(hit&&hit.dist<16){record();drag={point:hit.i,inv,t:points(s.d).t};}
     else {
       const c=preview.getContext('2d');for(const surf of [...d.surfaces].sort((a,b)=>b.z-a.z)){const q=at(inverse(mul(m,wm.get(surf.id))),...pos);
         const h=[...surf.shapes].reverse().find(p=>{const path=new Path2D(p.d);return (p.fill&&c.isPointInPath(path,...q))||(p.stroke&&(c.lineWidth=Math.max(4,p.width??1),c.isPointInStroke(path,...q)))});
         if(h){selected=surf.id;shapeId=h.id;variant='';renderPanel();draw();break;}
       }
     }
   }
   if(drag)preview.setPointerCapture(e.pointerId);
 };
 preview.onpointermove=e=>{if(!drag)return;const pos=coords(e),l=layer();
   if(drag.draw){if(drag.pts.length<250){const p=at(drag.inv,...pos),last=drag.pts[drag.pts.length-1];if(Math.hypot(p[0]-last[0],p[1]-last[1])>3)drag.pts.push(p);}}
   else if(drag.move){const p=at(drag.parent,...pos);l.offset=drag.offset.map((o,i)=>Math.max(-300,Math.min(300,o+p[i]-drag.start[i])));}
   else {const p=at(drag.inv,...pos);drag.t[drag.point]=p[0].toFixed(2);drag.t[drag.point+1]=p[1].toFixed(2);item().d=drag.t.join(' ');}
   draw();
 };
 preview.onpointerup=preview.onpointercancel=()=>{if(!drag)return;if(drag.draw&&drag.pts.length>2){const s={id:uid('path',list()),d:drag.pts.map((p,i)=>(i?'L':'M')+p.map(x=>x.toFixed(2)).join(' ')).join(' ')+(filled.checked?' Z':''),...(filled.checked?{fill:pigment.value}:{stroke:pigment.value,width:3})};list().push(s);shapeId=s.id;}drag=null;renderPanel();draw()};
 function restoreHistory(from,to){if(!from.length)return;to.push(copy(d));d=from.pop();exact=null;if(!layer())selected=d.surfaces[0]?.id;variant='';renderPanel();draw();}
 const nativeReview=button('Render local review',()=>run(async()=>{msg('Rendering the exact authored pigment surfaces locally…');const src=copy(d);src.name=name.value;const r=await send({action:'artistryCompile',source:src,preview:true});exact=new Image();exact.src=r.art;await exact.decode();draw();msg('Local painted render ready.')})); 
 const add=button('Use character in scene',()=>run(async()=>{d.name=name.value.trim();msg('Baking editable surface plates, lids and motion rig locally…');const result=await send({action:'artistryCompile',source:d});await commit(d.name,result);root.remove();}));add.classList.add('accent');
 const load=E('input',{type:'file',accept:'.ltkcharacter,application/json',hidden:true,onchange:e=>run(async()=>{const f=e.target.files[0];if(!f)return;if(f.size>2e6)throw Error('Artwork source is too large.');const imported=JSON.parse(await f.text());await send({action:'artistryCompile',source:imported,preview:true});record();d=imported;name.value=d.name;selected=d.surfaces[0]?.id;variant='';renderPanel();draw();})});
 const portrait=button('Export portrait PNG',()=>run(async()=>{msg('Rendering the close-up directly from authored curves…');const src=copy(d);src.name=name.value.trim();const [w,h]=src.canvas;const crop=[Math.round(w*.23),Math.round(h*.025),Math.round(w*.55),Math.round(h*.49)];const r=await send({action:'artistryPortrait',source:src,crop});const b=await fetch(r.art).then(r=>r.blob());await download(b,src.name+'-Portrait.png');msg('Local portrait exported.');}));
 row.append(modeSelect,button('Full body',()=>{zoom=false;draw()}),button('Face close-up',()=>{zoom=true;draw()}),button('Undo',()=>restoreHistory(undo,redo)),button('Redo',()=>restoreHistory(redo,undo)),nativeReview,portrait);
 head.append(button('Save editable artwork',()=>{d.name=name.value.trim();download(new Blob([JSON.stringify(d,null,2)],{type:'application/json'}),d.name+'.ltkcharacter');}),button('Open artwork',()=>load.click()),button('Set up local image tools',()=>run(async()=>{await setup();msg('Local image tools ready.')})),add,button('Close',close));
 root.append(head,E('div',{class:'artistry-layout'},sidebar,E('main',{},row,view),properties),status,load);document.body.append(root);renderPanel();draw();msg('Directly edit a contour or select a surface. Render local review for the exact pigment finish.');name.focus();
 return root;
}
