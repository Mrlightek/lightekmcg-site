import {defaultCamera3D,objectElevation} from './stage3d-project.mjs';
import {cameraPose,subtract,cross,unit,dot} from './stage3d-cinema.mjs';
import {motionPosition,stormFlash} from './stage3d-motion.mjs';
import {poseRig,textureImage} from './stage3d-assets.mjs';

const vertices=`
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
uniform mediump vec3 origin;
uniform vec3 rightAxis, upAxis, offset, scale;
uniform vec2 weatherClock;
uniform mediump vec3 forwardAxis;
uniform float rotation, lens, aspect;
uniform mediump float shadowPass, precipitation;
varying mediump vec3 lightSpace;
varying mediump vec3 world, surface;
varying mediump vec2 texturePoint, materialUV;
vec3 rotateAroundY(vec3 p) {
  float s=sin(rotation), c=cos(rotation);
  return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);
}
void main(){
  texturePoint=position.xy+.5;
  materialUV=uv;
  world=rotateAroundY(position*scale)+offset;
  surface=normalize(rotateAroundY(normal/scale));
  if(precipitation>.5){
    float elapsed=weatherClock.x, drift=weatherClock.y;
    float rain=step(precipitation,1.5);
    float movingX=position.x+elapsed*drift+sin(elapsed*.9+position.z)*.40*(1.0-rain);
    float speed=mix(.40,7.0,rain)*(.65+uv.x*.7);
    world=vec3(mod(movingX+12.0,24.0)-12.0,
      mod(position.y-elapsed*speed,9.0),position.z);
    if(rain>.5)world+=uv.y*vec3(-drift*.025,.18+uv.x*.18,0.0);
  }
  vec3 axis=normalize(vec3(-.65,.95,.55));
  vec3 x=normalize(cross(vec3(0.0,1.0,0.0),axis));
  vec3 y=cross(axis,x);
  lightSpace=vec3(dot(world,x)/22.0,dot(world,y)/22.0,-dot(world,axis)/28.0);
  if(shadowPass>.5){
    gl_Position=vec4(lightSpace,1.0);
    return;
  }
  vec3 delta=world-origin;
  float z=dot(delta,forwardAxis);
  gl_PointSize=clamp(14.0/max(.3,z),1.0,6.0);
  gl_Position=vec4(dot(delta,rightAxis)*lens/aspect,dot(delta,upAxis)*lens,1.0025*z-.20025,z);
}`;

const fragments=`
#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif
precision mediump float;
varying mediump vec3 world, surface;
varying mediump vec2 texturePoint, materialUV;
uniform mediump vec3 origin;
uniform mediump vec3 forwardAxis;
uniform vec3 paint,fogColor,mapFlags;
uniform float roughness, metallic, key, ground, lettering, shading, shadows, fog, gobo, flash, glow, mattePass, objectId, lightingPass;
uniform mediump float shadowPass, precipitation;
varying mediump vec3 lightSpace;
uniform sampler2D signTexture,baseMap,surfaceMap,normalMap,shadowTexture,goboTexture;
uniform vec2 goboTransform, surfaceWeather;
float depthVisibility(vec3 position){
  if(shadows<.5)return 1.0;
  vec3 point=position*.5+.5;
  if(any(lessThan(point,vec3(0.0)))||any(greaterThan(point,vec3(1.0))))return 1.0;
  float occluded=0.0;
  for(int i=0;i<4;i++){
    vec2 p=point.xy+vec2(mod(float(i),2.0)-.5,floor(float(i)/2.0)-.5)/760.0;
    vec2 bytes=texture2D(shadowTexture,p).rg;
    float written=bytes.r+bytes.g/255.0;
    occluded+=step(written+.0015,point.z);
  }
  return 1.0-occluded*.19;
}
vec4 packLight(vec3 lighting){
  float peak=max(lighting.r,max(lighting.g,lighting.b));
  if(peak<.000001)return vec4(0.0);
  float exponent=ceil(log2(peak));
  return vec4(clamp(lighting/exp2(exponent),0.0,1.0),(exponent+128.0)/255.0);
}
float planeDepth(){return max(.1,dot(world-origin,forwardAxis));}
vec4 finish(vec3 color){
  float depth=planeDepth();
  float startHeight=max(0.0,origin.y), endHeight=max(0.0,world.y);
  float span=(endHeight-startHeight)*.28;
  float volume=exp(-startHeight*.28)*(abs(span)<.015?1.0:(1.0-exp(-span))/span);
  float transmittance=exp(-length(world-origin)*fog*volume);
  return vec4(mix(fogColor,color,transmittance),min(.999,log2(1.0+depth)/6.0));
}
void main(){
  if(precipitation>.5){
    if(precipitation>1.5&&length(gl_PointCoord-.5)>.50)discard;
    vec3 tint=precipitation>1.5?vec3(.81,.86,.94):vec3(.45,.56,.68);
    gl_FragColor=finish(tint);
    return;
  }
  if(mattePass>.5){
    if(lettering>.5&&texture2D(signTexture,vec2(texturePoint.x,1.0-texturePoint.y)).a<.5)discard;
    if(mapFlags.x>.5&&texture2D(baseMap,materialUV).a<.42)discard;
    float z=clamp(planeDepth()/80.0,0.0,1.0),major=floor(z*255.0)/255.0;
    gl_FragColor=vec4(major,(z-major)*255.0,objectId/255.0,1.0);
    return;
  }
  if(lettering>.5){
    vec4 ink=texture2D(signTexture,vec2(texturePoint.x,1.0-texturePoint.y));
    if(ink.a<.5)discard;
    gl_FragColor=lightingPass>.5?packLight(lightingPass>2.5?pow(ink.rgb,vec3(2.2)):vec3(0.0)):finish(ink.rgb*(.84+flash));
    return;
  }
  if(shadowPass>.5){
    if(mapFlags.x>.5&&texture2D(baseMap,materialUV).a<.42)discard;
    float d=lightSpace.z*.5+.5, major=floor(d*255.0)/255.0;
    gl_FragColor=vec4(major,(d-major)*255.0,0.0,1.0);
    return;
  }
  vec3 n=normalize(surface);
  if(!gl_FrontFacing)n=-n;
#ifdef GL_OES_standard_derivatives
  if(mapFlags.z>.5){
    vec3 dx=dFdx(world),dy=dFdy(world);
    vec2 ux=dFdx(materialUV),uy=dFdy(materialUV);
    float d=ux.x*uy.y-ux.y*uy.x;
    if(abs(d)>.000001){
      vec3 tangent=normalize((dx*uy.y-dy*ux.y)*sign(d));
      vec3 bitangent=normalize((dy*ux.x-dx*uy.x)*sign(d));
      n=normalize(mat3(tangent,bitangent,n)*(texture2D(normalMap,materialUV).xyz*2.0-1.0));
    }
  }
#endif
  vec3 light=normalize(vec3(-.65,.95,.55));
  vec3 v=normalize(origin-world),h=normalize(light+v);
  float nl=max(0.0,dot(n,light)),nv=max(.001,dot(n,v)),nh=max(0.0,dot(n,h)),vh=max(0.0,dot(v,h));
  vec3 base=paint;
  float rough=roughness, metal=metallic;
  if(mapFlags.x>.5){
    vec4 sampleColor=texture2D(baseMap,materialUV);
    if(sampleColor.a<.42)discard;
    base*=sampleColor.rgb;
  }
  if(mapFlags.y>.5){
    vec4 sampleSurface=texture2D(surfaceMap,materialUV);
    rough*=sampleSurface.g;metal*=sampleSurface.b;
  }
  float cover=surfaceWeather.x*smoothstep(.28,.78,n.y)*
    (.72+.28*sin(world.x*9.3+world.z*8.2)*sin(world.z*7.1));
  if(surfaceWeather.y>.5){
    base=mix(base,vec3(.79,.86,.93),cover);
    rough=mix(rough,.85,cover);
    metal*=1.0-cover;
  }else{
    base*=1.0-cover*.35;
    rough=mix(rough,.17,cover);
  }
  vec3 film=pow(max(base,vec3(0.0)),vec3(2.2));
  float r=max(.055,rough), a=r*r, a2=a*a;
  float denominator=nh*nh*(a2-1.0)+1.0;
  float D=a2/max(.001,3.14159*denominator*denominator);
  float k=(r+1.0)*(r+1.0)/8.0;
  float visibility=nv/(nv*(1.0-k)+k)*nl/max(.001,nl*(1.0-k)+k);
  vec3 F=mix(vec3(.04),film,metal);
  F=F+(1.0-F)*pow(1.0-vh,5.0);
  vec2 beam=world.xz+vec2(world.y*.684,-world.y*.579);
  float pattern=1.0;
  if(gobo>.5&&gobo<1.5){
    vec2 panes=abs(fract(beam*.54)-.5);
    pattern=mix(.20,1.0,1.0-smoothstep(.42,.48,max(panes.x,panes.y)));
  }else if(gobo>3.5){
    float c=cos(goboTransform.y),s=sin(goboTransform.y);
    vec2 uv=(mat2(c,-s,s,c)*beam)/goboTransform.x+.5;
    if(any(lessThan(uv,vec2(0.0)))||any(greaterThan(uv,vec2(1.0))))pattern=.18;
    else{
      vec4 ink=texture2D(goboTexture,uv);
      pattern=mix(.18,1.0,dot(ink.rgb,vec3(.2126,.7152,.0722))*ink.a);
    }
  }else if(gobo>2.5){
    vec2 leaf=sin(beam*vec2(5.3,3.7)+cos(beam.yx*vec2(4.7,2.1)));
    pattern=mix(.19,1.0,smoothstep(-.20,.22,leaf.x*leaf.y));
  }else if(gobo>1.5)pattern=mix(.18,1.0,smoothstep(.31,.46,fract(beam.x*.83+beam.y*.31)));
  vec3 ambient=film*.30;
  vec3 direct=depthVisibility(lightSpace)*pattern*(key+flash)*nl*2.1*((1.0-F)*(1.0-metal)*film/3.14159
    +D*visibility*F/max(.01,4.0*nv*nl));
  if(shading>.5&&shading<1.5){
    float wrap=pow(max(0.0,(dot(n,light)+.45)/1.45),1.6);
    direct+=film*vec3(.72,.25,.16)*wrap*key*.42;
  }else if(shading>1.5){
    float strand=dot(normalize(vec3(.13,1.0,.10)),h);
    direct+=mix(film,vec3(.52,.30,.17),.35)*pow(max(0.0,1.0-strand*strand),36.0)*key*.62;
  }
  vec3 emission=film*glow*2.0;
  if(lightingPass>.5){
    gl_FragColor=packLight(lightingPass<1.5?ambient:lightingPass<2.5?direct:emission);
    return;
  }
  vec3 color=ambient+direct+emission;
  vec3 result=pow(max(vec3(0.0),color),vec3(.4545));
  if(ground>.5){
    vec2 cell=abs(fract(world.xz-.5)-.5);
    float grid=(1.0-smoothstep(.012,.028,min(cell.x,cell.y)))*(.40/(1.0+length(origin-world)*.08));
    result=mix(result,vec3(.72,.78,.84),grid);
  }
  gl_FragColor=finish(result);
}`;

const quadVertex=`
attribute vec2 corner;
varying mediump vec2 tex;
void main(){tex=corner*.5+.5;gl_Position=vec4(corner,0.0,1.0);}
`;
const quadFragment=`
precision mediump float;
varying mediump vec2 tex;
uniform sampler2D picture;
uniform vec2 pixel;
uniform float aperture,focus,bloom,streak,focal,gate,blades,squeeze;
void main(){
  vec4 center=texture2D(picture,tex);
  float depth=exp2(center.a*6.0)-1.0;
  float blurDisk=focal/max(1.0,focus*1000.0-focal)*(focal/max(.7,aperture))*
    abs(depth-focus)/max(.1,depth);
  float radius=aperture>0.0?clamp(blurDisk/(2.0*gate*pixel.x),0.0,13.0):0.0;
  vec3 color=center.rgb, highlights=vec3(0.0);
  if(radius>.25){
    vec3 blur=vec3(0.0);
    for(int i=0;i<8;i++){
      float angle=float(i)*.785398;
      float segments=max(3.0,blades),sector=6.2831853/segments;
      float edge=blades<3.0?1.0:cos(sector*.5)/cos(mod(angle,sector)-sector*.5);
      blur+=texture2D(picture,tex+vec2(cos(angle)/squeeze,sin(angle))*pixel*radius*edge).rgb;
    }
    color=mix(color,blur/8.0,min(.86,radius*.23));
  }
  if(bloom>.0||streak>.0){
    for(int j=1;j<=4;j++){
      float offset=float(j);
      vec3 side=texture2D(picture,tex+vec2(pixel.x*offset*12.0,0.0)).rgb+
        texture2D(picture,tex-vec2(pixel.x*offset*12.0,0.0)).rgb;
      vec3 diagonal=texture2D(picture,tex+pixel*offset*3.5).rgb+
        texture2D(picture,tex-pixel*offset*3.5).rgb;
      highlights+=max(side-vec3(1.3),0.0)*streak*.17+max(diagonal-vec3(1.2),0.0)*bloom*.24;
    }
  }
  gl_FragColor=vec4(color+highlights,1.0);
}
`;

const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);

function interleaved(positions,smooth=false,uv=null,normals=null) {
  const values=[];
  for(let i=0;i<positions.length;i+=9){
    const trio=[positions.slice(i,i+3),positions.slice(i+3,i+6),positions.slice(i+6,i+9)];
    const normal=unit(cross(subtract(trio[1],trio[0]),subtract(trio[2],trio[0])));
    trio.forEach((p,j)=>values.push(...p,...(normals?normals.slice(i+j*3,i+j*3+3):smooth?unit(p):normal),
      ...(uv?uv.slice(i/3*2+j*2,i/3*2+j*2+2):[p[0]+.5,.5-p[1]])));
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
  gl.getExtension('OES_standard_derivatives');
  function link(vertexSource,fragmentSource){
  const program=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error('Studio could not compile the 3D shader. '+gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Studio could not link the 3D renderer. '+gl.getProgramInfoLog(program));
  return program;
  }
  const program=link(vertices,fragments),post=link(quadVertex,quadFragment);
  const imageTarget=gl.createTexture(), framebuffer=gl.createFramebuffer(), depthBuffer=gl.createRenderbuffer();
  const shadowTarget=gl.createTexture(), shadowBuffer=gl.createFramebuffer(), shadowDepth=gl.createRenderbuffer();
  const shadowSize=1024;
  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(gl.TEXTURE_2D,shadowTarget);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,shadowSize,shadowSize,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,shadowBuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,shadowTarget,0);
  gl.bindRenderbuffer(gl.RENDERBUFFER,shadowDepth);
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,shadowSize,shadowSize);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,shadowDepth);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  const quad=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,quad);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  let targetWidth,targetHeight;
  function bindTarget(){
    gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    if(targetWidth===canvas.width&&targetHeight===canvas.height)return;
    targetWidth=canvas.width;targetHeight=canvas.height;
    gl.bindTexture(gl.TEXTURE_2D,imageTarget);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,targetWidth,targetHeight,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,imageTarget,0);
    gl.bindRenderbuffer(gl.RENDERBUFFER,depthBuffer);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,targetWidth,targetHeight);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depthBuffer);
  }
  const uniform=Object.fromEntries(['origin','rightAxis','upAxis','forwardAxis','offset','scale','rotation',
    'lens','aspect','paint','roughness','metallic','key','ground','lettering','signTexture',
    'shading','shadowPass','shadows','shadowTexture','fog','fogColor','gobo','flash','glow','baseMap','surfaceMap','normalMap','mapFlags','mattePass','objectId','weatherClock','precipitation','goboTexture','goboTransform','lightingPass','surfaceWeather']
    .map(name=>[name,gl.getUniformLocation(program,name)]));
  const position=gl.getAttribLocation(program,'position'),normal=gl.getAttribLocation(program,'normal');
  const uv=gl.getAttribLocation(program,'uv'),corner=gl.getAttribLocation(post,'corner');
  const postUniform=Object.fromEntries(['picture','pixel','aperture','focus','bloom','streak','focal','gate','blades','squeeze'].map(name=>[name,gl.getUniformLocation(post,name)]));
  function upload(data,bottom=-.5){
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    return {buffer,count:data.length/8,bottom};
  }
  const built=Object.fromEntries(Object.entries(primitives()).map(([kind,data])=>[kind,upload(data)]));
  const sparkMesh=built.box;
  function drops(rain){
    const points=[];
    for(let i=0;i<1000;i++){
      const x=((i*439+67)%1003)/1003*24-12, y=((i*593+91)%1009)/1009*9,
        z=((i*577+539)%1013)/1013*24-12, seed=(i*127%233)/233;
      points.push(x,y,z,0,1,0,seed,0);
      if(rain)points.push(x,y,z,0,1,0,seed,1);
    }
    return upload(new Float32Array(points));
  }
  const rainMesh=drops(true),snowMesh=drops(false);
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
  function signTexture(object){
    const text=object.lettering??'',type=object.typography??{},key=JSON.stringify([text,type]);
    if(signs.has(key))return signs.get(key);
    const sheet=document.createElement('canvas');
    sheet.width=512;sheet.height=256;
    const c=sheet.getContext('2d');
    c.fillStyle=type.ink??'#faf3d8';
    const size=type.size??106;
    c.font=(type.italic?'italic ':'')+(type.weight??700)+' '+size+'px '+(type.font??'sans-serif');
    c.textAlign=type.align??'center';c.textBaseline='middle';
    const x=c.textAlign==='left'?26:c.textAlign==='right'?486:256;
    const lines=text.split('|').slice(0,4);
    lines.forEach((line,i)=>{
      const y=128+(i-(lines.length-1)/2)*size*(type.leading??1.05);
      if(type.tracking){
        const count=[...line],width=count.reduce((n,cx)=>n+c.measureText(cx).width,0)+Math.max(0,count.length-1)*type.tracking;
        c.save();c.translate(x,y);c.scale(Math.min(1,458/Math.max(1,width)),1);
        let cursor=c.textAlign==='center'?-width/2:c.textAlign==='right'?-width:0;
        c.textAlign='left';
        for(const glyph of count){c.fillText(glyph,cursor,0);cursor+=c.measureText(glyph).width+type.tracking;}
        c.restore();
      }else c.fillText(line,x,y,458);
    });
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
    signs.set(key,texture);
    return texture;
  }
  const maps=new WeakMap(),rigBuffers=new WeakMap();
  function materialMap(url){
    const image=textureImage(url);
    if(!image)return null;
    if(maps.has(image))return maps.get(image);
    const texture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    maps.set(image,texture);
    return texture;
  }
  function draw(shape,style,offset,scale,rotation,{ground=0,lettering=false,glow=0,topology=gl.TRIANGLES,count=shape.count}={}){
    gl.bindBuffer(gl.ARRAY_BUFFER,shape.buffer);
    gl.vertexAttribPointer(position,3,gl.FLOAT,false,32,0);
    gl.vertexAttribPointer(normal,3,gl.FLOAT,false,32,12);
    gl.vertexAttribPointer(uv,2,gl.FLOAT,false,32,24);
    gl.uniform3fv(uniform.offset,offset);gl.uniform3fv(uniform.scale,scale);
    gl.uniform1f(uniform.rotation,rotation*Math.PI/180);
    gl.uniform3fv(uniform.paint,style.base??rgb(style.color));
    gl.uniform1f(uniform.roughness,style.roughness);
    gl.uniform1f(uniform.metallic,style.metallic);
    gl.uniform1f(uniform.ground,ground);
    gl.uniform1f(uniform.lettering,Number(lettering));
    gl.uniform1f(uniform.shading,style.shading==='skin'?1:style.shading==='hair'?2:0);
    gl.uniform1f(uniform.glow,glow);
    gl.activeTexture(gl.TEXTURE0);
    const empty=signTexture({});
    gl.bindTexture(gl.TEXTURE_2D,lettering?signTexture(style):empty);
    const flags=['baseMap','surfaceMap','normalMap'].map((key,i)=>{
      gl.activeTexture(gl.TEXTURE1+i);
      const texture=materialMap(style[key]);
      gl.bindTexture(gl.TEXTURE_2D,texture||empty);
      return Number(!!texture);
    });
    gl.uniform3fv(uniform.mapFlags,flags);
    gl.drawArrays(topology,0,count);
  }
  function posed(object,time){
    if(!object.rig)return [{mesh:geometry(object),style:object}];
    const poseTime=Math.max(0,time-(object.clipStart??0))*(object.clipRate??1);
    let cached=rigBuffers.get(object.rig);
    if(!cached){
      cached={meshes:[]};
      rigBuffers.set(object.rig,cached);
    }
    const key=JSON.stringify([object.clip??-1,object.clip>=0?poseTime:0,object.pose,object.jointRolls,object.morphWeights,object.ik]);
    if(cached.key!==key){
      const parts=poseRig(object.rig,object.clip??-1,poseTime,object.pose,object.jointRolls,object.morphWeights,object.ik);
      parts.forEach((part,i)=>{
        const data=interleaved(part.positions,false,part.uv,part.normals), mesh=cached.meshes[i]?.mesh;
        if(mesh){
          gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);
          gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
        }
        cached.meshes[i]={mesh:mesh??upload(data,object.rig.fit.bottom),material:part.material,slot:part.slot};
      });
      cached.key=key;
    }
    return cached.meshes.map(({mesh,material,slot})=>({mesh,style:material?{...object,...material,
      shading:object.materialStyles?.[slot]??object.shading,base:material.base.slice(0,3),baseMap:object.baseMap??material.baseMap,
      surfaceMap:object.surfaceMap??material.surfaceMap,normalMap:object.normalMap??material.normalMap}:object}));
  }
  return (stage,{shot,scale,progress,time,effectiveWidth=36},capture=false)=>{
    const matte=capture===true,lighting={ambient:1,direct:2,emission:3}[capture]??0;
    const camera=shot.camera3d??defaultCamera3D;
    const {origin,forward,right,up,framing}=cameraPose(camera,shot,progress,time);
    gl.activeTexture(gl.TEXTURE0);
    bindTarget();
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.enable(gl.DEPTH_TEST);gl.disable(gl.DITHER);
    gl.clearColor(...(capture?[0,0,0,0]:[...rgb(stage.sky),1]));
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.enableVertexAttribArray(position);gl.enableVertexAttribArray(normal);gl.enableVertexAttribArray(uv);
    gl.uniform3fv(uniform.origin,origin);
    gl.uniform3fv(uniform.forwardAxis,forward);
    gl.uniform3fv(uniform.rightAxis,right);
    gl.uniform3fv(uniform.upAxis,up);
    const zoom=camera.zoomTo===undefined?1:1+(camera.zoomTo/shot.focal-1)*progress;
    gl.uniform1f(uniform.lens,scale/framing*zoom*(70/36)*(16/9));
    gl.uniform1f(uniform.aspect,16/9);
    gl.uniform1f(uniform.key,stage.light/100);
    gl.uniform1f(uniform.fog,(stage.atmosphere?.density??0)/190);
    gl.uniform3fv(uniform.fogColor,rgb(stage.atmosphere?.color??stage.sky));
    gl.activeTexture(gl.TEXTURE5);
    const pattern=stage.gobo==='image'?materialMap(stage.goboImage):null;
    gl.bindTexture(gl.TEXTURE_2D,pattern??signTexture({}));
    gl.uniform1i(uniform.goboTexture,5);
    gl.uniform2f(uniform.goboTransform,stage.goboScale??4,(stage.goboRotation??0)*Math.PI/180);
    gl.uniform1f(uniform.gobo,stage.gobo==='window'?1:stage.gobo==='blinds'?2:stage.gobo==='foliage'?3:pattern?4:0);
    gl.uniform1f(uniform.flash,stormFlash(stage.storm,time));
    gl.uniform1i(uniform.signTexture,0);
    gl.uniform1f(uniform.mattePass,Number(matte));
    gl.uniform1f(uniform.lightingPass,lighting);
    gl.uniform1f(uniform.precipitation,0);
    const weather=stage.precipitation, cover=weather?.kind&&weather.kind!=='none'?
      (weather.accumulation??0)/100*Math.min(1,time*weather.amount/850):0;
    gl.uniform2f(uniform.surfaceWeather,cover,weather?.kind==='snow'?1:0);
    ['baseMap','surfaceMap','normalMap'].forEach((name,i)=>gl.uniform1i(uniform[name],i+1));
    gl.uniform1i(uniform.shadowTexture,4);
    const prepared=[];
    for(const [index,object] of stage.objects.entries()){
      const parts=posed(object,time), dimensions=[object.width,object.height,object.depth];
      const [x,y,z]=object.drop?[object.x,objectElevation(object,time),object.z]:motionPosition(stage,object,time);
      for(const {mesh,style} of parts){
        const position=[x,y-mesh.bottom*object.height,z];
        prepared.push({mesh,style,position,dimensions,object,index});
      }
    }
    if(stage.shadows&&!matte){
      gl.bindFramebuffer(gl.FRAMEBUFFER,shadowBuffer);
      gl.viewport(0,0,shadowSize,shadowSize);
      gl.clearColor(1,1,0,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D,signTexture({}));
      gl.uniform1f(uniform.shadowPass,1);gl.uniform1f(uniform.shadows,0);gl.uniform1f(uniform.lightingPass,0);
      for(const {mesh,style,position,dimensions,object} of prepared)draw(mesh,style,position,dimensions,object.rotation);
      gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
      gl.viewport(0,0,canvas.width,canvas.height);
    }
    gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,shadowTarget);
    gl.uniform1f(uniform.shadowPass,0);gl.uniform1f(uniform.shadows,Number(!!stage.shadows));gl.uniform1f(uniform.lightingPass,lighting);
    gl.uniform1f(uniform.objectId,0);
    draw(built.floor,{color:stage.floor,roughness:1,metallic:0},[0,-.013,0],[1,1,1],0,{ground:1});
    for(const {mesh,style,position,dimensions,object,index} of prepared){
      gl.uniform1f(uniform.objectId,index+1);
      draw(mesh,style,position,dimensions,object.rotation);
      if(object.kind==='sign')draw(built.sign,object,position,dimensions,object.rotation,{lettering:true});
    }

    for(const object of matte?[]:stage.objects){
      const [x,y,z]=motionPosition(stage,object,time);
      const effect=object.power, t=time-(effect?.start??0), power=effect?.kind!=='none'&&effect&&t>=0&&t<effect.duration;
      const spark={color:effect?.color??'#7ddcff',roughness:.4,metallic:0};
      if(power){
        const f=t/effect.duration, radius=effect.radius??1.5, center=[x,y+object.height*.55,z];
        const speed=effect.speed??3, progress=1-Math.pow(1-f,3);
        const bead=(point,size=.13,glow=1.7)=>draw(sparkMesh,spark,point,[size,size,size],0,{glow});
        if(effect.kind==='strength'){
          draw(built.box,spark,[x+object.width*.55,y+.42+radius*progress,z+.4],[.55,.35,.42],0,{glow:1.4});
        }else if(effect.kind==='shield'||effect.kind==='solar'){
          for(let i=0;i<36;i++){
            const angle=i*Math.PI/18, r=radius*progress;
            if(effect.kind==='shield'){
              const a=Math.cos(angle)*r,b=Math.sin(angle)*r;
              bead([center[0]+a,center[1]+b,z],.12);
              bead([center[0]+a,center[1],z+b],.12);
              bead([center[0],center[1]+a,z+b],.12);
            }else{
              const beam=Math.floor(i/3)*Math.PI/6, distance=r*(.43+(i%3)*.24);
              bead([x+Math.cos(beam)*distance,center[1]+distance*(.14+Math.sin(beam)*.25),z+Math.sin(beam)*distance],
                .12+(i%3)*.025,2.8);
            }
          }
        }else if(effect.kind==='speed'||effect.kind==='flight'){
          const angle=object.rotation*Math.PI/180, length=Math.min(24,speed*effect.duration);
          for(let i=0;i<18;i++){
            const u=Math.max(0,f-i*.024),distance=length*u;
            const height=effect.kind==='flight'?radius*Math.sin(Math.PI*u*.5):0;
            bead([center[0]+Math.sin(angle)*distance,center[1]+height,z+Math.cos(angle)*distance],
              .14*(1-i/24),2.2*(1-i/20));
          }
        }else{
          const ring=effect.kind==='impact', orbit=effect.kind==='orbit';
          for(let i=0;i<(ring?24:12);i++){
            const angle=i*Math.PI/(ring?12:6)+t*(orbit?4:1);
            const spread=ring?.3+f*radius*2:object.width*.6+.28;
            const size=(ring?.18:.14)*(1-f*.7);
            const height=ring?.12:object.height*(.48+Math.sin(angle*2+t)*.35);
            bead([x+Math.cos(angle)*spread,y+height,z+Math.sin(angle)*spread],size,1.5*(1-f));
          }
        }
      }
      if(object.motion?.trail&&time>object.motion.start){
        for(let i=1;i<=9;i++){
          const past=Math.max(object.motion.start,time-i*.035),old=motionPosition(stage,object,past);
          if(Math.hypot(old[0]-x,old[1]-y,old[2]-z)<i*.018)continue;
          const d=.03+(10-i)*.012;
          draw(sparkMesh,spark,[old[0],old[1]+object.height*.35,old[2]],[d,d,d],0,{glow:(10-i)*.3});
        }
      }
    }
    if(!capture&&stage.precipitation?.amount>0&&['rain','snow'].includes(stage.precipitation.kind)){
      const rain=stage.precipitation.kind==='rain', mesh=rain?rainMesh:snowMesh;
      const count=Math.round(stage.precipitation.amount*10)*(rain?2:1);
      gl.uniform1f(uniform.precipitation,rain?1:2);
      gl.uniform2f(uniform.weatherClock,time,stage.precipitation.wind*.045);
      draw(mesh,{color:'#c7d9ef',metallic:0,roughness:1},[0,0,0],[1,1,1],0,{topology:rain?gl.LINES:gl.POINTS,count});
      gl.uniform1f(uniform.precipitation,0);
    }
    if(capture){
      const width=canvas.width,height=canvas.height,data=new Uint8Array(width*height*4);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      return {width,height,data};
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(post);
    for(const attr of [position,normal,uv])gl.disableVertexAttribArray(attr);
    gl.bindBuffer(gl.ARRAY_BUFFER,quad);
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner,2,gl.FLOAT,false,0,0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,imageTarget);
    gl.uniform1i(postUniform.picture,0);
    gl.uniform2f(postUniform.pixel,1/canvas.width,1/canvas.height);
    gl.uniform1f(postUniform.aperture,camera.aperture??0);
    gl.uniform1f(postUniform.focal,shot.focal*zoom);
    gl.uniform1f(postUniform.gate,effectiveWidth);
    const focusObject=stage.objects.find(object=>object.id===camera.focusObject);
    let distance=(camera.focusNear??7)+((camera.focusFar??7)-(camera.focusNear??7))*progress;
    if(focusObject){
      const target=motionPosition(stage,focusObject,time);
      target[1]+=focusObject.height*.5;
      distance=Math.max(.2,dot(subtract(target,origin),forward));
    }
    gl.uniform1f(postUniform.focus,distance);
    gl.uniform1f(postUniform.blades,camera.blades??0);
    gl.uniform1f(postUniform.squeeze,shot.squeeze??1);
    gl.uniform1f(postUniform.bloom,(stage.bloom??0)/100);
    gl.uniform1f(postUniform.streak,(stage.streak??0)/100);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    gl.disableVertexAttribArray(corner);
  };
}

export function renderStage3D(stage,view,width=1280,height=720,capture=false) {
  if(!viewport){
    viewport=document.createElement('canvas');
    viewport.addEventListener('webglcontextlost',event=>{event.preventDefault();renderer=null;});
  }
  if(viewport.width!==width)viewport.width=width;
  if(viewport.height!==height)viewport.height=height;
  renderer??=createRenderer(viewport);
  const data=renderer(stage,view,capture);
  return capture?data:viewport;
}
