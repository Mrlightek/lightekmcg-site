"""Synthetic portrait regression for the LMMI reference path."""

from base64 import b64encode
from collections import Counter
from io import BytesIO
import numpy as np
from PIL import Image
from film.reference_rig import raster_character

buf = BytesIO()
Image.new("RGB", (256, 256), "grey").save(buf, "PNG")
url = "data:image/png;base64," + b64encode(buf.getvalue()).decode()
fit = dict(
    mode="portrait-bust",
    points=[
        [0.37, 0.4],
        [0.63, 0.43],
        [0.21, 0.54],
        [0.8, 0.56],
        [0.4, 0.65],
        [0.6, 0.66],
        [0.45, 0.56],
        [0.56, 0.57],
    ],
)
rig = raster_character(url, fit)
parts = rig["parts"]
assert len(parts) == 4 and sum(len(p["indices"]) for p in parts) <= 90000 * 3
assert rig["materials"][1]["optics"] == "cornea/1"
for p in parts:
    xyz = np.array(p["points"])
    faces = np.array(p["indices"]).reshape(-1, 3)
    assert np.isfinite(xyz).all() and 0 <= faces.min() and faces.max() < len(xyz)
    edges = Counter((a, b) for i, j, k in faces for a, b in ((i, j), (j, k), (k, i)))
    assert all(n == 1 and edges[b, a] == 1 for (a, b), n in edges.items())
    if "uv" in p:
        uv = np.array(p["uv"])
        assert 0 <= uv.min() and uv.max() <= 1
    else:
        assert p["material"] == 1
head = parts[0]
assert {"Blink L", "Blink R", "Smile lift"} <= {
    m["name"] for m in head["morphs"] if np.any(m["deltas"])
}
xyz = np.array(head["points"])
x, y, z = xyz[xyz[:, 2] > 0].T
assert np.ptp(z) > 0.01
np.testing.assert_allclose(
    np.stack([0.5 + x / (1 - z / 4), 0.5 - y / (1 - z / 4)], axis=1),
    np.array(head["uv"])[xyz[:, 2] > 0],
    atol=1e-6,
)
try:
    raster_character(
        url, dict(fit, portrait={"head": [[0.5, 0.3, 0.7], [0.3, 0.1, 0.9]]})
    )
except ValueError:
    pass
else:
    raise AssertionError("Invalid contour accepted")
print("Portrait topology, projection, controls and input checks passed")
