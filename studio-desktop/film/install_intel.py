"""Per-user, locked Intel Studio setup. Never modify a system Python."""
import argparse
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

# Isolated native launches do not include the script folder on sys.path.
sys.path.insert(0,str(Path(__file__).resolve().parent))
from build_geometry import download
from managed import ROOT, CURRENT, HOST, configure
from verify_runtime import ENGINES, verify
from film import checkpoints, maintenance
from film.managed import acquire_runtime
from film.engine_registry import REGISTRY, COMPONENTS, ORDER, TOOLS, plan

HERE = Path(__file__).resolve().parent
CACHE = ROOT / "cache"


def run(*cmd, **kw):
    subprocess.run(list(map(str,cmd)), check=True, **kw)


def package_tool():
    tool = CACHE / "micromamba"
    archive = download("https://conda.anaconda.org/conda-forge/osx-64/micromamba-2.4.0-1.tar.bz2",
                       CACHE/"micromamba-2.4.0-1.tar.bz2",
                       "89334976546685aa875a619643c0ef12a1269e6d8df66e6f8696d0a1c47af044")
    with tarfile.open(archive) as t, tool.open("wb") as dst:
        shutil.copyfileobj(t.extractfile("bin/micromamba"), dst)
    tool.chmod(0o755)
    return tool


def environment(prefix, lock):
    run(package_tool(), "create","--no-rc","--yes","--root-prefix",CACHE/"packages",
        "--prefix",prefix,"--file",HERE/lock)


def hosted(prefix, force=False):
    if not force and (Path("/Applications")/HOST).is_file():
        return
    name = "blender-3.6.23-macos-x64.dmg"
    dmg = download("https://download.blender.org/release/Blender3.6/"+name,CACHE/name,
                   "910bd19e4d0f87be301df380a4fb03a08b9dcdb2b164dd0cabfb889a8dac03c2")
    with tempfile.TemporaryDirectory() as mount:
        run("hdiutil","attach","-readonly","-nobrowse","-mountpoint",mount,dmg)
        try:
            app = next(Path(mount).glob("*.app"))
            run("codesign","--verify","--strict",app)
            target = prefix/"Blender.app"
            if force and target.is_dir():
                shutil.rmtree(target)
            run("ditto",app,target)
            os.environ["LIGHTEK_CYCLES_HOST"] = str(prefix/HOST)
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


def renderer_diagnosis(log):
    """Read the saved build, including the symbol lines after Darwin ld's banner."""
    import re
    if not log.is_file() or log.is_symlink():
        return None
    first = None
    target = None
    linking = False
    symbols = []
    with log.open(errors="replace") as lines:
        for line in lines:
            line = line.strip()
            if "Linking CXX executable " in line:
                target = line.split("Linking CXX executable ")[-1].split("/")[-1][:100]
            if line.startswith("Undefined symbols for architecture "):
                linking = True
                first = line[:160]
            elif linking:
                match = re.match(r'"([^"]+)", referenced from:', line)
                if match and len(symbols)<8:
                    symbols.append(match[1][:240])
                if line.startswith(("ld:", "clang:", "clang++:")):
                    linking = False
            elif not first and any(s in line.lower() for s in (
                    "error:", "cmake error", "ld: ", "command not found",
                    "no such file or directory", "dyld:", "no space left", "killed:")):
                first = line[:320]
    if not first:
        return None
    summary = " ".join(filter(None,[target,first,", ".join(symbols)]))[:540]
    return dict(summary=summary, symbols=symbols, target=target)


# Only reviewed ABI probes can be selected by a diagnostic. Never build a
# compiler argument, source fragment or shell command from build output.
ABI_PROBES = {
    "std::__1::__vector_base_common<true>::__throw_length_error() const":
        "__ZNKSt3__120__vector_base_commonILb1EE20__throw_length_errorEv",
    "std::__1::__vector_base_common<true>::__throw_out_of_range() const":
        "__ZNKSt3__120__vector_base_commonILb1EE20__throw_out_of_rangeEv",
}


def apple_link_probe(env, dirs, symbols, dest):
    cmd = ["/usr/bin/xcrun","--sdk","macosx","clang++","-arch","x86_64",
           "-mmacosx-version-min=11.0","-stdlib=libc++","-Wl,-t"]
    cmd.extend("-L"+str(path) for path in dirs)
    # Generate real references so the linker cannot drop an unused library.
    # This tiny binary is linked only, never run.
    source = "".join(f'extern "C" void probe{i}() asm("{ABI_PROBES[name]}");\n'
                     for i,name in enumerate(symbols))
    source += "int main(){" + "".join(f"probe{i}();" for i in range(len(symbols))) + "}\n"
    result = subprocess.run([*cmd,"-x","c++","-","-o",str(dest)],input=source,
                            env=env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=45)
    trace = [line.strip() for line in result.stdout.splitlines() if "libc++" in line]
    print("C++ link probe:", "PASS" if not result.returncode else "FAIL", *trace[:4], flush=True)
    return result.returncode==0, result.stdout


def apple_link_repair(root,env,diagnosis):
    symbols = [s for s in diagnosis["symbols"] if s in ABI_PROBES]
    if not symbols or sys.platform!="darwin" or platform.machine()!="x86_64":
        return None
    sdk = Path(subprocess.check_output(
        ["/usr/bin/xcrun","--sdk","macosx","--show-sdk-path"],env=env,text=True,timeout=20).strip())
    apple = sdk/"usr/lib"
    if not sdk.is_absolute() or not (apple/"libc++.tbd").is_file():
        raise RuntimeError("No Apple libc++ link stub in the selected macOS SDK.")
    # Only shadow libc++. Keep the managed SDK's zstd, OpenVDB, etc. intact.
    overlay = root/"cycles-build"/"apple-cxx"
    overlay.mkdir(parents=True,exist_ok=True)
    if overlay.is_symlink() or overlay.parent.is_symlink():
        raise RuntimeError("Unsafe Cycles link directory.")
    managed = root/"cycles-sdk/lib"
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        dest = Path(tmp)/"probe"
        passed,trace = apple_link_probe(env,[managed],symbols,dest)
        if passed or not any(s in trace or ABI_PROBES[s].lstrip("_") in trace for s in symbols):
            print("Managed link probe did not reproduce the missing C++ symbol.",flush=True)
            return None
        stub = overlay/"libc++.tbd"
        if stub.is_symlink():
            stub.unlink()
        stub.symlink_to(apple/"libc++.tbd")
        passed,_ = apple_link_probe(env,[overlay,managed],symbols,dest)
        if not passed:
            raise RuntimeError("Apple SDK failed the same C++ ABI probe. No link flags changed.")
    print("Confirmed C++ runtime mismatch. Relinking with Apple's libc++ stub.",flush=True)
    return overlay


def resume_renderer(cmd,env,root):
    log = root/"cycles-build.log"
    tried = False
    recovery = None
    diagnosis = renderer_diagnosis(log)
    while True:
        if diagnosis and not tried:
            print("Nevaeh build diagnosis:",diagnosis["summary"],flush=True)
            if any(s in ABI_PROBES for s in diagnosis["symbols"]):
                tried = True
                try:
                    overlay = apple_link_repair(root,env,diagnosis)
                except (OSError,RuntimeError,subprocess.SubprocessError) as exc:
                    raise RuntimeError(diagnosis["summary"]+" · "+str(exc)) from exc
                if overlay:
                    # Clang searches the Apple stub before the Conda runtime.
                    # Changing linker flags does not discard compiled objects.
                    import shlex
                    flags = "-L"+shlex.quote(str(overlay))
                    cmd = [*cmd,"-DCMAKE_EXE_LINKER_FLAGS:STRING="+flags]
                    env = dict(env,LIBRARY_PATH=str(overlay)+os.pathsep+env["LIBRARY_PATH"])
                    recovery = dict(action="apple-libcxx",diagnosis=diagnosis["summary"])
                    shutil.copyfile(log,root/"cycles-build.before-repair.log")
        try:
            build_renderer(cmd,env,log)
            return recovery
        except RuntimeError:
            diagnosis = renderer_diagnosis(log)
            if tried or not diagnosis or not any(s in ABI_PROBES for s in diagnosis["symbols"]):
                raise


def build_renderer(cmd, env, log):
    """Keep the first actionable diagnostic even when make prints follow-up errors."""
    import collections
    tail = collections.deque(maxlen=8)
    with log.open("w", encoding="utf8") as output, subprocess.Popen(
            list(map(str, cmd)), env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, errors="replace") as process:
        for line in process.stdout:
            output.write(line)
            print(line, end="", flush=True)
            if line.strip():
                tail.append(line.strip())
        code = process.wait()
    if code:
        fail = renderer_diagnosis(log)
        detail = (fail and fail["summary"]) or " / ".join(tail) or f"exit {code}"
        raise RuntimeError(f"{detail[:540]} · Log: {log}")


def standalone(prefix, reuse=False):
    libs = prefix.parent/"cycles-sdk"
    if not reuse:
        environment(libs, "cycles-intel.lock")
    repair_sdk(prefix)
    search = prepare_link_libraries(libs)
    # The app launches without a shell profile. Keep runtime Python first while
    # making the pinned SDK CMake and the external OpenImageIO headers visible.
    env = dict(os.environ, LIBRARY_PATH=search, LIGHTEK_CYCLES_BUILD_DIR=str(prefix.parent/"cycles-build"),
               LIGHTEK_CYCLES_PREFIX=str(prefix/"cycles"), LIGHTEK_CYCLES_BUILD_JOBS="2", LIGHTEK_CYCLES_OIIO32="1",
               CMAKE_PREFIX_PATH=str(libs), PKG_CONFIG_PATH=str(libs/"lib/pkgconfig"),
               CPATH=str(libs/"include"), MACOSX_DEPLOYMENT_TARGET="11.0")
    env["PATH"] = os.pathsep.join([str(prefix/"bin"), str(libs/"bin"),env["PATH"]])
    recovery = resume_renderer(["bash", HERE/"install-cycles.sh", "-DCMAKE_INSTALL_RPATH="+search,
                    "-DCMAKE_BUILD_RPATH="+search, "-DCMAKE_OSX_DEPLOYMENT_TARGET=11.0"],
                   env, prefix.parent)
    if not os.access(prefix/"cycles/cycles", os.X_OK):
        raise RuntimeError("Cycles install did not produce an executable. Check cycles-build.log.")
    return recovery


def install(prefix):
    environment(prefix, "intel.lock")
    python = prefix/"bin/python"
    run(python,"-m","pip","install","--isolated","--only-binary=:all:",
        "--require-hashes","-r",HERE/"wheels-intel.lock")
    run(python,"-m","pip","check")
    for key in ORDER:
        recipe = COMPONENTS[key]
        action = BUILDERS.get(recipe["adapter"])
        if action:
            print("Setting up",key,flush=True)
            try:
                action(prefix, False)
            except Exception as e:
                print(key,"setup failed",e,file=sys.stderr)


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
    compatible = {key, *REGISTRY["compatibleRecipes"].get(key, [])}
    choices = []
    for report in ROOT.glob("*-*/runtime/verification.json"):
        prefix = report.parent
        if (prefix.is_symlink() or prefix.parent.is_symlink() or report.is_symlink()
                or not (prefix/"bin/python").is_file()):
            continue
        try:
            record = json.loads(report.read_text())
            if (record.get("architecture") != REGISTRY["profile"]["machine"] or record.get("recipe") not in compatible
                    or prefix.parent.name.split("-")[0] not in compatible):
                continue
            results = record["engines"]
            if set(results) != set(ENGINES):
                continue
            failed = {n for n in ENGINES if results[n]["verified"] is not True}
            if prefix.resolve() == active:
                return active, set()
            if failed:
                choices.append((report.stat().st_mtime_ns, prefix, failed))
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            continue
    if choices:
        _, prefix, failed = max(choices)
        return prefix, failed
    return None, set()


def repair_sdk(prefix):
    sdk = prefix.parent/"cycles-sdk"
    required = {"libopenimageio":"include/OpenImageIO/paramlist.h",
                "fmt":"include/fmt/format.h","cmake":"bin/cmake"}
    source = prefix/"include/fmt"
    if not (sdk/required["fmt"]).is_file() and (source/"format.h").is_file():
        shutil.copytree(source, sdk/"include/fmt", dirs_exist_ok=True)
        print("Reused local fmt headers in the Cycles SDK.", flush=True)
    missing = [name for name,path in required.items() if not (sdk/path).is_file()]
    if missing:
        urls = {line.split("/")[-1].rsplit("-",2)[0]:line
                for line in (HERE/"cycles-intel.lock").read_text().splitlines()[1:]}
        print("Restoring pinned Cycles SDK packages:", ", ".join(missing), flush=True)
        with tempfile.TemporaryDirectory() as folder:
            lock = Path(folder)/"sdk-repair.lock"
            lock.write_text("@EXPLICIT\n"+"\n".join(urls[name] for name in missing)+"\n")
            run(package_tool(),"install","--no-rc","--yes","--force-reinstall","--no-deps",
                "--root-prefix",CACHE/"packages","--prefix",sdk,"--file",lock)
        for name in missing:
            if not (sdk/required[name]).is_file():
                raise RuntimeError("Cycles SDK still missing "+required[name])


def geometry(prefix, retry):
    run(prefix/"bin/python","-c",
        "from build_geometry import build,Path;import sys;build(*map(Path,sys.argv[1:]))",
        prefix,CACHE,cwd=HERE)


def renderer(prefix, retry):
    sdk = prefix.parent/"cycles-sdk"
    return standalone(prefix, reuse=(sdk/"conda-meta").is_dir() or (sdk/"include/OpenImageIO/paramlist.h").is_file())


BUILDERS = {"geometry":geometry, "host":hosted, "standalone":renderer}


def locked_lines(recipe):
    wheels = {line.split("==")[0].lower():line for line in (HERE/"wheels-intel.lock").read_text().splitlines()}
    packages = {line.split("/")[-1].rsplit("-",2)[0]:line for line in
                (HERE/"intel.lock").read_text().splitlines()[1:]}
    return ([wheels[n.lower()] for n in recipe.get("wheels",[])],
            [packages[n] for n in recipe.get("conda",[])])


def packages(prefix, recipe):
    wheels, conda = locked_lines(recipe)
    with tempfile.TemporaryDirectory() as tmp:
        if conda:
            lock = Path(tmp)/"repair.lock"
            lock.write_text("@EXPLICIT\n"+"\n".join(conda)+"\n")
            run(package_tool(),"install","--no-rc","--yes","--force-reinstall","--no-deps",
                "--root-prefix",CACHE/"packages","--prefix",prefix,"--file",lock)
        if wheels:
            lock = Path(tmp)/"repair.txt"
            lock.write_text("\n".join(wheels)+"\n")
            install_wheels(prefix/"bin/python",lock)


def install_wheels(python, lock):
    run(python,"-m","pip","install","--isolated","--only-binary=:all:",
        "--no-deps","--force-reinstall","--require-hashes","-r",lock)
    run(python,"-m","pip","check")


def retry_wheel(python, engine, recipe):
    if verify(python, (engine,))[engine]["verified"]:
        return
    print(engine,"failed. Testing pinned alternate.",flush=True)
    install_wheels(python,HERE/recipe["alternate"])
    if not verify(python, (engine,))[engine]["verified"]:
        raise RuntimeError(engine+" alternate failed verification")


def shared_dependencies(prefix):
    repaired = []
    for key, recipe in REGISTRY["prerequisites"].items():
        probe = [prefix/"bin/python", "-c", "import importlib,sys; importlib.import_module(sys.argv[1])", key]
        try:
            subprocess.run(probe, check=True, timeout=30)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            print("Repairing shared dependency",key,flush=True)
            packages(prefix,recipe)
            subprocess.run(probe, check=True, timeout=30)
            repaired.append(dict(component=key, adapter="packages", recheck=list(ENGINES)))
    return repaired


def component_versions(prefix):
    # Record installed package versions without loading native code in the installer.
    records = {}
    for meta in (prefix/"conda-meta").glob("*.json"):
        try:
            item = json.loads(meta.read_text())
            records[item["name"]] = item["version"]
        except (KeyError, ValueError, OSError, TypeError):
            continue
    wheels = {}
    for meta in (prefix/"lib").glob("python*/site-packages/*.dist-info/METADATA"):
        try:
            with meta.open(errors="replace") as f:
                fields = {}
                for line in f:
                    if line.startswith(("Name: ", "Version: ")):
                        k,v = line.strip().split(": ",1)
                        fields[k]=v
                    if len(fields)==2:
                        wheels[fields["Name"].lower()] = fields["Version"]
                        break
        except (OSError,ValueError):
            continue
    result = {}
    for key,recipe in COMPONENTS.items():
        pinned = {n:records.get(n) for n in recipe.get("conda",[])}
        pinned.update({n:wheels.get(n.lower()) for n in recipe.get("wheels",[])})
        sources = {n:hashlib.sha256((HERE/n).read_bytes()).hexdigest() for n in recipe.get("sources",[])}
        result[key] = dict(installed=pinned, recipeSources=sources)
    return result


def retry_checkpoint(prefix, step):
    if not (prefix.parent/"runtime.verified/verification.json").is_file():
        return False
    try:
        print("Trying verified local renderer before compiling…",flush=True)
        checkpoints.apply(prefix,step["failed"][0],runtime_key())
        configure(prefix)
        return all(r["verified"] for r in verify(prefix/"bin/python",step["failed"]).values())
    except (OSError,ValueError,KeyError,TypeError,subprocess.SubprocessError) as exc:
        print("Checkpoint unavailable, resuming build:",exc,flush=True)
        return False


def repair(prefix, failed):
    steps = plan(failed)
    attempted = list(shared_dependencies(prefix))
    for step in steps:
        key = step["component"]
        recipe = COMPONENTS[key]
        adapter = recipe["adapter"]
        print("Repairing",key,step["failed"],flush=True)
        try:
            if any(name in previous["recheck"] for previous in attempted for name in step["failed"]):
                configure(prefix)
                if all(r["verified"] for r in verify(prefix/"bin/python",step["failed"]).values()):
                    continue
            attempted.append(step)
            if adapter == "standalone" and retry_checkpoint(prefix,step):
                step["recovery"] = "verified checkpoint"
                continue
            if adapter == "packages":
                packages(prefix,recipe)
            elif adapter == "wheelFallback":
                retry_wheel(prefix/"bin/python",step["failed"][0],recipe)
            else:
                result = BUILDERS[adapter](prefix,True)
                if result and adapter=="standalone":
                    step["recovery"] = result
        except Exception as exc:
            step["error"] = str(exc)[:800]
            print(key,"repair failed:",exc,file=sys.stderr,flush=True)
    return attempted


def save_report(path, data):
    pending = path.with_suffix(".tmp")
    pending.write_text(json.dumps(data,indent=2))
    pending.replace(path)


def snapshot(prefix):
    # Conda embeds absolute paths. Preserve those paths when reverting a repair.
    backup = prefix.parent/"runtime.rollback"
    with tempfile.TemporaryDirectory(dir=prefix.parent) as tmp:
        copy = Path(tmp)/"snapshot"
        try:
            run("/bin/cp","-cR",prefix,copy,stderr=subprocess.PIPE)
        except subprocess.CalledProcessError:
            if copy.exists():
                shutil.rmtree(copy)
            shutil.copytree(prefix,copy,symlinks=True)
        copy.rename(backup)


def restore(prefix):
    backup = prefix.parent/"runtime.rollback"
    if backup.is_dir() and not backup.is_symlink():
        if prefix.exists():
            prefix.rename(prefix.parent/("failed-"+str(time.time_ns())))
        backup.rename(prefix)


def main(args):
    operation = getattr(args, "operation", "build")
    engine = getattr(args, "engine", None)
    if engine and engine not in TOOLS:
        raise ValueError("Unknown film engine")
    if sys.platform != "darwin" or platform.machine() != REGISTRY["profile"]["machine"]:
        raise SystemExit("This dependency profile requires an Intel Mac.")
    for key in ("PYTHONHOME","PYTHONPATH","VIRTUAL_ENV","LIGHTEK_FILM_PYTHON",
                "LIGHTEK_OPENVDB_PYTHON","LIGHTEK_FILM_GEOMETRY","LIGHTEK_CYCLES_BINARY","LIGHTEK_CYCLES_HOST","DRJIT_LIBLLVM_PATH"):
        os.environ.pop(key,None)
    os.environ.update(PYTHONDONTWRITEBYTECODE="1", PYTHONNOUSERSITE="1", MACOSX_DEPLOYMENT_TARGET="11.0", OPENBLAS_NUM_THREADS="1")
    key = runtime_key()
    desk = maintenance.Desk(ROOT,key)
    old = CURRENT.resolve()
    if CURRENT.is_symlink() and old.parent.parent == ROOT.resolve() and old.name == "runtime":
        restore(old)
    prefix, failed = (None, set()) if args.repair else resume_candidate(key, old)
    if operation != "build" and prefix != old:
        if operation not in ("repair","startup","diagnose") or (
                prefix is None and (engine or operation == "diagnose")):
            raise SystemExit("No compatible runtime. Run Repair with All engines.")
        if prefix is None and CURRENT.is_symlink() and operation != "startup":
            raise SystemExit("Incompatible active runtime. Check the installed Studio version.")
        if prefix is not None:
            print("Resuming the incomplete candidate without switching the active runtime.",flush=True)
        else:
            print("Provisioning the managed runtime from the bundled recipe.",flush=True)
    fresh = prefix is None
    if fresh:
        prefix = Path(tempfile.mkdtemp(prefix=key+"-",dir=ROOT))/"runtime"
    new = prefix != old
    os.environ["PATH"] = str(prefix/"bin")+os.pathsep+os.environ["PATH"]
    if fresh:
        print("STUDIO_PHASE provisioning", flush=True)
        install(prefix)
    configure(prefix)
    # A missing managed renderer must fail its own probe, never fall back
    # to an unrelated legacy install in ~/.lightek-studio/film-runtime.
    os.environ["LIGHTEK_CYCLES_BINARY"] = str(prefix/"cycles/cycles")
    steps = []
    checks = None
    selected = (engine,) if engine else ENGINES
    if operation == "diagnose":
        print("Running functional checks…", flush=True)
        checks = verify(prefix/"bin/python",selected)
        desk.diagnose(checks)
        failures = [n for n in selected if not checks[n]["verified"]]
        steps = plan(failures)
        for step in steps:
            if step["adapter"]=="standalone":
                detail=renderer_diagnosis(prefix.parent/"cycles-build.log")
                if detail:
                    step["diagnosis"]=detail
                    print("Last build:",detail["summary"],flush=True)
            print("Repair", step["component"], "· recheck", ", ".join(step["recheck"]))
        save_report(ROOT/"diagnosis.json",dict(engines=checks,time=time.time(),plan=steps,
                                                 operation=operation))
        if failures:
            raise SystemExit("Failed checks: "+", ".join(failures))
        print(f"{len(selected)}/{len(selected)} passed.")
        return
    if operation == "rollback":
        if not (prefix.parent/"runtime.verified/verification.json").is_file():
            raise SystemExit("No saved checkpoint. Use Repair & Verify to create a verified baseline.")
        failed = set(selected)
    else:
        print("STUDIO_PHASE checking",flush=True)
        print("Checking all registered engines…",flush=True)
        checks = verify(prefix/"bin/python")
        desk.diagnose(checks)
        failed = {n for n in ENGINES if not checks[n]["verified"]}
        if operation == "checkpoint" and failed:
            raise SystemExit("Checkpoint unchanged. Repair failed engines first.")
        if engine:
            failed.intersection_update(selected)
            if not failed and not all(c["verified"] for c in checks.values()):
                raise SystemExit("Selected engine passed. Choose All engines to repair remaining failures.")
    if operation != "rollback":
        requests = desk.propose(checks,failed,args)
    rollback = bool(failed and not new)
    if rollback:
        snapshot(prefix)
    try:
        if failed:
            if operation == "rollback":
                print("Restoring verified checkpoint:",engine or "all engines",flush=True)
                checkpoints.apply(prefix,engine,key)
                steps = [dict(adapter="rollback",engines=list(selected))]
            else:
                print("STUDIO_PHASE repairing",flush=True)
                print("Repairing:",", ".join(sorted(failed)),flush=True)
                guard = maintenance.Gatekeeper(prefix,key,checks,repair,checkpoints.apply,desk)
                steps = guard.execute(requests)
            print("STUDIO_PHASE verifying", flush=True)
            print("Verifying all engines after maintenance…",flush=True)
            configure(prefix)
            checks = verify(prefix/"bin/python")
        passed = {n for n,v in checks.items() if v["verified"]}
        data = dict(engines=checks,operation=operation,os=platform.platform(),macOS=platform.mac_ver()[0],
                    architecture=platform.machine(),recipe=key,time=time.time(),repairs=steps,
                    components=component_versions(prefix))
        report = prefix/"verification.json"
        save_report(report,data)
        save_report(ROOT/"last-attempt.json",data)
        print(f"{len(passed)}/{len(ENGINES)} verified. Report at {ROOT/'last-attempt.json'}",flush=True)
        if passed != set(ENGINES):
            for step in steps:
                if step.get("error"):
                    print("Repair diagnosis:",step["component"],step["error"],flush=True)
            raise SystemExit("Strict film setup failed. No new runtime activated.")
        media(prefix)
        desk.learn(prefix,checks)
        checkpoints.save(prefix, replace=operation=="checkpoint")
        if new:
            link = ROOT/"current.pending"
            link.unlink(missing_ok=True)
            link.symlink_to(prefix)
            link.replace(CURRENT)
    except BaseException as exc:
        if rollback:
            print("STUDIO_PHASE rollingBack",flush=True)
            restore(prefix)
            print("Changes reverted. The pre-maintenance runtime is back in place.", flush=True)
        if checks is not None:
            desk.finish(checks,steps,False,str(exc))
        raise
    desk.finish(checks,steps,True)
    if rollback:
        backup = prefix.parent/"runtime.rollback"
        retired = backup.with_name("retired-"+str(time.time_ns()))
        backup.rename(retired)
        shutil.rmtree(retired)
    print("Film and media checks passed.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--strict",action="store_true")
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--repair",action="store_true")
    modes.add_argument("--operation",choices=("startup","diagnose","repair","rollback","checkpoint"),default="build")
    parser.add_argument("--engine",choices=ENGINES)
    parser.add_argument("--ticket")
    parser.add_argument("--strategy",choices=maintenance.ACTIONS)
    args = parser.parse_args()
    if args.ticket:
        if not args.engine or args.operation!="repair" or not args.strategy:
            parser.error("A resolution needs an engine and repair strategy")
        args.note=sys.stdin.read(501)
    if args.engine and args.operation in ("build","startup","checkpoint"):
        parser.error("This operation requires all engines")
    try:
        with acquire_runtime(exclusive=True):
            main(args)
    except (OSError,ValueError,RuntimeError,subprocess.SubprocessError) as exc:
        raise SystemExit(str(exc)) from exc
