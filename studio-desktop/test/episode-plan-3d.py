"""Fast, offline script validation independent of both speech and rendering."""
import json
from pathlib import Path
import subprocess
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from film.episode import COMPILE,ROOT
from film.production3d import coverage


def compile_script(text,hd=True):
    result=subprocess.run(['node','--input-type=module','-e',COMPILE],cwd=ROOT,
                          input=json.dumps(dict(script=text,title='Test',production3D=hd)),
                          capture_output=True,text=True,check=True)
    return json.loads(result.stdout)


script='EXT. PIER - NIGHT\n\nLia steps forward.\n\nJO\nLook.\n\nGRANNY\nI see it.'
plan=compile_script(script)
assert plan['samples']==16 and plan['animationFPS']==24
scene=plan['scenes'][0]
assert set(scene['cast'])=={'JO','GRANNY','LIA'}
angles=list(coverage(scene['cast'],scene['dialogue']))
assert len(angles)==4 and all(len(roles)<=2 for roles,cue in angles)
assert all(cue is None or cue['speaker'] in roles for roles,cue in angles)
assert len(list(coverage(['LIA'],[])))==3
assert 'animationFPS' not in compile_script(script,False)
for cue in ['[[ANIMATION 17]]','[[SAMPLES 0]]','[[CAST Lia | -1 | coils | balanced | deep | indigo]]']:
    try:
        compile_script(cue+'\n'+script)
    except subprocess.CalledProcessError:
        continue
    raise AssertionError(cue)
print('PASS HD settings, cast coverage and invalid cue rejection')
