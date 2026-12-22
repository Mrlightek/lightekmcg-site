"""Reopen an LPI production, check the measured rig and exercise tamper detection in isolation."""

from pathlib import Path
from tempfile import TemporaryDirectory
import json, sys, shutil

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import jsonschema, lom, lom_lpi as lpi
import film_jobs

source = Path(sys.argv[1]).resolve()
meta = json.loads((source / "job.json").read_text())
engine = lom.Engine(source.parent.parent / "test.db")


def run(program):
    return engine.action(
        dict(
            action="intelligenceRun", project=meta["project"], revision=meta["revision"], program=program
        )
    )["result"]


receipt = run(f'Nevaeh.filmResult(job: "{source.name}")')["receipt"]
assessment = run(f'Nevaeh.lpi.assess(job: "{source.name}")')
assert not assessment["deliveryMismatches"] and not assessment["corruptFrames"]
assert not assessment["finalApproved"]
assert (
    assessment["correspondence"]["maxRelativeError"]
    < lpi.QA["lpi.std.identity_consistency"]["threshold"]
)
take = json.loads((source / "take.ltkstudio").read_text())
rig = take["stage3d"]["objects"][0]["rig"]
art = take["portraitBrief"]["artistry"]
from film.portrait_landmarks import constrain
from copy import deepcopy
import numpy as np

copy = deepcopy(rig)
constrain(copy, art)
binding = json.loads((lpi.ROOT.parent / "portrait-correspondences.json").read_text())["meshes"][0]


def face(parts):
    return next(p for p in parts if p["name"] == binding["surface"])


points = np.array(face(rig["parts"])["points"])
changed = np.array(face(copy["parts"])["points"])
eyes = [
    np.mean(next(p for p in rig["parts"] if p["name"] == n)["points"], axis=0) for n in binding["eyes"]
]
assert np.isfinite(changed).all()
assert np.array_equal(changed[points[:, 1] > eyes[0][1]], points[points[:, 1] > eyes[0][1]])
assert np.array_equal(
    changed[points[:, 1] < points[:, 1].min() + 0.03], points[points[:, 1] < points[:, 1].min() + 0.03]
)
face(copy["parts"])["indices"].reverse()
assert lpi.compare_rest_mesh(dict(stage3d=dict(objects=[dict(rig=copy)])), art) is None
with engine.connect() as db:
    reports = db.execute(
        "SELECT body FROM lpi_record WHERE type IN ('lpi.QualityResult','lpi.Checkpoint','lpi.IdentityContract','lpi.Evidence')"
    ).fetchall()
    assert len(reports) >= len(lpi.QA) + 2
    for r in reports:
        item = json.loads(r[0])
        jsonschema.validate(
            item, {"$defs": lpi.DATA["schema"]["$defs"], "$ref": "#/$defs/" + item["type"].split(".")[1]}
        )
with TemporaryDirectory() as root:
    temp = lom.Engine(Path(root) / "test.db")
    folder = film_jobs.base(temp) / source.name
    folder.mkdir(parents=True)
    for f in ["job.json", "receipt.json", "take.ltkstudio", "master.mp4", "portrait.png"]:
        shutil.copyfile(source / f, folder / f)
    (folder / "resolved").mkdir()
    for frame in (source / "resolved").glob("frame-*.png"):
        if frame.name == "frame-0000.png":
            continue
        if frame.name == "frame-0001.png":
            (folder / "resolved" / frame.name).write_bytes(b"corrupt")
        else:
            (folder / "resolved" / frame.name).symlink_to(frame)
    with engine.connect() as db:
        ctx = dict(engine=temp, db=db, row=dict(id=meta["project"], head=meta["commit"]))
        q = lpi.assess(ctx, source.name)
        assert (
            q["corruptFrames"] == [0, 1] and q["gates"]["lpi.std.temporal_integrity"]["status"] == "fail"
        )
        (folder / "master.mp4").write_bytes(b"changed")
        try:
            lpi.assess(ctx, source.name)
        except ValueError as e:
            assert "hash mismatch" in str(e)
        else:
            raise AssertionError("Altered output accepted")
print(
    "PASS source comparison, forehead and neck bounds, typed checkpoint, quality ledger and tamper detection"
)
