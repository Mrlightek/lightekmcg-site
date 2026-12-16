"""Rebuild the allowlist from the reviewed Lightek Shot Tools source directory."""
import ast
import json
import sys
from pathlib import Path


def collect(source):
    operators = {}
    for file in sorted(source.glob("*.py")):
        for node in ast.parse(file.read_text(encoding="utf-8")).body:
            if not isinstance(node, ast.ClassDef):
                continue
            constants = {
                target.id: entry.value.value
                for entry in node.body
                if isinstance(entry, ast.Assign) and isinstance(entry.value, ast.Constant)
                for target in entry.targets if isinstance(target, ast.Name)
            }
            identifier = constants.get("bl_idname", "")
            if not isinstance(identifier, str) or not identifier.startswith("lightek."):
                continue
            key = identifier.removeprefix("lightek.")
            if key in operators:
                raise ValueError(f"Duplicate operator: {identifier}")
            methods = {entry.name for entry in node.body if isinstance(entry, ast.FunctionDef)}
            inherited_dialog = any(ast.unparse(base) in {"ImportHelper", "ExportHelper"} for base in node.bases)
            operators[key] = {
                "label": constants["bl_label"],
                "category": file.stem if file.stem != "__init__" else "shot_tools",
                "invoke": inherited_dialog or "invoke" in methods,
                "modal": bool(methods & {"modal", "invoke"}) or inherited_dialog or key in {
                    "portrait_generate", "portrait_auto_trace", "artwork_setup", "artwork_apple_tools"
                },
            }
    return dict(sorted(operators.items()))


if __name__ == "__main__":
    source = Path(sys.argv[1])
    metadata = next(
        item.value for item in ast.parse((source / "__init__.py").read_text(encoding="utf-8")).body
        if isinstance(item, ast.Assign)
        and any(isinstance(target, ast.Name) and target.id == "bl_info" for target in item.targets)
    )
    catalog = {"version": ast.literal_eval(metadata)["version"], "operators": collect(source)}
    Path(__file__).with_name("operators.json").write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
