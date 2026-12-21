"""Versioned evidence rubric for the practical pipeline delivery capstone."""

from ..policy import DIGEST, check

TARGET = "pipeline/delivery-capstone"
METRICS = {
    "contract": "Shot and chunk contract",
    "raster": "GIMP layer and mask integrity",
    "cad": "CAD camera and mask bindings",
    "timing": "JS evaluated frame states",
    "png": "PNG sequence and repeat parity",
}


def score(evidence, threshold):
    check(type(evidence) is dict and evidence.keys() == {"version", "preset_mode", "stages"}
          and type(evidence["version"]) is int and evidence["version"] == 1
          and evidence["preset_mode"] in ("draft", "final"), "Invalid artifact evidence.")
    stages = evidence["stages"]
    check(type(stages) is dict and stages.keys() == METRICS.keys()
          and all(value is None or (type(value) is str and DIGEST.fullmatch(value))
                  for value in stages.values()), "Invalid artifact stage receipts.")
    checks = [{"name": name, "score": 20 if stages[key] else 0, "max_score": 20, "passed": stages[key] is not None}
              for key, name in METRICS.items()]
    mastery = sum(row["score"] for row in checks)
    return {"mastery": mastery, "passed": mastery >= threshold and all(row["passed"] for row in checks),
            "checks": checks}
