"""Reject the retired executable bridge in an actual staged Studio resource tree."""
import ast
import json
import sys
from pathlib import Path

root = Path(sys.argv[1]).resolve()
assert root.is_dir(), root
registry = json.loads((root / "engines/registry.json").read_text())
assert "blender-bridge" not in registry["engines"]
assert len(json.loads((root / "film/engine_registry.json").read_text())["engines"]) == 14
banned = {"blender", "blender.app", "bpy", "blender_bridge.py", "blender_bridge_detector.py",
          "blender_bridge_worker.py", "blender_setup.py", "cad_blender.py", "cycles_host.py",
          "chunk_blender.py", "blend_import.py", "character_worker.py", "blender-setup.mjs"}
for path in root.rglob("*"):
    assert path.name.lower() not in banned and not path.name.lower().startswith("lightek-studio-blender"), path
    if path.is_file() and path.suffix == ".py" and (path.parent == root or "film" in path.relative_to(root).parts):
        for node in ast.walk(ast.parse(path.read_text(), filename=str(path))):
            if isinstance(node, ast.Import):
                assert all(x.name.split(".")[0] != "bpy" for x in node.names), path
            if isinstance(node, ast.ImportFrom):
                assert (node.module or "").split(".")[0] != "bpy", path
print("Actual staged resource tree contains 14 native engine contracts and no retired application-host runtime.")
