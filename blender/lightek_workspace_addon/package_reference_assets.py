"""Build Lightek Studio 3.4.7 from the verified 3.4.6 release."""
import argparse
import hashlib
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from package import PACKAGE, SOURCE, installed_digest

BASE_SHA = "9d24779bff2600cf089a55407e53f52967e9252a237dcedbe82409ca9bf0be00"


def build(base, output):
    if hashlib.sha256(base.read_bytes()).hexdigest() != BASE_SHA:
        raise ValueError("Use the verified Lightek Studio 3.4.6 release ZIP.")
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="lightek-reference-library-") as temporary:
        root = Path(temporary)
        with ZipFile(base) as archive:
            archive.extractall(root)
        addon = root / PACKAGE
        init = addon / "__init__.py"
        code = init.read_text(encoding="utf-8")
        for before, after in (
            ('"version": (3, 4, 6)', '"version": (3, 4, 7)'),
            ("studio_workspace, set_workflow, procedural_sign",
             "studio_workspace, set_workflow, procedural_sign, reference_assets"),
            ("    procedural_sign.register()\n", "    procedural_sign.register()\n    reference_assets.register()\n"),
            ("    procedural_sign.unregister()\n", "    reference_assets.unregister()\n    procedural_sign.unregister()\n"),
        ):
            if code.count(before) != 1:
                raise ValueError(f"Unexpected 3.4.6 package layout for {before.strip()}.")
            code = code.replace(before, after, 1)
        init.write_text(code, encoding="utf-8")
        for name in ("reference_assets.py", "reference_geometry.py", "reference_materials.py", "studio_workspace.py",
                     "chair_geometry.py", "furniture_materials.py", "procedural_sign.py", "set_workflow.py"):
            (addon / name).write_bytes((SOURCE / name).read_bytes())
        library = addon / "set_asset_library.py"
        code = library.read_text(encoding="utf-8")
        anchor = ('            context.scene.collection.children.link(group)\n'
                  '        except (OSError, RuntimeError, ValueError) as error:\n'
                  '            self.report({"ERROR"}, str(error))\n'
                  '            return {"CANCELLED"}\n'
                  '        context.scene.lightek_set_assets.source = group')
        if code.count(anchor) != 1:
            raise ValueError("Could not integrate the existing collection importer.")
        code = code.replace(
            anchor,
            anchor.replace('            context.scene.collection.children.link(group)',
                           '            workflow = context.scene.lightek_set_workflow\n'
                           '            if not workflow.assembly:\n'
                           '                context.scene.collection.children.link(group)\n'
                           '            if group.asset_data and not group.get("lightek_set_assembly"):\n'
                           '                workflow.asset = group'),
        )
        library.write_text(code, encoding="utf-8")
        with (addon / "README.md").open("a", encoding="utf-8") as readme:
            readme.write(
                "\n## Reference Assets\n\n"
                "Open **Studio → Reference Assets**. Clear **Library Asset** to build a new recipe. "
                "Load a reference photo and capture dimensions and design notes. Use **Make Photo Texture** only "
                "when the selected image should become the surface finish. **Build Reference Asset** creates "
                "a reusable collection. **Update Shared Asset** rebuilds the existing collection's generated mesh "
                "so all its placements stay in sync. Set dimensions in meters.\n\n"
                "**Build Dream Home Example** assembles a room and backyard with editable parts. For a custom pool, "
                "set length, width, basin depth, deck width, and a rectangular, rounded, or oval outline. "
                "Use the Studio set tools to place props or stage camera scenes.\n\n"
                "The same panel stores photos and notes on locally authored or imported asset collections, including "
                "rigged characters. Its build controls use the selected recipe type. For custom models and people, "
                "create or import the geometry or rig with the corresponding authoring tool, then save it as a library "
                "asset and attach the reference. Generated materials are marked for Asset Browser reuse. "
                "Use **Save Library Asset** to save an asset collection to its own .blend file.\n")
        bundle = output / "Lightek-Studio-Blender-3.6-v3.4.7.zip"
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
