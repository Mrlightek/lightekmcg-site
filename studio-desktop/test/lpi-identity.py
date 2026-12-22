"""Check the same saved study used by the Studio comparison."""

import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from film.artistry_fit import apply, compare, source_profile
from film.portrait_landmarks import from_bytes
import lom_lpi

doc = json.loads(Path(sys.argv[1]).read_text())
report = doc["artistryFit"]
raw = doc["artistrySource"]
assert report["source"] == from_bytes(raw.encode())["source"]
snapshot = json.dumps(doc)
assert apply(doc) == compare(doc)
assert json.dumps(doc) == snapshot
assert report["maxRelativeError"] < max(report["before"].values())
assert report["requiresLikenessReview"] and not report["calibrated"]
for operation in ("identity.correspond", "anatomy.fit_landmarks"):
    assert lom_lpi.adapter("lpi.cap." + operation) == "lpi.identityReview"
edited = json.loads(raw)
eye = next(s for s in edited["surfaces"] if s["id"] == "eye_r")
eye["offset"] = [8, 0]
new = json.dumps(edited)
assert source_profile(new)["jaw"] < source_profile(raw)["jaw"]
doc["artistrySource"] = new
try:
    apply(doc)
except ValueError as exc:
    assert "Rebind" in str(exc)
else:
    raise AssertionError("Changed source accepted")
print("PASS contour fit, replay, Workshop edit and stale source rejection")

doc["artistrySource"] = raw

rig = doc["stage3d"]["objects"][0]["rig"]
points = next(p for p in rig["parts"] if p.get("name") == "Face, ears and neck")[
    "points"
]
anchors = json.loads(
    (
        Path(__file__).resolve().parents[1] / "schemas/portrait-correspondences.json"
    ).read_text()
)["meshes"][0]["anchors"]
for i in anchors["lipWidth"]:
    points[i][1] -= 0.004
assert compare(doc)["mouthArc"]["needsReview"]
updated = apply(doc)
assert not updated["mouthArc"]["needsReview"]
fit = doc["artistryFit"]["expressionCorrection"]
errors = [abs(x - fit["target"]) for x in [fit["initial"], *fit["accepted"]]]
assert len(errors) > 1 and all(a > b for a, b in zip(errors, errors[1:]))
snapshot = json.dumps(doc)
apply(doc)
assert snapshot == json.dumps(doc)
print("PASS automatic expression correction and stable replay")

# A registered photographic atlas may be too large to embed as lossless PNG.
from film.lpi_review import bind_reference
from film.character_contract import valid_map
import base64, cv2, numpy as np


def dimensions():
    face = next(p for p in rig["parts"] if p.get("name") == "Face, ears and neck")
    data = rig["materials"][face["material"]]["baseMap"]
    assert valid_map(data)
    raw = base64.b64decode(data.split(",")[1], validate=True)
    return cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR).shape


initial = dimensions()
before = compare(doc)
records = {}
bind_reference(doc, records.__setitem__)
assert compare(doc) == before and dimensions() == initial
assert records["texture.unwrap"]["vertices"] > 0
print("PASS registered complexion map, texture size and unchanged fitted geometry")
