"""Live native photo-generation gate. Does not claim artistic acceptance."""
import argparse, base64, hashlib, json, subprocess, sys
from pathlib import Path
from PIL import Image, ImageStat
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from film import lii, lii_setup

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--photo',type=Path,required=True)
    p.add_argument('--output',type=Path,required=True)
    p.add_argument('--framing',choices=['full','cropped'],default='cropped')
    p.add_argument('--marks',type=Path,help='Reviewed normalized wardrobePoints, and optional facePoints')
    p.add_argument('--face',type=Path,help='Optional secondary face photo')
    p.add_argument('--prompt',default='Preserve the subject and wardrobe. Full-length original stylized adult character, refined detailed materials, natural hands and shoes.')
    a=p.parse_args();a.output.mkdir(exist_ok=True,parents=True)
    conditioned=a.output/'conditioning.png'
    cmd=['node',str(ROOT/'test/character-photo-prepare.mjs'),str(a.photo.resolve()),str(conditioned.resolve()),a.framing]
    if a.marks:cmd.append(str(a.marks.resolve()))
    if a.face:
        if not a.marks:raise ValueError('Select reviewed marks for both reference images.')
        cmd.append(str(a.face.resolve()))
    prep=json.loads(subprocess.check_output(cmd))
    receipt={'preparation':prep,'generation':'blocked','artistic':'pending','rigging':'not yet executed'}
    try:
        req=dict(prompt=a.prompt,reference=lii.PREFIX+base64.b64encode(conditioned.read_bytes()).decode(),size='512x768',finish='wdd-full',steps=24,redraw=58 if prep.get('pose') else 64,seed=42)
        runtime, config=lii_setup.installed_runtime(lii.ROOT)
        if not lii_setup.tested(runtime, config):
            raise ValueError('Full-body local model proof is missing. Run the existing 512x768 / 24-step probe first.')
        proof=json.loads((runtime/'probe.json').read_text())
        if proof['receipts'][0]['size']!=req['size'] or proof['receipts'][0]['steps']<req['steps']:
            raise ValueError('The local CPU probe does not cover the requested full-body settings.')
        measured={}
        result=lii.generate(req, runtime, _cpu_profile=proof['execution'][0]['cpuProfile'], _measurement=measured)
        assert 0<measured['peakRSSBytes']<=lii.CPU_CAP_BYTES and measured['addressSpaceCeilingBytes']==lii.CPU_CAP_BYTES
        receipt['execution']=measured
        data=base64.b64decode(result['art'].split(',',1)[1],validate=True)
        candidate=a.output/'candidate.png';candidate.write_bytes(data)
        with Image.open(candidate) as im:
            im.load();assert im.size==(512,768)
            assert max(ImageStat.Stat(im.convert('RGB')).stddev)>5,'Blank rendered output'
        native=result['receipt'];assert native['mode']=='img2img' and native['finish']=='wdd-full'
        assert native['referenceSHA256']==prep['conditioningSHA256'] and native['sha256']==hashlib.sha256(data).hexdigest()
        receipt.update(generation='executed',native=native)
        framing=json.loads(subprocess.check_output(['node',str(ROOT/'test/character-photo-framing.mjs'),str(candidate),str(a.output/'matte.png')]))
        receipt['framing']=framing
        if framing['result']!='candidate':
            receipt['artistic']='rejected-framing'
            raise ValueError('Native generation executed but the complete-figure composition gate rejected the output.')
        receipt['rigging']=json.loads(subprocess.check_output(['node',str(ROOT/'test/character-photo-rig.mjs'),str(a.output/'matte.png'),str(a.output)]))
        if receipt['rigging']['status']!='editable-draft':
            raise ValueError('Native draft has missing visible body or face plates; the guide requires repair.')
        if not receipt['rigging']['posedPixels']:
            raise ValueError('The saved actor did not demonstrate keyed body deformation.')
    except Exception as error:
        receipt['error']=str(error)
        raise
    finally:
        (a.output/'photo-receipt.json').write_text(json.dumps(receipt,indent=2))
if __name__=='__main__':main()
