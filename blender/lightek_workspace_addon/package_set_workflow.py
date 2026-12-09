"""Build the 3.4.5 add-on from the verified 3.4.4 workspace release."""
import argparse
import hashlib
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from package import PACKAGE, SOURCE, installed_digest

BASE_SHA = "c554e2805b819c7ecc59a01699a2301b364c412176ce871b60ded126d987411b"


def build(base, output):
    if hashlib.sha256(base.read_bytes()).hexdigest() != BASE_SHA:
        raise ValueError("Use the verified Lightek Studio 3.4.4 release ZIP.")
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="lightek-set-workflow-") as temp:
        root = Path(temp)
        with ZipFile(base) as archive:
            archive.extractall(root)
        addon = root / PACKAGE
        init = addon / "__init__.py"
        code = init.read_text(encoding="utf-8")
        code = code.replace('"version": (3, 4, 4)', '"version": (3, 4, 5)', 1)
        code = code.replace('illustrated_actor, studio_workspace', 'illustrated_actor, studio_workspace, set_workflow', 1)
        code = code.replace('    studio_workspace.register()\n', '    studio_workspace.register()\n    set_workflow.register()\n', 1)
        code = code.replace('    studio_workspace.unregister()\n', '    set_workflow.unregister()\n    studio_workspace.unregister()\n', 1)
        init.write_text(code, encoding="utf-8")
        for name in ("studio_workspace.py", "set_workflow.py"):
            (addon / name).write_bytes((SOURCE / name).read_bytes())
        with (addon / "README.md").open("a", encoding="utf-8") as readme:
            readme.write("\n## Assets, sets and scenes\n\n"
                         "In the Studio sidebar, use **Make Asset from Selection** to register a reusable prop. "
                         "Put the 3D cursor where the prop should anchor when placed. "
                         "**Create Set Assembly** opens a separate space for arranging assets. "
                         "Choose an asset and click **Place Asset in Set**. "
                         "Use **Stage Set in Scene** for a new or existing scene, then add the cast, cameras, and lights there. "
                         "**Open Set Assembly** returns to the editable source. Changes to that set show up in every scene using it. "
                         "**Save Set Collection** exports the location and its asset dependencies to a separate .blend.\n")
        bundle = output / "Lightek-Studio-Blender-3.6-v3.4.5.zip"
        with ZipFile(bundle, "w", ZIP_DEFLATED, compresslevel=8) as archive:
            for file in sorted(file for file in addon.rglob("*") if file.is_file()):
                entry = ZipInfo(file.relative_to(root).as_posix())
                archive.writestr(entry, file.read_bytes(), ZIP_DEFLATED, compresslevel=8)
        print(f"Archive SHA-256: {hashlib.sha256(bundle.read_bytes()).hexdigest()}")
        print(f"Installed SHA-256: {installed_digest(addon)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base_zip", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.base_zip, args.output)
