"""Exercise the staged app from a clean directory before replacing a working build."""
import os
from pathlib import Path
import select
import subprocess
import sys
import tempfile
import urllib.request
from urllib.parse import urlsplit

def check(resources):
    with tempfile.TemporaryDirectory() as home:
        env = dict(os.environ,HOME=home,PYTHONDONTWRITEBYTECODE="1",PYTHONNOUSERSITE="1",
                   LIGHTEK_RENDER_QUEUE=home+"/queue", LIGHTEK_CHUNK_DIR=home+"/chunks")
        for k in ("PYTHONPATH","PYTHONHOME","LIGHTEK_STORYBOARD_TOKEN","LIGHTEK_GRANNY_REVIEW"):
            env.pop(k,None)
        p = subprocess.Popen([sys.executable,"-B",str(resources.resolve()/"studio.py"),"--no-browser",
                              "--workflow-store",home+"/workflow.sqlite3"],cwd=home,env=env,stdout=subprocess.PIPE)
        try:
            if not select.select([p.stdout],[],[],60)[0]:
                raise RuntimeError("Studio backend startup timed out")
            url = os.read(p.stdout.fileno(),2048).decode().strip()
            parts = urlsplit(url)
            if parts.scheme != "http" or parts.hostname != "127.0.0.1" or not parts.port:
                raise RuntimeError("Packaged Studio backend failed. See the Python error above.")
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            with opener.open(url,timeout=10) as page:
                if page.status != 200 or page.read() != (resources/"web/index.html").read_bytes() or not (resources/"web/index.html").stat().st_size:
                    raise RuntimeError("Missing Studio UI")
            print("Packaged Studio backend and editor page passed with",sys.executable)
        finally:
            p.terminate()
            try:
                p.wait(5)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait()

if __name__ == "__main__":
    check(Path(sys.argv[1]))
