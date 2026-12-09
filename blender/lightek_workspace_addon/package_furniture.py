"""Build Lightek Studio 3.4.9 from the verified 3.4.8 release."""
import argparse
import hashlib
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from package import PACKAGE, SOURCE, installed_digest

BASE_SHA = "912548a6b9b7b119e0082f79910ab1edc5ba7e233e8bd0afc511e8811c894184"


def build(base, output):
    if hashlib.sha256(base.read_bytes()).hexdigest() != BASE_SHA:
        raise ValueError("Use the verified Lightek Studio 3.4.8 release ZIP.")
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="lightek-furniture-") as temporary:
        root = Path(temporary)
        with ZipFile(base) as archive:
            archive.extractall(root)
        addon = root / PACKAGE
        init = addon / "__init__.py"
        code = init.read_text(encoding="utf-8")
        for before, after in (
            ('"version": (3, 4, 8)', '"version": (3, 4, 9)'),
            ("reference_assets, production_sets", "reference_assets, production_sets, furniture_materials, lens_kits"),
            ("    production_sets.register()\n", "    production_sets.register()\n    furniture_materials.register()\n    lens_kits.register()\n"),
            ("    production_sets.unregister()\n", "    lens_kits.unregister()\n    furniture_materials.unregister()\n    production_sets.unregister()\n"),
        ):
            if code.count(before) != 1:
                raise ValueError(f"Unexpected 3.4.8 package layout for {before.strip()}.")
            code = code.replace(before, after, 1)
        init.write_text(code, encoding="utf-8")
        for name in ("chair_geometry.py", "furniture_materials.py", "reference_geometry.py", "reference_assets.py",
                     "date_house.py", "lens_kits.py", "studio_workspace.py", "production_sets.py",
                     "procedural_sign.py", "set_workflow.py"):
            (addon / name).write_bytes((SOURCE / name).read_bytes())
        with (addon / "README.md").open("a", encoding="utf-8") as readme:
            readme.write(
                "\n## Chair styles and furniture finishes\n\n"
                "Choose **Chair** in **Studio → Reference Assets**. Set the chair style, dimensions, "
                "seat height, back recline, upholstery and frame materials. "
                "**Update Shared Asset** applies the recipe across placements. "
                "Rebuilding the Date Night House uses the upgraded dining, cinema and patio chairs.\n\n"
                "Open **Studio → Furniture Finishes** and **Load Furniture Finishes** for the procedural furniture library. "
                "To build a packed material from your own maps, load the images in Blender, select Base Color and "
                "any roughness, tangent normal, height and metallic maps, then click **Build PBR Material**. "
                "The new asset is selected as the recipe's surface and can be reused from the Asset Browser.\n\n"
                "**Studio → Camera Lenses** applies primes, zooms, and anamorphic-style profiles to the "
                "selected or active perspective camera. Sensor gates, aperture and shot focus are editable. "
                "The gate field readout assumes horizontal fit. Existing zoom animation can be edited at the "
                "playhead with **Key Focal Length at Playhead**.\n")
        bundle = output / "Lightek-Studio-Blender-3.6-v3.4.9.zip"
        with ZipFile(bundle, "w") as archive:
            for file in sorted(file for file in addon.rglob("*") if file.is_file()):
                entry = ZipInfo(file.relative_to(root).as_posix())
                archive.writestr(entry, file.read_bytes(), ZIP_DEFLATED, compresslevel=8)
        print(f"Archive SHA-256: {hashlib.sha256(bundle.read_bytes()).hexdigest()}")
        print(f"Installed SHA-256: {installed_digest(addon)}")
        return bundle


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base_zip", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.base_zip, args.output)
