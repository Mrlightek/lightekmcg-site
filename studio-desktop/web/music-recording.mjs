// Local-only capture. Native macOS bridge supports older WKWebView versions.
let pending=new Map();
window.lightekMusicRecordingResult=(request,result)=>{const p=pending.get(request);if(p){pending.delete(request);result.error?p.reject(Error(result.error)):p.resolve(result);}};
const native=operation=>new Promise((resolve,reject)=>{
 const request=crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(36)).join('-');
 pending.set(request,{resolve,reject});try{window.webkit.messageHandlers.musicRecording.postMessage({operation,request});}catch(e){pending.delete(request);reject(e);}
});
export async function beginRecording(){
 if(window.webkit?.messageHandlers?.musicRecording){
  await native('start');
  return {finish:async()=>{const r=await native('stop'),b=await(await fetch(r.data)).blob();return new File([b],'Recorded take.wav',{type:'audio/wav'});},cancel:()=>native('cancel')};
 }
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Local microphone capture is unavailable in this browser.');
 const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});let recorder;
 try{recorder=new MediaRecorder(stream);}catch(e){stream.getTracks().forEach(t=>t.stop());throw e;}
 const parts=[];let timer,finished;
 const done=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};recorder.onerror=e=>{clearTimeout(timer);stream.getTracks().forEach(t=>t.stop());reject(e.error||Error('Recording failed'));};recorder.onstop=()=>{clearTimeout(timer);stream.getTracks().forEach(t=>t.stop());const mime=recorder.mimeType.split(';')[0]||'audio/webm';resolve(new File(parts,'Recorded take.'+(mime.includes('mp4')?'m4a':mime.includes('ogg')?'ogg':'webm'),{type:mime}));};});done.catch(()=>{});
 const finish=()=>{if(!finished){finished=true;if(recorder.state!=='inactive')recorder.stop();}return done;};
 try{recorder.start(250);}catch(e){stream.getTracks().forEach(t=>t.stop());throw e;}timer=setTimeout(()=>finish().catch(()=>{}),120000);
 return {finish,cancel:async()=>{await finish();}};
}
