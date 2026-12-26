"""Opt-in local UTM film provider. Uses the existing native workers, not a renderer."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import signal
import subprocess
import sys
import tarfile
import tempfile
import threading
from film import vm_guest_extensions as guest_ext

ROOT = Path(__file__).resolve().parents[1]
CONTRACTS = ("film/native_worker.py", "film/native_ops.py", "film/native_contracts.py",
             "film/verify_runtime.py", "film/engine_registry.json", "film_scene.py", "film_binding.py",
             "film/direction.py", "film/production3d.py", "film/episode_cast.py", "film/episode_finish.py",
             "dialogue/voice_engine.py", "nevaeh_director.py", "film/portrait_human.py", "film/portrait_finish.py",
             "film/lpi_review.py","film/lpi_inputs.py","film/lpi_probes.py","lom_lpi.py","film/maintenance.py","film/checkpoints.py","film/production_admission.py","film/cycles_runtime.py","film/cycles_standalone.py","film/cpp/cycles/ltk_cycles_core.cpp")
# The guest film tree is installed from the same reviewed Studio revision.
GUEST_PINNED={}
OUTPUTS = frozenset(("preview.png", "master.exr", "master.mp4", "timeline.otio",
                     "materials.mtlx", "atmosphere.vdb", "receipt.json", "production.ready",
                     "master.tiff","master.zip","master.wav","mix.wav","review.json","captions.vtt",
                     "portrait.ltkstudio","portrait.png","episode.ltkcut","take.ltkstudio","detail.obj",
                     "metrics.json","master.mov","master.webm","master.mkv"))
MAX_REQUEST = 256 * 1024 * 1024
MAX_OUTPUT = 2 * 1024**3

# Fixed program, transmitted to the already installed guest Python. No requested
# command, filesystem path, environment variable or shell expression is executed.
GUEST = (ROOT/'film/vm_guest_extensions.py').read_text() + '\nREPAIR_SOURCE=' + repr((ROOT/'film/vm_guest_repair.py').read_text()) + '\n' + r"""
import fcntl, hashlib, json, os, platform, resource, signal, subprocess, sys, tarfile, tempfile, threading
from pathlib import Path
root = Path('/opt/lightek/studio-desktop')
prefix = Path('/opt/lightek/film-runtime')
outputs = ('preview.png','master.exr','master.mp4','timeline.otio','materials.mtlx','atmosphere.vdb','receipt.json','production.ready','master.tiff','master.zip','master.wav','mix.wav','review.json','captions.vtt','portrait.ltkstudio','portrait.png','episode.ltkcut','take.ltkstudio','detail.obj','metrics.json','master.mov','master.webm','master.mkv')
contracts = ('film/native_worker.py','film/native_ops.py','film/native_contracts.py','film/verify_runtime.py','film/engine_registry.json','film_scene.py','film_binding.py','film/direction.py','film/production3d.py','film/episode_cast.py','film/episode_finish.py','dialogue/voice_engine.py','nevaeh_director.py','film/portrait_human.py','film/portrait_finish.py','film/lpi_review.py','film/lpi_inputs.py','film/lpi_probes.py','lom_lpi.py','film/maintenance.py','film/checkpoints.py','film/production_admission.py','film/cycles_runtime.py','film/cycles_standalone.py','film/cpp/cycles/ltk_cycles_core.cpp')
line = sys.stdin.buffer.readline(256*1024*1024+1)
if len(line)>256*1024*1024 or not line.endswith(b'\n'): raise ValueError('Invalid request size')
req = json.loads(line)
rev = (root/'film-cloud-source-revision').read_text().strip()
if rev != req['sourceRevision']: raise ValueError('Guest source revision mismatch')
for name in contracts:
    if hashlib.sha256((root/name).read_bytes()).hexdigest() != req['contracts'][name]:
        raise ValueError('Guest contract mismatch: '+name)
if platform.system() != 'Linux' or platform.machine() != 'x86_64':
    raise ValueError('Expected AMD64 Cloud OS')
target = dict(provider='cloud-os-utm', sourceRevision=rev, system=platform.system(),
              architecture=platform.machine(), osVersion=platform.release(), contracts=req['contracts'])
os.chdir(root)
env = dict(os.environ, LIGHTEK_FILM_PYTHON=str(prefix/'bin/python'),
           LIGHTEK_FILM_GEOMETRY=str(prefix/'bin/ltk-film-geometry'),
           LIGHTEK_CYCLES_BINARY=str(prefix/'cycles/cycles'), LIGHTEK_CYCLES_CORE=str(prefix/'cycles/ltk-cycles-core'),
           LIGHTEK_OPENVDB_PYTHON='/usr/bin/python3.12', OMP_NUM_THREADS='2', OPENBLAS_NUM_THREADS='2',
           PATH=str(prefix/'bin')+':/usr/bin:/bin')
llvm = subprocess.check_output(['/sbin/ldconfig','-p'],text=True)
llvm_path=next((line.split('=>')[-1].strip() for line in llvm.splitlines() if 'libLLVM-18.so' in line),None)
if llvm_path and Path(llvm_path).is_file():env['DRJIT_LIBLLVM_PATH']=llvm_path
# A private lock serializes guest jobs independently of host job locks.
os.umask(0o077)
lock = os.open(str(Path.home()/'.lightek-film-vm.lock'),os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
if Path('/run/lightek-film-repair').exists():raise ValueError('Gatekeeper repair is in progress or requires recovery')
# Pin the input and prevent orphaned render/probe processes on disconnect.
with tempfile.TemporaryDirectory(prefix='ltk-film-') as temp:
    d=Path(temp)
    op=req['operation']; py=str(prefix/'bin/python')
    inp=None
    job_folder=None
    kind=None
    if op in ('portraitCheckpoint','portraitFrames'):
        meta=pin(req['job'])
        if meta['sourceRevision']!=rev:raise ValueError('Guest source revision mismatch')
        store=store_root()
        result=portrait_checkpoint(store,meta['job'],meta) if op=='portraitCheckpoint' else frame_check(store,meta['job'],meta,req['hashes'])
        print(json.dumps(dict(target=target,result=result)),flush=True)
        sys.exit(0)
    if op in ('repair','checkpoint'):
        cmd=['/usr/bin/sudo','-n','/usr/bin/python3.12','-c',REPAIR_SOURCE,op,rev]
    elif op=='inventory': cmd=[py,str(root/'film/native_worker.py'),'--inventory']
    elif op=='verify': cmd=[str(root/'film-cloud-verify'),str(d/'verification.json')]
    elif op=='native':
        cmd=[py,str(root/'film/native_ops.py')]
        inp=json.dumps(req['input']).encode()
    elif op=='episodeCheck':
        renderer=req['renderer']
        if renderer not in ('cycles','cycles-core','cycles-host'): raise ValueError('Unknown episode renderer')
        cmd=[py,'-c','import sys; from film.production_admission import verify_episode_runtime; verify_episode_runtime(sys.argv[1])',renderer]
    elif op=='recipeCheck':
        options=validate_recipe_options(req['options'])
        if type(req.get('voice')) is not bool:raise ValueError('Invalid recipe voice flag')
        code='''import sys,json,shutil
from film.lpi_inputs import verify_runtime_inputs
from film.openvdb_runtime import inventory
q=json.loads(sys.argv[1])
if q['volume']:
    if inventory()['status']!='available':raise ValueError('System OpenVDB provider unavailable')
    q['volume']=False
for x in ('ffmpeg','ffprobe'):
    if not shutil.which(x):raise ValueError('Missing '+x)
if sys.argv[2]=='1' and not shutil.which('node'):raise ValueError('Missing guest Node dialogue provider')
verify_runtime_inputs(**q)
'''
        cmd=[py,'-c',code,json.dumps(options),'1' if req['voice'] else '0']
    elif op=='hardware':
        cmd=[py,'-c','import json; from pathlib import Path; from lom_lpi import hardware; print(json.dumps(hardware(Path.home())))']
    elif op=='admit':
        if type(req.get('required')) is not int or not 0<req['required']<64*1024**3 or type(req.get('memory')) is not int or not 256<=req['memory']<=16384:
            raise ValueError('Invalid resource admission')
        cmd=[py,'-c','import json,sys; from pathlib import Path; from film.production_admission import admit; print(json.dumps(admit(Path.home(),int(sys.argv[1]),int(sys.argv[2]))))',str(req['required']),str(req['memory'])]
    elif op=='supplemental':
        cmd=[py,'-c','import json,sys; from film.lpi_probes import verify; print(json.dumps(verify(sys.executable)))']
    elif op=='artistryCheck':
        cmd=[py,'-m','film.artistry_fit']
        inp=json.dumps(req['input']).encode()
    elif op=='direction':
        task=req['task']
        kind=direction_kind(task)
        from film.engine_registry import TOOLS
        production=kind in ('episode','portrait','refine')
        if kind=='episode':
            if task!={'mode':'clip','production3D':True}: raise ValueError('Unsupported production task')
            if any('brief' in cue for scene in req['input']['scenes'] for cue in scene['dialogue']):
                raise ValueError('Author spoken lines before dispatch; local Ollama is not guaranteed in the guest')
        elif kind=='operation':
            if task['engine'] not in (*TOOLS,None):
                raise ValueError('Unsupported direction task')
            if task['look'] not in (None,'auto','intimate','establishing') or task['mode'] not in ('still','clip'):
                raise ValueError('Unsupported direction settings')
            if not isinstance(task['target'],str) or not 0<len(task['target'])<=100:
                raise ValueError('Invalid direction target')
            from film.direction import resolve_source
            resolve_source(req['input'],TOOLS[task['engine']]['probe'] if task['engine'] else 'direct',task['target'])
            if not task['engine'] and not task['look']: raise ValueError('Missing direction operation')
            if task['mode']=='clip' and req['input']['duration']>15: raise ValueError('Clip exceeds duration limit')
        if kind in ('portrait','refine','identity'):
            meta=pin(req['job'])
            if meta['sourceRevision']!=rev:raise ValueError('Guest source revision mismatch')
            store=store_root()
            if kind=='refine':
                checkpoint=portrait_checkpoint(store,req['input'].get('job'),meta)
                if checkpoint['mode'] not in task or checkpoint['job']!=req['input']['job']:
                    raise ValueError('Portrait checkpoint changed; resolve the pinned source again')
            job_folder=create_job(store,meta,req['input'],task)
        else:
            job_folder=d/'output'
            job_folder.mkdir()
            (job_folder/'input.json').write_text(json.dumps(req['input']))
            (job_folder/'job.json').write_text(json.dumps(dict(task=task)))
        cmd=[py,str(root/'film/direction.py'),str(job_folder)]
    elif op=='stage':
        spec=req['stage']
        if (set(spec)!={'mode','time'} or spec['mode'] not in ('still','clip')
            or type(spec['time']) not in (int,float) or not 0<=spec['time']<=req['input']['duration']
            or spec['mode']=='clip' and req['input']['duration']>15
            or not req['input'].get('stage3d') or req['input'].get('use3D') is False):
            raise ValueError('Invalid stage delivery request')
        # The stage worker and its same-revision web modules run on the guest.
        stage_contracts=req['stageContracts']
        stage_root=Path('/opt/lightek/studio-stage/studio-desktop')
        paths=['film/stage_preview.py','film/stage_preview.mjs','film/lmmi_delivery.py','film/lmmi_review.py']
        paths.extend(str(p.relative_to(stage_root)) for p in sorted((stage_root/'web').glob('*.mjs')) if p.name not in ('blender-setup.mjs','character-tools.mjs'))
        if spec['mode']=='clip':paths.append('../public/lightek/studio-music-core.js')
        if set(stage_contracts)!=set(paths):raise ValueError('Stage contract set mismatch')
        for name in paths:
            if hashlib.sha256((stage_root/name).read_bytes()).hexdigest()!=stage_contracts[name]:
                raise ValueError('Guest stage contract mismatch: '+name)
        job_folder=d/'output';job_folder.mkdir()
        (job_folder/'input.json').write_text(json.dumps(req['input']))
        (job_folder/'job.json').write_text(json.dumps(dict(provider='stage',**spec)))
        env['LIBGL_ALWAYS_SOFTWARE']='1'
        cmd=[py,str(stage_root/'film/stage_preview.py'),str(job_folder)]
    elif op=='render':
        spec=req['render']
        allowed=((896,504,64,'still'),(480,270,16,'clip'),(640,360,32,'clip'))
        if tuple(spec[k] for k in ('width','height','spp','mode')) not in allowed:
            raise ValueError('Unsupported render settings')
        (d/'input.json').write_text(json.dumps(req['input']))
        (d/'output').mkdir()
        cmd=[py,str(root/'film/native_worker.py'),'--input',str(d/'input.json'),'--out',str(d/'output'),
             '--width',str(spec['width']),'--height',str(spec['height']),'--spp',str(spec['spp']),'--mode',spec['mode']]
    else: raise ValueError('Unsupported operation')
    def limits():
        resource.setrlimit(resource.RLIMIT_FSIZE,(2*1024**3,2*1024**3))
    with (d/'stdout').open('w+b') as out:
        p=subprocess.Popen(cmd,env=env,stdin=subprocess.PIPE if inp is not None else subprocess.DEVNULL,
                           stdout=sys.stderr if op in ('direction','stage','episodeCheck','recipeCheck') else out,stderr=sys.stderr,start_new_session=True,preexec_fn=limits)
        def disconnect():
            sys.stdin.buffer.read(1)
            if p.poll() is None and op not in ('repair','checkpoint'):
                try: os.killpg(p.pid,signal.SIGKILL)
                except ProcessLookupError: pass
        threading.Thread(target=disconnect,daemon=True).start()
        try: p.communicate(input=inp,timeout={'inventory':30,'native':120,'verify':1900,'render':3500,'stage':3500,'episodeCheck':120,'direction':85000 if kind!='operation' else 3500,'recipeCheck':120,'hardware':30,'admit':30,'supplemental':1000,'artistryCheck':90,'checkpoint':2500,'repair':4200}[op])
        except BaseException:
            if p.poll() is None and op not in ('repair','checkpoint'): os.killpg(p.pid,signal.SIGKILL)
            p.wait()
            raise
        if op=='verify':
            result=json.loads((d/'verification.json').read_text())
            passed=sum(x.get('verified') is True for x in result['engines'].values())
            if (result['source_revision']!=rev or result['total']!=14 or len(result['engines'])!=14
                or result['passed']!=passed or (result['status']=='VERIFIED')!=(passed==14)
                or (p.returncode==0)!=(passed==14)):
                raise ValueError('Invalid 14-engine verification receipt')
            if p.returncode not in (0,1): raise RuntimeError('Probe runner failed')
        elif p.returncode: raise RuntimeError('Native worker exited '+str(p.returncode))
        elif op=='episodeCheck': result={'verified':True,'renderer':req['renderer']}
        elif op=='recipeCheck': result={'verified':True,'options':req['options']}
        elif op not in ('render','direction','stage'):
            if out.tell()>100*1024**2: raise ValueError('Native response too large')
            out.seek(0); result=json.load(out)
    if op not in ('render','direction','stage'):
        print(json.dumps(dict(target=target,result=result)),flush=True)
    else:
        folder=job_folder if op in ('direction','stage') else d/'output'; files={}
        for n in outputs:
            f=folder/n
            if f.is_file() and not f.is_symlink() and f.stat().st_size>0:
                with f.open('rb') as stream: digest=hashlib.file_digest(stream,'sha256').hexdigest()
                files[n]=dict(size=f.stat().st_size,sha256=digest)
        if op=='render':
            required={'receipt.json','preview.png','master.exr','timeline.otio','materials.mtlx'}
            if spec['mode']=='clip': required.add('master.mp4')
        elif op=='stage':
            receipt=json.loads((folder/'receipt.json').read_text())
            required={'receipt.json','preview.png'}
            if spec['mode']=='clip':
                required.add('master.'+(receipt['delivery'].get('master') or {}).get('container','mp4'))
        elif kind=='episode':
            required={'production.ready','episode.ltkcut','master.mp4','master.exr','preview.png','materials.mtlx','timeline.otio'}
        elif kind in ('portrait','refine'):
            required={'production.ready','portrait.ltkstudio','take.ltkstudio','portrait.png','preview.png','master.mp4','mix.wav'}
        elif kind=='identity':required={'receipt.json','portrait.ltkstudio','preview.png'}
        elif kind=='uhd':required={'receipt.json','master.mp4','preview.png','master.exr','materials.mtlx'}
        elif kind=='recipe':
            receipt=json.loads((folder/'receipt.json').read_text())
            output=receipt['recipeReview']['output'].get('file')
            if not output or output not in outputs:raise ValueError('Unrecognized recipe delivery artifact')
            required={'receipt.json','review.json',output}
        else:
            required={'receipt.json'}
            if task['look']: required.add('take.ltkstudio')
            elif task['engine']:
                required.update({'image_io':('preview.png',),'exr':('preview.png','master.exr'),
                                 'color':('preview.png',),'denoise':('preview.png',),'material':('materials.mtlx',),
                                 'timeline':('timeline.otio',),'physics':('take.ltkstudio',),
                                 'subdivision':('detail.obj',),'volume':('atmosphere.vdb',)}.get(TOOLS[task['engine']]['probe'],()))
            if task['look'] or TOOLS[task['engine']]['probe'] in ('lighting','core','standalone'):
                required.update(('preview.png','master.exr','materials.mtlx','timeline.otio'))
                if task['mode']=='clip': required.add('master.mp4')
        if not required.issubset(files) or sum(x['size'] for x in files.values())>2*1024**3:
            raise ValueError('Incomplete or oversized production artifacts')
        manifest=d/'vm-manifest.json'
        source_hash=hashlib.sha256(json.dumps(req["input"],sort_keys=True,separators=(",",":"),allow_nan=False).encode()).hexdigest()
        provenance=dict(target=target,files=files,inputSHA256=source_hash)
        if op=='stage':provenance["stageContracts"]=stage_contracts
        manifest.write_text(json.dumps(provenance))
        with tarfile.open(fileobj=sys.stdout.buffer,mode='w|') as archive:
            archive.add(manifest,arcname='vm-manifest.json',recursive=False)
            for n in files: archive.add(folder/n,arcname=n,recursive=False)
"""


def configuration():
    path = Path(os.environ.get("LIGHTEK_FILM_VM_CONFIG",
                               str(Path.home()/".lightek-studio"/"film-vm.json"))).expanduser()
    if not path.exists():
        if "LIGHTEK_FILM_VM_CONFIG" in os.environ:
            raise ValueError("Configured Cloud OS connection file is missing")
        return None
    return validate_config(json.loads(path.read_text()))


def validate_config(config):
    if not isinstance(config,dict) or set(config)-{"autoRepair"} != {"port", "identityFile", "knownHostsFile", "sourceRevision"} or type(config.get("autoRepair",False)) is not bool:
        raise ValueError("Invalid Cloud OS connection fields")
    if type(config["port"]) is not int or not 1024 <= config["port"] <= 65535:
        raise ValueError("Invalid Cloud OS forwarded port")
    if not isinstance(config["sourceRevision"],str) or not re.fullmatch("[0-9a-f]{40}", config["sourceRevision"]):
        raise ValueError("Pin the guest Studio source revision")
    config=dict(config)
    for name in ("identityFile", "knownHostsFile"):
        if not isinstance(config[name],str):raise ValueError("Invalid Cloud OS SSH file")
        file = Path(config[name]).expanduser()
        if not file.is_absolute():raise ValueError("Use an absolute Cloud OS SSH file path")
        file = file.resolve()
        if not file.is_file() or any(c in str(file) for c in "\n\r%") or file.stat().st_uid != os.getuid():
            raise ValueError("Cloud OS SSH file missing or invalid: "+name)
        if name == "knownHostsFile" and file.stat().st_mode & 0o022:
            raise ValueError("Cloud OS known-hosts file must not be writable by others")
        if name == "identityFile" and file.stat().st_mode & 0o077:
            raise ValueError("Cloud OS SSH key must be private")
        config[name] = str(file)
    return config


def selection():
    config=configuration()
    if config is None:
        return {"provider":"local","configured":False,"managed":False}
    return {"provider":"cloud-os-utm","configured":True,"managed":"LIGHTEK_FILM_VM_CONFIG" in os.environ,
            "port":config["port"],"sourceRevision":config["sourceRevision"],"autoRepair":config.get("autoRepair",False)}


def configure_selection(config):
    """Explicit human operation; validate actual guest connectivity before switching."""
    if "LIGHTEK_FILM_VM_CONFIG" in os.environ:
        raise ValueError("Provider is controlled by LIGHTEK_FILM_VM_CONFIG")
    path=Path.home()/".lightek-studio"/"film-vm.json"
    if config is None:
        path.unlink(missing_ok=True)
        return selection()
    candidate=validate_config(config)
    reply=call(candidate,"inventory")
    path.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    fd,tmp=tempfile.mkstemp(prefix=".film-vm-",dir=path.parent)
    try:
        with os.fdopen(fd,"w") as f:
            json.dump(candidate,f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp,path)
    finally:
        Path(tmp).unlink(missing_ok=True)
    return {**selection(),"executionTarget":reply["target"],"engines":reply["result"]}


def direction_supported(task):
    try:guest_ext.direction_kind(task);return True
    except (ValueError,KeyError,TypeError):return False


def job_pin(meta):
    return guest_ext.pin({k:meta[k] for k in ("job","project","revision","commit","sourceRevision")})


def job_config(meta):
    config=configuration()
    if not config or config["sourceRevision"]!=meta.get("sourceRevision") or connection_id(config)!=meta.get("connectionId"):
        raise ValueError("Reconnect the same verified guest before accessing this job")
    return config


def connection_id(config):
    return hashlib.sha256((str(config["port"])+":"+config["sourceRevision"]).encode()+Path(config["knownHostsFile"]).read_bytes()).hexdigest()


def fingerprints():
    return {n: GUEST_PINNED[n] if n in GUEST_PINNED else hashlib.sha256((ROOT/n).read_bytes()).hexdigest() for n in CONTRACTS}


def ssh_command(config):
    return ["/usr/bin/ssh", "-F", "/dev/null", "-T", "-p", str(config["port"]),
            "-i", config["identityFile"], "-o", "IdentitiesOnly=yes", "-o", "IdentityAgent=none",
            "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-o",
            "UserKnownHostsFile="+shlex.quote(config["knownHostsFile"]), "-o", "GlobalKnownHostsFile=/dev/null",
            "-o", "ClearAllForwardings=yes", "-o", "ForwardAgent=no", "-o", "ForwardX11=no",
            "-o", "ConnectTimeout=10", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=3",
            "lightek-admin@127.0.0.1", "/usr/bin/python3.12 -c "+shlex.quote(GUEST)]


def target_check(target, config):
    if (not isinstance(target, dict) or target.get("provider") != "cloud-os-utm"
            or target.get("sourceRevision") != config["sourceRevision"]
            or target.get("system") != "Linux" or target.get("architecture") != "x86_64"
            or target.get("contracts") != fingerprints()):
        raise ValueError("Cloud OS execution provenance mismatch")


def exchange(config, operation, stream, **payload):
    request = json.dumps(dict(operation=operation, sourceRevision=config["sourceRevision"],
                              contracts=fingerprints(), **payload), allow_nan=False).encode()+b"\n"
    if len(request) > MAX_REQUEST:
        raise ValueError("Cloud OS request exceeds limit")
    p = subprocess.Popen(ssh_command(config), stdin=subprocess.PIPE, stdout=stream)
    errors=[]
    def write_request():
        try:
            p.stdin.write(request)
            p.stdin.flush()
        except (OSError,ValueError) as exc: errors.append(exc)
    writer=threading.Thread(target=write_request,daemon=True)
    writer.start()
    try:
        # Keep stdin open until guest exit; EOF cancels the native process.
        rc = p.wait(timeout={"inventory":45,"native":140,"verify":1950,"render":3550,"stage":3550,
                             "episodeCheck":140,"direction":85500 if payload.get("task") and guest_ext.direction_kind(payload["task"])!="operation" else 3550,
                             "recipeCheck":140,"hardware":45,"admit":45,"supplemental":1050,"artistryCheck":110,"portraitCheckpoint":60,"portraitFrames":300,"checkpoint":2600,"repair":4300}[operation])
        if rc:
            raise ValueError("Cloud OS native operation failed (SSH/worker exit %s). Inspect the worker log." % rc)
        writer.join(timeout=5)
        if errors or writer.is_alive():raise ValueError("Incomplete Cloud OS request transfer")
    finally:
        if p.poll() is None:
            p.kill()
            p.wait()
        writer.join(timeout=5)
        p.stdin.close()


def call(config, operation, **payload):
    with tempfile.TemporaryFile() as out:
        exchange(config, operation, out, **payload)
        if out.tell() > 100*1024**2:
            raise ValueError("Oversized Cloud OS response")
        out.seek(0)
        reply = json.load(out)
    target_check(reply["target"], config)
    reply["target"]["connectionId"]=connection_id(config)
    return reply


def stage_fingerprints(mode):
    paths=[ROOT/"film"/n for n in ("stage_preview.py","stage_preview.mjs","lmmi_delivery.py","lmmi_review.py")]
    paths.extend(p for p in sorted((ROOT/"web").glob("*.mjs")) if p.name not in ("blender-setup.mjs","character-tools.mjs"))
    pins={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}
    if mode=="clip":
        name="../public/lightek/studio-music-core.js"
        pins[name]=hashlib.sha256((ROOT/name).read_bytes()).hexdigest()
    return pins


def import_render(archive, folder, config, mode, task=None, expected_input=None, stage=False):
    kind=guest_ext.direction_kind(task) if task else None
    completion="production.ready" if kind in ("episode","portrait","refine") else "receipt.json"
    required={completion}
    if stage:
        required.add("preview.png")
    elif task is None or kind=="episode":
        required.update(("preview.png","master.exr","timeline.otio","materials.mtlx"))
        if mode=="clip": required.add("master.mp4")
        if completion=="production.ready":required.add("episode.ltkcut")
    elif kind in ("portrait","refine"):
        required.update(("portrait.ltkstudio","take.ltkstudio","portrait.png","preview.png","master.mp4","mix.wav"))
    elif kind=="identity":required.update(("portrait.ltkstudio","preview.png"))
    elif kind=="uhd":required.update(("master.mp4","preview.png","master.exr","materials.mtlx"))
    elif kind=="recipe":required.add("review.json")
    else:
        from film.engine_registry import TOOLS
        if task.get("look"):required.add("take.ltkstudio")
        elif task.get("engine"):
            required.update({"image_io":("preview.png",),"exr":("preview.png","master.exr"),
                             "color":("preview.png",),"denoise":("preview.png",),"material":("materials.mtlx",),
                             "timeline":("timeline.otio",),"physics":("take.ltkstudio",),
                             "subdivision":("detail.obj",),"volume":("atmosphere.vdb",)}.get(TOOLS[task["engine"]]["probe"],()))
        if task.get("look") or TOOLS[task["engine"]]["probe"] in ("lighting","core","standalone"):
            required.update(("preview.png","master.exr","timeline.otio","materials.mtlx"))
            if mode=="clip":required.add("master.mp4")
    with tempfile.TemporaryDirectory(dir=folder, prefix=".vm-stage-") as temp:
        staged = Path(temp)
        with tarfile.open(fileobj=archive, mode="r:") as tar:
            members = tar.getmembers()
            names = {item.name for item in members}
            if (len(names) != len(members) or not required.union({"vm-manifest.json"}).issubset(names)
                or not names.issubset(OUTPUTS.union({"vm-manifest.json"}))
                or ({"production.ready","receipt.json"}-{completion}) & names
                or any(not item.isfile() or item.size<=0 for item in members)
                or sum(item.size for item in members) > MAX_OUTPUT):
                raise ValueError("Invalid Cloud OS artifact archive")
            manifest = json.load(tar.extractfile("vm-manifest.json"))
            target_check(manifest["target"], config)
            if stage and manifest.get("stageContracts")!=stage_fingerprints(mode):
                raise ValueError("Cloud OS stage provenance mismatch")
            if expected_input is not None and manifest.get("inputSHA256")!=expected_input:
                raise ValueError("Cloud OS returned artifacts for a different input.")
            if set(manifest["files"]) != names-{"vm-manifest.json"}:
                raise ValueError("Cloud OS artifact manifest mismatch")
            for item in members:
                if item.name == "vm-manifest.json":
                    continue
                digest = hashlib.sha256()
                with tar.extractfile(item) as src, (staged/item.name).open("xb") as dest:
                    for chunk in iter(lambda: src.read(1024*1024), b""):
                        digest.update(chunk)
                        dest.write(chunk)
                if manifest["files"][item.name] != {"size":item.size,"sha256":digest.hexdigest()}:
                    raise ValueError("Cloud OS artifact checksum mismatch: "+item.name)
        receipt = json.loads((staged/completion).read_text())
        if stage:
            meta=json.loads((folder/"job.json").read_text())
            if (receipt.get("provider")!="stage" or receipt.get("mode")!=mode or receipt.get("time")!=meta["time"]
                or receipt.get("renderer")!="Studio WebGL stage · EGL"):
                raise ValueError("Cloud OS returned a different stage delivery")
            if mode=="clip":
                extension=(receipt["delivery"].get("master") or {}).get("container","mp4")
                if extension not in ("mp4","mov","webm","mkv") or "master."+extension not in names:
                    raise ValueError("Missing Cloud OS stage clip")
            receipt.update({k:meta[k] for k in ("job","project","revision","commit")})
            receipt["stageContracts"]=manifest["stageContracts"]
        if kind=="recipe":
            report=receipt.get("recipeReview",{})
            output=report.get("output",{}).get("file")
            if report.get("recipe")!=task["lpiRecipe"] or report.get("registry")!=task["registry"] or output not in names:
                raise ValueError("Recipe output or registry mismatch")
        if kind=="operation" and task.get("engine") and receipt.get("engine")!=task["engine"]:
            raise ValueError("Cloud OS returned a different Nevaeh engine operation.")
        if expected_input is not None:receipt["inputSHA256"]=expected_input
        receipt["executionTarget"] = {**manifest["target"],"connectionId":connection_id(config)}
        receipt["transferredArtifacts"] = manifest["files"]
        (staged/completion).write_text(json.dumps(receipt,indent=2))
        if (folder/"cancelled").exists():raise ValueError("Film job cancelled")
        for name in names-{completion,"vm-manifest.json"}:
            (staged/name).replace(folder/name)
        # Completion is observable only after all other artifacts are published.
        (staged/completion).replace(folder/completion)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--width", type=int)
    parser.add_argument("--height", type=int)
    parser.add_argument("--spp", type=int)
    parser.add_argument("--mode", choices=("still","clip"))
    parser.add_argument("--direction",action="store_true")
    parser.add_argument("--stage",action="store_true")
    args = parser.parse_args()
    config = configuration()
    if config is None:
        raise ValueError("Cloud OS connection disabled")
    meta=json.loads((args.out/"job.json").read_text())
    if (meta.get("provider") not in ("cloud-os-utm","nevaeh","stage") or meta.get("sourceRevision")!=config["sourceRevision"] or meta.get("connectionId")!=connection_id(config)
        or (meta.get("provider")=="nevaeh")!=args.direction or (meta.get("provider")=="stage")!=args.stage):
        raise ValueError("Cloud OS provider changed after job was pinned")
    source=json.loads(args.input.read_text())
    source_hash=hashlib.sha256(json.dumps(source,sort_keys=True,separators=(",",":"),allow_nan=False).encode()).hexdigest()
    with tempfile.TemporaryFile(dir=args.out) as archive:
        if args.direction:
            task=meta["task"]
            if not direction_supported(task):raise ValueError("Unsupported Cloud OS direction task")
            exchange(config,"direction",archive,input=source,task=task,
                     job=job_pin(meta))
        elif args.stage:
            task=None
            pins=stage_fingerprints(meta["mode"])
            exchange(config,"stage",archive,input=source,stage={k:meta[k] for k in ("mode","time")},stageContracts=pins)
        else:
            task=None
            exchange(config, "render", archive, input=source,
                     render=dict(width=args.width,height=args.height,spp=args.spp,mode=args.mode))
        if archive.tell()>MAX_OUTPUT+1024*1024:
            raise ValueError("Oversized Cloud OS artifact archive")
        archive.seek(0)
        import_render(archive,args.out,config,task["mode"] if task else meta["mode"] if args.stage else args.mode,task,source_hash,stage=args.stage)


if __name__ == "__main__":
    main()

