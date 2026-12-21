"""Per-user, locked Intel Studio setup. Never modify a system Python."""
import argparse
import fcntl
import hashlib
import json
import os
import platform
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time

from build_geometry import download
from managed import ROOT, CURRENT, HOST, configure
from verify_runtime import ENGINES, verify

HERE = Path(__file__).resolve().parent
CACHE = ROOT / "cache"


def run(*cmd, **kw):
    subprocess.run(list(map(str,cmd)), check=True, **kw)


def environment(prefix, lock):
    tool = CACHE / "micromamba"
    archive = download("https://conda.anaconda.org/conda-forge/osx-64/micromamba-2.4.0-1.tar.bz2",
                       CACHE/"micromamba-2.4.0-1.tar.bz2",
                       "89334976546685aa875a619643c0ef12a1269e6d8df66e6f8696d0a1c47af044")
    with tarfile.open(archive) as t, tool.open("wb") as dst:
        shutil.copyfileobj(t.extractfile("bin/micromamba"), dst)
    tool.chmod(0o755)
    run(tool, "create","--no-rc","--yes","--root-prefix",CACHE/"packages",
        "--prefix",prefix,"--file",HERE/lock)


def hosted(prefix):
    if (Path("/Applications")/HOST).is_file():
        return
    name = "blender-3.6.23-macos-x64.dmg"
    dmg = download("https://download.blender.org/release/Blender3.6/"+name,CACHE/name,
                   "910bd19e4d0f87be301df380a4fb03a08b9dcdb2b164dd0cabfb889a8dac03c2")
    with tempfile.TemporaryDirectory() as mount:
        run("hdiutil","attach","-readonly","-nobrowse","-mountpoint",mount,dmg)
        try:
            app = next(Path(mount).glob("*.app"))
            run("codesign","--verify","--strict",app)
            run("ditto",app,prefix/"Blender.app")
        finally:
            run("hdiutil","detach",mount)


def prepare_link_libraries(libs):
    # The SDK supplies only the versioned dylib. minizip requests -llzma.
    directory = libs/"lib"
    alias = directory/"liblzma.dylib"
    versioned = directory/"liblzma.5.dylib"
    if not alias.is_symlink() and not alias.exists() and versioned.is_file():
        alias.symlink_to(versioned.name)
    return str(directory)


def standalone(prefix):
    libs = prefix.parent/"cycles-sdk"
    environment(libs, "cycles-intel.lock")
    if not (libs/"include/fmt/format.h").is_file():
        raise RuntimeError("Cycles SDK missing fmt/format.h after installation")
    search = prepare_link_libraries(libs)
    env = dict(os.environ, LIBRARY_PATH=search, LIGHTEK_CYCLES_BUILD_DIR=str(prefix.parent/"cycles-build"),
               LIGHTEK_CYCLES_PREFIX=str(prefix/"cycles"), LIGHTEK_CYCLES_BUILD_JOBS="2", LIGHTEK_CYCLES_OIIO32="1",
               CMAKE_PREFIX_PATH=str(libs), PKG_CONFIG_PATH=str(libs/"lib/pkgconfig"))
    run("bash",HERE/"install-cycles.sh","-DCMAKE_INSTALL_RPATH="+str(libs/"lib"),
        "-DCMAKE_BUILD_RPATH="+str(libs/"lib"),env=env)


def check_timeline(python):
    # Only change an unactivated candidate. A native crash must not kill setup.
    engine = "OpenTimelineIO"
    if verify(python, (engine,))[engine]["verified"]:
        return
    print("OpenTimelineIO 0.17 failed. Testing pinned Intel 0.16.0.", flush=True)
    run(python, "-m", "pip", "install", "--isolated", "--only-binary=:all:",
        "--no-deps", "--require-hashes", "-r", HERE/"otio-intel-retry.lock")
    run(python, "-m", "pip", "check")
    if not verify(python, (engine,))[engine]["verified"]:
        raise RuntimeError("Both Intel OpenTimelineIO builds failed the timeline round trip")


def install(prefix):
    environment(prefix, "intel.lock")
    python = prefix/"bin/python"
    run(python,"-m","pip","install","--isolated","--only-binary=:all:",
        "--require-hashes","-r",HERE/"wheels-intel.lock")
    run(python,"-m","pip","check")
    check_timeline(python)
    for label,action in [
        ("Geometry", lambda p: run(python,"-c","from build_geometry import build,Path;import sys;build(*map(Path,sys.argv[1:]))",p,CACHE,cwd=HERE)),
        ("Hosted Cycles", hosted), ("Standalone Cycles", standalone)]:
        print("Setting up",label,flush=True)
        try:
            action(prefix)
        except Exception as e:
            print(label,"setup failed",e,file=sys.stderr)


def media(prefix):
    run(prefix/"bin/python","-c","import numpy, scipy.signal, PIL, sqlite3")
    run(prefix/"bin/node","-e","if (1+1!==2) process.exit(1)")
    with tempfile.TemporaryDirectory() as d:
        out = Path(d)/"clip.mp4"
        run(prefix/"bin/ffmpeg","-v","error","-f","lavfi","-i","color=s=64x64",
            "-f","lavfi","-i","sine=frequency=440","-t","0.25","-c:v","libx264","-c:a","aac",out)
        run(prefix/"bin/ffmpeg","-v","error","-xerror","-i",out,"-map","0:v","-map","0:a","-f","null","-")


def main(args):
    if sys.platform != "darwin" or platform.machine() != "x86_64":
        raise SystemExit("This dependency profile requires an Intel Mac.")
    for key in ("PYTHONHOME","PYTHONPATH","VIRTUAL_ENV","LIGHTEK_FILM_PYTHON",
                "LIGHTEK_OPENVDB_PYTHON","LIGHTEK_FILM_GEOMETRY","LIGHTEK_CYCLES_BINARY","LIGHTEK_CYCLES_HOST","DRJIT_LIBLLVM_PATH"):
        os.environ.pop(key,None)
    os.environ.update(PYTHONNOUSERSITE="1", MACOSX_DEPLOYMENT_TARGET="11.0", OPENBLAS_NUM_THREADS="1")
    recipe = hashlib.sha256()
    for name in ("intel.lock","otio-intel-retry.lock","cycles-intel.lock","wheels-intel.lock","build_geometry.py",
                 "install_intel.py","managed.py","verify_runtime.py","oidn_native.py","install-cycles.sh","cpp/film_geometry.cpp","cpp/CMakeLists.txt","cpp/cycles/openvdb-xml.patch"):
        recipe.update((HERE/name).read_bytes())
    key = recipe.hexdigest()[:16]
    old = CURRENT.resolve()
    new = args.repair or not (old/"bin/python").is_file() or old.parent.name.split("-")[0] != key
    prefix = Path(tempfile.mkdtemp(prefix=key+"-",dir=ROOT))/"runtime" if new else old
    os.environ["PATH"] = str(prefix/"bin")+os.pathsep+os.environ["PATH"]
    if new:
        install(prefix)
    configure(prefix)
    media(prefix)
    checks = verify(prefix/"bin/python")
    passed = {n for n,v in checks.items() if v["verified"]}
    report = prefix/"verification.json"
    pending = report.with_suffix(".tmp")
    pending.write_text(json.dumps(dict(engines=checks,os=platform.platform(),macOS=platform.mac_ver()[0],architecture=platform.machine(),recipe=key,time=time.time()),indent=2))
    pending.replace(report)
    print(f"{len(passed)}/{len(ENGINES)} verified. Report at {report}",flush=True)
    if getattr(args, "strict", False) and passed != set(ENGINES):
        raise SystemExit("Strict film setup failed. No new runtime activated.")
    if new:
        prior = old/"verification.json"
        if prior.exists():
            previous = json.loads(prior.read_text())["engines"]
            if any(v["verified"] and k not in passed for k,v in previous.items()):
                raise SystemExit("Keeping previous runtime because an engine regressed.")
        if not set(ENGINES[:6]).issubset(passed):
            raise SystemExit("Core engine test failed. Runtime was not activated.")
        link = ROOT/"current.pending"
        link.unlink(missing_ok=True)
        link.symlink_to(prefix)
        link.replace(CURRENT)
    if len(passed) != len(ENGINES):
        raise SystemExit("Incomplete film setup. See failures above and rebuild with --repair-film.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--strict",action="store_true")
    parser.add_argument("--repair",action="store_true")
    ROOT.mkdir(parents=True,exist_ok=True)
    with (ROOT/"install.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        main(parser.parse_args())
