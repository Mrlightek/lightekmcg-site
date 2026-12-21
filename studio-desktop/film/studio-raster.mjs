import {execFileSync} from 'node:child_process';
export const ff=(input,args)=>execFileSync('ffmpeg',['-v','error','-threads','1',...args],{input,maxBuffer:16000000});
export function png({w,h,data}){
  const pixels=Buffer.from(data);
  for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]&&pixels[i+3]<255){
    for(let c=0;c<3;c++)pixels[i+c]=Math.min(255,Math.round(pixels[i+c]*255/pixels[i+3]));
  }
  return 'data:image/png;base64,'+ff(pixels,['-f','rawvideo','-s',w+'x'+h,'-pix_fmt','rgba','-i','pipe:0','-frames:v','1','-threads','1','-c:v','png','-f','image2pipe','-']).toString('base64');
}
