"""Run with --photos for all 18 Poly Haven maps, --render for a real CPU gallery."""

import sys, runpy, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import lom, film_binding, film_scene
from film.lai_v1 import library as lai
from film import native_worker
from copy import deepcopy


def gallery(photos):
    d = runpy.run_path(str(ROOT / "test/film-openpbr.py"))["project"]()
    d["title"] = "Asset studio · Materials and geometry"
    d["stage3d"]["objects"] = []
    s = d["filmScene"]
    s.update(renderer="cycles", materialBindings=[])
    s["filmMaterials"][0].update(color=[0.024, 0.055, 0.095], name="Studio blue")
    s["filmMaterials"][1].update(
        color=[0.97, 0.51, 0.16], metalness=0.8, name="Amber gold", roughness=0.26
    )
    s["filmMaterials"][1]["openPBR"].update(fuzz_weight=0, transmission_weight=0)
    s["filmObjects"] = [
        dict(
            id="wall",
            name="Backdrop",
            position=[0, 1, -0.42],
            size=[6, 5, 0.04],
            rotation=[0, 0, 0],
            shape="cube",
            material="floor",
        )
    ]
    s["filmCamera"].update(start=[0, 1, 4.15], end=[0, 1, 4.15], target=[0, 1, 0])
    s["filmLights"][0].update(position=[-0.8, 2.1, 1.5], power=11)
    s["filmLights"].append(
        dict(
            id="edge",
            name="Cool edge",
            position=[1.8, 2, 0.7],
            target=[0.7, 1, 0],
            color=[0.6, 0.8, 1],
            size=1.2,
            power=9,
        )
    )
    if photos:
        for i, k in enumerate(lai.PHOTOS["sets"]):
            m = lai.photo(s, k)
            s["filmObjects"].append(
                dict(
                    id="tile_" + k,
                    name=m["name"],
                    position=[(i - 2.5) * 0.45, 0.405, 0],
                    size=[0.39, 0.39, 0.02],
                    rotation=[0, 0, 0],
                    shape="cube",
                    material=m["id"],
                )
            )
        assert len(s["laiRevisions"]) == 24
        assert len({a["sha256"] for a in s["filmAssets"]}) == 19
    if photos:
        from film.surface_library import maps, add

        for k in [
            "mature_sienna",
            "rosewood_lip",
            "silver_coils",
            "sea_glass_madras",
            "teal_brocade",
            "sea_pearl",
        ]:
            add(s, k, maps(k, 256))
        import numpy as np, io, base64
        from PIL import Image

        yy, xx = np.mgrid[-1:1:256j, -1:1:256j]
        iris = np.asarray(
            Image.open(
                io.BytesIO(
                    base64.b64decode(
                        maps("espresso_iris", 256)["texture"].split(",")[1]
                    )
                )
            ).resize((128, 128))
        )
        rgb = np.full((256, 256, 3), [228, 214, 201], dtype=np.uint8)
        region = rgb[64:192, 64:192]
        mask = (xx * xx + yy * yy)[64:192, 64:192] < 0.23
        region[mask] = iris[mask]
        buf = io.BytesIO()
        Image.fromarray(rgb).save(buf, format="PNG")
        add(
            s,
            "espresso_iris",
            dict(
                texture="data:image/png;base64,"
                + base64.b64encode(buf.getvalue()).decode()
            ),
        )
        s["filmMaterials"].append(
            dict(
                id="leaf",
                color=[0.08, 0.32, 0.08],
                name="Green",
                roughness=0.6,
                metalness=0,
            )
        )
        swatches = [
            "v1_mature_sienna",
            "v1_rosewood_lip",
            "v1_espresso_iris",
            "v1_mature_sienna",
            "v1_silver_coils",
            "photo_brown_leather",
            "v1_sea_glass_madras",
            "v1_teal_brocade",
            "sample",
            "v1_sea_pearl",
            "leaf",
            "v1_teal_brocade",
        ]
    for i, (k, (_, name, dim)) in enumerate(lai.SHAPES.items()):
        size = [max(0.001, round(0.32 * n / max(dim), 6)) for n in dim]
        q = dict(
            name=name,
            key=k,
            size=size,
            position=[(i % 6 - 2.5) * 0.45, 1.59 - 0.59 * (i // 6), 0],
            material=swatches[i % len(swatches)] if photos else "sample",
            detail=2,
        )
        pin = lai.install(d, q)
        part = d["stage3d"]["objects"][-1]["rig"]["parts"][0]
        assert (
            len(part["indices"]) // 3
            == s["laiRevisions"][pin["assetId"]]["payload"]["triangles"]
        )
        assert (
            lai.sha(lai.canonical(lai.mesh(k, size, 2)))
            == s["laiRevisions"][pin["assetId"]]["payload"]["meshDigest"]
        )
    film_scene.validate(s, d["shots"], 1)
    film_binding.validate(d)
    return d


def run(out):
    d = gallery("--photos" in sys.argv)
    engine = lom.Engine(out / "atelier.db")
    r = engine.action(dict(action="import", document=d))["project"]
    saved = engine.action(dict(action="open", project=r["id"]))["document"]
    assert saved["filmScene"]["laiRevisions"] == d["filmScene"]["laiRevisions"]
    assert saved["stage3d"] == d["stage3d"]
    for mutation in ("digest", "budget"):
        bad = deepcopy(saved)
        if mutation == "digest":
            next(iter(bad["filmScene"]["laiRevisions"].values()))["digest"] = "a" * 64
        else:
            bad["filmScene"]["filmMaterials"][0]["roughness"] = 2
        try:
            engine.action(
                dict(
                    action="commit",
                    project=r["id"],
                    revision=r["revision"],
                    document=bad,
                )
            )
        except ValueError:
            pass
        else:
            raise AssertionError("Expected rejection")
    assert (
        engine.action(dict(action="open", project=r["id"]))["project"]["revision"]
        == r["revision"]
    )
    if "--render" in sys.argv:
        native_worker.render(saved, out / "render", 768, 480, 8, "still", publish=False)
        assert (out / "render/preview.png").stat().st_size > 10000
    print(f"PASS {len(lai.SHAPES)} geometry recipes, LAI integrity, LOM round trip and invalid edits")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        run(Path(tmp))
