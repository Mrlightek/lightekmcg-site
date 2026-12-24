"""Source/application staging, integrity, fresh startup, actual render and restart.

No private source files, fixture pack uploads, network calls or browser required.
Uses the real local authenticated API and native illustrated compositor.
"""
from contextlib import contextmanager
import json,os,subprocess,sys,tempfile,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import lom_illustrated_parts as parts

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

route="library/illustrated-parts"
pack=parts.bundled_pack()
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    staged=root/"Resources"
    subprocess.run([sys.executable,str(ROOT/"engine_packages.py"),"stage-host-assets",str(staged)],cwd=ROOT,check=True)
    staged_assets=staged/"web/assets/production/illustrated-female-v1"
    assert parts.bundled_pack(staged_assets)==pack
    chunk=staged_assets/"pack-00.part";raw=chunk.read_bytes()
    chunk.write_bytes(bytes([raw[0]^1])+raw[1:])
    try:parts.bundled_pack(staged_assets)
    except ValueError:pass
    else:raise AssertionError("Tampered artwork accepted")
    chunk.unlink()
    try:parts.bundled_pack(staged_assets)
    except OSError:pass
    else:raise AssertionError("Missing artwork accepted")
    with bridge(root) as call:
        for item in pack["parts"]:
            matches=call("library",{"action":"search","kind":parts.KINDS[item["category"]],"query":item["slot"]})["resources"]
            assert any(item["name"] in m["name"] for m in matches),item["slot"]
        baselines=call(route,{"action":"list"})["baselines"]
        assert len(baselines)==1 and baselines[0]["parts"]==33
        ident=baselines[0]["id"]
        loaded=call(route,{"action":"get","id":ident})
        assert loaded["pack"]==pack and loaded["variants"]==[]
        source=next(p for p in pack["parts"] if p["slot"]=="dress_bodice")
        variant={**source,"name":"Custom evening bodice"}
        variant_id=call(route,{"action":"savePart","id":ident,"asset":variant})["id"]
        local=root/"loaded.ltkparts";local.write_text(json.dumps(loaded["pack"]))
        subprocess.run(["node",str(ROOT/"test/bundled-illustrated-render.mjs"),str(local)],cwd=ROOT,check=True)
    with bridge(root) as call:
        assert call(route,{"action":"list"})["baselines"]==baselines
        response=call(route,{"action":"get","id":ident})
        assert response["pack"]==pack and response["variants"][0]["id"]==variant_id
        assert response["variants"][0]["asset"]["name"]=="Custom evening bodice"
        assert call(route,{"action":"import","pack":pack})["alreadyInstalled"]
print(json.dumps({"stagedApprovedArtwork":True,"tamperRejected":True,"missingRejected":True,
                  "startupWithoutUpload":True,"indexedComponents":33,"restartPreservesVariants":True,
                  "idempotent":True}))
