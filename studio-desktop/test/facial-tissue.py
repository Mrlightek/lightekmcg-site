"""Run with a saved artistry-volumes/2 study as the first argument."""

from pathlib import Path
from collections import Counter
import sys, json
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from film.lai_v1.library import operate
from film.rig_runtime import skin
import lom


def test(doc):
    o = next(
        o
        for o in doc["stage3d"]["objects"]
        if o.get("rig", {}).get("anatomyVersion") == "artistry-volumes/2"
    )
    r = o["rig"]
    q = dict(mode="tissue", actor=o["id"])
    operate(doc, q)
    lom.check_document(doc)
    parts = {p["name"]: p for p in r["parts"]}
    crowns = [p for n, p in parts.items() if " crown " in n]
    assert len(crowns) == 16
    for p in crowns:
        faces = np.asarray(p["indices"]).reshape(-1, 3)
        edges = Counter((i, j) for row in faces for i, j in zip(row, np.roll(row, 1)))
        assert all(n == 1 and edges[j, i] == 1 for (i, j), n in edges.items())
    for side in "lr":
        slot = parts["eye_" + side]["material"]
        assert "baseMap" not in r["materials"][slot]
        assert not any(
            b["object"] == o["id"] and b["slot"] == slot
            for b in doc["filmScene"]["materialBindings"]
        )
    o["clip"] = -1

    def pose(t):
        return dict(zip(parts, skin(o, t)))

    o["filmExpressions"] = {
        k: [dict(time=0, value=0), dict(time=0.5, value=0.85)]
        for k in ("Jaw open", "Blink L", "Smile lift")
    }
    neutral = pose(0)
    result = pose(0.5)
    assert all(np.isfinite(a).all() for a in result.values())
    for n in ("Upper crown 4", "Lower crown 4", "Iris l", "Pupil l", "head"):
        assert not np.allclose(neutral[n], result[n])
    assert np.allclose(neutral["Iris r"], result["Iris r"])
    pose(0.23)
    assert np.array_equal(result["head"], pose(0.5)["head"])
    del r["tissueSolver"]
    assert not np.allclose(result["head"], pose(0.5)["head"])
    for gaze in ("Look Left", "Look Right"):
        o["filmExpressions"] = {gaze: [dict(time=0, value=1)]}
        turn = pose(0)
        for side in ("l", "r"):
            assert not np.allclose(turn["Iris " + side], neutral["Iris " + side])
            assert np.array_equal(turn["Sclera " + side], neutral["Sclera " + side])
    print("PASS crown topology, independent blink, jaw, deterministic tissue response")


if __name__ == "__main__":
    test(json.loads(Path(sys.argv[1]).read_text()))
