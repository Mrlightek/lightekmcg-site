"""WDD: execute the actual cutout renderer, persistence and delivery, not a mock.

Supply the exact private benchmark with --benchmark.
Photos and illustrated source are read locally; never sent to an external service.
With no benchmark, use Studio's preexisting illustrated cast fixture.
"""
import argparse,base64,functools,hashlib,http.server,io,json,os,subprocess,sys,tempfile,threading,wave
from pathlib import Path
from PIL import Image
import numpy as np
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from film.lpi_audio import synthesize_dialogue
import lom

def url(path):
    mime='jpeg' if path.suffix.lower() in ('.jpg','.jpeg') else 'png'
    return f'data:image/{mime};base64,'+base64.b64encode(path.read_bytes()).decode()
def write_art(path,s):
    path.write_bytes(base64.b64decode(s.split(',',1)[1]))
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def voice(folder):
    take=synthesize_dialogue({'portraitBrief':{'text':'Welcome to Lightek Studio.','voice':{'accent':'trinidadEnglish','emotion':'warm','pace':145,'f0Hz':205}}},96)
    pcm=base64.b64decode(take['pcm']);rate=take['rate']
    wav=io.BytesIO()
    with wave.open(wav,'wb') as f:
        f.setparams((1,2,rate,0,'NONE',''));f.writeframes(pcm)
    (folder/'dialogue.wav').write_bytes(wav.getvalue())
    # Local phoneme timing, not claimed Rhubarb alignment.
    shape={'pau':'X','m':'A','p':'A','b':'A','f':'G','v':'G','uw':'F','ow':'E','ah':'D','aa':'D','eh':'C','ae':'C','ih':'B','iy':'B','l':'H'}
    a=0;cues=[]
    for phoneme,end in take['phones']:
        if end>a:cues.append(dict(start=a/rate,end=end/rate,value=shape.get(phoneme,'B')))
        a=end
    duration=len(pcm)/(2*rate)
    assert duration>0 and duration<4 and max(np.abs(np.frombuffer(pcm,dtype='<i2')))>100
    return dict(id='line',actor='wdd-char',start=0,text=take['text'],delivery='reassured',takes=[dict(id='take',label='Original synthetic LMMI voice',audio='data:audio/wav;base64,'+base64.b64encode(wav.getvalue()).decode(),duration=duration,cues=cues,alignment='local-phoneme-timing')],active='take'),take['provider']

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self):
        if self.path=='/__character_wdd__':
            self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(b'<!doctype html><html><body></body></html>');return
        return super().do_GET()

def run(args):
    out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT/'web')))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    line,voice_provider=voice(out)
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,headless=True,args=['--no-sandbox'])
            page=browser.new_page();page.set_default_timeout(120000)
            page.goto(f'http://127.0.0.1:{server.server_port}/__character_wdd__')
            source=url(args.benchmark) if args.benchmark else page.evaluate("async()=> (await (await import('/shelly.mjs')).shelly('example')).art")
            print('Build actual semantic rig',flush=True)
            page.evaluate("""async ([source,line])=>{
              const {createCharacter,characterFile,openCharacterFile}=await import('/characters.mjs');
              const {separateWishArtwork,drawWishArtwork,decodeWishArtwork}=await import('/semantic-artwork.mjs');
              const {blankProject,readProject}=await import('/project.mjs');
              const {loadArt,stage}=await import('/scene.mjs');
              const base=createCharacter('wdd-char','WDD Character',source);
              const actor=await separateWishArtwork(source,base);
              window.buildActor=actor;
              const round=openCharacterFile(JSON.parse(JSON.stringify(characterFile(actor))),'wdd-char');
              window.char=characterFile(round);
              const [w,h]=round.modelGuide.sourceSize;
              const c=document.createElement('canvas');c.width=w;c.height=h;
              const ctx=c.getContext('2d',{willReadFrequently:true}),images=await decodeWishArtwork(round);
              drawWishArtwork(ctx,round,images,w,h,0,{},[0,1]);
              window.still=c.toDataURL('image/png');
              const before=ctx.getImageData(0,0,w,h).data;
              ctx.clearRect(0,0,w,h);ctx.drawImage(images.get(round.art),0,0,w,h);
              const after=ctx.getImageData(0,0,w,h).data;
              let worst=0,failed=0,n=0;for(let i=0;i<after.length;i+=4){if(!after[i+3]&&!before[i+3])continue;n++;let delta=0;for(let k=0;k<4;k++)delta=Math.max(delta,Math.abs(before[i+k]-after[i+k]));worst=Math.max(worst,delta);if(delta>3)failed++;}
              window.reconstruction={worst,failed,pixels:n};
              const head=round.layers.head;
              // Authored motion on independent saved joints including body and hair.
              head.joint.keys=[{time:0,rotation:0},{time:1.1,rotation:-2},{time:2.2,rotation:2},{time:3.5,rotation:0}];
              if(round.layers.hair_curl)round.layers.hair_curl.joint.keys=[{time:0,rotation:0},{time:1.2,rotation:1.5},{time:2.2,rotation:-1.5},{time:3.5,rotation:0}];
              round.layers.upper_arm_R.joint.keys=[{time:0,rotation:0},{time:1.2,rotation:-3},{time:2.2,rotation:3},{time:3.5,rotation:0}];
              const project=blankProject({title:'WDD Character · native cutout performance'});project.duration=4;project.actors=[round];project.lines=[line];project.shots=[{id:'master',name:'Full body',start:0,focal:35,target:'both'},{id:'detail',name:'Face performance',start:1.25,focal:65,target:'wdd-char'}];
              readProject(project);window.project=project;await loadArt(project);
              const cv=document.createElement('canvas');cv.width=1920;cv.height=1080;
              window.frame=t=>{stage(cv,project,t,null,false,true);return cv.toDataURL('image/png');};
              window.detailFrame=(t,blink,open)=>{ctx.clearRect(0,0,w,h);drawWishArtwork(ctx,round,images,w,h,t,{blink,gaze:.4,brow:.4},[open,1]);return c.toDataURL('image/png');};
            }""",[source,line])
            meta=page.evaluate("window.buildActor.modelGuide")
            reconstruction=page.evaluate("window.reconstruction")
            print('Visible:',len(meta['visible']),'missing face:',meta['missingFace'],'rest reconstruction:',reconstruction,flush=True)
            assert reconstruction['failed']/reconstruction['pixels']<.001,reconstruction
            if args.benchmark:
                assert meta['benchmark'] and not meta['missingFace'],meta
                assert {'hair_front','hair_curl','garment_bodice','garment_skirt','earring_L','necklace','rings_L','shoe_R'}<=set(meta['visible']),meta
            # Persist the real editable character and complete project through LOM.
            actor=page.evaluate('window.char')
            project=page.evaluate('window.project')
            assert actor['character']['modelGuide']==meta
            (out/'character.ltkactor').write_text(json.dumps(actor,separators=(',',':')))
            (out/'performance.ltkstudio').write_text(json.dumps(project,separators=(',',':')))
            engine=lom.Engine(out/'acceptance.db')
            record=engine.action(dict(action='import',document=project))['project']
            reopened=engine.action(dict(action='open',project=record['id']))['document']
            assert reopened==project
            write_art(out/'rest.png',page.evaluate('window.still'))
            write_art(out/'expression.png',page.evaluate('window.detailFrame(1.2,1,.8)'))
            assert sha(out/'rest.png')!=sha(out/'expression.png')
            frames=out/'frames';frames.mkdir(exist_ok=True)
            for i in range(96):
                write_art(frames/f'frame-{i:04d}.png',page.evaluate('t=>window.frame(t)',i/24))
            browser.close()
        command=['ffmpeg','-v','error','-y','-framerate','24','-i',str(frames/'frame-%04d.png'),'-i',str(out/'dialogue.wav'),'-af','apad','-t','4','-c:v','libx264','-pix_fmt','yuv420p','-r','24','-c:a','aac','-ar','48000','-ac','2',str(out/'performance.mp4')]
        subprocess.run(command,check=True)
        streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(out/'performance.mp4')]))['streams']
        video=next(x for x in streams if x['codec_type']=='video');audio=next(x for x in streams if x['codec_type']=='audio')
        assert (video['width'],video['height'],int(video['nb_read_frames']))==(1920,1080,96) and audio['channels']==2 and audio['sample_rate']=='48000'
        assert len({sha(p) for p in frames.glob('*.png')})>24
        receipt=dict(technical='pass',artistic='pending',benchmark=meta['benchmark'],visible=meta['visible'],controlOnly=meta['controlOnly'],missingFace=meta['missingFace'],missingBody=meta['missingBody'],inferredUnderpaint=meta['inferredUnderpaint'],missingViews=meta['missingViews'],reconstruction=reconstruction,voice=voice_provider,frames=96,resolution=[1920,1080],sha256={p.name:sha(p) for p in (out/'character.ltkactor',out/'performance.ltkstudio',out/'rest.png',out/'performance.mp4')})
        (out/'receipt.json').write_text(json.dumps(receipt,indent=2))
        print('PASS: editable LOM roundtrip + real 96-frame 1080p performance',flush=True)
    finally:server.shutdown()

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--benchmark',type=Path);parser.add_argument('--output',type=Path,required=True);run(parser.parse_args())
