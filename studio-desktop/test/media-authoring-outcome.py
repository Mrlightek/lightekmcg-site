"""An actual Web Audio bounce from a saved editable recording and two stems."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import functools
import io
import os
import threading
import wave
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]

class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path=="/__outcome__":
            self.send_response(200)
            self.send_header("Content-Type","text/html")
            self.end_headers()
            self.wfile.write(b"<!doctype html><title>LS acceptance</title>")
        else:
            super().do_GET()

    def log_message(self,*args):
        pass

def run():
    handler=functools.partial(Handler,directory=ROOT/"web")
    server=ThreadingHTTPServer(("127.0.0.1",0),handler)
    thread=threading.Thread(target=server.serve_forever,daemon=True)
    thread.start()
    try:
        with sync_playwright() as p:
            options={"args":["--no-sandbox","--autoplay-policy=no-user-gesture-required"]}
            if os.getenv("LTK_CHROMIUM"):
                options["executable_path"]=os.environ["LTK_CHROMIUM"]
            browser=p.chromium.launch(**options)
            try:
                page=browser.new_page()
                page.goto("http://127.0.0.1:%d/__outcome__"%server.server_port)
                result=page.evaluate(r"""async () => {
                  const m=await import('/music-session.mjs');
                  const sound=(frequency)=>{const rate=48000,length=rate,channels=[Float32Array.from({length},(_,i)=>.2*Math.sin(2*Math.PI*frequency*i/rate))];
                    return {sampleRate:rate,length,numberOfChannels:1,getChannelData:i=>channels[i]};};
                  const asset=async frequency=>m.importMusicFile(new File([m.musicWav(sound(frequency)).blob],frequency+'.wav',{type:'audio/wav'}));
                  let a=await asset(220),b=await asset(440),s=m.emptySession();
                  m.addRecording(s,a);m.addRecording(s,b);
                  s.tracks[0].pan=-1;s.tracks[1].pan=1;
                  const prior=JSON.stringify(s);
                  const bounced=await m.renderMusicSession(s),stem=await m.renderMusicSession(s,{onlyTrack:s.tracks[0].id});
                  const check=(v,label)=>{if(!v)throw Error(label);};
                  const rms=(data)=>Math.sqrt(data.reduce((n,v)=>n+v*v,0)/data.length);
                  check(bounced.length===48000&&bounced.numberOfChannels===2,'wrong output duration or channels');
                  check(rms(bounced.getChannelData(0))>.08&&rms(bounced.getChannelData(1))>.08,'missing stem in mix');
                  check(rms(stem.getChannelData(0))>.08&&rms(stem.getChannelData(1))<.001,'stem isolation failed');
                  let failed=false;
                  try{m.replaceClip(s,s.tracks[0].id,s.tracks[0].clips[0].id,{out:2});}catch(e){failed=true;}
                  check(failed&&JSON.stringify(s)===prior,'invalid clip edit changed source');
                  failed=false;try{m.addRecording(s,{...a,duration:0});}catch(e){failed=true;}
                  check(failed&&JSON.stringify(s)===prior,'invalid recording changed session');
                  const broken=JSON.parse(prior);broken.sources[0].duration=2;broken.tracks[0].clips[0].out=2;
                  const Native=window.OfflineAudioContext;let allocations=0;
                  window.OfflineAudioContext=new Proxy(Native,{construct(target,args){allocations++;return Reflect.construct(target,args);}});
                  failed=false;try{await m.renderMusicSession(broken);}catch(e){failed=/recording|source|decoded/i.test(e.message);}
                  window.OfflineAudioContext=Native;
                  check(failed&&allocations===0,'source mismatch did not block render before allocation');
                  check(JSON.stringify(s)===prior,'bounce changed editable source');
                  const custom=m.emptySession();custom.tempo=120;custom.sources=[a];const instrument=m.newInstrumentTrack('custom',a,60);
                  instrument.performance.notes=[m.newNote(60,0,1,.8)];custom.tracks=[instrument];
                  const performance=await m.renderMusicSession(custom);
                  check(performance.length===24000&&rms(performance.getChannelData(0))>.03,'sampled instrument performance failed');
                  return Array.from(new Uint8Array(await m.musicWav(bounced,{bits:24}).blob.arrayBuffer()));
                }""")
                page.evaluate(r"""async () => {
                  const {setChibiKey,captureMotion,installMotion,drawChibi}=await import('/chibi-rig.mjs');
                  const canvas=document.createElement('canvas');canvas.width=canvas.height=80;const c=canvas.getContext('2d');
                  const art=color=>{const tile=document.createElement('canvas');tile.width=tile.height=12;
                    const ctx=tile.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,12,12);return tile.toDataURL();};
                  const red=art('#ff0000'),green=art('#00ff00'),base={x:10,y:10,w:12,h:12};
                  const rig={format:'chibirig',version:1,mode:'authored',canvas:{w:80,h:80},
                    bones:[{name:'root',parent:null,pivot:[40,40]},{name:'mouth',parent:'root',pivot:[16,16]}],
                    parts:[{name:'mouth',bone:'mouth',...base,art:red,depth:.5,z:0,variants:{smile:{...base,art:green}}}],clips:[],animations:{}};
                  setChibiKey(rig,'mouth','translate',1,[30,0]);setChibiKey(rig,'mouth','shape',1,[1]);
                  const motion=captureMotion(rig,'acting',0,1);
                  const target=installMotion({...rig,manual:undefined},motion);
                  target.clips=[{name:'acting',start:0,duration:1.1}];
                  const images=new Map();for(const source of [red,green]){const im=new Image();im.src=source;await im.decode();images.set(source,im);}
                  const render=t=>{c.clearRect(0,0,80,80);drawChibi(c,target,images,80,80,t);};
                  const pixel=(x,y)=>Array.from(c.getImageData(x,y,1,1).data);
                  render(0);if(pixel(15,15)[0]!==255)throw Error('rest mouth artwork missing');
                  render(1);if(pixel(45,15)[1]!==255||pixel(15,15)[3]!==0)throw Error('captured mouth did not move and smile');
                }""")
            finally:
                browser.close()
        with wave.open(io.BytesIO(bytes(result))) as wav:
            assert (wav.getnchannels(),wav.getsampwidth(),wav.getframerate(),wav.getnframes())==(2,3,48000,48000)
            assert any(wav.readframes(48000))
        print("Actual stereo master, isolated stem, sampled notes and independently animated facial pixels verified")
    finally:
        server.shutdown()
        server.server_close()
        thread.join()

if __name__=="__main__":
    run()
