"""Exercise actual authenticated desktop service over two process lifetimes."""
from contextlib import contextmanager
import json, os, subprocess, sys, tempfile, urllib.request, urllib.error
from pathlib import Path

STUDIO=Path(__file__).resolve().parents[1]
package=json.loads(Path(sys.argv[1]).read_text())

@contextmanager
def bridge(root):
    env={**os.environ,"LIGHTEK_OBJECT_DB":str(root/"lom.sqlite3"),"LIGHTEK_RENDER_QUEUE":str(root/"queue"),"LIGHTEK_CHUNK_DIR":str(root/"chunks")}
    with subprocess.Popen([sys.executable,str(STUDIO/"studio.py"),"--no-browser","--workflow-store",str(root/"workflow.sqlite3")],
                          cwd=STUDIO,env=env,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True) as server:
        try:
            base=next(line.strip().rstrip("/") for line in iter(server.stdout.readline,"") if line.startswith("http://127.0.0.1:"))
            with urllib.request.urlopen(base+"/api/status",timeout=10) as response:token=json.load(response)["token"]
            def call(operation,authenticated=True,**args):
                body=json.dumps(dict(action="photoTemplateLibrary",operation=operation,**args)).encode()
                headers={"Origin":base,"X-Studio-Token":token} if authenticated else {}
                with urllib.request.urlopen(urllib.request.Request(base+"/api/lom",data=body,headers=headers),timeout=30) as r:return json.load(r)
            yield call
        finally:
            if server.poll() is None:server.terminate();server.wait(timeout=20)

with tempfile.TemporaryDirectory() as d:
    root=Path(d)
    with bridge(root) as call:
        try:call("save",authenticated=False)
        except urllib.error.HTTPError as e:assert e.code==403
        else:raise AssertionError("Unauthorized write was accepted")
        item=call("save",package=package)["item"]
        assert call("get",id=item["id"])["package"]==package
    with bridge(root) as call:
        assert call("get",id=item["id"])["package"]==package
        assert call("list",query=package["keywords"][0])["items"][0]["id"]==item["id"]
print(json.dumps({"authenticatedHTTP":True,"unauthenticatedWriteRejected":True,"survivedStudioRestart":True,"packageRoundtrip":True}))
