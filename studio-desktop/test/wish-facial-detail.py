"""Native WDD acceptance for independently posed ocular caps and lashes.
This runs the real film rig evaluator and optionally the actual EGL stage."""
import argparse,hashlib,json,sys
from copy import deepcopy
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from film_binding import bind_stage
from film.lai_v1.library import prepare_cast
from film.rig_runtime import skin
from film.stage_preview import render

def verify(doc,out,geometry_only=False,motion=False):
    obj=bind_stage(prepare_cast(deepcopy(doc)))['stage3d']['objects'][0]
    parts=obj['rig']['parts'];names={p['name']:i for i,p in enumerate(parts)}
    detail=doc['reconstruction']['facialAnatomy']
    neutral=deepcopy(obj);neutral['clip']=-1;neutral.pop('filmExpressions',None);neutral.pop('morphWeights',None)
    zero=skin(neutral,0)
    def at(weights):return skin(dict(neutral,morphWeights=weights),0)
    def gap(a,b):return float(np.max(np.abs(a-b)))
    result={'provider':'native film rig evaluator','eyeMotion':{},'minimumProjectedAreaRatio':1.,'maximumLashRootGap':0.,'lashFibers':0}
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
                def area(vertices):
                    t=vertices[tris,:2];a,b=t[:,1]-t[:,0],t[:,2]-t[:,0]
                    return a[:,0]*b[:,1]-a[:,1]*b[:,0]
                old,new=area(zero[k]),area(posed[k]);mask=np.abs(old)>1e-8
                assert np.all(old[mask]*new[mask]>0),'Native gaze triangle inversion'
                result['minimumProjectedAreaRatio']=min(result['minimumProjectedAreaRatio'],float(np.min(new[mask]/old[mask])))
        closed=at({'Blink '+side:1});combined=at({'Blink '+side:1,prefix+'right':1,prefix+'up':1})
        assert all(gap(closed[k],combined[k])<1e-10 for k in es)
        assert gap(at({prefix+'left':1,prefix+'right':1})[i],zero[i])<1e-10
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
    if motion:render(doc,out/'motion',[i/24 for i in range(120)],1920,1080)
    (out/'detail-receipt.json').write_text(json.dumps(result,indent=2))
    print(json.dumps(result,indent=2),flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--source',required=True);p.add_argument('--output',required=True);p.add_argument('--geometry-only',action='store_true');p.add_argument('--motion',action='store_true');a=p.parse_args()
    out=Path(a.output);out.mkdir(parents=True,exist_ok=True)
    verify(json.loads(Path(a.source).read_text()),out,a.geometry_only,a.motion)
