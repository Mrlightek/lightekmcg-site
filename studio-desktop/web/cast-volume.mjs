import {blankProject} from './project.mjs';
import {blankStage3D,newObject3D,validateStage3D,parseOBJ} from './stage3d-project.mjs';
import {loadStageTextures,parseGLB} from './stage3d-assets.mjs';
import {buildWishVolume} from './wish-volume.mjs';
import {reviewHairGroom,selectHairStudy} from './hair-review.mjs';

// Distance to the nearest transparent pixel controls loft radius. Retain holes
// and disjoint islands. Front and back share a perimeter through a side wall.
export function loft(pixels,n,thickness){
  const d=new Float32Array(n*n),out=[];
  if(pixels.length!==4*d.length||!Number.isFinite(thickness)||thickness<=0||thickness>1)throw Error('Invalid volume input.');
  for(let i=0;i<d.length;i++)d[i]=pixels[4*i+3]>=128&&i%n&&i%n<n-1&&i>=n&&i<n*(n-1)?n:0;
  for(const sign of [1,-1]){
    for(let j=0;j<d.length;j++){
      const i=sign>0?j:d.length-j-1;
      if(d[i])d[i]=Math.min(d[i],1+d[i-sign],1+d[i-n*sign],Math.SQRT2+d[i-(n+1)*sign],Math.SQRT2+d[i-(n-1)*sign]);
    }
  }
  const point=(x,y,s)=>{
    const i=y*n+x,r=(d[i]+d[i-1]+d[i-n]+d[i-n-1])/4;
    return [x/n-.5,.5-y/n,s*thickness*Math.sqrt(r*n*.22)/n].map(v=>Math.round(v*1e5)/1e5);
  };
  const quad=(a,b,c,e)=>out.push(...a,...b,...c,...a,...c,...e);
  for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
    const i=y*n+x;if(!d[i])continue;
    const ring=s=>[[x,y],[x,y+1],[x+1,y+1],[x+1,y]].map(([a,b])=>point(a,b,s));
    const f=ring(1),b=ring(-1);
    quad(...f);quad(...b.slice().reverse());
    for(const [j,off] of [-1,n,1,-n].entries())if(!d[i+off]){
      const k=(j+1)%4;quad(f[j],b[j],b[k],f[k]);
    }
  }
  if(!out.length)throw Error('Draw a larger silhouette or choose artwork with an opaque subject.');
  return out;
}

// Bind normalized artwork in rest space. These are spatial controls for
// arbitrary silhouettes, with an upright biped layout for separated limbs.
export function bindVolume(mesh){
  const points=[],indices=[],lookup=new Map(),low=[Infinity,Infinity,Infinity],high=low.map(v=>-v);
  for(let i=0;i<mesh.length;i+=3){
    const p=mesh.slice(i,i+3),key=p.join(',');
    if(!lookup.has(key)){
      lookup.set(key,points.length);points.push(p);
      p.forEach((v,k)=>{low[k]=Math.min(low[k],v);high[k]=Math.max(high[k],v);});
    }
    indices.push(lookup.get(key));
  }
  if(!points.length||points.length>40000)throw Error('Choose a mesh with 1 to 40,000 unique vertices.');
  const center=low.map((n,k)=>(n+high[k])/2),extent=high.map((n,k)=>n-low[k]);
  const nodes=[],anchors=[],bind=[];
  function joint(name,parent,u,v){
    const x=center[0]+u*extent[0],y=low[1]+v*extent[1],z=center[2];
    const anchor=[x,y,z];
    nodes.push({name,parent,translation:anchor.map((n,k)=>n-(anchors[parent]?.[k]??0))});
    anchors.push(anchor);
    bind.push([1,0,0,0,0,1,0,0,0,0,1,0,-x,-y,-z,1]);
    return nodes.length-1;
  }
  const hips=joint('Hips',-1,0,.48),spine=joint('Spine',hips,0,.59),chest=joint('Chest',spine,0,.72);
  const neck=joint('Neck',chest,0,.82);
  joint('Head',neck,0,.89);
  for(const side of [-1,1]){
    const id=side<0?' L':' R';
    const arm=joint('Shoulder'+id,chest,side*.21,.76);
    const elbow=joint('Elbow'+id,arm,side*.33,.62);
    joint('Wrist'+id,elbow,side*.44,.5);
    const hip=joint('Hip'+id,hips,side*.12,.46);
    const knee=joint('Knee'+id,hip,side*.14,.26);
    const ankle=joint('Ankle'+id,knee,side*.15,.075);
    joint('Foot'+id,ankle,side*.16,.025);
  }
  const joints=[],weights=[];
  for(const [x,y] of points){
    const nearest=anchors.map(([a,b],i)=>({i,d:((a-x)/Math.max(.001,extent[0]))**2+((b-y)/Math.max(.001,extent[1]))**2}))
      .sort((a,b)=>a.d-b.d).slice(0,4);
    const influence=nearest.map(({d})=>1/(.0025+d)**2),sum=influence.reduce((a,b)=>a+b);
    joints.push(nearest.map(n=>n.i));weights.push(influence.map(w=>w/sum));
  }
  const channels=[[spine,.025],[neck,-.04]].map(([node,a])=>({
    node,path:'rotation',mode:'LINEAR',times:[0,1,2,3,4],
    values:[0,a,0,-a,0].map(t=>[0,0,Math.sin(t/2),Math.cos(t/2)])
  }));
  return {nodes,skins:[{joints:nodes.map((_,i)=>i),bind}],clips:[{name:'Sway',channels}],
    fit:{center,size:Math.max(...extent),bottom:low[1]},
    parts:[{node:0,skin:0,name:'Body',material:0,points,indices,joints,weights}],
    materials:[{base:[1,1,1,1],metallic:0,roughness:.65}]};
}

// A single canonical, serializable document for the UI, LOM and native workers.
export async function wishVolumeProject(actor,id,name=actor.name,options={}){
  const doc=blankProject({title:name+' · Inferred 3D study'}),stage=doc.stage3d=blankStage3D();
  const {rig,reconstruction}=await buildWishVolume(actor,options);
  const model={...newObject3D('character',id,name),rig,modelGuide:actor.modelGuide,performer:true,clip:-1,color:'#ffffff',width:1.8,height:1.8,depth:1.8};
  stage.objects.push(model);doc.reconstruction=reconstruction;doc.use3D=true;
  doc.shots[0].camera3d={azimuth:0,elevation:0,distance:5.2,targetX:0,targetY:.9,targetZ:0};
  doc.shots[0].focal=40;validateStage3D(stage);
  const bytes=new TextEncoder().encode(JSON.stringify(model));
  doc.conceptSource=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  return doc;
}

export async function volumeStudy({studio,name,file,image,color,depth,cutout}){
  if(cutout?.modelGuide?.schema==='character-wish-rig/1'){
    const id=studio.id();
    const {prepareLocalCharacterVolume}=await import('./nevaeh.mjs');
    const doc=await selectHairStudy(
      profile=>prepareLocalCharacterVolume({actor:cutout,id,name,options:{hairProfile:profile}}),
      candidate=>reviewHairGroom(cutout,candidate,(canvas,scene)=>studio.thumbnail(canvas,0,scene))
    );
    await loadStageTextures(doc.stage3d);
    const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540;
    studio.thumbnail(canvas,0,doc);
    return {document:doc,preview:canvas.toDataURL(),image:canvas};
  }
  const doc=blankProject({title:name+' · 3D study'}),stage=doc.stage3d=blankStage3D();
  const glb=file?.name.toLowerCase().endsWith('.glb');
  const model={...newObject3D('character',studio.id(),name),color,width:1.8,height:1.8,depth:1.8};
  if(cutout){
    model.rig=await loftCutout(cutout,depth);
    Object.assign(model,{performer:true,clip:-1,color:'#ffffff'});
    model.modelGuide=cutout.modelGuide;
  }else if(file){
    if(file.size>24000000)throw Error('Choose a model under 24 MB.');
    if(glb)Object.assign(model,{rig:parseGLB(await file.arrayBuffer()),assetFormat:'GLB',clip:-1,performer:true,color:'#ffffff'});
    else Object.assign(model,{rig:bindVolume(parseOBJ(await file.text())),performer:true,clip:0,assetFormat:'OBJ'});
  }else{
    const n=96,c=document.createElement('canvas');c.width=c.height=n;
    const ctx=c.getContext('2d'),s=(n-4)/Math.max(image.width,image.height);
    ctx.drawImage(image,(n-image.width*s)/2,(n-image.height*s)/2,image.width*s,image.height*s);
    const pixels=ctx.getImageData(0,0,n,n).data;
    if(!pixels.some((v,i)=>i%4===3&&v<128&&i/4%n>3&&i/4%n<n-3&&i/4>3*n&&i/4<n*(n-3)))throw Error('Choose transparent artwork or a freehand drawing.');
    model.rig=bindVolume(loft(pixels,n,depth));
    model.performer=true;model.clip=0;
    model.rig.parts[0].uv=model.rig.parts[0].points.map(([x,y])=>[x+.5,.5-y]);
    // Keep texture detail independent of the topology budget.
    const scale=Math.min(8,Math.max(1,Math.max(image.width,image.height)/(n-4)));
    c.width=c.height=Math.round(n*scale);
    ctx.scale(c.width/n,c.height/n);
    ctx.drawImage(image,(n-image.width*s)/2,(n-image.height*s)/2,image.width*s,image.height*s);
    model.rig.materials[0].baseMap=c.toDataURL();
    model.color='#ffffff';
  }
  stage.objects.push(model);validateStage3D(stage);await loadStageTextures(stage);
  doc.use3D=true;doc.shots[0].camera3d={azimuth:cutout?0:24,elevation:cutout?0:6,distance:3.8,targetX:0,targetY:.9,targetZ:0};
  const bytes=new TextEncoder().encode(JSON.stringify(model));
  doc.conceptSource=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540;
  studio.thumbnail(canvas,0,doc);
  return {document:doc,preview:canvas.toDataURL(),image:canvas};
}

export function castingScene(studio,name){
  const doc=blankProject({title:name+' · Reference reconstruction'});
  doc.stage3d=blankStage3D();
  doc.stage3d.objects.push(newObject3D('character',studio.id(),name));
  doc.use3D=true;
  return doc;
}

export async function referencePreview(studio,doc){
  validateStage3D(doc.stage3d);
  await loadStageTextures(doc.stage3d);
  const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;
  studio.thumbnail(canvas,0,doc);
  const portrait=document.createElement('canvas');portrait.width=720;portrait.height=1080;
  portrait.getContext('2d').drawImage(canvas,-600,0);
  return {document:doc,image:portrait,preview:portrait.toDataURL()};
}

// Loft the visible pieces independently. Preserve the drawn pose, source UVs
// and cutout parent hierarchy. Depth and hidden surfaces remain provisional.
export async function loftCutout(actor,depth){
  const {artworkRoles,bodyArtworkRoles,cutoutParents}=await import('./artwork.mjs');
  const nodes=[],bind=[],materials=[],parts=[],anchors=[],ids=new Map();
  const [width,height]=actor.modelGuide.sourceSize,aspect=width/height;
  if(!Number.isFinite(aspect)||aspect<=0||aspect>2)throw Error("Invalid illustration size.");
  const n=112,canvas=document.createElement('canvas');canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  function joint(role){
    if(ids.has(role))return ids.get(role);
    const layer=actor.layers[role],parentRole=cutoutParents[role];
    const parent=parentRole?joint(parentRole):-1;
    const [u,v]=layer.joint.pivot;
    const x=(u-.5)*aspect,y=.5-v,z=layer.depth*.002;
    const point=[x,y,z],id=nodes.length;
    nodes.push({name:role,parent,translation:point.map((q,i)=>q-(anchors[parent]?.[i]??0))});
    anchors.push(point);ids.set(role,id);
    bind.push([1,0,0,0,0,1,0,0,0,0,1,0,-x,-y,-z,1]);
    return id;
  }
  for(const role of Object.keys(artworkRoles)){
    if(!actor.layers[role]&&!Object.prototype.hasOwnProperty.call(bodyArtworkRoles,role))continue;
    if(actor.layers[role]?.controlOnly){joint(role);continue;}
    const layer=actor.layers[role];
    if(!layer?.joint)throw Error('Restore all character layers and pivots before adapting.');
    const id=joint(role),image=new Image();image.src=layer.art;await image.decode();
    ctx.clearRect(0,0,n,n);ctx.drawImage(image,0,0,n,n);
    const mesh=loft(ctx.getImageData(0,0,n,n).data,n,depth);
    const points=[],uv=[],indices=[],unique=new Map();
    for(let i=0;i<mesh.length;i+=3){
      const [x,y,z]=mesh.slice(i,i+3),key=[x,y,z].join(',');
      if(!unique.has(key)){
        unique.set(key,points.length);points.push([x*aspect,y,z+anchors[id][2]]);
        uv.push([.5+x,.5-y]);
      }
      indices.push(unique.get(key));
    }
    parts.push({name:role,node:0,skin:0,material:materials.length,points,uv,indices,
      joints:points.map(()=>[id,0,0,0]),weights:points.map(()=>[1,0,0,0])});
    materials.push({name:artworkRoles[role],baseMap:layer.art,base:[1,1,1,1],roughness:.72,metallic:0,traceUnlit:true});
  }
  return {nodes,parts,materials,clips:[],skins:[{bind,joints:nodes.map((_,i)=>i)}],fit:{center:[0,0,0],size:1,bottom:-.5}};
}

