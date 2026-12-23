"""Native WDD acceptance for independently posed ocular globes/caps and lashes.
This runs the real film rig evaluator and optionally the actual EGL stage."""
import argparse,hashlib,json,sys
from copy import deepcopy
from PIL import Image
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from film_binding import bind_stage
from film.lai_v1.library import prepare_cast
from film.rig_runtime import skin,world_poses,placement,resolve_facial_gaze
from film.ocular_rig import contact_depth,validate_ocular_rig
from film.stage_preview import render

def verify(doc,out,geometry_only=False,motion=False):
    obj=bind_stage(prepare_cast(deepcopy(doc)))['stage3d']['objects'][0]
    parts=obj['rig']['parts'];names={p['name']:i for i,p in enumerate(parts)}
    detail=doc['reconstruction']['facialAnatomy'];full=detail['gazeConstruction']['schema']=='wish-ocular-globe/1'
    neutral=deepcopy(obj);neutral['clip']=-1;neutral.pop('filmExpressions',None);neutral.pop('morphWeights',None)
    zero=skin(neutral,0)
    def at(weights):return skin(dict(neutral,morphWeights=weights),0)
    def gap(a,b):return float(np.max(np.abs(a-b)))
    result={'provider':'native film rig evaluator','eyeMotion':{},'minimumProjectedAreaRatio':1.,'maximumLashRootGap':0.,'lashFibers':0,'maxRigidEdgeErrorMetres':0.,'minimumLidClearanceMetres':None}
    for side in ('R','L'):
        other='L' if side=='R' else 'R';i=names['iris_'+side];op=names['iris_'+other]
        prefix='Gaze '+side+' '
        es=[names['eye_'+side],i]
        for directions in [('left',),('right',),('up',),('down',),('left','up'),('left','down'),('right','up'),('right','down')]:
            posed=at({prefix+d:1 for d in directions})
            displacement=gap(posed[i],zero[i])
            assert displacement>.001 and gap(posed[op],zero[op])<1e-10
            result['eyeMotion'][side+' '+'+'.join(directions)]=displacement
            for k in es:
                tris=np.asarray(parts[k]['indices']).reshape(-1,3)
                if full:
                    def edges(vertices):
                        t=vertices[tris];return np.linalg.norm(t-np.roll(t,1,axis=1),axis=2)
                    error=gap(edges(zero[k]),edges(posed[k]));result['maxRigidEdgeErrorMetres']=max(error,result['maxRigidEdgeErrorMetres'])
                    assert error<1e-10,'Globe deformed rather than rotated'
                    continue
                def area(vertices):
                    t=vertices[tris,:2];a,b=t[:,1]-t[:,0],t[:,2]-t[:,0]
                    return a[:,0]*b[:,1]-a[:,1]*b[:,0]
                old,new=area(zero[k]),area(posed[k]);mask=np.abs(old)>1e-8
                assert np.all(old[mask]*new[mask]>0),'Native gaze triangle inversion'
                result['minimumProjectedAreaRatio']=min(result['minimumProjectedAreaRatio'],float(np.min(new[mask]/old[mask])))
        closed=at({'Blink '+side:1});combined=at({'Blink '+side:1,prefix+'right':1,prefix+'up':1})
        assert all(gap(closed[k],combined[k])<1e-10 for k in es)
        assert gap(at({prefix+'left':1,prefix+'right':1})[i],zero[i])<1e-10
    if full:
        # Undo placement + fitting + head transform; verify the actual
        # triangle vertices on the nonlinear contact surface at 11 samples.
        rig=neutral['rig'];fit=rig['fit'];head=next(i for i,n in enumerate(rig['nodes']) if n['name']=='head')
        head_bind=np.asarray(rig['skins'][0]['bind'][head]).reshape(4,4).T
        worlds=world_poses(neutral,0);head_inverse=np.linalg.inv(worlds[head]@head_bind)
        stage_inverse=np.linalg.inv(placement(neutral,0))
        eyes={n['gaze']['side']:n['gaze'] for n in rig['nodes'] if n.get('gaze')};clearances=[]
        for t in np.linspace(0,1,11):
            values={'Blink R':float(t),'Blink L':float(t),'Gaze L up':.6,'Gaze R right':.7,'Brow L':.3}
            posed=at(values)
            for p,vertices in zip(parts,posed):
                if not p.get('lidContact'):continue
                local=(stage_inverse@np.column_stack((vertices,np.ones(len(vertices)))).T).T[:,:3]
                local[:,1]+=fit['bottom'];local=local*fit['size']+np.asarray(fit['center'])
                local=(head_inverse@np.column_stack((local,np.ones(len(local)))).T).T[:,:3]
                for e in p['lidContact']:
                    x,y,z=local[e['index']];depth=contact_depth(eyes[e['side']],x,y)
                    if np.isfinite(depth):clearances.append(float(z-depth))
        assert clearances and min(clearances)>-2e-6,('Lid contact penetration',min(clearances))
        result['minimumLidClearanceMetres']=min(clearances)
        # Reject an eye pivot missing its inverse bind and a missing contact.
        broken=deepcopy(rig);next(n for n in broken['nodes'] if 'gaze' in n)['gaze']['center'][0]+=.01
        try:validate_ocular_rig(broken);raise AssertionError('Detached pivot accepted')
        except ValueError:pass
        result['minimumProjectedAreaRatio']=None
    frames=[skin(obj,t) for t in range(6)]
    # Test actual animation curves as well as the static evaluator.
    assert gap(frames[1][names['iris_R']],frames[0][names['iris_R']])>.001
    assert gap(frames[1][names['iris_L']],frames[0][names['iris_L']])<1e-10
    assert gap(frames[2][names['iris_L']],frames[0][names['iris_L']])>.001
    combined=at({'Jaw open':.6,'Lip round':.5,'Brow R':.4,'Brow L':.7,'Blink R':.85,'Blink L':.85})
    for side,evidence in detail.get('lashConstruction',{}).items():
        i=names['eyelash_fibers_'+side];result['lashFibers']+=evidence['fibers']
        for root in evidence['roots']:
            hi=next(i for i,p in enumerate(parts) if root['lidLink'] in p.get('surfaceLinks',[]))
            vertex=parts[hi]['surfaceLinks'].index(root['lidLink'])
            for posed in frames+[combined]:
                a=posed[i][root['rootVertices']].mean(axis=0);b=posed[hi][vertex]
                result['maximumLashRootGap']=max(result['maximumLashRootGap'],float(np.linalg.norm(a-b)))
        assert gap(combined[i],zero[i])>.001
    assert result['maximumLashRootGap']<1e-5
    for role in ('upper_lip','lower_lip'):
        m=obj['rig']['materials'][parts[names[role]]['material']]
        assert m['physicalSurface']=='lip/1' and all(k in m for k in ('baseMap','normalMap','surfaceMap'))
    result.update(blinkGaze='pass',independentTimeline='pass',opposingGaze='pass',lipProfile='lip/1',technical='pass',artistic='pending')
    if not geometry_only:
        files=render(doc,out/'gaze-views',list(range(6)),1920,1080)
        result['renderedViews']=[hashlib.sha256(p.read_bytes()).hexdigest() for p in files]
        assert len(set(result['renderedViews']))>=5
        if full:
            mask=deepcopy(doc);mask['stage3d']['sky']='#000000'
            rig=mask['stage3d']['objects'][0]['rig']
            slots={p['material']:p['name'][-1] for p in rig['parts'] if p.get('surfaceGroup','').startswith('ocular-globe-')}
            for i,m in enumerate(rig['materials']):
                side=slots.get(i);m.clear();m.update(base=[0,1,0,1] if side=='R' else [1,0,0,1] if side=='L' else [0,0,0,1],roughness=.6,metallic=0,traceUnlit=True)
            times=[0,3.6,3.75,3.9,4,5]
            masks=render(mask,out/'blink-occlusion',times,1280,720)
            def count(p,k):
                a=np.asarray(Image.open(p).convert('RGB'))
                return int(np.count_nonzero((a[:,:,k]>180)&(a[:,:,1-k]<35)&(a[:,:,2]<35)))
            result['globeOcclusion']={}
            for side,k in [('R',1),('L',0)]:
                counts=[count(p,k) for p in masks]
                assert counts[0]>20 and counts[4]<counts[0]*.10 and counts[5]==counts[0],('Actual aperture occlusion failed',side,counts)
                assert all(a>b for a,b in zip(counts[:4],counts[1:5])),('Blink occlusion not progressive',side,counts)
                result['globeOcclusion'][side]={'times':times,'visiblePixels':counts,'closedConcealment':1-counts[4]/counts[0]}
            result['occlusionFrames']=[hashlib.sha256(p.read_bytes()).hexdigest() for p in masks]
    if motion:render(doc,out/'motion',[i/24 for i in range(120)],1920,1080)
    (out/'detail-receipt.json').write_text(json.dumps(result,indent=2))
    print(json.dumps(result,indent=2),flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--source',required=True);p.add_argument('--output',required=True);p.add_argument('--geometry-only',action='store_true');p.add_argument('--motion',action='store_true');a=p.parse_args()
    out=Path(a.output);out.mkdir(parents=True,exist_ok=True)
    verify(json.loads(Path(a.source).read_text()),out,a.geometry_only,a.motion)
