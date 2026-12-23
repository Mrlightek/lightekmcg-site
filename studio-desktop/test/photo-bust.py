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
    # A flat lip stripe ties at the percentile cutoff. The fit must stay finite.
    import json
    from film.neutral_head import build

    geometry, measures = build(raw, {"mode": "neutral-head"})
    assert raw not in json.dumps([geometry, measures], allow_nan=False)
    assert measures["points"] == detected["points"]
    import os

    if os.getenv("LS_TEST_NATIVE") == "1":
        from film.mitsuba_fit import correct

        before = np.array(geometry["parts"][0]["points"])
        report = correct(raw, measures, geometry)
        assert report["provider"] == "Mitsuba"
        volume = geometry["parts"][0]["volume"]
        assert volume["corrections"] == {
            k: report["controls"][k] for k in volume["initial"]
        }
        assert {"eyeLFold", "eyeRFold", "upperLip", "lowerLip", "mouthTilt"} <= report[
            "controls"
        ].keys()
        assert all(np.diff(report["history"]) <= 0)
        assert report["loss"] <= report["history"][0] + 1e-6
        assert report["stop"] in ("plateau", "trial budget")
        after = np.asarray(geometry["parts"][0]["points"])
        assert np.isfinite(after).all()
        assert raw not in json.dumps([geometry, report], allow_nan=False)
        if report["loss"] < report["history"][0] - 1e-6:
            assert np.any(before != after)
        print("Mitsuba neutral study, bounded correction and source isolation passed")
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


def check_neutral():
    import json
    from film.neutral_head import build

    neutral, measured = build(url, dict(fit, mode="neutral-head"))
    assert measured["mode"] == "neutral-head"
    from film.craniofacial import SCHEMA, SIZE, fields, lattice

    head = neutral["parts"][0]
    volume = head["volume"]
    assert volume["schema"] == SCHEMA and volume["estimated"]
    assert tuple(volume["grid"]) == SIZE
    for key, grid in lattice(measured["shape"]):
        assert grid.shape == (*SIZE, 3) and np.isfinite(grid).all()
        assert np.max(abs(grid)) > 0.001 and key in volume["initial"]
        assert not grid[[0, -1]].any()
    samples = fields(
        [
            [0.6, -0.55, 0.89],
            [-0.6, -0.55, 0.89],
            [0.5, 0, 0.635],
            [0, 0, 0],
            [0.6, -0.55, -0.7],
        ],
        measured["shape"],
    )
    for delta in samples.values():
        np.testing.assert_allclose(delta[2:4], 0, atol=1e-8)
    assert samples["malarPad"][0, 2] > 0.05
    assert samples["malarPad"][0, 2] > 10 * abs(samples["malarPad"][4, 2])
    assert samples["padBalance"][0, 2] > 0 > samples["padBalance"][1, 2]
    assert samples["tissueDescent"][0, 1] < 0

    assert "data:image/" not in json.dumps([neutral, measured])
    assert len(neutral["parts"]) == 6
    assert len(neutral["materials"]) == 1
    assert sum(len(p["indices"]) for p in neutral["parts"]) < 60000 * 3
    for part in neutral["parts"]:
        assert "uv" not in part and part["material"] == 0
        xyz = np.asarray(part["points"])
        triangles = np.asarray(part["indices"]).reshape(-1, 3)
        assert (
            np.isfinite(xyz).all()
            and 0 <= triangles.min()
            and triangles.max() < len(xyz)
        )
        a, b, c = xyz[triangles].transpose(1, 0, 2)
        assert np.min(np.linalg.norm(np.cross(b - a, c - a), axis=1)) > 0
        edges = Counter(
            (a, b) for i, j, k in triangles for a, b in ((i, j), (j, k), (k, i))
        )
        assert all(n == 1 and edges[b, a] == 1 for (a, b), n in edges.items())
        if part["name"] == "head":
            loops = part["featureLoops"]
            assert set(loops) == {"eyeL", "eyeR", "lips"}
            for region in loops.values():
                assert len(region) == 3
                for ring in region.values():
                    assert len(set(ring)) == len(ring) > 12
                    assert all(
                        edges[i, j] == 1 for i, j in zip(ring, ring[1:] + ring[:1])
                    )
        assert np.sum(a * np.cross(b, c)) > 0
    variant = [p[:] for p in fit["points"]]
    variant[6][0] -= 0.04
    variant[7][0] += 0.04
    other, _ = build(url, dict(points=variant))
    assert other["parts"][0]["points"] != neutral["parts"][0]["points"]
    assert other["parts"][1:] == neutral["parts"][1:]
    try:
        build(url, dict(mode="neutral-head"))
    except ValueError:
        pass
    else:
        raise AssertionError("No landmarks on uniform input")
    print(
        "Closed neutral geometry, texture independence, feature response and refusal passed"
    )


check_neutral()


def check_relief():
    from film.portrait_relief import build, LOOKS

    maps = set()
    for look in LOOKS:
        study, recipe = build(url, dict(fit, look=look))
        assert recipe["mode"] == "portrait-relief" and recipe["look"] == look
        assert len(study["parts"]) == 2
        maps.add(study["materials"][0]["baseMap"])
        face, shoulders = study["parts"]
        for part in study["parts"]:
            coords = np.asarray(part["points"])
            tri = np.asarray(part["indices"]).reshape(-1, 3)
            assert np.isfinite(coords).all() and np.ptp(coords[:, 2]) > 0.01
            assert tri.min() >= 0 and tri.max() < len(coords)
            assert (
                len(coords)
                == len(part["uv"])
                == len(part["weights"])
                == len(part["joints"])
            )
            assert all(len(m["deltas"]) == len(coords) for m in part["morphs"])
        assert np.mean(np.array(face["points"])[:, 2]) > np.mean(
            np.array(shoulders["points"])[:, 2]
        )
        if look == "Photorealistic":
            assert url in maps
            original = face["points"]
        elif look == "Stylized":
            assert face["points"] != original
        else:
            assert face["points"] == original
    assert len(maps) == 3
    try:
        build(url, dict(fit, look="invalid"))
    except ValueError:
        pass
    else:
        raise AssertionError("Unknown treatment accepted")
    print("Relief looks, parallax, morph correspondence and validation passed")


check_relief()
