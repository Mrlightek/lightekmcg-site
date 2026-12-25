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

ROOT = Path(__file__).resolve().parents[1]
CONTRACTS = ("film/native_worker.py", "film/native_ops.py", "film/native_contracts.py",
             "film/verify_runtime.py", "film/engine_registry.json", "film_scene.py", "film_binding.py",
             "film/direction.py", "film/production3d.py", "film/episode_cast.py", "film/episode_finish.py",
             "dialogue/voice_engine.py", "nevaeh_director.py")
OUTPUTS = frozenset(("preview.png", "master.exr", "master.mp4", "timeline.otio",
                     "materials.mtlx", "atmosphere.vdb", "receipt.json", "production.ready",
                     "master.tiff","master.zip","master.wav","mix.wav","review.json","captions.vtt",
                     "portrait.ltkstudio","portrait.png","episode.ltkcut","take.ltkstudio","detail.obj",
                     "metrics.json","master.mov","master.webm","master.mkv"))
MAX_REQUEST = 256 * 1024 * 1024
MAX_OUTPUT = 2 * 1024**3

# Fixed program, transmitted to the already installed guest Python. No requested
# command, filesystem path, environment variable or shell expression is executed.
GUEST = r"""
import fcntl, hashlib, json, os, platform, resource, signal, subprocess, sys, tarfile, tempfile, threading
from pathlib import Path
root = Path('/opt/lightek/studio-desktop')
prefix = Path('/opt/lightek/film-runtime')
outputs = ('preview.png','master.exr','master.mp4','timeline.otio','materials.mtlx','atmosphere.vdb','receipt.json','production.ready','master.tiff','master.zip','master.wav','mix.wav','review.json','captions.vtt','portrait.ltkstudio','portrait.png','episode.ltkcut','take.ltkstudio','detail.obj','metrics.json','master.mov','master.webm','master.mkv')
contracts = ('film/native_worker.py','film/native_ops.py','film/native_contracts.py','film/verify_runtime.py','film/engine_registry.json','film_scene.py','film_binding.py','film/direction.py','film/production3d.py','film/episode_cast.py','film/episode_finish.py','dialogue/voice_engine.py','nevaeh_director.py')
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
           LIGHTEK_CYCLES_BINARY=str(prefix/'cycles/cycles'), LIGHTEK_CYCLES_HOST='/usr/bin/blender',
           LIGHTEK_OPENVDB_PYTHON='/usr/bin/python3.12', OMP_NUM_THREADS='2', OPENBLAS_NUM_THREADS='2',
           PATH=str(prefix/'bin')+':/usr/bin:/bin')
llvm = subprocess.check_output(['/sbin/ldconfig','-p'],text=True)
env['DRJIT_LIBLLVM_PATH'] = next(line.split('=>')[-1].strip() for line in llvm.splitlines() if 'libLLVM-18.so' in line)
if not Path(env['DRJIT_LIBLLVM_PATH']).is_file(): raise ValueError('LLVM runtime missing')
# A private lock serializes guest jobs independently of host job locks.
os.umask(0o077)
lock = os.open(str(Path.home()/'.lightek-film-vm.lock'),os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
# Pin the input and prevent orphaned render/probe processes on disconnect.
with tempfile.TemporaryDirectory(prefix='ltk-film-') as temp:
    d=Path(temp)
    op=req['operation']; py=str(prefix/'bin/python')
    inp=None
    if op=='inventory': cmd=[py,str(root/'film/native_worker.py'),'--inventory']
    elif op=='verify': cmd=[str(root/'film-cloud-verify'),str(d/'verification.json')]
    elif op=='native':
        cmd=[py,str(root/'film/native_ops.py')]
        inp=json.dumps(req['input']).encode()
    elif op=='episodeCheck':
        renderer=req['renderer']
        if renderer not in ('cycles','cycles-host'): raise ValueError('Unknown episode renderer')
        cmd=[py,'-c','import sys; from film.production_admission import verify_episode_runtime; verify_episode_runtime(sys.argv[1])',renderer]
    elif op=='direction':
        task=req['task']
        from film.engine_registry import TOOLS
        production=task.get('production3D') is True
        if production:
            if task!={'mode':'clip','production3D':True}: raise ValueError('Unsupported production task')
            if any('brief' in cue for scene in req['input']['scenes'] for cue in scene['dialogue']):
                raise ValueError('Author spoken lines before dispatch; local Ollama is not guaranteed in the guest')
        else:
            if set(task)!={'engine','target','look','mode'} or task['engine'] not in (*TOOLS,None):
                raise ValueError('Unsupported direction task')
            if task['look'] not in (None,'auto','intimate','establishing') or task['mode'] not in ('still','clip'):
                raise ValueError('Unsupported direction settings')
            if not isinstance(task['target'],str) or not 0<len(task['target'])<=100:
                raise ValueError('Invalid direction target')
            from film.direction import resolve_source
            resolve_source(req['input'],TOOLS[task['engine']]['probe'] if task['engine'] else 'direct',task['target'])
            if not task['engine'] and not task['look']: raise ValueError('Missing direction operation')
            if task['mode']=='clip' and req['input']['duration']>15: raise ValueError('Clip exceeds duration limit')
        (d/'output').mkdir()
        (d/'output'/'input.json').write_text(json.dumps(req['input']))
        (d/'output'/'job.json').write_text(json.dumps(dict(task=task)))
        cmd=[py,str(root/'film/direction.py'),str(d/'output')]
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
                           stdout=sys.stderr if op in ('direction','episodeCheck') else out,stderr=sys.stderr,start_new_session=True,preexec_fn=limits)
        def disconnect():
            sys.stdin.buffer.read(1)
            if p.poll() is None:
                try: os.killpg(p.pid,signal.SIGKILL)
                except ProcessLookupError: pass
        threading.Thread(target=disconnect,daemon=True).start()
        try: p.communicate(input=inp,timeout={'inventory':30,'native':120,'verify':1900,'render':3500,'episodeCheck':120,'direction':85000 if req.get('task',{}).get('production3D') else 3500}[op])
        except BaseException:
            if p.poll() is None: os.killpg(p.pid,signal.SIGKILL)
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
        elif op not in ('render','direction'):
            if out.tell()>100*1024**2: raise ValueError('Native response too large')
            out.seek(0); result=json.load(out)
    if op not in ('render','direction'):
        print(json.dumps(dict(target=target,result=result)),flush=True)
    else:
        folder=d/'output'; files={}
        for n in outputs:
            f=folder/n
            if f.is_file() and not f.is_symlink() and f.stat().st_size>0:
                with f.open('rb') as stream: digest=hashlib.file_digest(stream,'sha256').hexdigest()
                files[n]=dict(size=f.stat().st_size,sha256=digest)
        if op=='render':
            required={'receipt.json','preview.png','master.exr','timeline.otio','materials.mtlx'}
            if spec['mode']=='clip': required.add('master.mp4')
        elif production:
            required={'production.ready','episode.ltkcut','master.mp4','master.exr','preview.png','materials.mtlx','timeline.otio'}
        else:
            required={'receipt.json'}
            if task['look']: required.add('take.ltkstudio')
            elif task['engine']:
                required.update({'image_io':('preview.png',),'exr':('preview.png','master.exr'),
                                 'color':('preview.png',),'denoise':('preview.png',),'material':('materials.mtlx',),
                                 'timeline':('timeline.otio',),'physics':('take.ltkstudio',),
                                 'subdivision':('detail.obj',),'volume':('atmosphere.vdb',)}.get(TOOLS[task['engine']]['probe'],()))
            if task['look'] or TOOLS[task['engine']]['probe'] in ('lighting','host','standalone'):
                required.update(('preview.png','master.exr','materials.mtlx','timeline.otio'))
                if task['mode']=='clip': required.add('master.mp4')
        if not required.issubset(files) or sum(x['size'] for x in files.values())>2*1024**3:
            raise ValueError('Incomplete or oversized production artifacts')
        manifest=d/'vm-manifest.json'
        source_hash=hashlib.sha256(json.dumps(req["input"],sort_keys=True,separators=(",",":"),allow_nan=False).encode()).hexdigest()
        manifest.write_text(json.dumps(dict(target=target,files=files,inputSHA256=source_hash)))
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
    if not isinstance(config,dict) or set(config) != {"port", "identityFile", "knownHostsFile", "sourceRevision"}:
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
            "port":config["port"],"sourceRevision":config["sourceRevision"]}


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
    if task=={"mode":"clip","production3D":True}:
        return True
    return set(task)=={"engine","target","look","mode"}


def fingerprints():
    return {n: hashlib.sha256((ROOT/n).read_bytes()).hexdigest() for n in CONTRACTS}


def ssh_command(config):
    return ["/usr/bin/ssh", "-F", "/dev/null", "-T", "-p", str(config["port"]),
            "-i", config["identityFile"], "-o", "IdentitiesOnly=yes", "-o", "IdentityAgent=none",
            "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-o",
            "UserKnownHostsFile="+shlex.quote(config["knownHostsFile"]), "-o", "GlobalKnownHostsFile=/dev/null",
            "-o", "ClearAllForwardings=yes", "-o", "ForwardAgent=no", "-o", "ForwardX11=no",
            "-o", "ConnectTimeout=10", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=3",
            "lightek-admin@127.0.0.1", "/opt/lightek/film-runtime/bin/python -c "+shlex.quote(GUEST)]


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
        rc = p.wait(timeout={"inventory":45,"native":140,"verify":1950,"render":3550,
                             "episodeCheck":140,"direction":85500 if payload.get("task",{}).get("production3D") else 3550}[operation])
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
    return reply


def import_render(archive, folder, config, mode, task=None, expected_input=None):
    completion="production.ready" if task and task.get("production3D") else "receipt.json"
    required={completion}
    if task is None or task.get("production3D"):
        required.update(("preview.png","master.exr","timeline.otio","materials.mtlx"))
        if mode=="clip": required.add("master.mp4")
        if completion=="production.ready":required.add("episode.ltkcut")
    else:
        from film.engine_registry import TOOLS
        if task.get("look"):required.add("take.ltkstudio")
        elif task.get("engine"):
            required.update({"image_io":("preview.png",),"exr":("preview.png","master.exr"),
                             "color":("preview.png",),"denoise":("preview.png",),"material":("materials.mtlx",),
                             "timeline":("timeline.otio",),"physics":("take.ltkstudio",),
                             "subdivision":("detail.obj",),"volume":("atmosphere.vdb",)}.get(TOOLS[task["engine"]]["probe"],()))
        if task.get("look") or TOOLS[task["engine"]]["probe"] in ("lighting","host","standalone"):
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
        if task and not task.get("production3D") and task.get("engine") and receipt.get("engine")!=task["engine"]:
            raise ValueError("Cloud OS returned a different Nevaeh engine operation.")
        if expected_input is not None:receipt["inputSHA256"]=expected_input
        receipt["executionTarget"] = manifest["target"]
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
    args = parser.parse_args()
    config = configuration()
    if config is None:
        raise ValueError("Cloud OS connection disabled")
    meta=json.loads((args.out/"job.json").read_text())
    if (meta.get("provider") not in ("cloud-os-utm","nevaeh") or meta.get("sourceRevision")!=config["sourceRevision"]
        or (meta.get("provider")=="nevaeh")!=args.direction):
        raise ValueError("Cloud OS provider changed after job was pinned")
    source=json.loads(args.input.read_text())
    source_hash=hashlib.sha256(json.dumps(source,sort_keys=True,separators=(",",":"),allow_nan=False).encode()).hexdigest()
    with tempfile.TemporaryFile(dir=args.out) as archive:
        if args.direction:
            task=meta["task"]
            if not direction_supported(task):raise ValueError("Unsupported Cloud OS direction task")
            exchange(config,"direction",archive,input=source,task=task)
        else:
            task=None
            exchange(config, "render", archive, input=source,
                     render=dict(width=args.width,height=args.height,spp=args.spp,mode=args.mode))
        if archive.tell()>MAX_OUTPUT+1024*1024:
            raise ValueError("Oversized Cloud OS artifact archive")
        archive.seek(0)
        import_render(archive,args.out,config,task["mode"] if task else args.mode,task,source_hash)


if __name__ == "__main__":
    main()
