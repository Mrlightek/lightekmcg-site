"""Exercise all catalog entries with real CPU rendering and a LOM revision."""

import runpy, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from film import surface_library as lib, native_worker
import lom, film_scene, film_binding
from PIL import Image

project = runpy.run_path(str(ROOT / "test/film-openpbr.py"))["project"]


def check(out):
    engine = lom.Engine(out / "studio.db")
    items = engine.action({"action": "filmAssetCatalog", "surfaces": True})["surfaces"]
    assert len(items) == len(lib.RECIPES) == 24
    assert len({m["group"] for m in items}) == 6
    for group in lib.GROUPS:
        d = project()
        scene = d["filmScene"]
        scene.update(renderer="cycles", materialBindings=[])
        scene["filmMaterials"].pop()
        parts = d["stage3d"]["objects"][0]["rig"]["parts"]
        rig = d["stage3d"]["objects"][0]["rig"]
        for i, item in enumerate(m for m in items if m["group"] == group):
            key = item["id"]
            ident = lib.add(scene, key, lib.maps(key))
            if i:
                parts.append(dict(parts[0]))
                rig["materials"].append(dict(rig["materials"][0]))
            parts[i].update(
                material=i,
                points=[
                    [x + (i - 1.5) * 1.05, y, 0]
                    for x, y in [(-0.5, 0), (0.5, 0), (0.5, 1), (-0.5, 1)]
                ],
            )
            scene["materialBindings"].append(
                dict(object="performer", slot=i, material=ident)
            )
        scene["filmCamera"].update(
            start=[0, 0.65, 8], end=[0, 0.65, 8], target=[0, 0.65, 0]
        )
        film_binding.validate(d)
        film_scene.validate(scene, d["shots"], 1)
        record = engine.action(dict(action="import", document=d))["project"]
        d = engine.action(dict(action="open", project=record["id"]))["document"]
        assert d["filmScene"]["materialBindings"] == scene["materialBindings"]
        folder = out / group
        native_worker.render(d, folder, 512, 144, 6, "still", publish=False)
        xml = (folder / "materials.mtlx").read_text()
        assert xml.count("<open_pbr_surface ") == 4
        frame = Image.open(folder / "preview.png")
        assert frame.size == (512, 144) and frame.getcolors(100) is None
        print("PASS", group, flush=True)


def acceptance(out):
    """Nevaeh's Artistry adaptation, surface match, revision, and CPU frame."""
    engine = lom.Engine(out / "adapt.db")
    blank = project()
    actor = blank["stage3d"]["objects"][0]
    actor.pop("rig")
    blank["filmScene"]["materialBindings"] = []
    blank["filmScene"]["filmMaterials"].pop()
    doc = engine.action(
        dict(action="castStudy", task="adapt", template="veranda", scene=blank)
    )["document"]
    assert (
        doc["artistrySource"]
        == (ROOT / "examples/Granny-Artistry.ltkcharacter").read_text()
    )
    assert doc["reconstruction"]["provider"] == "LMMI"
    doc["filmScene"]["renderer"] = "cycles"
    record = engine.action(dict(action="import", document=doc))["project"]
    project_id = record["id"]
    engine.action(
        dict(
            action="filmAddMaterial",
            project=project_id,
            revision=record["revision"],
            actor=actor["id"],
        )
    )
    saved = engine.action(dict(action="open", project=project_id))["document"]
    assert saved["stage3d"]["objects"][0]["rig"] == doc["stage3d"]["objects"][0]["rig"]
    assert len(saved["filmScene"]["materialBindings"]) == 26
    native_worker.render(saved, out / "granny", 160, 200, 4, "still", publish=False)
    print("PASS Granny adaptation, surface binding and frame")
    if "--photos" in sys.argv:
        before = engine.action(dict(action="open", project=project_id))["project"]
        styled = engine.action(
            dict(
                action="filmAddMaterial",
                project=project_id,
                revision=before["revision"],
                atelier=dict(mode="style", actor=actor["id"]),
            )
        )
        revision = engine.action(dict(action="open", project=project_id))
        assert revision["document"] == styled["document"]
        scene = revision["document"]["filmScene"]
        assert len(scene["laiDesigns"]) == 3
        assert len(scene["laiRevisions"]) == 7
        native_worker.render(
            styled["document"], out / "styled", 160, 200, 4, "still", publish=False
        )
        print("PASS Nevaeh attachments, photographed textile and native render")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        check(Path(tmp))
        if "--granny" in sys.argv:
            acceptance(Path(tmp))
