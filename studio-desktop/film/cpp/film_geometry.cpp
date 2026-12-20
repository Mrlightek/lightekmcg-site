// Lightek's bounded native geometry and motion evaluator.
#include <opensubdiv/far/topologyDescriptor.h>
#include <opensubdiv/far/primvarRefiner.h>
#include <ozz/animation/runtime/blending_job.h>
#include <ozz/base/maths/soa_transform.h>
#include <ozz/base/maths/simd_math.h>
#include <iostream>
#include <memory>
#include <vector>
#include <string>
#include <cmath>
using namespace OpenSubdiv;
struct V {
    float x=0,y=0,z=0;
    void Clear(void* =nullptr){x=y=z=0;}
    void AddWithWeight(const V& v,float w){x+=v.x*w;y+=v.y*w;z+=v.z*w;}
};
int subdivide(){
    int nv,nf,level;if(!(std::cin>>nv>>nf>>level)||nv<3||nv>100000||nf<1||nf>100000||level<1||level>2)return 2;
    std::vector<V> vertices(nv);
    for(auto& v:vertices)if(!(std::cin>>v.x>>v.y>>v.z)||!std::isfinite(v.x)||!std::isfinite(v.y)||!std::isfinite(v.z))return 2;
    std::vector<int> counts(nf),indices;
    for(auto& count:counts){if(!(std::cin>>count)||count<3||count>16)return 2;
        for(int i=0;i<count;++i){int q;if(!(std::cin>>q)||q<0||q>=nv)return 2;indices.push_back(q);}}
    Far::TopologyDescriptor descriptor;descriptor.numVertices=nv;descriptor.numFaces=nf;
    descriptor.numVertsPerFace=counts.data();descriptor.vertIndicesPerFace=indices.data();
    Sdc::Options options;options.SetVtxBoundaryInterpolation(Sdc::Options::VTX_BOUNDARY_EDGE_ONLY);
    auto refiner=std::unique_ptr<Far::TopologyRefiner>(Far::TopologyRefinerFactory<Far::TopologyDescriptor>::Create(descriptor,
           Far::TopologyRefinerFactory<Far::TopologyDescriptor>::Options(Sdc::SCHEME_CATMARK,options)));
    if(!refiner)return 3;
    refiner->RefineUniform(Far::TopologyRefiner::UniformOptions(level));
    Far::PrimvarRefiner primvar(*refiner);
    for(int l=1;l<=level;++l){
        std::vector<V> next(refiner->GetLevel(l).GetNumVertices());
        auto* src=vertices.data();auto* dst=next.data();primvar.Interpolate(l,src,dst);vertices.swap(next);
    }
    for(auto& v:vertices)std::cout<<"v "<<v.x<<" "<<v.y<<" "<<v.z<<"\n";
    auto& top=refiner->GetLevel(level);
    for(int i=0;i<top.GetNumFaces();++i){auto f=top.GetFaceVertices(i);std::cout<<"f";for(auto q:f)std::cout<<" "<<(q+1);std::cout<<"\n";}
    return 0;
}
int blend(){
    namespace m=ozz::math;
    float weight;int n;if(!(std::cin>>n>>weight)||n<1||n>512||weight<0||weight>1)return 2;
    for(int i=0;i<n;++i){
        m::SoaTransform rest=m::SoaTransform::identity(),a=rest,b=rest,result=rest;
        auto read=[&](m::SoaTransform& t){
            float x,y,z,qx,qy,qz,qw;if(!(std::cin>>x>>y>>z>>qx>>qy>>qz>>qw))return false;
            const float norm=std::sqrt(qx*qx+qy*qy+qz*qz+qw*qw);if(!std::isfinite(norm)||norm<1e-6)return false;
            auto splat=[](float v){return m::simd_float4::Load(v,v,v,v);};
            t.translation={splat(x),splat(y),splat(z)};t.rotation={splat(qx/norm),splat(qy/norm),splat(qz/norm),splat(qw/norm)};return true;
        };
        if(!read(a)||!read(b))return 2;
        ozz::animation::BlendingJob::Layer layers[2];layers[0].transform=ozz::span<const m::SoaTransform>(&a,1);layers[0].weight=1-weight;
        layers[1].transform=ozz::span<const m::SoaTransform>(&b,1);layers[1].weight=weight;
        ozz::animation::BlendingJob job;job.layers=layers;job.rest_pose=ozz::span<const m::SoaTransform>(&rest,1);job.output=ozz::span<m::SoaTransform>(&result,1);
        if(!job.Run())return 3;
        for(auto v:{result.translation.x,result.translation.y,result.translation.z,result.rotation.x,result.rotation.y,result.rotation.z,result.rotation.w})
            std::cout<<m::GetX(v)<<" ";
        std::cout<<"\n";
    }
    return 0;
}
int main(int argc,char** argv){if(argc!=2)return 2;std::string op=argv[1];if(op=="subdivide")return subdivide();if(op=="blend")return blend();return 2;}
