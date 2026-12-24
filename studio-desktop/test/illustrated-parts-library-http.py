"""Exercise real authenticated LOM service, restart, per-part records and variants."""
from contextlib import contextmanager
from pathlib import Path
import json,os,subprocess,sys,tempfile,urllib.request,urllib.error
ROOT=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1]).resolve()
pack=json.loads((out/"LS-Female-Benchmark.ltkparts").read_text())
variant=json.loads((out/"part-variant.ltkpart").read_text())
project=json.loads((out/"LS-Illustrated-Female.ltkstudio").read_text())

@contextmanager
def bridge(root):
    env={**os.environ,"LIGHTEK_OBJECT_DB":str(root/"lom.sqlite3"),"CHIBI_LIBRARY":str(root/"library"),
         "LIGHTEK_RENDER_QUEUE":str(root/"queue"),"LIGHTEK_CHUNK_DIR":str(root/"chunks")}
    with subprocess.Popen([sys.executable,str(ROOT/"studio.py"),"--no-browser","--workflow-store",str(root/"workflow.sqlite3")],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True) as worker:
        try:
            base=next(line.strip().rstrip("/") for line in iter(worker.stdout.readline,"") if line.startswith("http://127.0.0.1:"))
            with urllib.request.urlopen(base+"/api/status",timeout=10) as r: token=json.load(r)["token"]
            def call(path,request,auth=True):
                headers={"Origin":base,"X-Studio-Token":token} if auth else {}
                with urllib.request.urlopen(urllib.request.Request(base+"/api/"+path,data=json.dumps(request).encode(),headers=headers),timeout=120) as r:return json.load(r)
            yield call
        finally:
            if worker.poll() is None:worker.terminate();worker.wait(timeout=20)

route="library/illustrated-parts"
with tempfile.TemporaryDirectory() as d:
    root=Path(d)
    with bridge(root) as call:
        assert call(route,{"action":"list"})["baselines"][0]["family"]==pack["family"]
        try:call(route,{"action":"import"},False)
        except urllib.error.HTTPError as e:assert e.code==403
        else:raise AssertionError("Unauthenticated write")
        bad={**pack,"parts":pack["parts"]+[pack["parts"][0]]}
        try:call(route,{"action":"import","pack":bad})
        except urllib.error.HTTPError as e:assert e.code==400
        else:raise AssertionError("Duplicate slot accepted")
        assert call(route,{"action":"list"})["baselines"][0]["family"]==pack["family"]
        imported=call(route,{"action":"import","pack":pack});ident=imported["baseline"]["id"]
        assert imported["alreadyInstalled"]  # installed automatically on service startup
        assert call(route,{"action":"import","pack":pack})["alreadyInstalled"]
        assert call(route,{"action":"get","id":ident})["pack"]==pack
        invalid={**variant,"family":"other-family"}
        try:call(route,{"action":"savePart","id":ident,"asset":invalid})
        except urllib.error.HTTPError as e:assert e.code==400
        else:raise AssertionError("Cross-family replacement accepted")
        v=call(route,{"action":"savePart","id":ident,"asset":variant})["id"]
        rec=call("lom",{"action":"import","document":project})["project"]
    with bridge(root) as call:
        response=call(route,{"action":"get","id":ident})
        assert response["pack"]==pack
        assert response["variants"][0]["id"]==v
        saved=response["variants"][0]["asset"]
        assert all(saved[k]==value for k,value in variant.items())
        kinds={"body":"anatomy","face":"component","hair":"hairstyle","clothes":"wardrobe","shoes":"wardrobe","jewelry":"component","context":"component"}
        for a in pack["parts"]:
            matches=call("library",{"action":"search","kind":kinds[a["category"]],"query":a["slot"]})["resources"]
            assert any(a["name"] in x["name"] for x in matches),a["slot"]
        # Restore the *actual* edited scene, not an empty project fixture.
        restored=call("lom",{"action":"open","project":rec["id"]})["document"]
        assert restored==project
        (out/"library-restored.ltkparts").write_text(json.dumps(response["pack"]))
print(json.dumps({"authenticatedHTTP":True,"atomicDuplicateRejection":True,"idempotentImport":True,"componentRecords":len(pack["parts"]),"variantSurvivedRestart":True,"baselineSurvivedRestart":True,"crossFamilyRejected":True,"actualProjectReopened":True}))
