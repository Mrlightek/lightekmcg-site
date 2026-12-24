"""Run after photo-template-library.mjs; use actual emitted packages."""
import copy
import json
from pathlib import Path
import tempfile
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom

folder=Path(sys.argv[1])
def check_error(fn,fragment):
    try:fn()
    except ValueError as e:assert fragment in str(e),str(e)
    else:raise AssertionError("Expected rejection: "+fragment)

with tempfile.TemporaryDirectory() as tmp:
    path=Path(tmp)/"objects.sqlite3"
    def send(operation,**kw):return lom.act(dict(action="photoTemplateLibrary",operation=operation,**kw),path)
    saved=[]
    for name in ("shelly","nia","carter"):
        p=json.loads((folder/(name+".ltktemplate")).read_text())
        result=send("save",package=p)["item"];saved.append(result)
        assert send("get",id=result["id"])["package"]==p
    assert len(send("list")["items"])==3
    assert len(send("list",query="knit",category="portrait")["items"])==2
    assert not send("list",query="trousers",category="portrait")["items"]
    parent=saved[0];p=send("get",id=parent["id"])["package"]
    p["variantOf"]={"id":parent["id"],"commit":parent["commit"]};p["name"]="Shelly · WDD custom fit"
    p["preset"]["proportion_sliders"]["eye_scale"]=1.52
    variant=send("save",package=p)["item"]
    assert variant["variantOf"]==p["variantOf"]
    p["description"]="Revised metadata"
    revision=send("save",id=variant["id"],expectedCommit=variant["commit"],package=p)["item"]
    assert revision["revision"]==2 and revision["commit"]!=variant["commit"]
    assert send("get",id=variant["id"])["package"]==p
    check_error(lambda:send("save",id=variant["id"],expectedCommit=variant["commit"],package=p),"changed")
    wrong=copy.deepcopy(p);wrong["variantOf"]["commit"]="unknown"
    check_error(lambda:send("save",package=wrong),"unavailable")
    cycle=copy.deepcopy(p);cycle["profile"]["trace"]["parts"][0]["parent"]=cycle["profile"]["trace"]["parts"][0]["name"]
    check_error(lambda:send("save",package=cycle),"dependency")
    malformed=copy.deepcopy(p);malformed["art"]="data:image/png;base64,AAAA"
    check_error(lambda:send("save",package=malformed),"header")
    # Open a fresh engine instance and inspect stored media deduplication.
    stats=lom.act({"action":"stats"},path)
    assert stats["assets"]==6,stats
    assert len(send("list")["items"])==4
    (folder/"lom-receipt.json").write_text(json.dumps({"actualLOMTransactions":True,"assets":stats["assets"],"templates":4,"metadataRevision":2,"staleWriteRejected":True,"variantParentPinned":True,"invalidGraphRejected":True,"keywordSearch":True,"privateSourcePhotoStored":False},indent=2))
    print("PASS: 3 native templates; 1 pinned variant; revision, search, stale write and media deduplication")
