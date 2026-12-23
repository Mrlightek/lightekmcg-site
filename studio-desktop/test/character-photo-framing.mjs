import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
const require=createRequire(import.meta.url),{createCanvas,Image}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Image=Image;
const {removeWishMatte,assessWishFraming}=await import('../web/wish-photo.mjs');
const [file,matte]=process.argv.slice(2),im=new Image();im.src=readFileSync(file);await im.decode();
const c=createCanvas(im.naturalWidth,im.naturalHeight),g=c.getContext('2d');g.drawImage(im,0,0);
const frame=removeWishMatte(g.getImageData(0,0,c.width,c.height),40);
const result=assessWishFraming(frame);if(matte){g.putImageData(frame,0,0);writeFileSync(matte,c.toBuffer('image/png'));}
console.log(JSON.stringify(result));
