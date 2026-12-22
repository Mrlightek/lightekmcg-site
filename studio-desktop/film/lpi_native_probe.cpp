#include <cmath>
#include <iostream>
#ifdef LPI_EMBREE
#include <embree4/rtcore.h>
int main(){
 auto d=rtcNewDevice(nullptr);
 if(!d)return 1;
 auto s=rtcNewScene(d);
 auto g=rtcNewGeometry(d,RTC_GEOMETRY_TYPE_TRIANGLE);
 struct Point {float x,y,z;};
 auto v=static_cast<Point*>(rtcSetNewGeometryBuffer(g,RTC_BUFFER_TYPE_VERTEX,0,RTC_FORMAT_FLOAT3,sizeof(Point),3));
 v[0]={0,0,0};v[1]={1,0,0};v[2]={0,1,0};
 auto t=static_cast<unsigned*>(rtcSetNewGeometryBuffer(g,RTC_BUFFER_TYPE_INDEX,0,RTC_FORMAT_UINT3,3*sizeof(unsigned),1));
 t[0]=0;t[1]=1;t[2]=2;
 rtcCommitGeometry(g);
 auto id=rtcAttachGeometry(s,g);
 rtcReleaseGeometry(g);rtcCommitScene(s);
 RTCRayHit r{};
 r.ray.org_x=r.ray.org_y=.25f;r.ray.org_z=2;r.ray.dir_z=-1;
 r.ray.mask=~0u;r.ray.tfar=10;r.hit.geomID=RTC_INVALID_GEOMETRY_ID;
 rtcIntersect1(s,&r);
 bool valid=r.hit.geomID==id && std::abs(r.ray.tfar-2)<.001 && rtcGetDeviceError(d)==RTC_ERROR_NONE;
 std::cout<<rtcGetDeviceProperty(d,RTC_DEVICE_PROPERTY_VERSION)<<" "<<r.ray.tfar;
 rtcReleaseScene(s);rtcReleaseDevice(d);
 return valid?0:1;
}
#elif defined(LPI_TBB)
#include <oneapi/tbb/parallel_for.h>
#include <oneapi/tbb/version.h>
int main(){
 int data[1024]={};
 tbb::parallel_for(0,1024,[&](int i){data[i]=i*i;});
 for(int i=0;i<1024;i++)if(data[i]!=i*i)return 1;
 std::cout<<TBB_runtime_interface_version()<<" "<<data[1023];
}
#elif defined(LPI_AUDIO)
#include <spatialaudio/AmbisonicEncoder.h>
int main(){
 CAmbisonicEncoder encoder;
 CBFormat format;
 if(!format.Configure(1,true,64)||!encoder.Configure(1,true,0))return 1;
 encoder.SetPosition({0,0,1});encoder.Refresh();
 float impulse[64]={1},output[64]={};
 encoder.Process(impulse,64,&format);format.ExtractStream(output,0,64);
 std::cout<<"impulse "<<output[0];
 return std::isfinite(output[0]) && std::abs(output[0])>.1 && output[1]==0 ? 0:1;
}
#endif
