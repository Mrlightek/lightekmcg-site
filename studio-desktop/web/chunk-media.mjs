import {drawChunkOverlays,renderFPS} from './chunk-fx.mjs';
let fetchMedia;
export function connectChunkMedia(fetcher){fetchMedia=fetcher;}

const videos=new Map();
const videoKey=media=>media.episodeId+'/'+media.id;
const mediaPath=(media,file)=>'/api/chunk-media/'+videoKey(media)+'/'+file;

async function videoURL(media){
  const key=videoKey(media);
  if(!videos.has(key)){
    const pending=fetchMedia(mediaPath(media,'clip.mp4')).then(response=>response.blob()).then(blob=>URL.createObjectURL(blob));
    videos.set(key,pending);
    pending.catch(()=>videos.delete(key));
    if(videos.size>4){
      const first=videos.keys().next().value;
      videos.get(first).then(url=>URL.revokeObjectURL(url)).catch(()=>{});
      videos.delete(first);
    }
  }
  return videos.get(key);
}

export async function renderedAudio(media){
  const response=await fetchMedia(mediaPath(media,'clip.wav'));
  return response.arrayBuffer();
}

export function renderMediaAt(clip,time){
  if(!clip?.item.media)return null;
  return {media:clip.item.media,time:Math.max(0,Math.min((clip.item.media.frames-.5)/24,
    time-clip.start/24+clip.inFrame/24))};
}

export function applyRenderedOverlays(canvas,item){
  if(item.media.overlaysEnabled!==false)drawChunkOverlays(canvas.getContext('2d'),canvas.width,canvas.height,
    item.media.overlays,item.time*renderFPS);
}

export function attachChunkPreview(video,overlay,onError){
  let key=null,desired,playing;
  const sync=()=>{
    if(!desired||video.readyState<2)return;
    if(Math.abs(video.currentTime-desired.time)>(playing ? .15 : .008))video.currentTime=desired.time;
    if(playing&&video.paused)video.play().catch(()=>{});
  };
  video.addEventListener('loadeddata',sync);
  video.addEventListener('error',()=>{if(desired){video.hidden=true;onError();}});
  return {
    show(item,run){
      desired=item;playing=run;
      overlay.hidden=!item.media.overlays?.length||item.media.overlaysEnabled===false;
      if(!overlay.hidden){
        overlay.getContext('2d').clearRect(0,0,overlay.width,overlay.height);
        applyRenderedOverlays(overlay,item);
      }
      const current=videoKey(item.media);
      if(key!==current){
        key=current;video.pause();video.hidden=true;
        videoURL(item.media).then(url=>{
          if(key!==current||!desired)return;
          video.src=url;video.hidden=false;
        }).catch(()=>{if(key===current&&desired)onError();});
      }else{
        if(!run)video.pause();
        sync();
      }
    },
    active(){return Boolean(desired);},
    hide(){video.pause();video.hidden=true;overlay.hidden=true;desired=null;key=null;},
    pause(){playing=false;video.pause();}
  };
}

function waitVideo(video,success,action){
  return new Promise((resolve,reject)=>{
    const stop=()=>{
      clearTimeout(timer);
      video.removeEventListener(success,ready);video.removeEventListener('error',failed);
    };
    const ready=()=>{stop();resolve();};
    const failed=()=>{stop();reject(new Error('A rendered chunk could not be decoded.'));};
    const timer=setTimeout(failed,12000);
    video.addEventListener(success,ready);video.addEventListener('error',failed);
    action();
  });
}

export function chunkExportPainter(){
  const video=document.createElement('video');
  video.muted=true;video.preload='auto';video.playsInline=true;
  let source;
  return {
    async draw(canvas,item){
      const key=videoKey(item.media);
      if(source!==key){
        const url=await videoURL(item.media);
        await waitVideo(video,'loadeddata',()=>{video.src=url;video.load();});
        source=key;
      }
      if(Math.abs(video.currentTime-item.time)>.002){
        await waitVideo(video,'seeked',()=>{video.currentTime=item.time;});
      }
      const c=canvas.getContext('2d'),scale=Math.min(canvas.width/video.videoWidth,canvas.height/video.videoHeight);
      const w=video.videoWidth*scale,h=video.videoHeight*scale;
      c.fillStyle='#000';c.fillRect(0,0,canvas.width,canvas.height);
      c.drawImage(video,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
    },
    dispose(){video.removeAttribute('src');video.load();}
  };
}
