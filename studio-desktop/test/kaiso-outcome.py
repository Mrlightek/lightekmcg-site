"""Outcome-driven acceptance for version-pinned Kaiso and skeletal motion."""
import copy
import json
import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import lom
import lom_procedure as k
import film_binding as film


def reject(fn, message):
    try:
        fn()
    except ValueError as exc:
        assert message in str(exc), str(exc)
    else:
        raise AssertionError("Expected " + message)


def motion():
    rig = dict(nodes=[dict(name="Pelvis",translation=[4,0,0])], clips=[])
    doc = dict(duration=1,stage3d={"objects":[dict(id="actor",kind="character",rig=rig)]})
    clip = dict(format="lightek.desktop.rig-motion",version=1,name="Crossing",channels=[
        dict(node="Root",path="translation",mode="LINEAR",times=[0,1],
             values=[[1,0,0],[3,0,0]],rest=[1,0,0])])
    props = dict(object="actor",motion=clip,mapping={"Root":"Pelvis"})
    result = film.retarget(doc,props)
    output = result["stage3d"]["objects"][0]["rig"]["clips"][0]["channels"][0]
    assert output["values"] == [[4,0,0],[6,0,0]]
    assert not rig["clips"]
    clip["channels"].append(dict(clip["channels"][0],node="Missing"))
    reject(lambda:film.retarget(doc,props),"Missing")
    props["mapping"]["Missing"] = None
    assert len(film.retarget(doc,props)["stage3d"]["objects"][0]["rig"]["clips"][0]["channels"])==1
    clip["channels"][0]["times"] = [1,0]
    reject(lambda:film.retarget(doc,props),"time")


def composition():
    os.environ["LIGHTEK_OBJECT_DB"] = str(ROOT_TMP/"db")
    engine=lom.Engine()
    source=json.loads((ROOT/"examples/Granny-Veranda.ltkstudio").read_text())
    project=engine.action(dict(action="import",document=source))["project"]
    pin=dict(project=project["id"],commit=project["head"])
    graph=dict(version=1,name="Outcome",output="out",nodes=[
        dict(id="source",type="Project.Source",params=pin,inputs={}),
        dict(id="camera",type="Production.LookAndCast",params=dict(light="Studio",exposure=100,contrast=100,saturation=100),inputs=dict(project="source")),
        dict(id="out",type="Production.Output",params=dict(title="Reviewed shot"),inputs=dict(scene="camera"))])
    query=dict(action="previewGraph",project=project["id"],revision=project["revision"],graph=graph,mode="new")
    with patch.object(k,"evaluate",side_effect=AssertionError("No evaluator during input inspection")):
        plan=engine.action(dict(query,inspectInputs=True))["sourcePlan"]
    assert [s["id"] for s in plan["steps"]] == ["out","camera","source"]
    assert plan["steps"][-1]["source"]["commit"] == project["head"]
    assert not plan["blockers"]
    preview=engine.action(query)
    saved=engine.action(dict(query,action="applyGraph",receipt=preview["receipt"]))
    assert saved["document"]["title"]=="Reviewed shot"
    assert saved["document"]["shots"]==source["shots"]
    assert saved["project"]["id"]!=project["id"]
    bad=copy.deepcopy(graph)
    bad["nodes"][0]["params"]["commit"]="does-not-exist"
    report=engine.action(dict(query,graph=bad,inspectInputs=True))["sourcePlan"]
    assert report["blockers"] and report["blockers"][0]["node"]=="source"
    reject(lambda:engine.action(dict(query,graph=bad)),"Source commit")


if __name__=="__main__":
    motion()
    with tempfile.TemporaryDirectory() as tmp:
        ROOT_TMP=Path(tmp)
        composition()
    print("Complete motion transfers and source-to-output Kaiso acceptance passed")
