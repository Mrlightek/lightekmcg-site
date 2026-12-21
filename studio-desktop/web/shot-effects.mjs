const layers=new Map();

function buffer(name,width,height) {
  let canvas=layers.get(name);
  if(!canvas){
    canvas=document.createElement('canvas');
    layers.set(name,canvas);
  }
  if(canvas.width!==width)canvas.width=width;
  if(canvas.height!==height)canvas.height=height;
  const context=canvas.getContext('2d');
  context.setTransform(1,0,0,1,0,0);
  context.clearRect(0,0,width,height);
  return context;
}

function blurPass(source,name,radius,horizontal) {
  const layer=buffer(name,source.width,source.height);
  const weights=[1,4,6,4,1];
  // Add premultiplied samples so an actor's alpha tapers at the silhouette.
  layer.save();
  layer.globalCompositeOperation='lighter';
  for(let i=0;i<weights.length;i++) {
    const shift=(i-2)*radius/2;
    layer.globalAlpha=weights[i]/16;
    layer.drawImage(source,horizontal?shift:0,horizontal?0:shift);
  }
  layer.restore();
  return layer.canvas;
}

export function softLayer(source,radius) {
  if(radius<.55)return source;
  return blurPass(blurPass(source,'focus-horizontal',radius,true),'focus-vertical',radius,false);
}

const tint=(hex,opacity)=>hex+Math.round(opacity*255).toString(16).padStart(2,'0');

export function portraitLight(c,light,w,h) {
  if(!light)return;
  const {key,fill,exposure,side,color}=light;
  c.save();
  c.globalCompositeOperation='source-atop';
  if(exposure){
    c.fillStyle=tint(exposure>0?'#fff8ee':'#211b29',Math.abs(exposure)*.0045);
    c.fillRect(-w*.2,-h*.2,w*1.4,h*1.4);
  }
  if(fill){
    c.fillStyle=tint('#fff6ed',fill*.0016);
    c.fillRect(-w*.2,-h*.2,w*1.4,h*1.4);
  }
  if(key){
    const left=side==='left';
    const gradient=c.createLinearGradient(w*(left?.12:.88),h*.20,w*(left?.90:.10),h*.46);
    gradient.addColorStop(0,tint(color,key*.0036));
    gradient.addColorStop(.48,tint(color,key*.0004));
    gradient.addColorStop(1,tint('#222035',key*(100-fill)*.000028));
    c.fillStyle=gradient;
    c.fillRect(-w*.2,-h*.2,w*1.4,h*1.4);
  }
  c.restore();
}

export function practicalLight(c,{color,intensity,x,y,radius}) {
  if(!intensity)return;
  const centerX=x*12.8,centerY=y*7.2,spread=radius*12.8;
  const gradient=c.createRadialGradient(centerX,centerY,0,centerX,centerY,spread);
  gradient.addColorStop(0,tint(color,intensity*.0065));
  gradient.addColorStop(.42,tint(color,intensity*.0029));
  gradient.addColorStop(1,tint(color,0));
  c.save();
  c.fillStyle=gradient;
  c.fillRect(centerX-spread,centerY-spread,spread*2,spread*2);
  c.restore();
}

export function effectLayer(name,width,height) {
  return buffer(name,Math.ceil(width),Math.ceil(height));
}
