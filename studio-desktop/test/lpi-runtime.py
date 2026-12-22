"""Offline cross-contract, negative, Kaiso and SQLite integration tests."""

from pathlib import Path
from tempfile import TemporaryDirectory
import json
import sys
from copy import deepcopy

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import lom
import lom_lpi as lpi
import lom_procedure as kaiso
import validate_shot_pipeline as v
import jsonschema


def reject(fn, *args):
    try:
        fn(*args)
    except (ValueError, v.Invalid):
        return
    raise AssertionError(fn)


def shot_tests():
    s, m = [
        v.load(v.SCHEMAS / "fixtures" / ("waiting-room." + k + ".json"))
        for k in ("shot-pipeline", "png-chunk-manifest")
    ]
    v.validate(s, m)
    reject(v.validate, dict(s, fps=30), dict(m, fps=30))
    for rate in lpi.DATA["render_profiles"]["frameRates"].values():
        shot, manifest = deepcopy(s), deepcopy(m)
        shot.update(version=2, fps=rate)
        manifest.update(version=2, fps=rate)
        trigger = shot["js"]["beat_grid"]["triggers"][0]
        trigger.update(tick=0, frame=0)
        trigger.pop("cue_id")
        v.validate(shot, manifest)
        reject(v.validate, shot, m)
        reject(v.validate, dict(shot, fps=dict(num=24, den=0)), manifest)
    assert lpi.shot_to_lom([0, 1000, 0]) == [0, 0, -1]
    assert lpi.shot_to_lom([0, 0, 1000]) == [0, 1, 0]


def exercise(root):
    lpi.validate()
    reject(lpi.order, dict(a=["b"], b=["a"]))
    reject(lpi.order, dict(a=["missing"]))
    reject(
        lpi.library_graph,
        {"a": dict(name="A", dependencies=["B"]), "b": dict(name="B", dependencies=["A"])},
    )
    r = next(iter(lpi.REC.values()))
    reject(lpi.graph, dict(r, stages=r["stages"] * 2))
    assert len(lpi.invalidated(r, [r["stages"][0]["key"]])) > 1
    engine = lom.Engine(root / "test.db")
    doc = json.loads((ROOT / "examples/Granny-Veranda.ltkstudio").read_text())
    doc["artistrySource"] = (ROOT / "examples/Granny-Artistry.ltkcharacter").read_bytes().decode()
    assert (
        engine.action(dict(action="lpiMeasure", source=doc["artistrySource"]))["artistry"]
        == doc["portraitBrief"]["artistry"]
    )
    reject(lpi.identity, "{}")
    p = engine.action(dict(action="import", document=doc))["project"]

    def invoke(program):
        return engine.action(
            dict(action="intelligenceRun", project=p["id"], revision=p["revision"], program=program)
        )["result"]

    assert len(invoke('Nevaeh.lpi.recommend(family: "all")')["candidates"]) == 34
    for name, r in lpi.REC.items():
        plan = invoke('Nevaeh.lpi.plan(recipe: "' + name + '")')
        assert len(plan["graph"]) == len(r["stages"]) and not plan["finalApproved"]
        for key, item in plan["workItems"].items():
            assert item["state"] in lpi.DATA["relationship_registry"]["stageStates"]
            assert all(
                plan["workItems"][k]["ext"]["wave"] < item["ext"]["wave"]
                for k in plan["graph"][key]["after"]
            )
    jsonschema.validate(item, {"$ref": "#/$defs/WorkItem", "$defs": lpi.DATA["schema"]["$defs"]})
    reject(invoke, 'Nevaeh.lpi.plan(recipe: "unknown")')
    reject(invoke, "Nevaeh.lpi.uhdReview()")
    meta = kaiso.language_help()["methods"]
    with engine.connect() as db:
        assert db.execute("SELECT count(*) FROM lpi_head").fetchone()[0] >= 188
        for kind, f in lpi.NODES.items():
            assert f["name"] in meta
            args = {i["name"]: "source" for i in f["inputPorts"] if i["required"]}
            if "script" in args:
                args["script"] = doc["portraitBrief"]["text"]
            g = dict(
                version=1,
                name="Production",
                output="output",
                nodes=[
                    dict(
                        id="base",
                        type="Project.Source",
                        params=dict(project=p["id"], commit=p["head"]),
                        inputs={},
                    ),
                    dict(id="stage", type=kind, inputs=dict(productionSource="base"), params=args),
                    dict(
                        id="output",
                        type="Production.Output",
                        inputs=dict(scene="stage"),
                        params=dict(title="Review"),
                    ),
                ],
            )
            code = kaiso.source_code(g)
            parsed = kaiso.Parser(code).parse()
            assert parsed == g, code
            edited, _, trace = kaiso.evaluate(engine, db, g)
            assert edited["lpiStages"][-1]["capability"] == f["capability"]
            assert trace[1]["effects"]["id"] == "stage"
        assert engine.materialize(db, engine.project(db, p["id"])) == doc
    checks = {"OpenEXR": dict(verified=True, observation=dict(componentVersion="test"))}
    row = lpi.evidence(checks)[0]
    jsonschema.validate(row, {"$ref": "#/$defs/Evidence", "$defs": lpi.DATA["schema"]["$defs"]})
    with engine.connect(True) as db:
        lpi.persist(db, [row])
        assert lpi.latest(db)["OpenEXR"]["outcome"] == "pass"
        lpi.persist(db, lpi.evidence({"OpenEXR": dict(verified=False)}))
        assert lpi.latest(db)["OpenEXR"]["outcome"] == "fail"
    print(
        "PASS 34 recipe plans, 95 Kaiso graph round trips and evaluations, revision, evidence and failure guards"
    )


if __name__ == "__main__":
    shot_tests()
    with TemporaryDirectory() as folder:
        exercise(Path(folder))
