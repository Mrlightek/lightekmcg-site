"""Offline dependency contracts and saved-project execution. No film worker required."""
import base64
import copy
import hashlib
import json
import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import lom
import lom_intelligence as li
import lom_lpi as lpi
from film import direction
from film_scene import SCHEMA


def blocked(fn, reason):
    try:
        fn()
    except ValueError as error:
        assert reason in str(error), str(error)
        return
    raise AssertionError(reason)


def inventory():
    for name, spec in li.ACTIVE.items():
        steps = li.requirements(li.ACTIVE, name, spec["parameters"])
        produced = set()
        for key, values, bindings in steps:
            assert set(li.ACTIVE[key]["requires"]) <= produced
            assert key not in produced
            produced.add(key)
        assert steps[-1][0] == name
    for recipe in lpi.REC.values():
        plan = lpi.source_plan({}, recipe)
        order = plan["reverseOrder"]
        assert set(order) == set(lpi.graph(recipe))
        for key, parents in lpi.graph(recipe).items():
            assert all(order.index(key) < order.index(p) for p in parents)
        for key, fields in plan["bindings"].items():
            for candidates in fields.values():
                assert all(order.index(key) < order.index(p) for p in candidates)
    specs = copy.deepcopy(li.ACTIVE)
    del specs["lfi.cashFlow"]
    args = specs["nevaeh.scenario"]["parameters"]
    blocked(lambda: li.requirements(specs, "nevaeh.scenario", args), "stale prerequisite")
    cap = specs["lmi.adEstimate"]
    cap.update(requires=["lmi.adEstimate"], dependencies={"lmi.adEstimate":cap["digest"]})
    blocked(lambda: li.requirements(specs, "lmi.adEstimate", cap["parameters"]), "Circular")
    vector = lpi.REC["lpi.recipe.vector_illustration"]
    assert lpi.source_plan({}, vector)["blockers"]
    assert not lpi.source_plan({"artistrySource":(ROOT/"examples/Granny-Artistry.ltkcharacter").read_text()}, vector)["blockers"]


def film_targets():
    origin, unit = [0,0,0], [1,1,1]
    raw = b"#?RADIANCE\n"
    asset = dict(id="sky", sha256=hashlib.sha256(raw).hexdigest(),
                 data="data:application/x-radiance;base64,"+base64.b64encode(raw).decode())
    scene = dict(schema=SCHEMA, shot="main", filmAssets=[asset,dict(id="photo",sha256=hashlib.sha256(b"\xff\xd8").hexdigest(), data="data:image/jpeg;base64,/9g=")],
                 filmMaterials=[dict(id="m",color=unit,roughness=.5,metalness=0)],
                 filmObjects=[dict(id="box",shape="cube",material="m",position=origin,
                                   rotation=origin,size=unit)],
                 filmLights=[dict(id="key",position=unit,target=origin,color=unit,size=1,power=1)],
                 filmCamera=dict(start=unit,end=unit,target=origin,fstop=2),
                 filmGrade=dict(exposure=0),filmEnvironment=dict(asset="sky",strength=1,rotation=0))
    doc = dict(format="lightek.studio",filmScene=scene,shots=[dict(id="main",focal=35)],duration=3)
    failures = dict(topology="OBJ", subdivision="OBJ", blend="Bind", volume="atmosphere",
                    core="Bind", standalone="Bind")
    assert set(failures) <= set(direction.TASKS), "Stale failed-probe contract"
    for probe in direction.TASKS:
        if probe in failures:
            blocked(lambda: direction.resolve_source(doc,probe),failures[probe])
        else:
            key = direction.resolve_source(doc,probe)
            assert key == ("box" if probe=="physics" else "photo" if probe in direction.TARGETS else "auto")
    blocked(lambda: direction.resolve_source(doc,"physics","other"), "cube")
    asset["sha256"] = "changed"
    blocked(lambda: direction.resolve_source(doc,"image_io"), "digest")


def asset_checks():
    from film.lai_v1 import operations as lai
    from film.lii_v1.lii import ops
    from film import image_studio
    catalog = image_studio.dispatch({"operation":"catalog"})["operations"]
    for name, spec in ops.OPS.items():
        assert catalog[name]["inputs"] == spec["req"]
        assert catalog[name]["optional"] == spec["opt"]
    for spec in lai.OPS.values():
        schema = lai.schema.DOCS["lai-operations.v1.schema.json"]["$defs"][spec["request"].split("#")[1]]
        assert "args" in schema["properties"]
    work = lai.Work(None,"p",{},{},"artist","artist",None)
    request = dict(operation="simulate", dryRun=True, expectedRevision=None,
                   args=dict(target={"revision":1},frames=8,rate={"num":24,"den":1},seed=42))
    with patch("film_jobs.run_native") as native, patch.object(work,"get") as get:
        get.return_value = dict(type="facialPerformance",payload={"curves":[{"control":"smile","keys":[[0,0],[1,1]]}]})
        assert work.run(request) == {}
        get.return_value = dict(type="texture",payload={})
        try:
            work.run(request)
        except lai.c.LAIError as exc:
            assert "facial curves" in str(exc)
        else:
            raise AssertionError("Invalid simulation accepted")
        native.assert_not_called()


def project(tmp):
    os.environ["LIGHTEK_OBJECT_DB"] = str(Path(tmp)/"db")
    e = lom.Engine()
    asset_checks()
    source = json.loads((ROOT/"examples/Granny-Veranda.ltkstudio").read_text())
    row = e.action(dict(action="import",document=source))["project"]
    request = dict(project=row["id"], revision=row["revision"])
    def history():
        return e.action(dict(request,action="intelligenceHistory"))["runs"]
    run = dict(request, action="intelligenceRun",program=li.ACTIVE["nevaeh.scenario"]["program"])
    with patch.dict(li.HANDLERS, {"lmi.adEstimate":lambda *a, **kw: 1/0}):
        plan = e.action(dict(run, inspectInputs=True))
    assert not history()
    assert [x["selector"] for x in plan["steps"]] == ["lmi.adEstimate","lfi.cashFlow","nevaeh.scenario"]
    assert e.action(run)["result"] == dict(adCents=4000,closing=48000)
    with patch("film_jobs.direct") as submit:
        blocked(lambda: e.action(dict(run,program=li.ACTIVE["film.bakeGravity"]["program"])), "Native cinema")
        submit.assert_not_called()
    assert len(history()) == 1


if __name__ == "__main__":
    inventory()
    film_targets()
    with tempfile.TemporaryDirectory() as tmp:
        project(tmp)
    print(len(li.ACTIVE), "selectors,",len(lpi.REC),"recipes,",len(direction.TASKS),"film contracts passed")
