import {defaultCamera3D,objectElevation} from './stage3d-project.mjs';

const vertices=`
attribute vec3 position;
attribute vec3 normal;
uniform mediump vec3 origin;
uniform vec3 rightAxis, upAxis, forwardAxis, offset, scale;
uniform float rotation, lens, aspect;
varying mediump vec3 world, surface;
varying mediump vec2 texturePoint;
vec3 rotateAroundY(vec3 p) {
  float s=sin(rotation), c=cos(rotation);
  return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);
}
void main(){
  texturePoint=position.xy+.5;
  world=rotateAroundY(position*scale)+offset;
  surface=normalize(rotateAroundY(normal/scale));
  vec3 delta=world-origin;
  float z=dot(delta,forwardAxis);
  gl_Position=vec4(dot(delta,rightAxis)*lens/aspect,dot(delta,upAxis)*lens,1.0025*z-.20025,z);
}`;

const fragments=`
precision mediump float;
varying mediump vec3 world, surface;
varying mediump vec2 texturePoint;
uniform mediump vec3 origin;
uniform vec3 paint;
uniform float roughness, metallic, key, ground, lettering;
uniform sampler2D signTexture;
void main(){
  if(lettering>.5){
    vec4 ink=texture2D(signTexture,vec2(texturePoint.x,1.0-texturePoint.y));
    if(ink.a<.02)discard;
    gl_FragColor=ink;
    return;
  }
  vec3 n=normalize(surface);
  if(!gl_FrontFacing)n=-n;
  vec3 l=normalize(vec3(-.65,.95,.55));
  float lit=max(0.0,dot(n,l));
  float glance=max(0.0,dot(n,normalize(l+normalize(origin-world))));
  float shine=pow(glance,mix(100.0,5.0,roughness))*lit*(1.0-roughness*.72);
  vec3 base=paint;
  if(ground>.5){
    vec2 cell=abs(fract(world.xz-.5)-.5);
    float grid=(1.0-smoothstep(.012,.028,min(cell.x,cell.y)))*(.40/(1.0+length(origin-world)*.08));
    base=mix(base,vec3(.72,.78,.84),grid);
  }
  vec3 color=base*(.36+key*lit*(.64-metallic*.24))
    +mix(vec3(.28),base,metallic)*shine*key*.57;
  gl_FragColor=vec4(color,1.0);
}`;

const subtract=(a,b)=>a.map((n,i)=>n-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const length=Math.hypot(...a)||1;return a.map(n=>n/length);};
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);

function interleaved(positions,smooth=false) {
  const values=[];
  for(let i=0;i<positions.length;i+=9){
    const trio=[positions.slice(i,i+3),positions.slice(i+3,i+6),positions.slice(i+6,i+9)];
    const normal=unit(cross(subtract(trio[1],trio[0]),subtract(trio[2],trio[0])));
    for(const p of trio)values.push(...p,...(smooth?unit(p):normal));
  }
  return new Float32Array(values);
}

function primitives(){
  const box=[],sphere=[],cylinder=[];
  const quad=(list,a,b,c,d)=>list.push(...a,...b,...c,...a,...c,...d);
  const size=.5;
  for(const axis of [0,1,2]){
    for(const sign of [-1,1]){
      const p=(a,b)=>{const v=[];v[axis]=size*sign;v[(axis+1)%3]=a;v[(axis+2)%3]=b;return v;};
      const corners=[p(-size,-size),p(size,-size),p(size,size),p(-size,size)];
      quad(box,...(sign===1?corners:corners.reverse()));
    }
  }
  const count=24;
  for(let i=0;i<count;i++){
    const a=i*2*Math.PI/count,b=(i+1)*2*Math.PI/count;
    const ring=(angle,y)=>[size*Math.cos(angle),y,size*Math.sin(angle)];
    quad(cylinder,ring(b,-size),ring(a,-size),ring(a,size),ring(b,size));
    cylinder.push(0,size,0,...ring(b,size),...ring(a,size),0,-size,0,...ring(a,-size),...ring(b,-size));
    const globe=(angle,lat)=>[size*Math.cos(angle)*Math.sin(lat),size*Math.cos(lat),size*Math.sin(angle)*Math.sin(lat)];
    for(let j=0;j<12;j++){
      const north=j*Math.PI/12,south=(j+1)*Math.PI/12;
      quad(sphere,globe(a,north),globe(b,north),globe(b,south),globe(a,south));
    }
  }
  const floor=[],sign=[];
  quad(sign,[-.5,-.5,.502],[.5,-.5,.502],[.5,.5,.502],[-.5,.5,.502]);
  quad(floor,[-40,0,-40],[-40,0,40],[40,0,40],[40,0,-40]);
  return {floor:interleaved(floor),sign:interleaved(sign),box:interleaved(box),sphere:interleaved(sphere,true),cylinder:interleaved(cylinder)};
}

let viewport,renderer;
function createRenderer(canvas) {
  const gl=canvas.getContext('webgl',{alpha:false,antialias:true,preserveDrawingBuffer:true});
  if(!gl)throw new Error('The 3D stage needs WebGL for preview and local export.');
  const program=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertices],[gl.FRAGMENT_SHADER,fragments]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error('Studio could not compile the 3D shader. '+gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Studio could not link the 3D renderer. '+gl.getProgramInfoLog(program));
  const uniform=Object.fromEntries(['origin','rightAxis','upAxis','forwardAxis','offset','scale','rotation',
    'lens','aspect','paint','roughness','metallic','key','ground','lettering','signTexture']
    .map(name=>[name,gl.getUniformLocation(program,name)]));
  const position=gl.getAttribLocation(program,'position'),normal=gl.getAttribLocation(program,'normal');
  function upload(data,bottom=-.5){
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    return {buffer,count:data.length/6,bottom};
  }
  const built=Object.fromEntries(Object.entries(primitives()).map(([kind,data])=>[kind,upload(data)]));
  const imported=new WeakMap();
  function geometry(object){
    if(object.kind!=='mesh')return built[object.kind==='sign'?'box':object.kind];
    if(!imported.has(object.geometry)){
      let bottom=Infinity;
      for(let i=1;i<object.geometry.length;i+=3)bottom=Math.min(bottom,object.geometry[i]);
      imported.set(object.geometry,upload(interleaved(object.geometry),bottom));
    }
    return imported.get(object.geometry);
  }
  const signs=new Map();
  function signTexture(text){
    if(signs.has(text))return signs.get(text);
    const sheet=document.createElement('canvas');
    sheet.width=512;sheet.height=256;
    const c=sheet.getContext('2d');
    c.fillStyle='#faf3d8';c.font='bold 106px sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.fillText(text,256,128,458);
    const texture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sheet);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    if(signs.size>=32){
      const oldest=signs.keys().next().value;
      gl.deleteTexture(signs.get(oldest));
      signs.delete(oldest);
    }
    signs.set(text,texture);
    return texture;
  }
  function draw(shape,style,offset,scale,rotation,ground=0,lettering=false){
    gl.bindBuffer(gl.ARRAY_BUFFER,shape.buffer);
    gl.vertexAttribPointer(position,3,gl.FLOAT,false,24,0);
    gl.vertexAttribPointer(normal,3,gl.FLOAT,false,24,12);
    gl.uniform3fv(uniform.offset,offset);gl.uniform3fv(uniform.scale,scale);
    gl.uniform1f(uniform.rotation,rotation*Math.PI/180);
    gl.uniform3fv(uniform.paint,rgb(style.color));
    gl.uniform1f(uniform.roughness,style.roughness);
    gl.uniform1f(uniform.metallic,style.metallic);
    gl.uniform1f(uniform.ground,ground);
    gl.uniform1f(uniform.lettering,lettering?1:0);
    if(lettering){
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.bindTexture(gl.TEXTURE_2D,signTexture(style.lettering));
    }
    gl.drawArrays(gl.TRIANGLES,0,shape.count);
    if(lettering)gl.disable(gl.BLEND);
  }
  return (stage,{shot,scale,progress,time})=>{
    const camera=shot.camera3d??defaultCamera3D;
    const aim=[camera.targetX,camera.targetY,camera.targetZ];
    const arc=(shot.moveAmount??12)*2;
    const azimuth=(camera.azimuth+(shot.move==='left'?-arc*progress:shot.move==='right'?arc*progress:0))*Math.PI/180;
    const elevation=camera.elevation*Math.PI/180;
    const amount=(shot.moveAmount??12)/100;
    const dolly=shot.move==='push'?1-amount*progress:shot.move==='pull'?1-amount*(1-progress):1;
    const distance=camera.distance*dolly;
    const origin=[aim[0]+Math.sin(azimuth)*Math.cos(elevation)*distance,aim[1]+Math.sin(elevation)*distance,
      aim[2]+Math.cos(azimuth)*Math.cos(elevation)*distance];
    const forward=unit(subtract(aim,origin)),right=unit(cross(forward,[0,1,0]));
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(...rgb(stage.sky),1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.enableVertexAttribArray(position);gl.enableVertexAttribArray(normal);
    gl.uniform3fv(uniform.origin,origin);
    gl.uniform3fv(uniform.forwardAxis,forward);
    gl.uniform3fv(uniform.rightAxis,right);
    gl.uniform3fv(uniform.upAxis,cross(right,forward));
    const framing=(shot.move==='push'||shot.move==='pull')?scale/(1+amount*(shot.move==='push'?progress:1-progress)):scale;
    const zoom=camera.zoomTo===undefined?1:1+(camera.zoomTo/shot.focal-1)*progress;
    gl.uniform1f(uniform.lens,framing*zoom*(70/36)*(16/9));
    gl.uniform1f(uniform.aspect,16/9);
    gl.uniform1f(uniform.key,stage.light/100);
    gl.uniform1i(uniform.signTexture,0);
    gl.bindTexture(gl.TEXTURE_2D,signTexture(''));
    draw(built.floor,{color:stage.floor,roughness:1,metallic:0},[0,-.013,0],[1,1,1],0,1);
    for(const object of stage.objects){
      const mesh=geometry(object);
      const position=[object.x,objectElevation(object,time)-mesh.bottom*object.height,object.z];
      const scale=[object.width,object.height,object.depth];
      draw(mesh,object,position,scale,object.rotation);
      if(object.kind==='sign')draw(built.sign,object,position,scale,object.rotation,0,true);
    }
  };
}

export function renderStage3D(stage,view,width=1280,height=720) {
  if(!viewport){
    viewport=document.createElement('canvas');
    viewport.addEventListener('webglcontextlost',event=>{event.preventDefault();renderer=null;});
  }
  if(viewport.width!==width)viewport.width=width;
  if(viewport.height!==height)viewport.height=height;
  renderer??=createRenderer(viewport);
  renderer(stage,view);
  return viewport;
}
