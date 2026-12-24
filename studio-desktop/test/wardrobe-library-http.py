"""Exercise LS's production resource catalog and saved-project API across restarts."""
import json,os,subprocess,sys,tempfile,urllib.request
from contextlib import contextmanager
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];out=Path(sys.argv[1]).resolve()
asset=json.loads((out/"LS-Wardrobe-Template.ltkwardrobe").read_text())
variant=json.loads((out/"LS-Wardrobe-Variant.ltkwardrobe").read_text())
project=json.loads((out/"LS-Wardrobe-Fitting.ltkstudio").read_text())
@contextmanager
def bridge(root):
    env={**os.environ,"LIGHTEK_OBJECT_DB":str(root/"lom.sqlite3"),"CHIBI_LIBRARY":str(root/"library"),
         "LIGHTEK_RENDER_QUEUE":str(root/"queue"),"LIGHTEK_CHUNK_DIR":str(root/"chunks")}
    with subprocess.Popen([sys.executable,str(ROOT/"studio.py"),"--no-browser","--workflow-store",str(root/"workflow.sqlite3")],
                          cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True) as worker:
        try:
            base=next(line.strip().rstrip("/") for line in iter(worker.stdout.readline,"") if line.startswith("http://127.0.0.1:"))
            with urllib.request.urlopen(base+"/api/status",timeout=10) as r:token=json.load(r)["token"]
            def call(path,request):
                headers={"Origin":base,"X-Studio-Token":token}
                with urllib.request.urlopen(urllib.request.Request(base+"/api/"+path,data=json.dumps(request).encode(),headers=headers),timeout=120) as r:return json.load(r)
            yield call
        finally:
            if worker.poll() is None:worker.terminate();worker.wait(timeout=20)
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    with bridge(root) as call:
        a=call("library",{"action":"put","kind":"wardrobe","name":asset["name"],"data":asset})["resource"]
        b=call("library",{"action":"put","kind":"wardrobe","name":variant["name"],"data":variant})["resource"]
        saved=call("lom",{"action":"import","document":project})["project"]
    with bridge(root) as call:
        for item,expected in [(a,asset),(b,variant)]:
            restored=call("library",{"action":"get","id":item["id"]})["resource"]
            assert restored["data"]==expected
        result=call("library",{"action":"search","kind":"wardrobe","query":"lightek.wardrobe-template"})["resources"]
        assert {a["id"],b["id"]}=={r["id"] for r in result}
        assert call("lom",{"action":"open","project":saved["id"]})["document"]==project
receipt={"actualAuthenticatedHTTP":True,"wardrobesPersisted":2,"exactProjectReopened":True,"restartVerified":True}
(out/"library-receipt.json").write_text(json.dumps(receipt));print(json.dumps(receipt))
