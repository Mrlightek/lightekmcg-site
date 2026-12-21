"""Exercise the public Studio job and artifact endpoints, including mux and decode."""
import base64,json,subprocess,sys,time
from pathlib import Path

from lom import Engine
from production_shelf import VERANDA

folder=Path(sys.argv[1])
folder.mkdir(exist_ok=True,parents=True)
engine=Engine(folder/'review.sqlite')
cadence='--cadence' in sys.argv
refrain='--refrain' in sys.argv or cadence
key=next(k for k,v in VERANDA.items() if v==('cadence' if cadence else 'remembered' if refrain else 'performance_mix'))
record=engine.action(dict(action='openOriginal',id=key))['project']
pin=dict(action='intelligenceRun',project=key,revision=record['revision'])
job=engine.action(dict(pin,program='Nevaeh.lmmi.render()'))['result']
def call(action,**kwargs):
    return engine.action(dict(action=action,project=key,job=job['job'],**kwargs))
while job['status']=='rendering':
    time.sleep(1)
    job=call('filmJob')
assert engine.action(dict(pin,selector='lmmi.job',arguments=dict(job=job['job'])))['result']['status']==job['status']
assert job['status']=='completed',job
receipt=job['receipt']
if refrain:
    assert receipt['review']['status']=='technicalPass',receipt['review']
    print('Encoded delivery review',receipt['review'])
    measurements=receipt['review']['performance']
    assert all(measurements[k]=='pass' for k in ('mouthClosure','smileChange','gazeLead','voiceBedBalance','sungPitch')),measurements
    assert measurements['sealedPhones']==5 and len(measurements['tones'])==6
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

# Render history must work with only the LOM database left on disk.
from tempfile import TemporaryDirectory
import sqlite3
with TemporaryDirectory() as empty:
    offline=Engine(Path(empty)/'only.sqlite')
    with sqlite3.connect(engine.path) as original, sqlite3.connect(offline.path) as copy:
        original.backup(copy)
    history=offline.action(dict(action='productionHistory',project=key))['prints']
    item=next(x for x in history if x['job']==job['job'])
    assert item['current'] and item['receipt']['review']==receipt['review']
    movie=offline.action(dict(action='productionArtifact',project=key,job=job['job'],file='master.mov'))
    assert base64.b64decode(movie['data'])==master.read_bytes()
    try:
        offline.action(dict(action='productionArtifact',project=next(k for k in VERANDA if k!=key),job=job['job'],file='master.mov'))
    except ValueError:pass
    else:raise AssertionError('Cross-project print access')
    print('Database-only playback matches the encoded master')
    import shutil,lom_delivery
    media=Path(empty)/'cut.mov'
    shutil.copyfile(master,media)
    pin=dict(project=key,revision=receipt['revision'],commit=receipt['commit'],metrics=metrics)
    printed=lom_delivery.desktop(offline,media,pin,len(metrics),'ffmpeg')
    assert printed['review']==receipt['review']
    with offline.connect() as db:
        assert db.execute("SELECT count(*),count(distinct digest) FROM lom_print_assets WHERE file='master.mov' AND job IN (?,?)",(job['job'],printed['job'])).fetchone()[:]==(2,1)
    try:
        lom_delivery.desktop(offline,media,dict(pin,revision=pin['revision']+1),len(metrics),'ffmpeg')
    except ValueError:pass
    else:raise AssertionError('Stale desktop print accepted')
    print('Desktop archive, deduplication and stale source rejection passed')
