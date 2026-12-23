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
from film.rig_runtime import skin
from film_binding import bind_stage, validate_surface_links
from film.lai_v1.library import prepare_cast
from copy import deepcopy


def run(actor, output, motion_frames=4):
    output.mkdir(parents=True, exist_ok=True)
    subprocess.run(['node', str(ROOT/'test/character-wish-volume.mjs'), str(actor), str(output)], check=True)
    receipt = json.loads((output/'receipt.json').read_text())
    with tempfile.TemporaryDirectory() as tmp:
        engine = lom.Engine(Path(tmp)/'acceptance.db')
        docs = []
        for name in ('volume', 'articulation', 'face-views', 'face-performance'):
            if not (output/f'{name}.ltkstudio').exists():
                continue
            doc = json.loads((output/f'{name}.ltkstudio').read_text())
            record = engine.action(dict(action='import', document=doc))['project']
            reopened = engine.action(dict(action='open', project=record['id']))['document']
            assert reopened == doc
            assert engine.action(dict(action='castRevision', project=record['id'], commit=record['head']))['document'] == doc
            docs.append(reopened)
    # Native cinema uses a distinct Python skin evaluator. Verify the same
    # canonical border under that evaluator and the actual film binding.
    bound = bind_stage(prepare_cast(deepcopy(docs[1])))
    obj = bound['stage3d']['objects'][0]
    validate_surface_links(obj['rig'])
    max_gap = 0.0
    compared = 0
    for t in (0.5, 1, 2.5, 3):
        posed = skin(obj, t)
        seen = {}
        for part, vertices in zip(obj['rig']['parts'], posed):
            for v, link in zip(vertices, part.get('surfaceLinks', [])):
                key = part['surfaceGroup'], link
                if key in seen and seen[key][0] != part['name']:
                    max_gap = max(max_gap, float(np.linalg.norm(v - seen[key][1])))
                    compared += 1
                elif key not in seen:
                    seen[key] = part['name'], v
    assert compared > 0 and max_gap < 1e-7, 'Native cinema evaluator separated a joined surface'
    receipt.update(nativeFilmBinding='pass', nativeSkinBorderComparisons=compared, nativeSkinMaxGapMetres=max_gap)
    views = render(docs[0], output/'views', [0, 2, 4, 6], 1920, 1080)
    motion = render(docs[1], output/'motion', [4*i/motion_frames for i in range(motion_frames)], 1920, 1080)
    if len(docs) == 4:
        receipt['facialOutcome'] = verify_face(docs[2], docs[3], output)
    verify(output, receipt, views, motion)
    print('PASS: native four-view render, animated frames and LOM revision roundtrip', flush=True)


def verify_face(portrait, performance, output):
    """Render actual close-ups and check visible enamel occlusion in the stage."""
    obj = bind_stage(prepare_cast(deepcopy(performance)))['stage3d']['objects'][0]
    validate_surface_links(obj['rig'])
    parts = obj['rig']['parts']
    by_name = {p['name']: i for i, p in enumerate(parts)}
    posed = [skin(obj, t) for t in (0, 1, 2)]
    oral = set(parts[by_name['mouth_interior']]['surfaceLinks'])
    def lip_gap(frame):
        p, q = (parts[by_name[n]] for n in ('upper_lip', 'lower_lip'))
        a, b = (posed[frame][by_name[n]] for n in ('upper_lip', 'lower_lip'))
        upper, lower = set(p['surfaceLinks']), set(q['surfaceLinks'])
        uy = [v[1] for v, k in zip(a, p['surfaceLinks']) if k in oral and k not in lower]
        ly = [v[1] for v, k in zip(b, q['surfaceLinks']) if k in oral and k not in upper]
        assert uy and ly
        return float(np.mean(uy) - np.mean(ly))
    opened = lip_gap(1) - lip_gap(0)
    assert opened > .003, f'Native mouth rim failed to separate: {opened}'
    def lens_area(frame, side):
        # Project the *actual* exposed lens triangles into the front plane.
        # A curved, tilted closing seam may retain Y span while its exposed
        # area correctly collapses; bounding-box height cannot detect this.
        area = 0.0
        for role in ('eye', 'iris'):
            i = by_name[f'{role}_{side}']
            t = posed[frame][i][np.asarray(parts[i]['indices']).reshape(-1, 3), :2]
            a, b = t[:, 1]-t[:, 0], t[:, 2]-t[:, 0]
            area += float(np.abs(a[:,0]*b[:,1] - a[:,1]*b[:,0]).sum()*.5)
        return area
    closure = {side: 1-lens_area(2, side)/lens_area(0, side) for side in ('R', 'L')}
    assert min(closure.values()) > .85, f'Native blink did not close lens: {closure}'
    count, gap = 0, 0.0
    for frame in posed:
        seen = {}
        for p, vertices in zip(parts, frame):
            if not p.get('surfaceGroup','').startswith('head+facial-anatomy'):
                continue
            for link, point in zip(p['surfaceLinks'], vertices):
                if link in seen:
                    count += 1
                    gap = max(gap, float(np.linalg.norm(point-seen[link])))
                else:
                    seen[link] = point
    assert count and gap < 1e-7
    views = render(portrait, output/'face-views', [0, 2, 4], 1920, 1080)
    expressions = render(performance, output/'face-expressions', [0, 1, 2, 3], 1920, 1080)
    # Render an instrumented *copy* of the identical scene: enamel green,
    # all other opaque geometry black. Pixel count measures true depth
    # occlusion instead of mistaking light-colored lip texture for teeth.
    diagnostic = deepcopy(performance)
    diagnostic['stage3d']['sky'] = '#000000'
    rig = diagnostic['stage3d']['objects'][0]['rig']
    tooth_slots = {p['material'] for p in rig['parts'] if p['name'].startswith('teeth_')}
    for i, m in enumerate(rig['materials']):
        m.clear()
        m.update(base=[0, 1, 0, 1] if i in tooth_slots else [0, 0, 0, 1],roughness=.6,metallic=0,traceUnlit=True)
    masks = render(diagnostic, output/'enamel-occlusion', [0, 1], 1280, 720)
    def marker(path):
        a = np.asarray(Image.open(path).convert('RGB'))
        return int(np.count_nonzero((a[:,:,1] > 180) & (a[:,:,0] < 35) & (a[:,:,2] < 35)))
    closed, opened_pixels = map(marker, masks)
    assert opened_pixels > 20 and closed <= 5 and closed < opened_pixels*.05, (closed, opened_pixels)
    digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
    assert len({digest(p) for p in views}) == len(views)
    assert len({digest(p) for p in expressions}) == len(expressions)
    return dict(technical='pass', artistic='pending', nativeMouthRimIncreaseMetres=opened,
                nativeEyeApertureReduction=closure, nativeFacialWeldComparisons=count, nativeMaxGapMetres=gap,
                closedEnamelPixels=closed, openEnamelPixels=opened_pixels,
                views=[digest(p) for p in views], expressions=[digest(p) for p in expressions],
                occlusion=[digest(p) for p in masks])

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
