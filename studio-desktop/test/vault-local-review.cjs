// Run with Node + @napi-rs/canvas installed, ffmpeg and a local stereo master.
// This is an offline native canvas verification, not macOS WKWebView UI proof.
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{spawn,spawnSync}=require('child_process');
const {createCanvas,Image}=require('@napi-rs/canvas');
global.document={createElement:tag=>{assert.equal(tag,'canvas');return createCanvas(1,1);}};
global.Image=Image;global.window={};
(async()=>{
const root=path.resolve(__dirname,'../web'),song=path.resolve(process.argv[2]||'upload/Light_Upon_a_Familiar_Face.mp3'),out=path.resolve(process.argv[3]||'deliver');
fs.mkdirSync(out,{recursive:true});process.chdir(root);
const {buildVaultFromRecording}=await import('../web/vault-horizon.mjs'),{loadMotionGraphics,paintMotionGraphics}=await import('../web/motion-graphics.mjs');
const {readSequence,sequenceFrames}=await import('../web/sequence.mjs');
const decoded=spawnSync('ffmpeg',['-v','error','-i',song,'-f','f32le','-ar','48000','-ac','2','-'],{maxBuffer:96e6});assert.equal(decoded.status,0);
const samples=decoded.stdout,length=samples.length/8,sr=48000,waves=[new Float32Array(length),new Float32Array(length)];
for(let i=0;i<length;i++)for(let c=0;c<2;c++)waves[c][i]=samples.readFloatLE(i*8+c*4);
const audio={sampleRate:sr,length,duration:length/sr,numberOfChannels:2,getChannelData:i=>waves[i]},record={id:'light-master',kind:'embedded',title:path.basename(song),duration:audio.duration,data:'data:audio/mpeg;base64,'+fs.readFileSync(song).toString('base64')};
const cut=await buildVaultFromRecording(record,audio);readSequence(cut);assert.equal(cut.clips.length,8);assert.equal(sequenceFrames(cut.clips),Math.ceil(audio.duration*24));
const info={duration:audio.duration,frames:sequenceFrames(cut.clips),shots:cut.clips.map(c=>({name:c.name,duration:c.scene.duration,pulses:c.scene.motionGraphics.cards[0].pulses.length,planes:c.scene.motionGraphics.cards[0].planes.length,sourceOffset:c.scene.musicSession.pictureOffset})),bytes:Buffer.byteLength(JSON.stringify(cut))};
console.log(JSON.stringify(info));fs.writeFileSync(path.join(out,'Light-Upon-a-Familiar-Face.ltkcut'),JSON.stringify(cut));fs.writeFileSync(path.join(out,'vault-evidence.json'),JSON.stringify(info,null,2));
for(const clip of cut.clips)await loadMotionGraphics(clip.scene.motionGraphics);
let cursor=0;const positions=cut.clips.map(clip=>{const start=cursor;cursor+=clip.outFrame;return {clip,start,end:cursor};});
const cv=createCanvas(360,640),frame=f=>{const e=positions.find(x=>f<x.end)||positions[positions.length-1];paintMotionGraphics(cv,e.clip.scene,(f-e.start)/24);return cv.toBuffer('image/jpeg',92);};
const sheet=createCanvas(4*360,2*640),ctx=sheet.getContext('2d');
for(let i=0;i<positions.length;i++){let e=positions[i];const bytes=frame(Math.floor((e.start+e.end)/2));const snap=new Image();snap.src=bytes;await snap.decode();ctx.drawImage(snap,(i%4)*360,Math.floor(i/4)*640);fs.writeFileSync(path.join(out,'shot-'+(i+1)+'.jpg'),bytes);}
fs.writeFileSync(path.join(out,'Vault-to-Horizon-Shot-Study.jpg'),sheet.toBuffer('image/jpeg',92));
if(process.env.RENDER_VIDEO!=='1')return;
const only=Number(process.env.REVIEW_SHOT??0),range=only?positions[only-1]:null;if(only&&!range)throw Error('Unknown shot.');
const output=path.join(out,range?'shot-'+only+'-review.mp4':'Light-Upon-a-Familiar-Face-Animatic.mp4'),ff=spawn('ffmpeg',['-y','-v','error','-f','image2pipe','-framerate','24','-vcodec','mjpeg','-i','pipe:0',...(range?[]:['-i',song,'-map','0:v','-map','1:a']),'-c:v','libx264','-preset','veryfast','-crf','19','-pix_fmt','yuv420p',...(range?[]:['-c:a','aac','-b:a','192k','-shortest']),'-movflags','+faststart',output],{stdio:['pipe','inherit','inherit']});
for(let i=range?.start??0;i<(range?.end??cursor);i++){if(!ff.stdin.write(frame(i)))await new Promise((ok,fail)=>{ff.stdin.once('drain',ok);ff.once('error',fail);});if(i%480===0)console.log('Rendered',i,'/',cursor);}
ff.stdin.end();await new Promise((res,rej)=>ff.on('exit',n=>n?rej(Error('ffmpeg exit '+n)):res()));console.log('Wrote',output);
})().catch(e=>{console.error(e);process.exit(1)});
