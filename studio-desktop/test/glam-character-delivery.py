"""Native voice -> cue timing -> real Studio stage -> LOM -> encoded episode shot."""
import argparse,base64,hashlib,io,json,subprocess,sys,wave
from pathlib import Path
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from dialogue.native_phoneme import native_dialogue_take
import lom

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--evidence',type=Path,required=True);a=ap.parse_args();out=a.evidence.resolve()
    take=native_dialogue_take('Welcome to Lightek Studio.',72)
    duration=take['duration'];cues=take['cues']
    audio=base64.b64decode(take['audio'].split(',',1)[1],validate=True)
    with wave.open(io.BytesIO(audio),'rb') as f:
        pcm=f.readframes(f.getnframes())
    assert 0<duration<3 and np.max(np.abs(np.frombuffer(pcm,dtype='<i2').astype('i4')))>100
    (out/'dialogue.wav').write_bytes(audio)
    line=dict(id='line',actor='glam-wdd',start=0,text='Welcome to Lightek Studio.',delivery='reassured',takes=[take],active=take['id'])
    (out/'line.json').write_text(json.dumps(line))
    subprocess.run(['node',str(ROOT/'test/glam-character-speaking.mjs'),str(out)],cwd=ROOT,check=True)
    doc=json.loads((out/'speaking.ltkstudio').read_text());actor=json.loads((out/'character.ltkactor').read_text())['character'];assert doc['actors'][0]['chibiRig']==actor['chibiRig']
    engine=lom.Engine(out/'acceptance.db');record=engine.action({'action':'import','document':doc})['project']
    reopened=engine.action({'action':'open','project':record['id']})['document'];assert reopened==doc
    def encode(folder,name,audio=False):
        frames=sorted((out/folder).glob('frame-*.png'));assert len(frames)==72
        for p in (frames[0],frames[24],frames[-1]):
            with Image.open(p) as im:assert im.size==(1920,1080)
        cmd=['ffmpeg','-v','error','-y','-framerate','24','-i',str(out/folder/'frame-%03d.png')]
        if audio:cmd+=['-i',str(out/'dialogue.wav'),'-af','apad','-t','3','-c:a','aac','-ar','48000','-ac','2']
        cmd+=['-c:v','libx264','-pix_fmt','yuv420p','-r','24',str(out/name)]
        subprocess.run(cmd,check=True)
        streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(out/name)]))['streams']
        v=next(v for v in streams if v['codec_type']=='video');assert (v['width'],v['height'],int(v['nb_read_frames']),v['r_frame_rate'])==(1920,1080,72,'24/1')
        if audio:
            au=next(s for s in streams if s['codec_type']=='audio');assert au['sample_rate']=='48000' and au['channels']==2
    encode('speech-frames','speaking.mp4',True);encode('detail-frames','detail-motion.mp4')
    receipt={'technical':'pass','lomRoundtrip':True,'nativeVoice':take['provider'],'voiceIdentity':'original synthetic voice; not person in photo','phonemeCues':len(cues),'dialogueSeconds':duration,'speakingFrames':72,'resolution':[1920,1080],'rate':24,'artistic':'pending; illustrated study, not benchmark quality','sha256':{p:hashlib.sha256((out/p).read_bytes()).hexdigest() for p in ['character.ltkactor','speaking.ltkstudio','speaking.mp4','detail-motion.mp4']}}
    (out/'delivery-receipt.json').write_text(json.dumps(receipt,indent=2));print(json.dumps(receipt),flush=True)
if __name__=='__main__':main()
