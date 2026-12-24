"""Offline source-level regression for the preserved Blender workflow references.

Extract only files introduced by the archived sequence into a disposable
directory. Do not patch the installed add-on or run Blender/music/rendering.
"""
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent
BUNDLE = ROOT / "blender/lightek_workspace_addon/production_workflow"
PATCHES = ("Production-Workflow", "Art-Direction", "Character-Revision",
           "STEM-Construction", "Reference-Reconstruction", "Stippling-Pointillism")


def main():
    with TemporaryDirectory(prefix="lightek-blender-reference-") as staging:
        include = set()
        for name in PATCHES:
            patch = BUNDLE / f"Lightek-{name}.patch"
            include.update(re.findall(r"diff --git a/(.*?) b/.*?\nnew file mode", patch.read_text()))
            if not include:
                raise ValueError("No standalone source files in patch")
            args = [f"--include={path}" for path in sorted(include)]
            subprocess.run(["git", "apply", "--check", *args, str(patch)], cwd=staging, check=True)
            subprocess.run(["git", "apply", *args, str(patch)], cwd=staging, check=True)
        source = Path(staging) / "lightek_blender_tools"
        for name in ("test_workflow.py", "test_art_direction.py", "test_artistic_assessment.py"):
            subprocess.run([sys.executable, "-B", str(BUNDLE / "tests" / name), str(source)], check=True)
    subprocess.run([sys.executable, "-B", str(ROOT / "test/standalone/documentary_production_check.py")], check=True)


if __name__ == "__main__":
    main()
