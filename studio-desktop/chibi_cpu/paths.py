"""Studio's per-user local asset directory, with an explicit override for shared libraries."""
import os
from pathlib import Path
import sys


def asset_root():
    if os.environ.get("CHIBI_LIBRARY"):
        return Path(os.environ["CHIBI_LIBRARY"]).expanduser()
    if os.environ.get("LIGHTEK_WORKFLOW_STORE"):
        return Path(os.environ["LIGHTEK_WORKFLOW_STORE"]).expanduser().parent / "chibi-assets"
    if sys.platform == "darwin":
        return Path.home() / "Library/Application Support/Lightek Studio/chibi-assets"
    if sys.platform == "win32":
        return Path(os.environ.get("LOCALAPPDATA", Path.home())) / "Lightek Studio/chibi-assets"
    return Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local/share")) / "lightek-studio/chibi-assets"
