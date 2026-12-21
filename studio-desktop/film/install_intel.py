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


def standalone(prefix, reuse=False):
    libs = prefix.parent/"cycles-sdk"
    if not reuse:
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


def runtime_key():
    # Changes to verification or installer logic alone do not invalidate native binaries.
    digest = hashlib.sha256()
    for name in ("intel.lock", "wheels-intel.lock", "cycles-intel.lock", "build_geometry.py",
                 "install-cycles.sh", "cpp/film_geometry.cpp", "cpp/CMakeLists.txt",
                 "cpp/cycles/openvdb-xml.patch"):
        digest.update((HERE/name).read_bytes())
    return digest.hexdigest()[:16]


def resume_candidate(key, active):
    compatible = {key}
    if key == "344f8507f0a05aeb":
        # Pre-component-key Intel builds. The older SDK lacks only the fmt headers.
        compatible.update({"607fee525d568516", "e99a68ff4b0cdd58"})
    choices = []
    for report in ROOT.glob("*-*/runtime/verification.json"):
        prefix = report.parent
        if (prefix.is_symlink() or prefix.parent.is_symlink() or report.is_symlink()
                or not (prefix/"bin/python").is_file()):
            continue
        try:
            record = json.loads(report.read_text())
            if (record.get("architecture") != "x86_64" or record.get("recipe") not in compatible
                    or prefix.parent.name.split("-")[0] not in compatible):
                continue
            results = record["engines"]
            if set(results) != set(ENGINES):
                continue
            failed = {n for n in ENGINES if results[n]["verified"] is not True}
            if prefix.resolve() == active and not failed:
                return active, set()
            if prefix.resolve() != active and failed and failed <= {"OpenTimelineIO", "Cycles Standalone"}:
                choices.append((report.stat().st_mtime_ns, prefix, failed))
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            continue
    if choices:
        _, prefix, failed = max(choices)
        return prefix, failed
    return None, set()


def repair_sdk(prefix):
    sdk = prefix.parent/"cycles-sdk"
    if not (sdk/"include/OpenImageIO/paramlist.h").is_file():
        raise RuntimeError("Incomplete Cycles SDK. Use --repair-film for a clean build.")
    # Both locks pin the same fmt package. Only install its headers into this SDK.
    if not (sdk/"include/fmt/format.h").is_file():
        source = prefix/"include/fmt"
        if not (source/"format.h").is_file():
            raise RuntimeError("Missing runtime fmt headers. Use --repair-film for a clean build.")
        shutil.copytree(source, sdk/"include/fmt", dirs_exist_ok=True)
        print("Reused local fmt headers in the Cycles SDK.", flush=True)


def resume(prefix, failed):
    print("Resuming", prefix, "— retrying", ", ".join(sorted(failed)), flush=True)
    for name in (n for n in ENGINES if n in failed):
        try:
            if name == "OpenTimelineIO":
                check_timeline(prefix/"bin/python")
            elif name == "Cycles Standalone":
                # A previous retry may have finished before the report was saved.
                if (prefix/"cycles/cycles").is_file():
                    configure(prefix)
                    if verify(prefix/"bin/python", (name,))[name]["verified"]:
                        continue
                repair_sdk(prefix)
                standalone(prefix, reuse=True)
        except Exception as exc:
            print(name, "repair failed:", exc, file=sys.stderr, flush=True)


def main(args):
    if sys.platform != "darwin" or platform.machine() != "x86_64":
        raise SystemExit("This dependency profile requires an Intel Mac.")
    for key in ("PYTHONHOME","PYTHONPATH","VIRTUAL_ENV","LIGHTEK_FILM_PYTHON",
                "LIGHTEK_OPENVDB_PYTHON","LIGHTEK_FILM_GEOMETRY","LIGHTEK_CYCLES_BINARY","LIGHTEK_CYCLES_HOST","DRJIT_LIBLLVM_PATH"):
        os.environ.pop(key,None)
    os.environ.update(PYTHONNOUSERSITE="1", MACOSX_DEPLOYMENT_TARGET="11.0", OPENBLAS_NUM_THREADS="1")
    key = runtime_key()
    old = CURRENT.resolve()
    prefix, failed = (None, set()) if args.repair else resume_candidate(key, old)
    fresh = prefix is None
    if fresh:
        prefix = Path(tempfile.mkdtemp(prefix=key+"-",dir=ROOT))/"runtime"
    new = prefix != old
    os.environ["PATH"] = str(prefix/"bin")+os.pathsep+os.environ["PATH"]
    if fresh:
        install(prefix)
    elif failed:
        resume(prefix, failed)
    configure(prefix)
    media(prefix)
    checks = verify(prefix/"bin/python")
    passed = {n for n,v in checks.items() if v["verified"]}
    report = prefix/"verification.json"
    pending = report.with_suffix(".tmp")
    pending.write_text(json.dumps(dict(engines=checks,os=platform.platform(),macOS=platform.mac_ver()[0],architecture=platform.machine(),recipe=key,time=time.time()),indent=2))
    pending.replace(report)
    print(f"{len(passed)}/{len(ENGINES)} verified. Report at {report}",flush=True)
    if (failed or getattr(args, "strict", False)) and passed != set(ENGINES):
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
