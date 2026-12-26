"""Outcome-derived resource and runtime admission for local production jobs."""
import base64
import math
from pathlib import Path
import shutil
import subprocess

MIB=1024**2
HD=1920*1080
PORTRAIT=2160*3840


def portrait_frames(take):
    raw=base64.b64decode(take['pcm'],validate=True)
    rate=take['rate']
    if type(rate) is not int or rate<=0 or not raw or len(raw)%2:
        raise ValueError('Invalid portrait PCM recording.')
    frames=math.ceil((len(raw)/(2*rate)+.38)*12)*2
    if not 24<=frames<=360:
        raise ValueError('Choose a one to fourteen second portrait line.')
    return frames


def portrait_scratch(frames,renderer,preview=False):
    # PNG worst-case allowance (4 B/pixel), two simultaneous HD sequences
    # (raw + resolved), archived EXR, pose arrays, maps and editable documents.
    # Retain conservative plate admission for the direct Session provider.
    if preview:
        return 512*MIB
    plates=frames*HD*(16 if renderer in ("cycles-host","cycles-core") else 0)
    pose_and_assets=512*MIB+frames*2*MIB
    return 256*MIB+PORTRAIT*28+HD*(frames*8+40)+plates+pose_and_assets


def episode_scratch(prepared,renderer):
    # Held exposures are hard links: count unique ray-traced plates,
    # plus per-shot working maps/poses, an archived EXR and delivery reserve.
    poses=sum(math.ceil(frames/step) for frames,step in prepared)
    peak=max((math.ceil(frames/step) for frames,step in prepared),default=1)
    return (512*MIB+len(prepared)*128*MIB+poses*(HD*4+4*MIB)
            +HD*(32+(16*peak if renderer in ("cycles-host","cycles-core") else 0)))


def admit(folder,required,memory_mib=2048):
    from film import vm_transport
    config=vm_transport.configuration()
    if config is not None:return vm_transport.call(config,"admit",required=int(required),memory=memory_mib)["result"]
    from lom_lpi import hardware
    hw=hardware(Path(folder))
    free=shutil.disk_usage(folder).free
    if free<required:
        raise ValueError(f'Free {math.ceil(required/MIB)} MiB of scratch for this delivery ({free//MIB} MiB available).')
    if (hw['ceilingMiB'] or 0)<memory_mib:
        raise ValueError(f'This delivery requires a {memory_mib} MiB memory budget.')
    return dict(requiredScratchMiB=math.ceil(required/MIB),availableScratchMiB=free//MIB,
                requiredMemoryMiB=memory_mib)


def verify_episode_runtime(renderer):
    """Exercise the exact selected CPU renderer plus independent episode producers."""
    if renderer not in ('cycles','cycles-core','cycles-host'):
        raise ValueError('Choose native Cycles core or standalone.')
    from film import native_worker, native_ops
    from film.episode_cast import surface
    from film.human_author import verify_sources
    from film.lpi_inputs import verify_runtime_inputs
    from dialogue.voice_engine import discover_system
    from film.openvdb_runtime import inventory
    import numpy as np
    native_worker.modules()
    verify_runtime_inputs(['openmesh','pybullet','PIL','scipy'], renderer=renderer,denoise=True)
    verify_sources()
    surface()
    native_ops.blend(dict(a=[[0,0,0,0,0,0,1]],b=[[0,1,0,0,0,0,1]],weight=.5))
    native_ops.physics(dict(object=dict(shape='cube',position=[0,2,0],rotation=[0]*3,size=[1]*3),duration=1))
    if inventory()['status']!='available':
        raise ValueError('Install the sparse OpenVDB runtime before producing an episode.')
    discover_system()
    for executable in ('ffmpeg','ffprobe'):
        if not shutil.which(executable):
            raise ValueError('Install '+executable+' before producing an episode.')


def check_episode_runtime(renderer):
    """Same interpreter and lease the production worker will use."""
    import film_jobs
    from film import vm_transport
    config=vm_transport.configuration()
    if config is not None:
        result=vm_transport.call(config,"episodeCheck",renderer=renderer)["result"]
        if result!={"verified":True,"renderer":renderer}:
            raise ValueError("Cloud OS episode runtime admission failed.")
        return
    from film.managed import acquire_runtime
    with acquire_runtime():
        try:
            subprocess.run([film_jobs.command()[0],'-c',
                'import sys; from film.production_admission import verify_episode_runtime; verify_episode_runtime(sys.argv[1])',
                renderer],cwd=Path(__file__).resolve().parents[1],text=True,capture_output=True,check=True,timeout=120)
        except (OSError,subprocess.SubprocessError) as exc:
            detail=getattr(exc,'stderr',None) or str(exc)
            raise ValueError('Repair episode runtime: '+(detail.strip().splitlines() or [type(exc).__name__])[-1]) from exc

