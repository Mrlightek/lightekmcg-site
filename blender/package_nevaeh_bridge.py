"""Create the installable Blender companion ZIP."""
from pathlib import Path
import sys
from zipfile import ZIP_DEFLATED, ZipFile


source = Path(__file__).resolve().parent / "lightek_nevaeh_bridge"
output = Path(sys.argv[1]).expanduser() if len(sys.argv) > 1 else Path("Lightek-Nevaeh-Bridge.zip")
with ZipFile(output, "w", compression=ZIP_DEFLATED) as package:
    for name in ("__init__.py", "operators.json", "operators-3.4.3.json", "operators-3.4.24.json"):
        package.write(source / name, f"{source.name}/{name}")
print(output.resolve())
