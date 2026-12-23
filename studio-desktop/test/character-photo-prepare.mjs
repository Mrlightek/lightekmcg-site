// Exercise the exact UI's local photo conditioning with native Skia Canvas.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),{createCanvas,Image}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};
globalThis.Image=Image;
const [source,destination,framing='cropped',marks,face]=process.argv.slice(2);
const bytes=readFileSync(source);
const mime=bytes[0]===255?'jpeg':bytes.toString('ascii',0,4)==='RIFF'?'webp':'png';
const {prepareWishPhoto}=await import('../web/wish-photo.mjs');
const options=marks?JSON.parse(readFileSync(marks,'utf8')):null;
if(face&&options){const b=readFileSync(face);options.art='data:image/'+(b[0]===255?'jpeg':'png')+';base64,'+b.toString('base64');}
const {reference,...meta}=await prepareWishPhoto('data:image/'+mime+';base64,'+bytes.toString('base64'),framing,options);
const png=Buffer.from(reference.split(',')[1],'base64');
writeFileSync(destination,png);
const hash=data=>createHash('sha256').update(data).digest('hex');
console.log(JSON.stringify({...meta,sourceSHA256:hash(bytes),conditioningSHA256:hash(png)}));
