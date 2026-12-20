// Local CPU raster test for material disintegration; no UI, network or AI.
const assert=require('node:assert/strict'),{createCanvas}=require('@napi-rs/canvas');
global.document={createElement:()=>createCanvas(1,1)};
(async()=>{
 const {paintPlane}=await import('../web/cinema-performance.mjs');
 const image=createCanvas(256,456),g=image.getContext('2d');g.fillStyle='#172639';g.fillRect(0,0,256,456);
 const p={depth:1,planeFX:{kind:'dissolve',amount:1,rate:1,start:0,end:8}},box={x:128,y:228,w:256,h:456},lens={aperture:0,focus:1,smear:0};
 const cv=createCanvas(256,456),c=cv.getContext('2d');
 const render=t=>{c.clearRect(0,0,256,456);paintPlane(c,p,image,new Map(),box,t,0,lens);const d=c.getImageData(0,0,256,456).data;return [...d].filter((_,i)=>i%4===3);};
 const start=render(0),mid=render(4),end=render(8);
 assert.ok(start.every(a=>a===255));assert.ok(end.every(a=>a===0));
 assert.ok(mid.some(a=>a===0)&&mid.some(a=>a===255));
 assert.ok(mid.filter(a=>a>2&&a<253).length>1000);
 // Examine adjacent pixels inside the old digital-grid cells. Smooth
 // changing alpha must be widespread rather than just on tile boundaries.
 let edges=0;for(let y=2;y<454;y++)for(let x=2;x<254;x++){const at=y*256+x;if(mid[at]>0&&mid[at]<255&&Math.abs(mid[at]-mid[at-1])>2)edges++;}
 assert.ok(edges>1000);
 console.log('Organic material dissolution: opaque start, soft irregular edge, completely transparent end.');
})().catch(e=>{console.error(e);process.exit(1)});
