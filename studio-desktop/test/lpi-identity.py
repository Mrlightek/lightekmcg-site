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
