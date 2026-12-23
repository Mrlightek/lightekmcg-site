"""Test an optical upgrade with an editable artistry-tissue/3 study."""

from pathlib import Path
from collections import Counter
import json, sys
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from film.lai_v1.library import operate
from film.lai_v1.soft_volume import cage, solve
from film.rig_runtime import skin
import lom


def test(doc):
    obj = next(
        o
        for o in doc["stage3d"]["objects"]
        if o.get("rig", {}).get("anatomyVersion") == "artistry-tissue/3"
    )
    q = dict(mode="optical", actor=obj["id"])
    operate(doc, q)
    lom.check_document(doc)
    rig = obj["rig"]
    parts = {p["name"]: p for p in rig["parts"]}
    assert len(parts) == len(rig["parts"])
    crowns = [p for k, p in parts.items() if " crown " in k]
    assert len(crowns) == 28
    for p in crowns + [parts["Cornea l"], parts["Cornea r"]]:
        faces = np.asarray(p["indices"]).reshape(-1, 3)
        edges = Counter((i, j) for row in faces for i, j in zip(row, np.roll(row, 1)))
        assert all(n == 1 and edges[j, i] == 1 for (i, j), n in edges.items()), p[
            "name"
        ]
        a, b, c = np.asarray(p["points"])[faces.T]
        assert np.sum(a * np.cross(b, c)) > 0
    for p in crowns:
        assert np.allclose(np.ptp(p["morphs"][0]["deltas"], axis=0), 0)
    for side in "lr":
        lens = parts["Cornea " + side]
        assert rig["materials"][lens["material"]]["optics"] == "cornea/1"
        controls = {m["name"]: np.asarray(m["deltas"]) for m in lens["morphs"]}
        assert np.ptp(controls["Blink " + side.upper()], axis=0).max() == 0
        assert (
            controls["Look Left"][:, 0].max() < 0 < controls["Look Right"][:, 0].min()
        )
    head = parts["head"]
    assert rig["materials"][head["material"]]["skinLayers"] == "pigment-perfusion/2"
    v = np.array(head["points"])
    nodes, t, bind, w = cage(v)
    assert np.allclose((nodes[bind] * w[:, :, None]).sum(1), v)
    assert len(t) > 0
    for m in head["morphs"]:
        goal = v + np.array(m["deltas"])
        surface, ratio = solve(v, goal)
        assert (
            np.isfinite(surface).all()
            and ratio.min() > 0.06
            and np.max(abs(surface - goal)) > 1e-7
        )
    obj["filmExpressions"] = {
        k: [dict(time=0, value=0), dict(time=0.5, value=1)]
        for k in ("Jaw open", "Smile lift", "Blink R")
    }
    a = skin(obj, 0.5)
    skin(obj, 0.25)
    assert all(np.array_equal(x, y) for x, y in zip(a, skin(obj, 0.5)))
    try:
        operate(doc, q)
    except ValueError:
        pass
    else:
        raise AssertionError("Duplicate upgrade accepted")
    print(
        "PASS closed optical surfaces and rigid teeth,",
        len(t),
        "tetrahedra, positive cell volumes, repeatable motion",
    )


if __name__ == "__main__":
    test(json.loads(Path(sys.argv[1]).read_text()))
