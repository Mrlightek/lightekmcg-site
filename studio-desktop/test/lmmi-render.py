"""Exercise the public Studio job and artifact endpoints, including mux and decode."""
import base64,json,subprocess,sys,time
from pathlib import Path

from lom import Engine
from production_shelf import VERANDA

folder=Path(sys.argv[1])
folder.mkdir(exist_ok=True,parents=True)
engine=Engine(folder/'review.sqlite')
refrain='--refrain' in sys.argv
key=next(k for k,v in VERANDA.items() if v==('granny_amber' if refrain else 'performance_mix'))
record=engine.action(dict(action='openOriginal',id=key))['project']
job=engine.action(dict(action='filmStart',project=key,revision=record['revision'],provider='stage',mode='clip',time=2))
def call(action,**kwargs):
    return engine.action(dict(action=action,project=key,job=job['job'],**kwargs))
while job['status']=='rendering':
    time.sleep(1)
    job=call('filmJob')
assert job['status']=='completed',job
receipt=job['receipt']
if refrain:
    assert receipt['review']['status']=='technicalPass',receipt['review']
    print('Encoded delivery review',receipt['review'])
for name in receipt['files']:
    (folder/name).write_bytes(base64.b64decode(call('filmArtifact',file=name)['data'],validate=True))
metrics=json.loads((folder/'metrics.json').read_text())
assert len(metrics)==144 and {m['signal'] for m in metrics}==({'primary'} if refrain else {'primary','buffer','standby'})
assert all(abs(m["correctionEV"])<=.35 and m["review"] in ("checkExposure","withinTolerance") for m in metrics)
master=folder/'master.mov'
probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(master)]))
video,audio=probe['streams']
assert (video['width'],video['height'],video['nb_frames'])==((1280,720,'144') if refrain else (960,540,'144'))
assert audio['sample_rate']=='48000' and float(video['duration'])==float(audio['duration'])==6
subprocess.run(['ffmpeg','-nostdin','-v','error','-xerror','-i',str(master),'-f','null','-'],check=True)
print('Studio render and downloads passed',video['codec_name'],audio['codec_name'],len(metrics))
# Verify that the final AAC track carries the saved Studio dialogue mix.
from array import array
import math
mix=folder/'mix.wav'
source=next((folder/'film-jobs'/job['job']).glob('input.json'))
assert json.loads(source.read_text()).get('lmmiTakes')
subprocess.run(['node','film/stage_preview.mjs',str(source),'sound',str(mix)],check=True)
def pcm(file):
    return array('f',subprocess.check_output(['ffmpeg','-v','error','-i',str(file),'-f','f32le','-']))
a,b=pcm(mix),pcm(master)
assert len(b)>=len(a)==288000
dot=lambda a,b:sum(x*y for x,y in zip(a,b))
alignment=dot(a,b)/math.sqrt(dot(a,a)*dot(b,b))
assert alignment>.98,alignment
print('Spoken mix correlation',alignment)

if refrain:
    subprocess.run(['node','test/lmmi-refrain.mjs',str(source)],check=True)
