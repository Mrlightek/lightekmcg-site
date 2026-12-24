"""Verify the production resource and LOM endpoints with the real rendered actor."""
from contextlib import contextmanager
from pathlib import Path
import json, os, subprocess, sys, tempfile, urllib.request, urllib.error

STUDIO=Path(__file__).resolve().parents[1]
EVIDENCE=Path(sys.argv[1])
KINDS={"body":"anatomy","face":"component","hair":"hairstyle","clothes":"wardrobe","shoes":"component"}

@contextmanager
def bridge(root):
    env={**os.environ,"LIGHTEK_OBJECT_DB":str(root/"lom.sqlite3"),
         "LIGHTEK_RENDER_QUEUE":str(root/"queue"),"LIGHTEK_CHUNK_DIR":str(root/"chunks"),
         "CHIBI_LIBRARY":str(root/"library")}
    with subprocess.Popen([sys.executable,str(STUDIO/"studio.py"),"--no-browser","--workflow-store",str(root/"workflow.sqlite3")],cwd=STUDIO,env=env,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True) as server:
        try:
            base=next(line.strip().rstrip("/") for line in iter(server.stdout.readline,"") if line.startswith("http://127.0.0.1:"))
            with urllib.request.urlopen(base+"/api/status",timeout=10) as r: token=json.load(r)["token"]
            def call(path,request,auth=True):
                h={"Origin":base,"X-Studio-Token":token} if auth else {}
                with urllib.request.urlopen(urllib.request.Request(base+"/api/"+path,data=json.dumps(request).encode(),headers=h),timeout=45) as r:return json.load(r)
            yield call
        finally:
            if server.poll() is None:server.terminate();server.wait(timeout=20)

with tempfile.TemporaryDirectory() as directory:
    root=Path(directory); assets={}
    project=json.loads((EVIDENCE/"LS-Modular-Character.ltkstudio").read_text())
    with bridge(root) as call:
        try:call("library",{"action":"put"},False)
        except urllib.error.HTTPError as e:assert e.code==403
        else:raise AssertionError("Unauthenticated library write")
        for kind,resource_kind in KINDS.items():
            asset=json.loads((EVIDENCE/(kind+".ltkcomponent")).read_text())
            response=call("library",{"action":"put","kind":resource_kind,"name":"Modular "+kind,"data":asset})["resource"]
            assets[kind]=(response["id"],asset)
        info=call("lom",{"action":"import","document":project})["project"]
    with bridge(root) as call:
        for kind,(ident,asset) in assets.items():
            result=call("library",{"action":"search","kind":KINDS[kind],"query":"lightek.character-component"})
            assert ident in [r["id"] for r in result["resources"]]
            assert call("library",{"action":"get","id":ident})["resource"]["data"]==asset
        restored=call("lom",{"action":"open","project":info["id"]})["document"]
        assert restored==project
print(json.dumps({"authenticatedHTTP":True,"fiveComponentsSavedAndReloaded":True,"studioRestart":True,"renderedProjectRoundtrip":True}))
