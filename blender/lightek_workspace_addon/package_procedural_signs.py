"""Build Lightek Studio 3.4.6 from the verified 3.4.5 release."""
import argparse
import hashlib
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from package import PACKAGE, SOURCE, installed_digest

BASE_SHA = "c18fd0d9e3c57eeda4404e3d2bb45d4b0c8f72522c4ef05447b876a6e35db6a6"


def build(base, output):
    if hashlib.sha256(base.read_bytes()).hexdigest() != BASE_SHA:
        raise ValueError("Use the verified Lightek Studio 3.4.5 release ZIP.")
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="lightek-sign-recipes-") as temporary:
        root = Path(temporary)
        with ZipFile(base) as archive:
            archive.extractall(root)
        addon = root / PACKAGE
        init = addon / "__init__.py"
        code = init.read_text(encoding="utf-8")
        for before, after in (
            ('"version": (3, 4, 5)', '"version": (3, 4, 6)'),
            ("studio_workspace, set_workflow", "studio_workspace, set_workflow, procedural_sign"),
            ("    set_workflow.register()\n", "    set_workflow.register()\n    procedural_sign.register()\n"),
            ("    set_workflow.unregister()\n", "    procedural_sign.unregister()\n    set_workflow.unregister()\n"),
        ):
            if code.count(before) != 1:
                raise ValueError(f"Unexpected 3.4.5 package layout for {before.strip()}.")
            code = code.replace(before, after, 1)
        init.write_text(code, encoding="utf-8")
        for name in ("procedural_sign.py", "studio_workspace.py", "set_workflow.py"):
            (addon / name).write_bytes((SOURCE / name).read_bytes())
        with (addon / "README.md").open("a", encoding="utf-8") as readme:
            readme.write(
                "\n## Sign recipes\n\n"
                "In the Studio sidebar, open **Sign Recipes**. Clear **Sign to Edit** for a new recipe. "
                "Set the dimensions and venue name. **Editable Brick and Text** gives you generated brick, "
                "editable lettering, and a glowing border. **Photo Artwork** uses the marked pixels as the "
                "face, including any photographed lettering. Load a JPEG or PNG, open the reference, and mark "
                "top left, top right, bottom right, bottom left. Then return to the 3D view.\n\n"
                "Use **Build Sign from Recipe**, then **Place Asset in Set** in a set assembly. To rename, "
                "select the shared sign in **Sign to Edit**, change Venue Name, and click **Apply Sign Recipe**. "
                "Every placement using that collection sees the change. Use **Build as New Sign** for a variant.\n")
        bundle = output / "Lightek-Studio-Blender-3.6-v3.4.6.zip"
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
