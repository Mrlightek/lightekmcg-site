"""Build Lightek Studio from a pinned prior release ZIP and Blender 3.6."""
import argparse
import hashlib
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

SOURCE = Path(__file__).resolve().parent
BASE_SHA = "d759d2cb1905dae701505c02581431b85de1a06c36f25850d2724a68fab6b09d"
PACKAGE = "lightek_blender_tools"
OUTPUT_NAME = "Lightek-Studio-Blender-3.6-v3.4.4.zip"
DOCUMENTARY_BASE_SHA = "2c014ad0c2dc00a4652bd04900f462eb7d65522e34739d5da919def00c12cab2"
DOCUMENTARY_OUTPUT = "Lightek-Studio-Blender-3.6-v3.4.24.zip"


def installed_digest(path):
    digest = hashlib.sha256()
    for file in sorted(candidate for candidate in path.rglob("*") if candidate.is_file()):
        relative = file.relative_to(path).as_posix()
        digest.update(f"{relative}\0{hashlib.sha256(file.read_bytes()).hexdigest()}\n".encode())
    return digest.hexdigest()


def package(base, blender, output):
    source_digest = hashlib.sha256(base.read_bytes()).hexdigest()
    documentary = source_digest == DOCUMENTARY_BASE_SHA
    if not documentary and source_digest != BASE_SHA:
        raise ValueError("Use the verified Lightek Studio 3.4.23 or 3.4.3 release ZIP.")
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="lightek-studio-workspace-") as temp:
        build = Path(temp)
        with ZipFile(base) as source:
            source.extractall(build)
        addon = build / PACKAGE
        init = addon / "__init__.py"
        code = init.read_text(encoding="utf-8")
        if documentary:
            if '"version": (3, 4, 23)' not in code or "    studio_workspace.register()" not in code:
                raise ValueError("The pinned Documentary base has an unexpected workspace layout.")
            code = code.replace('"version": (3, 4, 23)', '"version": (3, 4, 24)', 1)
            code = code.replace("    studio_workspace.register()\n",
                                "    studio_workspace.register()\n    documentary_workspace.register()\n", 1)
            code = code.replace("    studio_workspace.unregister()\n",
                                "    documentary_workspace.unregister()\n    studio_workspace.unregister()\n", 1)
            code += "\nfrom . import documentary_workspace\n"
            for module in sorted(SOURCE.glob("documentary_*")):
                if module.suffix in {".py", ".json"}:
                    (addon / module.name).write_bytes(module.read_bytes())
        else:
            code = code.replace('"name": "Lightek Shot Tools"', '"name": "Lightek Studio"', 1)
            code = code.replace('"version": (3, 4, 3)', '"version": (3, 4, 4)', 1)
            code = code.replace('from . import animated_short, cinematic_panel, illustrated_actor',
                                'from . import animated_short, cinematic_panel, illustrated_actor, studio_workspace', 1)
            code = code.replace('    cinematic_panel.register()\n', '    cinematic_panel.register()\n    studio_workspace.register()\n', 1)
            code = code.replace('    cinematic_panel.unregister()\n', '    studio_workspace.unregister()\n    cinematic_panel.unregister()\n', 1)
        init.write_text(code, encoding="utf-8")
        if not documentary:
            (addon / "studio_workspace.py").write_bytes((SOURCE / "studio_workspace.py").read_bytes())
        (addon / "headless.py").write_bytes((SOURCE / "headless.py").read_bytes())
        with (addon / "README.md").open("a", encoding="utf-8") as readme:
            readme.write("\n## Lightek Studio workspace\n\n"
                         "Choose **Window → Open Lightek Studio Workspace** in your current project. "
                         "The new tab contains a viewport, Outliner, Properties, and Dope Sheet. "
                         "The viewport menus organize Plan, Cast, Stage, Animate, and Finish. "
                         "The Studio sidebar tab repeats the shortcuts and the Lightek sidebar tab holds detailed controls. "
                         "Save the project to keep the workspace tab in that file.\n\n"
                         "For batch finishing, run headless.py with Blender --background and pass "
                         "--lightek-job and --studio-runtime after --. See Studio’s BLENDER-BRIDGE.md.\n")
        if not documentary:
            subprocess.run([str(blender), "--background", "--factory-startup", "--disable-autoexec", "--threads", "2",
                            "--python-exit-code", "1", "--python", str(SOURCE / "build_template.py"), "--",
                            str(addon / "studio_workspace.blend")], check=True)
        bundle = output / (DOCUMENTARY_OUTPUT if documentary else OUTPUT_NAME)
        with ZipFile(bundle, "w", ZIP_DEFLATED, compresslevel=8) as archive:
            for file in sorted(file for file in addon.rglob("*") if file.is_file()):
                archive.write(file, file.relative_to(build).as_posix())
        print(f"Archive SHA-256: {hashlib.sha256(bundle.read_bytes()).hexdigest()}")
        print(f"Installed SHA-256: {installed_digest(addon)}")
        return bundle


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base_zip", type=Path)
    parser.add_argument("blender", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    package(args.base_zip, args.blender, args.output)
