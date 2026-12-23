"""Native multi-view acceptance for the production semantic-to-3D cast path."""
import argparse
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path
from PIL import Image
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import lom
from film.stage_preview import render


def run(actor, output, motion_frames=4):
    output.mkdir(parents=True, exist_ok=True)
    subprocess.run(['node', str(ROOT/'test/character-wish-volume.mjs'), str(actor), str(output)], check=True)
    receipt = json.loads((output/'receipt.json').read_text())
    with tempfile.TemporaryDirectory() as tmp:
        engine = lom.Engine(Path(tmp)/'acceptance.db')
        docs = []
        for name in ('volume', 'articulation'):
            doc = json.loads((output/f'{name}.ltkstudio').read_text())
            record = engine.action(dict(action='import', document=doc))['project']
            reopened = engine.action(dict(action='open', project=record['id']))['document']
            assert reopened == doc
            assert engine.action(dict(action='castRevision', project=record['id'], commit=record['head']))['document'] == doc
            docs.append(reopened)
    views = render(docs[0], output/'views', [0, 2, 4, 6], 1920, 1080)
    motion = render(docs[1], output/'motion', [4*i/motion_frames for i in range(motion_frames)], 1920, 1080)
    verify(output, receipt, views, motion)
    print('PASS: native four-view render, animated frames and LOM revision roundtrip', flush=True)


def verify(output, receipt, views, motion):
    def check_frames(paths, minimum):
        hashes = [hashlib.sha256(p.read_bytes()).hexdigest() for p in paths]
        assert len(set(hashes)) >= minimum, 'Expected actual distinct renders'
        for path in paths:
            image = np.array(Image.open(path).convert('RGB'))
            assert image.shape == (1080, 1920, 3)
            # Subject pigment is distinguishable from the neutral gray stage.
            rgb = image.astype(int)
            mask = (rgb[:, :, 0] - rgb[:, :, 2] > 25) & (rgb[:, :, 0] > 65)
            y, x = np.nonzero(mask)
            assert len(x) > 1500 and y.min() > 8 and y.max() < 1072, f'Subject absent or cropped: {path}'
        return hashes
    receipt.update(persistence='LOM import/open/castRevision', provider='Studio WebGL stage / EGL', viewSHA256=check_frames(views, 4),
                   motionSHA256=check_frames(motion, max(3, len(motion)//2)), resolution=[1920, 1080], technical='pass', artistic='pending',
                   hiddenSurfaceLikeness='unverified')
    (output/'receipt.json').write_text(json.dumps(receipt, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--actor', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--motion-frames', type=int, default=4)
    args = parser.parse_args()
    if not 4 <= args.motion_frames <= 96:
        parser.error('Choose 4 to 96 motion frames')
    run(args.actor.resolve(), args.output.resolve(), args.motion_frames)
