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
assert rig["materials"][1]["photoLens"] is True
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


def check_auto_fit():
    from PIL import ImageDraw
    from film.portrait_auto import analyse, pigment, prepare

    for offset in (-12, 0, 15):
        im = Image.new("RGB", (256, 256), "#dddddd")
        draw = ImageDraw.Draw(im)
        draw.ellipse((50 + offset, 20, 206 + offset, 218), fill="#945730")
        for x in (96 + offset, 160 + offset):
            draw.ellipse((x - 11, 89, x + 11, 101), fill="white")
            draw.ellipse((x - 5, 89, x + 5, 101), fill="black")
        draw.line((110 + offset, 161, 146 + offset, 161), fill="#432010", width=3)
        buf = BytesIO()
        im.save(buf, "PNG")
        raw = "data:image/png;base64," + b64encode(buf.getvalue()).decode()
        texture, detected = prepare(raw, {"mode": "portrait-bust"})
        assert detected["method"] == "local-photo/1"
        np.testing.assert_allclose(
            np.asarray(detected["points"][:2]) * 256,
            [[96 + offset, 95], [160 + offset, 95]],
            atol=4,
        )
        assert len(raster_character(raw, detected)["parts"]) == 4
        assert prepare(raw, detected) == (texture, detected)
        manual = dict(mode="portrait-bust", points=detected["points"], method="manual")
        assert prepare(raw, manual) == (raw, manual)
        assert (
            prepare(raw, dict(manual, method="native"))[1]["portrait"]
            == detected["portrait"]
        )
    shade = np.linspace(0.6, 1.3, 256)[None, :, None]
    img = Image.fromarray((np.array(im) * shade).clip(0, 255).astype("uint8"))
    corrected = np.array(pigment(img, detected))

    def contrast(a):
        return np.abs(np.diff(a[132, [103, 183], :].astype(float), axis=0)).mean()

    assert contrast(corrected) < 0.8 * contrast(np.array(img))
    np.testing.assert_array_equal(corrected[95, 111], np.array(img)[95, 111])
    try:
        analyse(Image.new("RGB", (256, 256), "grey"))
    except ValueError:
        pass
    else:
        raise AssertionError("Featureless image accepted")
    print(
        "Automatic fit, skin illumination, iris preservation and manual override passed"
    )


check_auto_fit()
