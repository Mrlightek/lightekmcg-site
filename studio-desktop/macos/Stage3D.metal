#include <metal_stdlib>
using namespace metal;

struct Vertex { packed_float3 position; packed_float3 normal; packed_float2 uv; };
struct Stage {
    float4 eyeLens, forwardKey, rightFlash, upFog, fogGobo, goboShadow;
    float4 lens, post, weather;
};
struct Object { float4 offsetAngle, scaleFloor, colorRoughness, material, effects; };
struct Raster { float4 position [[position]]; float3 world, normal; float2 uv; };

float3 turn(float3 point, float angle) {
    float s=sin(angle), c=cos(angle);
    return float3(c*point.x+s*point.z,point.y,-s*point.x+c*point.z);
}
float3 lightAxis() { return normalize(float3(-.65,.95,.55)); }
float3 lightSpace(float3 point) {
    float3 axis=lightAxis(),x=normalize(cross(float3(0,1,0),axis)),y=cross(axis,x);
    return float3(dot(point,x)/22,dot(point,y)/22,.5-dot(point,axis)/56);
}

vertex Raster stageVertex(uint id [[vertex_id]], device const Vertex *mesh [[buffer(0)]],
                          constant Stage &stage [[buffer(1)]], constant Object &object [[buffer(2)]],
                          constant uint &shadow [[buffer(3)]]) {
    Vertex v=mesh[id];
    float3 world=turn(float3(v.position)*object.scaleFloor.xyz,object.offsetAngle.w)+object.offsetAngle.xyz;
    float3 normal=normalize(turn(float3(v.normal)/max(object.scaleFloor.xyz,float3(.0001)),object.offsetAngle.w));
    float3 p=world-stage.eyeLens.xyz;
    float z=dot(p,stage.forwardKey.xyz);
    float4 clip=float4(dot(p,stage.rightFlash.xyz)*stage.eyeLens.w/(16.0/9.0),
                       dot(p,stage.upFog.xyz)*stage.eyeLens.w,1.00125*z-.100125,z);
    return {shadow!=0?float4(lightSpace(world),1):clip,world,normal,float2(v.uv)};
}

constexpr sampler sampleMap(coord::normalized,address::clamp_to_edge,filter::linear);
constexpr sampler compareShadow(coord::normalized,address::clamp_to_edge,filter::linear,compare_func::less_equal);

fragment void stageShadow(Raster in [[stage_in]], constant uint &maps [[buffer(4)]],
                          texture2d<float> baseMap [[texture(0)]]) {
    if((maps&1u)!=0 && baseMap.sample(sampleMap,in.uv).a<.42)discard_fragment();
}

fragment float4 stageSurface(Raster in [[stage_in]], constant Stage &stage [[buffer(1)]],
                             constant Object &obj [[buffer(2)]], constant uint &maps [[buffer(4)]],
                             texture2d<float> baseMap [[texture(0)]], texture2d<float> surfaceMap [[texture(1)]],
                             texture2d<float> normalMap [[texture(2)]], texture2d<float> ink [[texture(3)]],
                             texture2d<float> gobo [[texture(4)]], depth2d<float> shadow [[texture(5)]],
                             bool isFront [[front_facing]]) {
    float3 view=stage.eyeLens.xyz-in.world;
    float plane=dot(in.world-stage.eyeLens.xyz,stage.forwardKey.xyz);
    float opacity=clamp(log2(1.0+max(0.0,plane))/6.0,0.0,1.0);
    float3 n=normalize(in.normal)*(isFront?1.0:-1.0),base=obj.colorRoughness.rgb;
    float height=max(0.0,stage.eyeLens.y),span=(max(0.0,in.world.y)-height)*.28;
    float volume=exp(-height*.28)*(abs(span)<.015?1.0:(1.0-exp(-span))/span);
    float transmittance=exp(-length(view)*stage.upFog.w*volume);
    if(obj.effects.x>.5 && obj.effects.x<1.5)return float4(mix(stage.fogGobo.rgb,base,transmittance),opacity);
    float rough=obj.colorRoughness.w, metalness=obj.material.x;
    if((maps&1u)!=0){
        float4 pixel=baseMap.sample(sampleMap,in.uv);
        if(pixel.a<.42)discard_fragment();
        base*=pixel.rgb;
    }
    if(obj.effects.x>1.5)return float4(base,opacity);
    if((maps&2u)!=0){
        float4 pixel=surfaceMap.sample(sampleMap,in.uv);
        rough*=pixel.g;metalness*=pixel.b;
    }
    if((maps&4u)!=0){
        float3 dp=dfdx(in.world), dq=dfdy(in.world);
        float2 du=dfdx(in.uv), dv=dfdy(in.uv);
        float3 t=dp*dv.y-dq*du.y, b=dq*du.x-dp*dv.x;
        float denom=max(dot(t,t),dot(b,b));
        if(denom>1e-12){
            float handedness=obj.effects.y>.5 && du.x*dv.y-du.y*dv.x<0.0?-1.0:1.0;
            float inv=rsqrt(denom)*handedness;
            float3 mapped=normalMap.sample(sampleMap,in.uv).xyz*2.0-1.0;
            n=normalize(float3x3(t*inv,b*inv,n)*mapped);
        }
    }
    if((maps&8u)!=0){
        float4 pixel=ink.sample(sampleMap,in.uv);
        if(pixel.a<.5)discard_fragment();
        return float4(mix(stage.fogGobo.rgb,pixel.rgb*(.84+stage.rightFlash.w),transmittance),opacity);
    }
    float cover=stage.weather.x*smoothstep(.28,.78,n.y)*
        (.72+.28*sin(in.world.x*9.3+in.world.z*8.2)*sin(in.world.z*7.1));
    if(stage.weather.y>.5){
        base=mix(base,float3(.79,.86,.93),cover);rough=mix(rough,.85,cover);metalness*=1.0-cover;
    }else{
        base*=1.0-cover*.35;rough=mix(rough,.17,cover);
    }
    const float pi=3.14159265;
    float3 l=lightAxis(),v=normalize(view),h=normalize(l+v);
    float nl=max(0.0,dot(n,l)),nv=max(.001,dot(n,v)),nh=max(0.0,dot(n,h)),vh=max(0.0,dot(v,h));
    float3 film=pow(max(base,float3(0)),float3(2.2));
    float r=max(.055,rough),a2=r*r*r*r, d=nh*nh*(a2-1.0)+1.0, k=(r+1.0)*(r+1.0)/8.0;
    float distribution=a2/max(.001,pi*d*d);
    float visibility=nv/(nv*(1.0-k)+k)*nl/max(.001,nl*(1.0-k)+k);
    float3 fresnel=mix(float3(.04),film,metalness);
    fresnel+=(1.0-fresnel)*pow(1.0-vh,5.0);
    float2 beam=in.world.xz+float2(in.world.y*.684,-in.world.y*.579);
    float pattern=1.0;
    switch(uint(stage.fogGobo.w)){
        case 1: {
            float2 pane=abs(fract(beam*.54)-.5);
            pattern=mix(.20,1.0,1.0-smoothstep(.42,.48,max(pane.x,pane.y)));break;
        }
        case 2: pattern=mix(.18,1.0,smoothstep(.31,.46,fract(beam.x*.83+beam.y*.31)));break;
        case 3: {
            float2 leaf=sin(beam*float2(5.3,3.7)+cos(beam.yx*float2(4.7,2.1)));
            pattern=mix(.19,1.0,smoothstep(-.20,.22,leaf.x*leaf.y));break;
        }
        case 4: {
            float c=cos(stage.goboShadow.y),s=sin(stage.goboShadow.y);
            float2 uv=float2x2(float2(c,-s),float2(s,c))*beam/stage.goboShadow.x+.5;
            float4 image=gobo.sample(sampleMap,uv);
            pattern=any(uv<0.0)||any(uv>1.0)?.18:mix(.18,1.0,dot(image.rgb,float3(.2126,.7152,.0722))*image.a);
            break;
        }
        default: break;
    }
    float light=1;
    if(stage.goboShadow.z>.5){
        float3 ls=lightSpace(in.world);
        float2 st=ls.xy*float2(.5,-.5)+.5;
        if(all(st>=0.0)&&all(st<=1.0)){
            light=mix(.23,1.0,shadow.sample_compare(compareShadow,st,ls.z-.0018));
        }
    }
    float3 direct=light*pattern*(stage.forwardKey.w+stage.rightFlash.w)*nl*2.1*
        ((1.0-fresnel)*(1.0-metalness)*film/pi+distribution*visibility*fresnel/max(.01,4.0*nv*nl));
    if(obj.material.y>.5&&obj.material.y<1.5){
        float wrap=pow(max(0.0,(dot(n,l)+.45)/1.45),1.6);
        direct+=film*float3(.72,.25,.16)*wrap*stage.forwardKey.w*.42;
    }else if(obj.material.y>1.5){
        float strand=dot(normalize(float3(.13,1.0,.10)),h);
        direct+=mix(film,float3(.52,.30,.17),.35)*pow(max(0.0,1.0-strand*strand),36.0)*stage.forwardKey.w*.62;
    }
    float3 result=pow(max(float3(0),film*(.30+obj.material.w*2.0)+direct),float3(.4545));
    if(obj.scaleFloor.w>.5){
        float2 cell=abs(fract(in.world.xz-.5)-.5);
        float grid=(1.0-smoothstep(.012,.028,min(cell.x,cell.y)))*(.40/(1.0+length(view)*.08));
        result=mix(result,float3(.72,.78,.84),grid);
    }
    return float4(mix(stage.fogGobo.rgb,result,transmittance),opacity);
}

struct Screen { float4 position [[position]]; float2 uv; };
vertex Screen stageScreen(uint id [[vertex_id]]) {
    float2 p=float2((id&1u)!=0?1:-1,(id&2u)!=0?1:-1);
    return {float4(p,0,1),p*float2(.5,-.5)+.5};
}
fragment float4 stageFinish(Screen in [[stage_in]], constant Stage &stage [[buffer(1)]],
                            texture2d<float> image [[texture(0)]], texture2d<float> overlay [[texture(1)]]) {
    float2 pixel=1.0/float2(image.get_width(),image.get_height()), uv=in.uv;
    float4 center=image.sample(sampleMap,uv);
    float depth=exp2(center.a*6.0)-1.0;
    float blur=stage.lens.z/max(1.0,stage.lens.y*1000.0-stage.lens.z)*
        (stage.lens.z/max(.7,stage.lens.x))*abs(depth-stage.lens.y)/max(.1,depth);
    float radius=stage.lens.x>0.0?clamp(blur/(2.0*stage.lens.w*pixel.x),0.0,13.0):0.0;
    float3 color=center.rgb, highlights=0.0;
    if(radius>.25){
        float3 blurred=0.0;
        for(int i=0;i<8;i++){
            float angle=float(i)*.785398,sector=6.2831853/max(3.0,stage.post.x);
            float edge=stage.post.x<3.0?1.0:cos(sector*.5)/cos(fmod(angle,sector)-sector*.5);
            blurred+=image.sample(sampleMap,uv+float2(cos(angle)/stage.post.y,sin(angle))*pixel*radius*edge).rgb;
        }
        color=mix(color,blurred/8.0,min(.86,radius*.23));
    }
    if(stage.post.z>0.0||stage.post.w>0.0){
        for(int i=1;i<=4;i++){
            float2 horizontal=float2(pixel.x*i*12.0,0.0), diagonal=pixel*float(i)*3.5;
            float3 side=image.sample(sampleMap,uv+horizontal).rgb+image.sample(sampleMap,uv-horizontal).rgb;
            float3 cross=image.sample(sampleMap,uv+diagonal).rgb+image.sample(sampleMap,uv-diagonal).rgb;
            highlights+=max(side-1.3,float3(0))*stage.post.w*.17+max(cross-1.2,float3(0))*stage.post.z*.24;
        }
    }
    float4 top=overlay.sample(sampleMap,uv);
    return float4(top.rgb+(color+highlights)*(1.0-top.a),1);
}
