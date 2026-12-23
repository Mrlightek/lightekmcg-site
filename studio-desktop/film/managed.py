"""Shared runtime discovery for Studio, Kaiso and the verification processes."""
from pathlib import Path
import os

ROOT = Path.home()/".lightek-studio"/"film-managed"
CURRENT = ROOT/"current"
HOST = Path("Blender.app/Contents/MacOS/Blender")


_managed_defaults = {}


def configure(prefix):
    prefix = prefix.resolve()
    binary_dir = str(prefix/"bin")
    if (prefix/"bin/python").is_file() and binary_dir not in os.environ.get("PATH","").split(os.pathsep):
        os.environ["PATH"] = binary_dir + os.pathsep + os.environ.get("PATH","")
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
        if key in os.environ and os.environ[key] != _managed_defaults.get(key):
            continue
        if path.is_file():
            _managed_defaults[key] = str(path)
            os.environ[key] = str(path)
        elif key in _managed_defaults:
            os.environ.pop(key,None)
            _managed_defaults.pop(key,None)


def acquire_runtime(exclusive=False):
    """One native maintenance writer or concurrent film readers across processes."""
    import fcntl
    ROOT.mkdir(parents=True, exist_ok=True)
    handle = (ROOT/"install.lock").open("a")
    try:
        fcntl.flock(handle, (fcntl.LOCK_EX if exclusive else fcntl.LOCK_SH) | fcntl.LOCK_NB)
        if not exclusive and (CURRENT.resolve().parent/"runtime.rollback").exists():
            raise ValueError("Interrupted maintenance. Open Nevaeh and run Repair.")
        return handle
    except BlockingIOError as exc:
        handle.close()
        raise ValueError("Film runtime is busy. Finish the current render or maintenance first.") from exc
    except BaseException:
        handle.close()
        raise


def acquire_production():
    """Keep heavy production jobs exclusive across Studio server processes."""
    import fcntl
    ROOT.mkdir(parents=True,exist_ok=True)
    lease=(ROOT/'production.lock').open('a')
    try:
        fcntl.flock(lease,fcntl.LOCK_EX|fcntl.LOCK_NB)
        return lease
    except BlockingIOError as exc:
        lease.close()
        raise ValueError('Another Studio production render is active. Finish or cancel it first.') from exc
    except BaseException:
        lease.close()
        raise
