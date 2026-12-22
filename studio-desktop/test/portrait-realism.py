"""Exercise the compiled portrait controls with a saved portrait job, without tracing it twice."""
from pathlib import Path
import sys
import json
import tempfile

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import film_jobs
film_jobs.command()
import numpy as np
from film.portrait_human import compose, style
from film.portrait_realism import fibers
from film_binding import validate


def check(folder):
    plan=json.loads((folder/'input.json').read_text())
    original=json.loads((folder/'portrait.ltkstudio').read_text())
    brief=plan['portraitBrief']
    voice=plan.get('performanceTake') or plan['lmmiTakes']['dialogue']
    with tempfile.TemporaryDirectory() as tmp:
        out=Path(tmp)
        d,n=compose(brief,out,voice)
        fresh=style(d,brief)
        if original.get("artistryFit"):
            from film.artistry_fit import apply
            fresh["artistrySource"]=original["artistrySource"]
            apply(fresh)
        assert n==round(original['duration']*24)
        assert fresh['stage3d']==original['stage3d']
        assert (out/'mix.wav').read_bytes()==(folder/'mix.wav').read_bytes()
        altered=dict(brief,realism={'Eye':{'pupil_diameter':2.8},'SkinMaterial':{'melanin':.52},
            'HairGroom':{'frizz':.03},'ExpressionModel':{'smile_au12':.32}})
        d,n=compose(altered,out,voice)
        modified=style(d,altered)
        validate(modified)
        a,b=[doc['stage3d']['objects'][0] for doc in [fresh,modified]]
        for slot in (0,8):
            assert a['rig']['materials'][slot]['baseMap']!=b['rig']['materials'][slot]['baseMap']
        assert a['filmExpressions']['mouth-corner-puller']!=b['filmExpressions']['mouth-corner-puller']
        assert a['filmExpressions']['mouth-open']==b['filmExpressions']['mouth-open']
        def generate(actor):
            part=next(p for p in actor['rig']['parts'] if p.get('name')=='Temple curls')
            controls={c['component']:c for c in actor['realism']['components']}
            points=np.asarray(part['points'])[None]
            v,f=fibers(points,controls['HairGroom'],controls['HairMaterial'])
            assert np.isfinite(v).all() and max(f)<v.shape[1] and min(f)==0
            return v
        assert not np.allclose(generate(a),generate(b))
    print('PASS deterministic rebuild and independent skin, eye, groom and smile controls')


if __name__=='__main__':
    check(Path(sys.argv[1]))
