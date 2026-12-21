"""Shared runtime discovery for Studio, Kaiso and the verification processes."""
from pathlib import Path
import os

ROOT = Path.home()/".lightek-studio"/"film-managed"
CURRENT = ROOT/"current"
HOST = Path("Blender.app/Contents/MacOS/Blender")


def configure(prefix):
    prefix = prefix.resolve()
    defaults = {
        "LIGHTEK_FILM_PYTHON": prefix/"bin/python",
        "LIGHTEK_FILM_GEOMETRY": prefix/"bin/ltk-film-geometry",
        "LIGHTEK_CYCLES_BINARY": prefix/"cycles/cycles",
        "LIGHTEK_CYCLES_HOST": prefix/HOST if (prefix/HOST).exists() else Path("/Applications")/HOST,
    }
    for lib in sorted((prefix/"lib").glob("libLLVM*.dylib")):
        if "18" in lib.name or lib.name == "libLLVM.dylib":
            defaults["DRJIT_LIBLLVM_PATH"] = lib
            break
    for key,path in defaults.items():
        if path.is_file():
            os.environ.setdefault(key,str(path))
