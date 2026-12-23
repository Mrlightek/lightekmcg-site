"""Run with a saved contour study as the first argument in the film runtime."""

import json, sys
from pathlib import Path
from collections import Counter
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from film.lai_v1.library import operate
from film.rig_runtime import skin
import lom


def test(doc):
    obj = next(
        o
        for o in doc["stage3d"]["objects"]
        if o.get("rig", {}).get("anatomyVersion") == "artistry-contours/1"
    )
    q = dict(mode="volumes", actor=obj["id"])
    operate(doc, q)
    lom.check_document(doc)
    parts = obj["rig"]["parts"]
    names = [p["name"] for p in parts]
    for name in [
        "Cranial vault",
        "Mandible",
        "Globe l",
        "Globe r",
        "Zygomaticus l",
        "Zygomaticus r",
    ]:
        tri = np.asarray(parts[names.index(name)]["indices"]).reshape(-1, 3)
        edges = Counter((a, b) for face in tri for a, b in zip(face, np.roll(face, 1)))
        assert all(n == 1 and edges[b, a] == 1 for (a, b), n in edges.items()), name
    obj["filmExpressions"] = {}
    rest = skin(obj, 0)
    for control, labels in [
        ("Smile lift", ["Zygomaticus l", "Zygomaticus r", "head", "mouth"]),
        ("Jaw open", ["Mandible", "Tongue surface", "mouth"]),
        ("Blink L", ["eye_l"]),
    ]:
        obj["filmExpressions"] = {control: [dict(time=0, value=1)]}
        pose = skin(obj, 0)
        assert all(np.isfinite(p).all() for p in pose)
        for label in labels:
            i = names.index(label)
            assert not np.allclose(rest[i], pose[i]), label
        i = names.index("Cranial vault")
        assert np.allclose(rest[i], pose[i])
    try:
        operate(doc, q)
    except ValueError:
        pass
    else:
        raise AssertionError("Duplicate anatomy accepted")
    print(
        "PASS closed volumes, expression controls, fixed cranial vault and duplicate refusal"
    )


if __name__ == "__main__":
    test(json.loads(Path(sys.argv[1]).read_text()))
