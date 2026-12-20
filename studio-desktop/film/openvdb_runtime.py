"""Trusted local executable and sparse-volume exchange; no cloud or renderer fallback."""
import os,sys,json,subprocess
from pathlib import Path

def command():
    return [os.environ.get('LIGHTEK_OPENVDB_PYTHON',sys.executable),str(Path(__file__).with_name('openvdb_worker.py'))]

def run(arg,payload=None):
    r=subprocess.run(command()+[str(arg)],input=json.dumps(payload) if payload is not None else None,text=True,capture_output=True,timeout=60)
    if r.returncode:raise RuntimeError('OpenVDB runtime unavailable or failed: '+r.stderr[-500:])
    return json.loads(r.stdout)
def inventory():
    try:return {'status':'available',**run('--probe')}
    except (OSError,RuntimeError,subprocess.TimeoutExpired) as e:return {'status':'unavailable','reason':str(e)}
