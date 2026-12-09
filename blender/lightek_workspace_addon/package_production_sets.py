"""Build Lightek Studio 3.4.8 from the verified 3.4.7 release."""
import argparse
import hashlib
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from package import PACKAGE, SOURCE, installed_digest

BASE_SHA = "dc8de2c75d3a2f3b1fcad9c2225a93f3d4e4c1e704b3047933a1bb9a26df8286"


def build(base, output):
    if hashlib.sha256(base.read_bytes()).hexdigest() != BASE_SHA:
        raise ValueError("Use the verified Lightek Studio 3.4.7 release ZIP.")
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="lightek-production-sets-") as temporary:
        root = Path(temporary)
        with ZipFile(base) as archive:
            archive.extractall(root)
        addon = root / PACKAGE
        init = addon / "__init__.py"
        code = init.read_text(encoding="utf-8")
        for before, after in (
            ('"version": (3, 4, 7)', '"version": (3, 4, 8)'),
            ("procedural_sign, reference_assets", "procedural_sign, reference_assets, production_sets"),
            ("    reference_assets.register()\n", "    reference_assets.register()\n    production_sets.register()\n"),
            ("    reference_assets.unregister()\n", "    production_sets.unregister()\n    reference_assets.unregister()\n"),
        ):
            if code.count(before) != 1:
                raise ValueError(f"Unexpected 3.4.7 package layout for {before.strip()}.")
            code = code.replace(before, after, 1)
        init.write_text(code, encoding="utf-8")
        for name in ("production_sets.py", "date_house.py", "studio_workspace.py", "chair_geometry.py",
                     "furniture_materials.py", "reference_assets.py", "reference_geometry.py",
                     "reference_materials.py", "procedural_sign.py", "set_workflow.py"):
            (addon / name).write_bytes((SOURCE / name).read_bytes())
        with (addon / "README.md").open("a", encoding="utf-8") as readme:
            readme.write(
                "\n## Production Sets\n\n"
                "Open **Studio → Production Sets**. **New Production Set** creates a shared house assembly. "
                "Use the 3D cursor, room dimensions and **Add Room at Cursor** to lay it out. "
                "Select a room to change its materials, load a reference, resize its shell, or "
                "place an asset from the existing library at the cursor. Move the room's origin to move its dressing. "
                "**Create Room Shot** makes a scene with its own camera and lights. Use **Isolate This Room in the Shot** "
                "to hide the other rooms in that scene, or leave it clear for a shot through the house. "
                "Leave **Show Ceilings** off for overhead and cutaway shots. The assembly opens without ceilings. "
                "**Build Date Night House** makes a shared example with five staged room shots. "
                "Open its Story Outline in Blender's Text Editor for the beats.\n")
        bundle = output / "Lightek-Studio-Blender-3.6-v3.4.8.zip"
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
