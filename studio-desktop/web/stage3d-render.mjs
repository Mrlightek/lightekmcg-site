import {fiberInterleaved,groomScale} from './hair-render.mjs';
import {frameStage} from './frame-links.mjs';
import {eyeCameraViews,eyeWindow} from './stage-eye-state.mjs';
import {modelAtCameraDetail} from './model-camera-detail.mjs';
import {preparedStageMesh,preparedStageArtwork} from './stage-mesh-preparation.mjs';
import {stageSparks} from './stage3d-effects.mjs';
import {defaultCamera3D} from './stage3d-project.mjs';
import {cameraStageProjection,subtract,dot} from './stage3d-cinema.mjs';
import {stageObjectRotation,stageObjectPosition,stormFlash} from './stage3d-motion.mjs';
import {poseRigForObject,textureImage} from './stage3d-assets.mjs';

import {interleaved,makeSignArtwork,primitives,rgb} from './stage3d-geometry.mjs';

const vertices=`
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
uniform mediump vec3 origin;
uniform mediump vec3 studioKey;
uniform vec3 rightAxis, upAxis, offset, scale;
uniform vec2 weatherClock;
uniform mediump vec3 forwardAxis;
uniform float rotation, lens, aspect, nearClip;
uniform mediump float shadowPass, precipitation, surfaceType, coastalLight;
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
  vec3 point=position*scale;
  if(coastalLight>.5&&surfaceType>.5&&surfaceType<1.5){
    // Continue each silver curl into the scalp under the cloth hem.
    float root=1.-smoothstep(.0,.38,uv.y);
    point.xz*=1.-.23*root;
    point.y+=.023*root;
    float strand=sin(uv.x*12.56637+sin(uv.y*6.28));
    point+=normal*(.0021*strand+.002*sin(uv.y*11.))*(1.-root);
  }
  highp vec3 modelPoint=rotateAroundY(point)+offset;
  world=modelPoint;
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
  vec3 axis=normalize(studioKey);
  vec3 x=normalize(cross(vec3(0.0,1.0,0.0),axis));
  vec3 y=cross(axis,x);
  lightSpace=vec3(dot(world,x)/22.0,dot(world,y)/22.0,-dot(world,axis)/28.0);
  if(shadowPass>.5){
    gl_Position=vec4(lightSpace,1.0);
    return;
  }
  // Do not subtract a distant camera origin in varying (mediump) precision.
  highp vec3 projected=precipitation>.5?world:modelPoint;
  highp vec3 eye=origin;
  highp vec3 delta=projected-eye;
  float z=dot(delta,forwardAxis);
  gl_PointSize=clamp(14.0/max(.3,z),1.0,6.0);
  gl_Position=vec4(dot(delta,rightAxis)*lens/aspect,dot(delta,upAxis)*lens,(1.0+2.0*nearClip/(80.0-nearClip))*z-160.0*nearClip/(80.0-nearClip),z);
}`;

const fragments=`
#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif
precision mediump float;
varying mediump vec3 world, surface;
varying mediump vec2 texturePoint, materialUV;
uniform mediump vec3 origin;
uniform mediump vec3 studioKey;
uniform mediump vec3 forwardAxis;
uniform vec3 paint,fogColor,mapFlags;
uniform float rimGain,coastalLight;
uniform vec2 weaveRepeat;
uniform float oralOpening, surfaceType, traceUnlit, roughness, metallic, key, ground, lettering, shading, shadows, fog, gobo, flash, glow, mattePass, objectId, lightingPass;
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
  float transmittance=exp(-length(world-origin)*(1.0-.91*coastalLight)*fog*volume);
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
  vec3 fiberTangent=normalize(vec3(.13,1.0,.10));
  if(!gl_FrontFacing)n=-n;
#ifdef GL_OES_standard_derivatives
  if(mapFlags.z>.5||surfaceType>5.5){
    vec3 dx=dFdx(world),dy=dFdy(world);
    vec2 ux=dFdx(materialUV),uy=dFdy(materialUV);
    float d=ux.x*uy.y-ux.y*uy.x;
    if(surfaceType>5.5){
      vec3 iso=dx*uy.y-dy*ux.y;
      if(dot(iso,iso)>1e-16){
        vec3 b=cross(n,iso);
        if(dot(b,b)>1e-16){
          fiberTangent=normalize(b);
          if(dot(fiberTangent,dx*ux.y+dy*uy.y)<0.0)fiberTangent=-fiberTangent;
        }
      }
    }
    if(abs(d)>.000001){
      vec3 tangent=normalize((dx*uy.y-dy*ux.y)*sign(d));
      vec3 bitangent=normalize((dy*ux.x-dx*uy.x)*sign(d));
      if(surfaceType<5.5)fiberTangent=bitangent;
      vec2 chart=materialUV;
      if(surfaceType>1.5&&surfaceType<3.5){
        // Authored UV chart size divided by the physical tile length.
        chart=fract(materialUV*weaveRepeat);
      }
      if(mapFlags.z>.5)n=normalize(mat3(tangent,bitangent,n)*(texture2D(normalMap,chart).xyz*2.0-1.0));
    }
  }
#endif
  vec3 light=normalize(studioKey);
  vec3 v=normalize(origin-world),h=normalize(light+v);
  float nl=max(0.0,dot(n,light)),nv=max(.001,dot(n,v)),nh=max(0.0,dot(n,h)),vh=max(0.0,dot(v,h));
  vec3 base=paint;
  float density=1.0;
  float rough=roughness, metal=metallic;
  if(mapFlags.x>.5){
    vec4 sampleColor=texture2D(baseMap,materialUV);
    if(sampleColor.a<.42)discard;
    density=sampleColor.a;
    base*=sampleColor.rgb;
  }
  if(oralOpening>=0.0){
    float x=2.0*materialUV.x-1.0, y=materialUV.y;
    float edge=1.0-smoothstep(.55,.95,abs(x));
    float tongue=smoothstep(.58,.96,y-.18*x*x);
    float margin=.23-.08*x*x+.012*cos(x*32.0);
    float enamel=(1.0-smoothstep(margin-.025,margin+.025,y))*edge*smoothstep(.06,.28,oralOpening);
    base=mix(vec3(.12,.027,.035),vec3(.62,.18,.19),tongue*edge);
    base=mix(base,vec3(.91,.76,.61)*(.64+.36*smoothstep(0.,.16,y)),enamel);
  }
  if(traceUnlit>.5){
    gl_FragColor=lightingPass>.5?packLight(lightingPass>2.5?pow(base,vec3(2.2)):vec3(0.0)):vec4(base,min(.999,log2(1.0+planeDepth())/6.0));
    return;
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
  bool textile=surfaceType>1.5&&surfaceType<3.5;
  vec3 F=mix(vec3(textile?.012:.04),film,metal);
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
    float edge=pow(1.0-clamp(nv,0.0,1.0),2.35);
    float rimLight=max(0.0,dot(n,normalize(vec3(-.9,.3,-.48))));
    direct+=vec3(1.0,.38,.12)*edge*rimLight*rimGain;
    ambient+=film*rimGain*.14;
  }else if(shading>1.5||surfaceType>5.5){
    float strand=dot(fiberTangent,h);
    if(surfaceType>5.5){
      // Longitudinal reflection and pigmented internal transmission.
      // This is an energy-bounded raster approximation, not a path tracer.
      float primary=exp(-pow((strand-.075)/mix(.105,.22,r),2.0));
      float secondary=exp(-pow((strand+.16)/mix(.23,.40,r),2.0));
      float fresnel=.046+.954*pow(1.0-vh,5.0);
      float wrap=sqrt(max(0.0,1.0-pow(dot(fiberTangent,light),2.0)));
      vec3 attenuation=pow(max(film,vec3(.001)),vec3(.65));
      float visible=depthVisibility(lightSpace)*pattern*(key+flash);
      // Cylindrical azimuthal response distinguishes lit curl crests
      // from the recessed neighboring locks; roughness controls the lobe.
      float azimuth=sqrt(max(0.0,nl*nv));
      direct=visible*wrap*(film*(.16+.44*nl)+
        vec3(.99,.93,.84)*primary*(.04+.16*fresnel)*(.28+.72*azimuth)+
        attenuation*secondary*.14*(.35+.65*azimuth));
      ambient=film*.22+attenuation*.021;
    }else direct+=mix(film,vec3(.52,.30,.17),.35)*pow(max(0.0,1.0-strand*strand),36.0)*key*.62;
  }
  if(surfaceType>.5&&surfaceType<1.5){
    float band=pow(max(0.0,1.0-abs(dot(h,normalize(vec3(.16,1.0,.08))))),4.0);
    float strength=clamp(.752+key*(.39*sqrt(nl)+.09*band)+.30*(density-.90),.705,1.0);
    vec3 silver=base*vec3(1.0,.861,.765);
    ambient=pow(silver*.68,vec3(2.2));
    direct=pow(silver*strength,vec3(2.2))-ambient;
  }
  if(textile){
    float sheen=surfaceType>2.5?.30:.12;
    direct+=film*sheen*key*pow(1.0-nv,3.0)*nl;
  }
  if(surfaceType>3.5&&surfaceType<4.5){
    float thin=pow(1.0-nv,2.2);
    direct+=key*film*vec3(.68,.34,.19)*(.14+thin*.43)*max(.1,.72-nl);
  }
  if(surfaceType>4.5&&surfaceType<5.5){
    // Stabilize the warm skin ramp in display space. Leave pigment and
    // neutral highlights free to vary outside the skin hue interval.
    vec3 rgb=pow(max(vec3(0.0),ambient+direct),vec3(.4545));
    float chroma=max(.001,rgb.r-rgb.b);
    float hue=(rgb.g-rgb.b)/chroma;
    float skin=smoothstep(.06,.19,hue)*(1.0-smoothstep(.51,.69,hue));
    float target=.319+.032*clamp((hue-.32)*6.0,-1.0,1.0);
    rgb.g=mix(rgb.g,rgb.b+target*chroma,skin);
    direct=pow(rgb,vec3(2.2))-ambient;
  }
  if(coastalLight>.5){
    if(objectId<.5&&world.z< -1.32)discard;
    float edge=pow(1.-clamp(nv,0.,1.),2.4);
    vec3 amber=vec3(1.,.45,.16);
    float back=max(0.,dot(n,normalize(vec3(-.85,.4,-.38))));
    direct+=rimGain*edge*(amber*back*1.26+vec3(.12,.34,.54)*max(0.,n.x)*.43);
    if(surfaceType>4.5&&surfaceType<5.5){
      direct+=film*vec3(.23,.08,.025)*(1.-nl)+vec3(.065,.035,.017)*pow(nh,28.)*nl;
    }
    if(surfaceType>.5&&surfaceType<1.5){
      float hLine=sin(materialUV.x*154.+sin(materialUV.y*19.)*.7);
      float clump=.5+.5*sin(materialUV.x*41.+sin(materialUV.y*8.)*1.2);
      vec3 cool=vec3(.26,.225,.27);
      vec3 pearl=vec3(.95,.83,.72);
      vec3 fibre=mix(cool,pearl,.12+.69*sqrt(nl)+.16*clump+.06*hLine);
      float roots=smoothstep(.04,.40,materialUV.y);
      float strands=sin(materialUV.x*138.+sin(materialUV.y*13.)*.76);
      float shade=(.29+.71*roots)*(.79+.15*clump+.085*strands+.06*hLine);
      direct=mix(direct+ambient,fibre,.74)*shade-ambient;
      direct+=vec3(.12,.14,.19)*pow(nh,9.)*roots;
    }
  }
  vec3 emission=film*glow*2.0;
  if(coastalLight>.5&&glow>.0){
    float seam=smoothstep(.91,.98,abs(sin(atan(n.z,n.x)*4.)));
    float rib=.88+.12*cos(world.y*228.);
    ambient=film*.04;
    direct=film*.11*nl;
    emission=mix(vec3(.75,.14,.008),vec3(1.45,.73,.21),pow(nv,2.))*rib*(1.-.88*seam)*glow;
  }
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
uniform float coast,clockTime,pan;
uniform vec3 skyTint;
float disk(vec2 p,float r,float softness){
  return 1.0-smoothstep(r-softness,r+softness,length(p));
}
vec3 coastline(vec2 p){
  float day=smoothstep(.45,.85,skyTint.r);
  float fete=smoothstep(.01,.15,skyTint.r-skyTint.g)*(1.0-day);
  vec3 gold=vec3(1.,.59,.22);
  vec3 haze=mix(mix(vec3(.84,.43,.48),vec3(.96,.2,.43),fete),vec3(1.,.81,.54),day);
  vec3 sky=mix(haze,mix(skyTint,vec3(.18,.58,.68),.86*day),smoothstep(.36,1.04,p.y));
  float x=p.x+pan;
  float sunX=mix(-.325,-.22,day);
  vec2 sun=vec2(x-sunX,p.y-.735);
  sky+=vec3(1.,.8,.52)*(.77*disk(sun,.025+.018*day,.009)+.44*exp(-9.*length(sun)));
  float cloud=sin(x*9.+clockTime*.11)+.32*sin(x*23.);
  sky+=vec3(.18,.09,.035)*(1.-smoothstep(.0,.045,abs(p.y-.64-.022*cloud)));
  vec3 land=mix(vec3(.034,.068,.15),vec3(.065,.27,.26),day);
  for(int i=0;i<3;i++){
    float a=float(i);
    float u=x*(6.+a*3.)+a*5.;
    float ridge=.51-a*.064+.066*sin(u)+.026*cos(u*2.7)+.009*sin(u*7.1);
    sky=mix(sky,mix(land,haze,.56-a*.22),1.-smoothstep(ridge-.015,ridge+.015,p.y));
  }
  float wave=sin(p.y*262.+sin(x*31.)+clockTime*2.)*.5+.5;
  vec3 water=mix(land,vec3(.07,.39,.46),day*.7)+.10*wave;
  water+=gold*exp(-15.*abs(x-sunX))*(.27+.62*wave);
  sky=mix(water,sky,smoothstep(.29,.31,p.y));
  // Out-of-focus lights on two hanging strings, staggered across the bay.
  for(int i=0;i<2;i++){
    float row=float(i);
    float u=(x+row*.044)*(9.+row*4.);
    float cell=floor(u);
    float seed=fract(sin(cell*71.7+row)*837.7);
    vec2 d=vec2((fract(u)-.5)/(9.+row*4.),p.y-(.91-row*.43+.085*sin(cell*.54+row)+seed*.046));
    float r=.009+seed*.016;
    vec3 bulb=mix(gold,mix(vec3(.15,1.,.96),vec3(1.,.17,.53),step(.45,seed)),fete*step(.21,seed));
    sky+=bulb*(.76-day*.39)*(.83*disk(d,r,.006)+.44*exp(-29.*length(d)));
  }
  // Feathered palm canopy on the near bank.
  for(int j=0;j<3;j++){
    float i=float(j);
    float t=(.45-abs(p.x+.02*pan))*(2.55+i*.53);
    float y=1.115-i*.067-.26*t*t+.06*t+.015*sin(clockTime*.92+t*4.+i)+.05*p.x;
    float dy=y-p.y;
    float leaf=sin(t*99.-dy*43.+dy*dy*126.+i*1.6+1.4*sin(t*24.));
    float span=.115*max(0.,1.-t*t)*(.89+.12*cos(t*29.));
    float blade=smoothstep(-.65,.36,leaf+.5-dy*7.);
    float shade=(1.-smoothstep(.0,.024,max(-dy,dy-span)))*(1.-smoothstep(.7,.95,t));
    sky=mix(sky,land*(.73+.13*leaf),shade*mix(1.,blade,smoothstep(.0,.065,dy))*.82);
  }
  return sky;
}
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
  if(coast>.5){
    vec2 p=vec2((tex.x-.5)*pixel.y/pixel.x,tex.y);
    vec3 sea=coastline(p);
    if(center.a>.997)color=sea;
    // Resolve fine silhouette edges against the procedural sky.
    vec3 neighbors=vec3(0.);
    for(int i=0;i<4;i++){
      vec2 offset=vec2(mod(float(i),2.),floor(float(i)*.5)) * 2.-1.;
      vec4 tap=texture2D(picture,tex+pixel*offset);
      neighbors+=tap.a>.997?sea:tap.rgb;
    }
    color=mix(color,neighbors*.25,.24);
    color*=1.05-.38*dot(p-vec2(0.,.56),p-vec2(0.,.56));
  }
  gl_FragColor=vec4(color+highlights,1.0);
}
`;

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
  // Promote the skin shader and UV interpolation together where WebGL
  // exposes full fragment precision. Retain the original mobile fallback.
  const high=gl.getShaderPrecisionFormat?.(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision>0;
  const precise=source=>high?source.replaceAll('mediump','highp'):source;
  const program=link(precise(vertices),precise(fragments)),post=link(quadVertex,quadFragment);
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
  const uniform=Object.fromEntries(['studioKey','origin','rightAxis','upAxis','forwardAxis','offset','scale','rotation',
    'lens','aspect','nearClip','paint','roughness','metallic','key','ground','lettering','signTexture',
    'coastalLight','rimGain','weaveRepeat','surfaceType','oralOpening','traceUnlit','shading','shadowPass','shadows','shadowTexture','fog','fogColor','gobo','flash','glow','baseMap','surfaceMap','normalMap','mapFlags','mattePass','objectId','weatherClock','precipitation','goboTexture','goboTransform','lightingPass','surfaceWeather']
    .map(name=>[name,gl.getUniformLocation(program,name)]));
  const position=gl.getAttribLocation(program,'position'),normal=gl.getAttribLocation(program,'normal');
  const uv=gl.getAttribLocation(program,'uv'),corner=gl.getAttribLocation(post,'corner');
  const postUniform=Object.fromEntries(['picture','pixel','aperture','focus','bloom','streak','focal','gate','blades','squeeze','coast','skyTint','clockTime','pan'].map(name=>[name,gl.getUniformLocation(post,name)]));
  function upload(data,bottom=-.5){
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    return {buffer,count:data.length/8,bottom};
  }
  const built=Object.fromEntries(Object.entries(primitives()).map(([kind,data])=>[kind,upload(data)]));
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
    const mesh=preparedStageMesh(object);
    if(!mesh)return null;
    if(!imported.has(mesh))imported.set(mesh,upload(mesh.data,mesh.bottom));
    return imported.get(mesh);
  }
  const signs=new Map();
  function signTexture(object){
    const text=object.lettering??'',type=object.typography??{},key=JSON.stringify([text,type]);
    if(signs.has(key))return signs.get(key);
    const sheet=makeSignArtwork(object);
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
  function materialMap(url,artwork){
    const image=artwork??textureImage(url);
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
    gl.uniform1f(uniform.oralOpening,style.oralOpening??-1);
    gl.uniform1f(uniform.roughness,style.roughness);
    gl.uniform1f(uniform.metallic,style.metallic);
    gl.uniform1f(uniform.ground,ground);
    gl.uniform1f(uniform.lettering,Number(lettering));
    gl.uniform1f(uniform.shading,style.shading==='skin'?1:style.shading==='hair'?2:0);
    gl.uniform1f(uniform.glow,glow+(style.emission??0));
    const weave=style.weaveRepeat??[1,1];
    gl.uniform2f(uniform.weaveRepeat,weave[0],weave[1]);
    gl.uniform1f(uniform.surfaceType,({silver:1,linen:2,cotton:3,pinna:4,complexion:5,hair:6})[style.surfaceType]??0);
    gl.uniform1f(uniform.traceUnlit,Number(!!style.traceUnlit));
    gl.activeTexture(gl.TEXTURE0);
    const empty=signTexture({});
    gl.bindTexture(gl.TEXTURE_2D,lettering?signTexture(style):empty);
    const flags=['baseMap','surfaceMap','normalMap'].map((key,i)=>{
      gl.activeTexture(gl.TEXTURE1+i);
      const texture=materialMap(style[key],key==='baseMap'?style.traceMap:key==='normalMap'?style.traceNormal:null);
      gl.bindTexture(gl.TEXTURE_2D,texture||empty);
      return Number(!!texture);
    });
    gl.uniform3fv(uniform.mapFlags,flags);
    gl.drawArrays(topology,0,count);
  }
  function posed(object,time,hairScale=1){
    if(!object.rig){
      const mesh=geometry(object);
      const prepared=preparedStageMesh(object);
      const artwork=preparedStageArtwork(prepared);
      const style=artwork?{...object,base:[1,1,1],traceMap:artwork.canvas,traceNormal:artwork.normal,
        traceUnlit:prepared.mapping.style.light==='reference'}:object;
      return mesh?[{mesh,style}]:[];
    }
    const poseTime=Math.max(0,time-(object.clipStart??0))*(object.clipRate??1);
    let cached=rigBuffers.get(object.rig);
    if(!cached){
      cached={meshes:[]};
      rigBuffers.set(object.rig,cached);
    }
    const key=JSON.stringify([object.clip??-1,object.clip>=0?poseTime:0,object.pose,object.jointRolls,object.morphWeights,object.mouth,object.ik,object.jointYaws,object.filmBlend,object.filmExpressions,object.filmBlend||object.filmExpressions?time:0,object.hairPreview,hairScale]);
    if(cached.key!==key){
      const parts=poseRigForObject(object,time,hairScale,object.hairPreview??'guide');
      parts.forEach((part,i)=>{
        const data=part.fiberMesh?fiberInterleaved(part.fiberMesh):interleaved(part.positions,false,part.uv,part.normals), mesh=cached.meshes[i]?.mesh;
        if(mesh){
          gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);
          gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);mesh.count=data.length/8;
        }
        cached.meshes[i]={mesh:mesh??upload(data,object.rig.fit.bottom),material:part.material,slot:part.slot};
      });
      cached.key=key;
    }
    // Opaque viewport shading would hide the underlying iris. Native Cycles
    // evaluates the refractive interface at render time.
    return cached.meshes.filter(({material})=>material?.optics!=='cornea/1').map(({mesh,material,slot})=>({mesh,style:material?{...object,...material,traceUnlit:material.traceUnlit&&!object.materialStyles?.[slot],
      shading:object.materialStyles?.[slot]??object.shading,base:material.base.slice(0,3),baseMap:object.baseMap??material.baseMap,
      surfaceMap:object.surfaceMap??material.surfaceMap,normalMap:object.normalMap??material.normalMap}:object}));
  }
  return (stage,view,capture=false)=>{
    const {shot,progress,time,effectiveWidth=36}=view;
    const matte=capture===true,lighting={ambient:1,direct:2,emission:3}[capture]??0;
    const camera=shot.camera3d??defaultCamera3D;
    const projection=cameraStageProjection(camera,view,stage);
    const {origin,forward,right,up,lens,zoom}=projection;
    gl.activeTexture(gl.TEXTURE0);
    bindTarget();
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.enable(gl.DEPTH_TEST);gl.disable(gl.DITHER);
    gl.clearColor(...(capture?[0,0,0,0]:[...rgb(stage.sky),1]));
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.enableVertexAttribArray(position);gl.enableVertexAttribArray(normal);gl.enableVertexAttribArray(uv);
    const azimuth=Number.isFinite(stage.keyAzimuth)?stage.keyAzimuth*Math.PI/180:null;
    gl.uniform3fv(uniform.studioKey,azimuth===null?[-.65,.95,.55]:[Math.sin(azimuth),.74,Math.cos(azimuth)]);
    gl.uniform3fv(uniform.origin,origin);
    gl.uniform3fv(uniform.forwardAxis,forward);
    gl.uniform3fv(uniform.rightAxis,right);
    gl.uniform3fv(uniform.upAxis,up);
    gl.uniform1f(uniform.lens,lens);
    // Reserve depth precision for long-lens detail on 16-bit targets.
    gl.uniform1f(uniform.nearClip,camera.precisionDepth===1?Math.max(.1,camera.distance*.44):.1);
    gl.uniform1f(uniform.aspect,16/9);
    const coast=stage.backdrop==='coast'?1:0;
    gl.uniform1f(uniform.coastalLight,coast);
    gl.uniform1f(uniform.key,stage.light/100);
    gl.uniform1f(uniform.rimGain,(stage.rimGain??0)/100);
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
    const prepared=[],hairScale=groomScale(stage.objects);
    for(const [index,object] of stage.objects.entries()){
      if(object.id===projection.attachmentObject)continue;
      const parts=posed(modelAtCameraDetail(stage,object,view,projection),time,hairScale), dimensions=[object.width,object.height,object.depth];
      const [x,y,z]=stageObjectPosition(stage,object,time);
      for(const {mesh,style} of parts){
        const position=[x,y-mesh.bottom*object.height,z];
        prepared.push({mesh,style,position,dimensions,object,index,rotation:stageObjectRotation(object,time)});
      }
    }
    if(stage.shadows&&!matte){
      gl.bindFramebuffer(gl.FRAMEBUFFER,shadowBuffer);
      gl.viewport(0,0,shadowSize,shadowSize);
      gl.clearColor(1,1,0,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D,signTexture({}));
      gl.uniform1f(uniform.shadowPass,1);gl.uniform1f(uniform.shadows,0);gl.uniform1f(uniform.lightingPass,0);
      for(const {mesh,style,position,dimensions,rotation} of prepared)draw(mesh,style,position,dimensions,rotation);
      gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
      gl.viewport(0,0,canvas.width,canvas.height);
    }
    gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,shadowTarget);
    gl.uniform1f(uniform.shadowPass,0);gl.uniform1f(uniform.shadows,Number(!!stage.shadows));gl.uniform1f(uniform.lightingPass,lighting);
    gl.uniform1f(uniform.objectId,0);
    draw(built.floor,{color:stage.floor,roughness:1,metallic:0},[0,-.013,0],[1,1,1],0,{ground:stage.floorGrid===false?0:1});
    for(const {mesh,style,position,dimensions,object,index,rotation} of prepared){
      gl.uniform1f(uniform.objectId,index+1);
      draw(mesh,style,position,dimensions,rotation);
      if(object.kind==='sign')draw(built.sign,object,position,dimensions,rotation,{lettering:true});
    }

    if(!matte)stageSparks(stage,time,(material,point,size,glow)=>draw(built.box,material,point,size,0,{glow}));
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
    gl.uniform1f(postUniform.coast,coast);
    gl.uniform3fv(postUniform.skyTint,rgb(stage.sky));
    gl.uniform1f(postUniform.clockTime,time??0);
    gl.uniform1f(postUniform.pan,forward[0]*.46);
    gl.uniform2f(postUniform.pixel,1/canvas.width,1/canvas.height);
    gl.uniform1f(postUniform.aperture,camera.aperture??0);
    gl.uniform1f(postUniform.focal,view.eye?35*lens/((70/36)*(16/9)):shot.focal*zoom);
    gl.uniform1f(postUniform.gate,effectiveWidth);
    const focusObject=stage.objects.find(object=>object.id===camera.focusObject);
    let distance=(camera.focusNear??7)+((camera.focusFar??7)-(camera.focusNear??7))*progress;
    if(focusObject){
      const target=stageObjectPosition(stage,focusObject,time);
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

function renderStagePass(stage,view,width,height,capture) {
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

const eyesCanvases=[];
function eyeCanvas(index,width,height){
  const canvas=eyesCanvases[index]??(eyesCanvases[index]=document.createElement('canvas'));
  if(canvas.width!==width)canvas.width=width;
  if(canvas.height!==height)canvas.height=height;
  return canvas;
}

function lidPath(ctx,x,y,width,height,open){
  ctx.beginPath();
  if(open>=1){ctx.rect(x,y,width,height);return;}
  const h=height*open/2,middle=y+height/2,edge=h*(.25+.75*open),arc=h*(1+.24*(1-open));
  ctx.moveTo(x,middle-edge);
  ctx.bezierCurveTo(x+width*.28,middle-arc,x+width*.72,middle-arc,x+width,middle-edge);
  ctx.lineTo(x+width,middle+edge);
  ctx.bezierCurveTo(x+width*.72,middle+arc,x+width*.28,middle+arc,x,middle+edge);
  ctx.closePath();
}

export function renderStage3D(stage,view,width=1280,height=720,capture=false){
  stage=frameStage(stage,view.time??0);
  const channels=eyeCameraViews(stage,view);
  if(!channels)return renderStagePass(stage,view,width,height,capture);
  const open=channels.filter(channel=>channel.eye.open>0);
  if(capture){
    if(!open.length)return {width,height,data:new Uint8Array(width*height*4)};
    if(channels.length>1)throw new Error('Choose a single eye for EXR depth and lighting passes.');
    const pass=renderStagePass(stage,open[0],width,height,capture);
    if(open[0].eye.open>=1)return pass;
    const mask=eyeCanvas(2,width,height).getContext('2d',{willReadFrequently:true});
    mask.clearRect(0,0,width,height);
    lidPath(mask,0,0,width,height,open[0].eye.open);
    mask.fillStyle='#fff';mask.fill();
    const alpha=mask.getImageData(0,0,width,height).data;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      if(alpha[((height-1-y)*width+x)*4+3]<128){
        const i=(y*width+x)*4;pass.data.fill(0,i,i+4);
      }
    }
    return pass;
  }
  const result=eyeCanvas(0,width,height),ctx=result.getContext('2d');
  ctx.fillStyle='#000';ctx.fillRect(0,0,width,height);
  const window=eyeWindow(channels);
  const scale=Math.min(width/window.width,height/window.height);
  const paired=channels.length===2;
  const rectangle=eye=>paired?[
    (width-window.width*scale)/2+(eye.x-eye.horizontal/2-window.left)*scale,
    (height-window.height*scale)/2+(window.top-eye.y-eye.vertical/2)*scale,
    eye.horizontal*scale,eye.vertical*scale
  ]:[0,0,width,height];
  const draw=(paint,channel,box)=>{
    paint.save();
    lidPath(paint,...box,channel.eye.open);
    paint.clip();
    paint.drawImage(renderStagePass(stage,channel,width,height,false),...box);
    paint.restore();
  };
  if(!open.length)return result;
  const [primary,secondary]=open,box=rectangle(primary.eye);
  draw(ctx,primary,box);
  if(secondary){
    const paint=eyeCanvas(1,width,height).getContext('2d'),other=rectangle(secondary.eye);
    paint.clearRect(0,0,width,height);
    draw(paint,secondary,other);
    // Keep a crisp central image. Blend over a narrow strip where the
    // secondary eye extends past the primary eye's optical window.
    const [x,,w]=box,[otherX,,otherW]=other;
    const keep='rgba(0,0,0,'+primary.eye.open+')';
    const seam=paint.createLinearGradient(x,0,x+w,0);
    seam.addColorStop(0,otherX<x?'transparent':keep);
    seam.addColorStop(.12,keep);
    seam.addColorStop(.88,keep);
    seam.addColorStop(1,otherX+otherW>x+w?'transparent':keep);
    paint.save();
    paint.globalCompositeOperation='destination-out';
    paint.fillStyle=seam;
    lidPath(paint,...box,primary.eye.open);
    paint.fill();
    paint.restore();
    ctx.drawImage(paint.canvas,0,0);
  }
  return result;
}
