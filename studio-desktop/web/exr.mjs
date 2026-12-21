// OpenEXR 2 scanline image with linear Rec.709 beauty, camera-space Z,
// and one Cryptomatte object pair layer (two ranked IDs per pixel).
const utf8=new TextEncoder();
const string=text=>utf8.encode(text);
const cstr=text=>string(text+'\0');
const int=value=>{const data=new Uint8Array(4);new DataView(data.buffer).setUint32(0,value,true);return data;};
const list=(...arrays)=>{
  const result=new Uint8Array(arrays.reduce((sum,part)=>sum+part.length,0));
  let offset=0;
  for(const part of arrays){result.set(part,offset);offset+=part.length;}
  return result;
};
const attr=(name,type,data)=>list(cstr(name),cstr(type),int(data.length),data);
const float=value=>{const data=new Uint8Array(4);new DataView(data.buffer).setFloat32(0,value,true);return data;};
const rot=(value,n)=>(value<<n)|(value>>>(32-n));

export function matteHash(name) {
  const chars=string(name), view=new DataView(chars.buffer);
  const key=n=>Math.imul(rot(Math.imul(n,0xcc9e2d51),15),0x1b873593);
  let h=0,index=0;
  for(;index+4<=chars.length;index+=4){
    h^=key(view.getUint32(index,true));
    h=(Math.imul(rot(h,13),5)+0xe6546b64)|0;
  }
  let remainder=0;
  for(let j=0;index+j<chars.length;j++)remainder|=chars[index+j]<<(8*j);
  h^=key(remainder);
  h^=chars.length;h^=h>>>16;h=Math.imul(h,0x85ebca6b);h^=h>>>13;h=Math.imul(h,0xc2b2ae35);
  return (h^(h>>>16))>>>0;
}
const hex=value=>value.toString(16).padStart(8,'0');
function asFloatBits(hash){
  const exponent=(hash>>>23)&255;
  return exponent===0||exponent===255?hash^0x00800000:hash;
}
const linear=Float32Array.from({length:256},(_,i)=>{
  const v=i/255;
  return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);
});
const coreChannels=['A','B','CryptoObject00.A','CryptoObject00.B','CryptoObject00.G','CryptoObject00.R','G','R','Z'];
const type='CryptoObject';

export function openEXR(beauty,matte,names,lighting={}) {
  const {width,height,data}=beauty, samples=matte.width/width;
  if((samples!==1&&samples!==2)||matte.height!==height*samples)throw new Error('Mismatched render passes.');
  const hashes=names.map(matteHash),ids=[0,...hashes.map(asFloatBits)];
  const layers=['ambient','direct','emission'].filter(key=>lighting[key]);
  for(const key of layers)if(lighting[key].width!==width||lighting[key].height!==height)throw new Error('Mismatched lighting pass.');
  const channels=[...coreChannels,...layers.flatMap(key=>['B','G','R'].map(color=>'light.'+key+'.'+color))];
  const manifest=JSON.stringify(Object.fromEntries(names.map((name,i)=>[name,hex(hashes[i])])));
  const key='cryptomatte/'+hex(matteHash(type)).slice(0,7)+'/';
  const channelInfo=channels.map(name=>list(cstr(name),int(2),int(0),int(1),int(1)));
  const box=list(int(0),int(0),int(width-1),int(height-1));
  const header=list(int(20000630),int(2),
    attr('channels','chlist',list(...channelInfo,Uint8Array.of(0))),
    attr('compression','compression',Uint8Array.of(0)),
    attr('dataWindow','box2i',box),attr('displayWindow','box2i',box),
    attr('lineOrder','lineOrder',Uint8Array.of(0)),attr('pixelAspectRatio','float',float(1)),
    attr('screenWindowCenter','v2f',list(float(0),float(0))),attr('screenWindowWidth','float',float(1)),
    attr(key+'name','string',string(type)),attr(key+'hash','string',string('MurmurHash3_32')),
    attr(key+'conversion','string',string('uint32_to_float32')),attr(key+'manifest','string',string(manifest)),Uint8Array.of(0));
  const stride=width*4, lineBytes=stride*channels.length, chunkSize=8+lineBytes;
  const result=new Uint8Array(header.length+height*(8+chunkSize));
  result.set(header);
  const view=new DataView(result.buffer), counts=new Uint8Array(ids.length), touched=new Uint8Array(4);
  const numSamples=samples*samples;
  for(let y=0;y<height;y++){
    const chunk=header.length+height*8+y*chunkSize;
    view.setUint32(header.length+y*8,chunk,true);
    view.setUint32(chunk,y,true);view.setUint32(chunk+4,lineBytes,true);
    const row=chunk+8;
    for(let x=0;x<width;x++){
      const pixel=(y*width+x)*4;
      let first=0,second=0,total=0,z=Infinity;
      for(let sy=0;sy<samples;sy++)for(let sx=0;sx<samples;sx++){
        const scan=matte.height-1-(y*samples+sy);
        const p=(scan*matte.width+x*samples+sx)*4;
        const id=matte.data[p+2];
        if(matte.data[p+3])z=Math.min(z,(matte.data[p]+matte.data[p+1]/255)*80/255);
        if(id>0&&id<ids.length){
          if(!counts[id])touched[total++]=id;
          counts[id]++;
          if(counts[id]>counts[first]){if(first!==id)second=first;first=id;}
          else if(id!==first&&counts[id]>counts[second])second=id;
        }
      }
      const offset=row+x*4;
      view.setFloat32(offset,data[pixel+3]/255,true);
      view.setFloat32(offset+stride,linear[data[pixel+2]],true);
      view.setFloat32(offset+stride*2,counts[second]/numSamples,true);
      view.setUint32(offset+stride*3,ids[second],true);
      view.setFloat32(offset+stride*4,counts[first]/numSamples,true);
      view.setUint32(offset+stride*5,ids[first],true);
      view.setFloat32(offset+stride*6,linear[data[pixel+1]],true);
      view.setFloat32(offset+stride*7,linear[data[pixel]],true);
      view.setFloat32(offset+stride*8,z,true);
      const lightPixel=((height-1-y)*width+x)*4;
      for(const [index,key] of layers.entries()){
        const light=lighting[key].data;
        const gain=light[lightPixel+3]?2**(light[lightPixel+3]-128)/255:0;
        for(let color=0;color<3;color++)view.setFloat32(offset+stride*(9+index*3+color),light[lightPixel+2-color]*gain,true);
      }
      for(let j=0;j<total;j++)counts[touched[j]]=0;
    }
  }
  return result;
}
