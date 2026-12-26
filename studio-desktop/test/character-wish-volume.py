"""Native multi-view acceptance for the production semantic-to-3D cast path."""
import argparse
import base64
import io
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
from film.rig_runtime import skin, world_poses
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
        for name in ('volume', 'articulation', 'face-views', 'face-performance', 'hair-views', 'hair-motion'):
            if not (output/f'{name}.ltkstudio').exists():
                continue
            doc = json.loads((output/f'{name}.ltkstudio').read_text())
            record = engine.action(dict(action='import', document=doc))['project']
            reopened = engine.action(dict(action='open', project=record['id']))['document']
            assert reopened == doc
            assert engine.action(dict(action='castRevision', project=record['id'], commit=record['head']))['document'] == doc
            docs.append(reopened)
        if (output/'gaze-performance.ltkstudio').exists():
            gaze=json.loads((output/'gaze-performance.ltkstudio').read_text())
            record=engine.action(dict(action='import',document=gaze))['project']
            assert engine.action(dict(action='open',project=record['id']))['document']==gaze
            assert engine.action(dict(action='castRevision',project=record['id'],commit=record['head']))['document']==gaze
        # Exercise the real production LOM binding on this same editable rig.
        record = engine.action(dict(action='import', document=docs[0]))['project']
        review = engine.action(dict(action='filmBindStage',project=record['id'],
            revision=record['revision'],shot=docs[0]['shots'][0]['id'],profile='character-review',renderer='mitsuba'))
        assert review['document']['stage3d'] == docs[0]['stage3d']
        assert review['document']['filmScene']['renderer'] == 'mitsuba'
        assert engine.action(dict(action='open', project=record['id']))['document'] == review['document']
        second = bind_stage(review['document'], profile='character-review', renderer='cycles')
        assert second['stage3d'] == review['document']['stage3d']
        assert second['filmScene']['filmLights'] == review['document']['filmScene']['filmLights']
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
    if (parity:=receipt.get('detailEvidence',{}).get('gazeParity')):
        neutral=deepcopy(obj);neutral['clip']=-1;neutral.pop('filmExpressions',None)
        error=0.
        for sample in parity:
            matrices=world_poses(dict(neutral,morphWeights=sample['weights']),0)
            actual=np.asarray([matrices[j].T.flatten() for j in sample['joints']])
            error=max(error,float(np.max(np.abs(actual-np.asarray(sample['matrices'])))))
        assert error<1e-9,('Viewport/native globe rotations diverged',error)
        receipt['nativeGlobeMatrixParity']=error
    receipt.update(nativeFilmBinding='pass', nativeSkinBorderComparisons=compared, nativeSkinMaxGapMetres=max_gap)
    views = render(docs[0], output/'views', [0, 2, 4, 6], 1920, 1080)
    motion = render(docs[1], output/'motion', [4*i/motion_frames for i in range(motion_frames)], 1920, 1080)
    if len(docs) >= 4:
        receipt['facialOutcome'] = verify_face(docs[2], docs[3], output)
    if len(docs) == 6:
        receipt['hairOutcome'] = verify_hair(docs[4], docs[5], actor, output, receipt['hairEvidence'])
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
    full=performance.get('reconstruction',{}).get('facialAnatomy',{}).get('gazeConstruction',{}).get('schema')=='wish-ocular-globe/1'
    if full:
        # Mark the *whole rigid globe* in an instrumented actual render.
        # A successful blink is occlusion by moving lids, never shrinkage.
        mask=deepcopy(performance);mask['stage3d']['sky']='#000000'
        rig=mask['stage3d']['objects'][0]['rig']
        slots={p['material']:p['name'][-1] for p in rig['parts'] if p.get('surfaceGroup','').startswith('ocular-globe-')}
        for i,m in enumerate(rig['materials']):
            side=slots.get(i);m.clear();m.update(base=[0,1,0,1] if side=='R' else [1,0,0,1] if side=='L' else [0,0,0,1],roughness=.6,metallic=0,traceUnlit=True)
        frames=render(mask,output/'ocular-occlusion',[0,2],1280,720)
        def count(path,side):
            a=np.asarray(Image.open(path).convert('RGB'));k=1 if side=='R' else 0
            return int(np.count_nonzero((a[:,:,k]>180)&(a[:,:,1-k]<35)&(a[:,:,2]<35)))
        closure={}
        for side in ('R','L'):
            before,after=[count(p,side) for p in frames];assert before>20,('No visible globe',side)
            closure[side]=1-after/before
    else:closure = {side: 1-lens_area(2, side)/lens_area(0, side) for side in ('R', 'L')}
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
    ear_evidence = {}
    for role, e in performance.get('reconstruction', {}).get('facialAnatomy', {}).get('earConstruction', {}).items():
        i = by_name[role]
        head = parts[by_name['head']]
        links = parts[i]['surfaceLinks']
        root = set(links) & set(head['surfaceLinks'])
        assert len(root) == e['rootLinks']
        joint = next(j for j, node in enumerate(obj['rig']['nodes']) if node['name'] == role)
        neutral = deepcopy(obj); neutral['clip'] = -1
        neutral.pop('jointRolls', None)
        turned = deepcopy(neutral); turned['jointRolls'] = {str(joint): 20}
        a, b = skin(neutral, 0), skin(turned, 0)
        delta = np.linalg.norm(a[i] - b[i], axis=1)
        root_gap = max(float(d) for k, d in zip(links, delta) if k in root)
        motion = max(float(d) for k, d in zip(links, delta) if k not in root)
        assert root_gap < 1e-7 and motion > .001
        ear_evidence[role] = dict(sharedRoots=len(root), nativeRootGapMetres=root_gap, nativeMotionMetres=motion)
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
                nativeEyeApertureReduction=closure, nativeEarArticulation=ear_evidence, nativeFacialWeldComparisons=count, nativeMaxGapMetres=gap,
                closedEnamelPixels=closed, openEnamelPixels=opened_pixels,
                views=[digest(p) for p in views], expressions=[digest(p) for p in expressions],
                occlusion=[digest(p) for p in masks])

def verify_hair(orbit, motion, actor, output, evidence):
    """Verify actual secondary skin motion and visible hair from nine views."""
    obj=bind_stage(prepare_cast(deepcopy(motion)))['stage3d']['objects'][0]
    rig=obj['rig']; groom=motion['reconstruction']['hairGroom']
    moving={l[k] for l in groom['locks'] for k in ('bendJoint','tipJoint')}
    rigid=deepcopy(obj)
    rigid['rig'].pop('hairDynamics')
    assert not any(c['node'] in moving for c in rig['clips'][obj['clip']]['channels'])
    a,b=skin(obj,.9),skin(rigid,.9)
    parity=0.
    for f in evidence['parity']:
        worlds=world_poses(obj,f['time'])
        actual=np.array([worlds[i].T.flatten() for i in evidence['parityJoints']])
        parity=max(parity,float(np.max(np.abs(actual-np.asarray(f['matrices'])))))
    assert parity<1e-7, f'Live hair viewport/native solver diverged: {parity}'
    before=world_poses(obj,.55);world_poses(obj,2.3);after=world_poses(obj,.55)
    assert np.array_equal(before,after)
    evidence.pop('parity');evidence.pop('parityJoints')

    by_name={p['name']:i for i,p in enumerate(rig['parts'])}
    root_max=tip_max=0.; animated=0
    for lock in groom['locks']:
        i=by_name[lock['part']];p=rig['parts'][i];uv=np.asarray(p['uv']);gap=np.linalg.norm(a[i]-b[i],axis=1)
        root_max=max(root_max,float(gap[uv[:,1]<=.20].max()))
        tip=float(gap[uv[:,1]>=.75].max());tip_max=max(tip_max,tip)
        animated+=tip>.00015
    assert root_max<1e-7 and tip_max>.001 and animated>=.7*len(groom['locks'])
    times=list(range(0,18,2))
    views=render(orbit,output/'hair-views',times,1920,1080)
    digest=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
    assert len(set(map(digest,views)))==len(times)
    # Instrument only material slots on the exact same meshes. Green pixels
    # prove visible geometry, not a projected photograph. Red face is the
    # alignment anchor for an approximate frontal silhouette comparison.
    diag=deepcopy(orbit);diag['stage3d']['sky']='#000000'
    rig=diag['stage3d']['objects'][0]['rig']
    hair_slots={p['material'] for p in rig['parts'] if p['name'].startswith('hair_')}
    head_slot=next(p['material'] for p in rig['parts'] if p['name']=='head')
    # Face material is shared with torso; assign a separate diagnostic slot
    # to the facial sets, never use that torso pigment for alignment.
    rig['materials'].append(dict(base=[1,0,0,1],roughness=.6,metallic=0,traceUnlit=True))
    red=len(rig['materials'])-1
    for p in rig['parts']:
        if p['material']==head_slot and p['name'] not in ('neck','torso','hips') and not p['name'].startswith('ear_'):p['material']=red
    for i,m in enumerate(rig['materials'][:-1]):
        m.clear();m.update(base=[0,1,0,1] if i in hair_slots else [0,0,0,1],roughness=.6,metallic=0,traceUnlit=True)
    masks=render(diag,output/'hair-masks',times,960,540)
    counts=[];frontal=None;face=None
    for i,path in enumerate(masks):
        p=np.asarray(Image.open(path).convert('RGB'))
        mask=(p[:,:,1]>180)&(p[:,:,0]<40)&(p[:,:,2]<40)
        y,x=np.nonzero(mask);assert len(x)>1500, f'No visible groom from angle {i}'
        assert min(x.min(),y.min())>1 and x.max()<p.shape[1]-2 and y.max()<p.shape[0]-2, f'Groom clipped at angle {i}'
        counts.append(int(mask.sum()))
        if i==0:frontal=mask;face=(p[:,:,0]>180)&(p[:,:,1]<40)&(p[:,:,2]<40)
    # Use only the supplied frontal source layer alphas, align the position
    # and scale by visible facial bounds, and report (not falsely certify)
    # the observed silhouette IoU. Rear and side identity is unavailable.
    source=json.loads(actor.read_text())['character']
    def alpha(role):
        url=source['layers'][role]['art'];return np.asarray(Image.open(io.BytesIO(base64.b64decode(url.split(',',1)[1]))).convert('RGBA'))[:,:,3]>140
    measured=alpha('head');hair=np.zeros_like(measured)
    for role in ('hair_back','hair_front','hair_curl'):
        if role in source['layers']:
            q=alpha(role)
            if role=='hair_back':q=q&~measured
            hair|=q
    measured=measured&~hair
    y,x=np.nonzero(measured);yy,xx=np.nonzero(face)
    sx=(xx.max()-xx.min()+1)/max(1,x.max()-x.min()+1);sy=(yy.max()-yy.min()+1)/max(1,y.max()-y.min()+1)
    tx=xx.min()-sx*x.min();ty=yy.min()-sy*y.min()
    board=Image.fromarray((hair*255).astype('uint8')).transform((frontal.shape[1],frontal.shape[0]),Image.Transform.AFFINE,(1/sx,0,-tx/sx,0,1/sy,-ty/sy),resample=Image.Resampling.NEAREST)
    expected=np.asarray(board)>127;intersection=int(np.logical_and(expected,frontal).sum());union=int(np.logical_or(expected,frontal).sum())
    # Exercise the production front-review scene/measurement (the same
    # helper called from Adapt to 3D) using the actual EGL stage provider.
    review_input=output/'review-input.ltkstudio'
    review_scene=output/'review-scene.ltkstudio'
    review_receipt=output/'hair-review.json'
    review_input.write_text(json.dumps(orbit))
    subprocess.run(['node',str(ROOT/'test/hair-review.mjs'),'scene',str(actor),str(review_input),str(review_scene)],check=True)
    review_frame=render(json.loads(review_scene.read_text()),output/'production-hair-review',[0],960,540)[0]
    subprocess.run(['node',str(ROOT/'test/hair-review.mjs'),'measure',str(actor),str(review_frame),str(review_receipt)],check=True)
    review=json.loads(review_receipt.read_text())
    assert abs(review['approximateFrontSilhouetteIoU']-intersection/max(1,union))<.025,review
    review_input.unlink();review_scene.unlink()
    return dict(technical='pass',artistic='pending',productionReview=review,nativeViewportMatrixMaxGap=parity,nativeRandomAccess='pass',nativeAnimatedLocks=int(animated),nativeRootMaxGapMetres=root_max,nativeTipMaxDisplacementMetres=tip_max,viewSHA256=[digest(p) for p in views],maskPixelCounts=counts,
                approximateFrontSilhouetteIoU=intersection/max(1,union),alignment='visible head bounding box, independent XY scale; perspective and hidden guide occlusion approximate',hiddenSurfaceLikeness='unverified')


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

