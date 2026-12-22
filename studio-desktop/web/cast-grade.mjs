// Shared monitor and canvas compositor grade. Keep the neutral path pixel exact.
export function grade(canvas,profile,style){
  if(!profile)return;
  const {light,contrast,saturation,exposure}=profile;
  const rgb=({Daylight:[1,1.04,1.1],Sunset:[1.18,.92,.74],Night:[.58,.74,1.04]})[light]||[1,1,1];
  if(!style&&light==='Studio'&&contrast===100&&saturation===100&&exposure===100)return;
  const ctx=canvas.getContext('2d'),frame=ctx.getImageData(0,0,canvas.width,canvas.height),d=frame.data;
  const original=style?new Uint8ClampedArray(d):null;
  for(let i=0;i<d.length;i+=4){
    const y=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];
    for(let k=0;k<3;k++)d[i+k]=((y+(d[i+k]-y)*saturation/100-128)*contrast/100+128)*exposure/100*rgb[k];
    if(style){
      const stride=canvas.width*4;
      const edge=i>=stride&&i%stride?Math.abs(original[i]-original[i-4])+Math.abs(original[i]-original[i-stride]):0;
      for(let k=0;k<3;k++){
        if(style==='Hand-drawn')d[i+k]=Math.min(255,190+y*.2)-edge*2;
        if(style==='Comic book')d[i+k]=edge>38?20:Math.round(d[i+k]/51)*51;
        if(style==='Vector')d[i+k]=Math.round(d[i+k]/32)*32;
        if(style==='Illustrated')d[i+k]=.93*d[i+k]+.08*y-edge*.35;
      }
    }
  }
  ctx.putImageData(frame,0,0);
}
