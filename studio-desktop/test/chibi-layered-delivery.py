"""Persist and reopen the actual layered scene, then encode and probe delivery."""
import argparse,hashlib,json,subprocess,sys
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
import lom

def main():
    p=argparse.ArgumentParser();p.add_argument('--evidence',type=Path,required=True);a=p.parse_args()
    out=a.evidence.resolve();project=out/'performance.ltkstudio';actor=out/'character.ltkactor'
    doc=json.loads(project.read_text());assert doc['actors'][0]['chibiRig']==json.loads(actor.read_text())['character']['chibiRig']
    engine=lom.Engine(out/'acceptance.db');record=engine.action({'action':'import','document':doc})['project']
    reopened=engine.action({'action':'open','project':record['id']})['document'];assert reopened==doc
    frames=out/'stage-frames';files=sorted(frames.glob('frame-*.png'));assert len(files)==48
    hashes={hashlib.sha256(f.read_bytes()).hexdigest() for f in files};assert len(hashes)>24
    for path in (files[0],files[24],files[-1]):
        with Image.open(path) as im:assert im.size==(1920,1080)
    video=out/'performance.mp4'
    subprocess.run(['ffmpeg','-v','error','-y','-framerate','24','-i',str(frames/'frame-%03d.png'),'-c:v','libx264','-pix_fmt','yuv420p',str(video)],check=True)
    stream=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(video)]))['streams'][0]
    assert (stream['width'],stream['height'],int(stream['nb_read_frames']),stream['r_frame_rate'])==(1920,1080,48,'24/1')
    receipt={'technical':'pass','lomRoundtrip':True,'nativeSceneFrames':48,'uniqueFrames':len(hashes),'resolution':[1920,1080],'rate':24,'artistic':'pending; flat cutout only','sha256':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in [actor,project,video]}}
    (out/'delivery-receipt.json').write_text(json.dumps(receipt,indent=2));print(json.dumps(receipt),flush=True)
if __name__=='__main__': main()
