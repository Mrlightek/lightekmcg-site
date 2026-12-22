"""Exercise the local portrait worker with and without native landmarks."""

import base64
import json
from pathlib import Path
import sys
from io import BytesIO

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from artistry.render import compile_character
from portrait_trace import fit_portrait


def trace(image, **kwargs):
    image = image.convert("RGBA")
    image.thumbnail((192, 192))
    return fit_portrait(
        dict(
            purpose="casting",
            width=image.width,
            height=image.height,
            pixels=base64.b64encode(image.tobytes()).decode(),
            **kwargs,
        )
    )


raw = (ROOT / "examples/Granny-Artistry.ltkcharacter").read_text()
art = compile_character(json.loads(raw))["art"]
original = Image.open(BytesIO(base64.b64decode(art.split(",")[1])))
for box in [(0, 0, *original.size), (244, 82, 578, 495)]:
    x, y, r, b = box
    trace_result = trace(original.crop(box))
    assert trace_result["features"]["method"] == "contrast"
    for (u, v), target in zip(trace_result["eyes"], [399, 544]):
        assert abs(x + u * (r - x) - target) < 14 and abs(y + v * (b - y) - 334) < 14
    for region in ("nose", "cheeks", "jaw"):
        left, right = trace_result["features"][region]
        assert left[0] < right[0]
print("PASS full and cropped artwork without landmark input")

blank = Image.new("RGBA", (128, 128), "grey")
assert trace(blank) is None and trace(Image.new("RGBA", (128, 128))) is None
guide = dict(
    eyes=[[0.35, 0.4], [0.65, 0.4]],
    mouth=[[0.38, 0.65], [0.5, 0.65], [0.62, 0.65]],
    contour=[
        [0.15, 0.3],
        [0.15, 0.55],
        [0.25, 0.7],
        [0.5, 0.8],
        [0.75, 0.7],
        [0.85, 0.55],
        [0.85, 0.3],
    ],
    nose=[[0.44, 0.54], [0.50, 0.56], [0.56, 0.54]],
    outerLips=[
        [0.38, 0.65],
        [0.45, 0.61],
        [0.55, 0.61],
        [0.62, 0.65],
        [0.55, 0.69],
        [0.45, 0.69],
    ],
    lids=[
        [
            [x - 0.08, 0.4],
            [x - 0.03, 0.37],
            [x + 0.03, 0.37],
            [x + 0.08, 0.4],
            [x + 0.03, 0.43],
            [x - 0.03, 0.43],
        ]
        for x in [0.35, 0.65]
    ],
)
features = trace(blank, landmarks=guide)["features"]
assert features["method"] == "vision" and features["nose"] == [
    guide["nose"][0],
    guide["nose"][2],
]
assert features["cheeks"][0][0] < features["jaw"][0][0]
assert features["ratios"] == dict(eyes=1.07, lips=1.04)
print("PASS empty image refusal and simulated native landmark transfer")


# Optional mesh checks against the saved native study.
if len(sys.argv) > 1:
    import json
    import numpy as np
    from film.cast_study import customize

    raw = Path(sys.argv[1]).read_text()

    def sculpt(features):
        s = json.loads(raw)
        customize(
            s,
            dict(
                palette={k: "#894b2d" for k in "skin eyes cloth wrap hair".split()},
                shape={k: 1 for k in "eyes nose jaw cheeks lips".split()},
                features=features,
            ),
        )
        face = s["stage3d"]["objects"][0]["rig"]["parts"][1]
        return np.array(face["points"]), np.array([p["deltas"] for p in face["morphs"]])

    rest, morph = sculpt({})
    for name, fields in {
        "nose": dict(depth=1.22),
        "jaw": dict(horizontal=-0.22),
        "mouth": dict(thick=1.45),
        "eye_l": dict(top=0.55),
        "eye_r": dict(top=1.75),
        "brow_l": dict(arch=10),
        "brow_r": dict(arch=1),
        "chin": dict(vertical=0.27),
        "ear": dict(height=0.79),
        "cheek_l": dict(horizontal=0.29),
        "cheek_r": dict(horizontal=0.29),
        "forehead": dict(vertical=0.27),
    }.items():
        points, deltas = sculpt({name: fields})
        change = np.linalg.norm(rest - points, axis=1)
        print(
            name,
            round(change.max() * 1000, 3),
            len(change[change > 1e-5]),
            np.max(abs(deltas - morph)),
        )
        assert change.max() > 1e-5 and np.isfinite(deltas).all()
        if name.endswith(("_l", "_r")):
            assert not np.any(
                change[(rest[:, 0] > 0 if name.endswith("_l") else rest[:, 0] < 0)]
                > 1e-6
            )
    try:
        sculpt({"mouth": {"thick": float("nan")}})
    except ValueError:
        pass
    else:
        raise AssertionError("NaN")
