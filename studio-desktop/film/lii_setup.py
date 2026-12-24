"""Build-time LII provisioning. Reuse a verified runtime across app builds."""

import argparse
import base64
import hashlib
import fcntl
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import time
import tempfile

from film import lii

HERE = Path(__file__).resolve().parent
REVISION = "addada676a2a1f23b49c69ad416185b72b74084d"


PROBE_FILES = ("probe-character.png", "probe-character-reference.png")


def _atomic_bytes(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    try:
        os.replace(f.name, path)
    finally:
        Path(f.name).unlink(missing_ok=True)


def _probe_artifact(path, result, mode, size):
    raw = base64.b64decode(result["art"][len(lii.PREFIX):], validate=True)
    receipt = result["receipt"]
    if (not result["art"].startswith(lii.PREFIX)
            or receipt["mode"] != mode
            or receipt["size"] != size
            or hashlib.sha256(raw).hexdigest() != receipt["sha256"]):
        raise ValueError("Local character probe receipt does not match its PNG")
    _atomic_bytes(path, raw)
    if lii.clean_png(path, lii.SIZES[size]) != raw or lii.digest(path) != receipt["sha256"]:
        raise ValueError("Local character probe artifact read-back failed")
    return receipt


def host_observation(runtime):
    """Record host facts, not a claim of profile compatibility."""
    system = platform.system()
    observation = dict(system=system, arch=platform.machine(),
                       osVersion=platform.mac_ver()[0] or platform.release(),
                       logicalThreads=os.cpu_count(),
                       freeDiskBytes=shutil.disk_usage(runtime).free)
    if system == "Darwin":
        def sysctl(key):
            return subprocess.check_output(["/usr/sbin/sysctl", "-n", key],
                                           text=True, timeout=10).strip()
        observation.update(memoryBytes=int(sysctl("hw.memsize")),
                           cpuFeatures=sysctl("machdep.cpu.features").split()
                           if platform.machine() == "x86_64" else None)
    elif system == "Linux":
        observation["memoryBytes"] = os.sysconf("SC_PHYS_PAGES") * os.sysconf("SC_PAGE_SIZE")
        observation["cpuFeatures"] = next(
            (line.split(":", 1)[1].split() for line in Path("/proc/cpuinfo").read_text().splitlines()
             if line.startswith("flags") and ":" in line), [])
    # This deliberately does not stamp the declared Mac profile merely from
    # platform labels: a real production admission and approval are separate.
    return observation


def probe(runtime, size="256x320", steps=4, *, production=None, evidence_dir=None):
    """Provisioning-only synthetic probe; never takes private user input."""
    if size not in lii.SIZES or type(steps) is not int or not 4 <= steps <= 40:
        raise ValueError("Invalid local probe dimensions or steps")
    evidence_dir = evidence_dir or runtime
    # Invalidate earlier evidence before attempting a new run.
    (evidence_dir / "probe.json").unlink(missing_ok=True)
    for name in (*PROBE_FILES, "probe-worker.log"):
        (evidence_dir / name).unlink(missing_ok=True)
    # Log only the fixed synthetic probe; never enable this for user photos.
    diagnostics = evidence_dir / "probe-worker.log"
    print(f"LII · synthetic worker log: {diagnostics}", flush=True)
    try:
        limit = lii.verify_cpu_limit(runtime)
    except lii.CpuLimitError as exc:
        diagnostics.write_text(str(exc) + "\n" + json.dumps(getattr(exc, "observation", {})) + "\n")
        raise
    host = host_observation(runtime)
    request = dict(
        prompt="original stylized Caribbean woman character, teal blouse, gold earrings, expressive eyes, illustrated character portrait",
        size=size, steps=steps, seed=42
    )

    def pair(profile, lease):
        measured = [{"cpuProfile": profile}, {"cpuProfile": profile}]
        with diagnostics.open("a") as log:
            log.write(f"\n=== synthetic {size} / {steps} steps / {profile} ===\n")
        print(f"LII 1/2 · generating a synthetic character on CPU ({profile})", flush=True)
        first = lii.generate(request, runtime, _measurement=measured[0], _diagnostics=diagnostics,
                             _production_lease=lease, _cpu_profile=profile)
        print(f"LII 2/2 · restyling the synthetic character reference on CPU ({profile})", flush=True)
        second = lii.generate(dict(request, reference=first["art"]), runtime,
                              _measurement=measured[1], _diagnostics=diagnostics,
                              _production_lease=lease, _cpu_profile=profile)
        return first, second, measured

    from contextlib import nullcontext
    from film import managed
    with (nullcontext(production) if production is not None else managed.acquire_production()) as lease:
        try:
            first, second, measured = pair("standard", lease)
        except lii.NativeFailure as exc:
            if exc.code != "LII_MEMORY_ALLOCATION_FAILED":
                raise
            print("LII · explicit allocation failure; retrying same canvas and steps with one CPU thread and tiled VAE", flush=True)
            # Recheck live host admission before an unmeasured retry. No retry
            # follows a failed hard-limit proof or unknown worker failure.
            if platform.system() == "Darwin":
                from film.maintenance import Gatekeeper
                Gatekeeper.lii_cpu_admission(runtime, lii.CPU_CAP_BYTES // 1024**2)
            limit = lii.verify_cpu_limit(runtime)
            first, second, measured = pair("low-memory", lease)
        receipts = [_probe_artifact(evidence_dir / name, result, mode, size)
                    for name, result, mode in zip(PROBE_FILES, (first, second), ("txt2img", "img2img"))]
        if receipts[0]["sha256"] == receipts[1]["sha256"] or receipts[1].get("referenceSHA256") != receipts[0]["sha256"]:
            raise ValueError("LII probe output or reference identity mismatch")
        evidence = dict(
            platform=platform.platform(),
            adapter=lii.digest(HERE / "lii.py"),
            verifier=lii.digest(Path(__file__)),
            receipts=receipts,
            cpuLimit=limit,
            host=host,
            execution=measured,
            verifiedAt=int(time.time()),
        )
        _atomic_bytes(evidence_dir / "probe.json", json.dumps(evidence, indent=2).encode())
        config = json.loads((runtime / "install.json").read_text())
        if not tested(evidence_dir, config):
            (evidence_dir / "probe.json").unlink(missing_ok=True)
            raise ValueError("Local character probe failed final read-back")
        print("LII · verified synthetic character artifact receipts:", flush=True)
        for name, receipt, measurement in zip(PROBE_FILES, receipts, measured):
            print(f"  {evidence_dir / name} SHA256={receipt['sha256']} "
                  f"peakRSS={measurement['peakRSSBytes'] / 1024**2:.2f} MiB", flush=True)


def tested(runtime, config):
    """Only accept current, machine-bound, readable synthetic PNG evidence."""
    try:
        record = json.loads((runtime / "probe.json").read_text())
        first, second = record["receipts"]
        limit = record["cpuLimit"]
        execution = record["execution"]
        if not (
            record["platform"] == platform.platform()
            and record["adapter"] == lii.digest(HERE / "lii.py")
            and record["verifier"] == lii.digest(Path(__file__))
            and record["host"]["system"] == platform.system()
            and record["host"]["arch"] == platform.machine()
            and record["host"]["osVersion"] == (platform.mac_ver()[0] or platform.release())
            and 0 <= time.time() - record["verifiedAt"] < 30 * 86400
            and 0 < limit["softBytes"] <= limit["hardBytes"] <= lii.CPU_CAP_BYTES
            and (platform.system() != "Darwin" or (
                config.get("cpuGuard") == lii.native_guard_fingerprint()
                and limit.get("method") == "native-entry-v1"))
            and limit["oversizedMappingRejected"] is True
            and limit["sharedMappingRejected"] is True
            and limit["privateMappingRejected"] is True
            and len(execution) == 2
            and execution[0]["cpuProfile"] in lii.CPU_PROFILES
            and execution[0]["cpuProfile"] == execution[1]["cpuProfile"]
            and all(0 < m["peakRSSBytes"] <= lii.CPU_CAP_BYTES
                    and m["addressSpaceCeilingBytes"] == lii.CPU_CAP_BYTES for m in execution)
            and first["size"] in lii.SIZES
            and first["size"] == second["size"]
            and type(first["steps"]) is int and 4 <= first["steps"] <= 40
            and first["steps"] == second["steps"]
            and first["mode"] == "txt2img"
            and second["mode"] == "img2img"
            and first["sha256"] != second["sha256"]
            and second["referenceSHA256"] == first["sha256"]
        ):
            return False
        for name, receipt in zip(PROBE_FILES, (first, second)):
            path = runtime / name
            if not (
                receipt["engine"] == config["engine"]
                and receipt["model"] == config["model"]
                and not path.is_symlink()
                and lii.clean_png(path, lii.SIZES[receipt["size"]]) == path.read_bytes()
                and lii.digest(path) == receipt["sha256"]
            ):
                return False
        return True
    except (OSError, ValueError, KeyError, TypeError, IndexError):
        return False


def installed_runtime(root):
    """Read only a pinned, executable SD 1.5 runtime. Never download."""
    runtime = (root / "current").resolve()
    if not all((runtime / name).is_file() for name in
               ("install.json", "sd-cli", "model.safetensors")):
        raise ValueError("BLOCKED_MISSING_WEIGHTS: local SD 1.5 runtime is missing")
    config = json.loads((runtime / "install.json").read_text())
    if (config.get("revision") != REVISION
            or (platform.system() == "Darwin" and config.get("cpuGuard") != lii.native_guard_fingerprint())
            or config["model"] != lii.DEFAULT_MODEL
            or lii.digest(runtime / "model.safetensors") != config["model"]
            or lii.digest(runtime / "sd-cli") != config["engine"]
            or not os.access(runtime / "sd-cli", os.X_OK)):
        raise ValueError("BLOCKED_RUNTIME: local engine or pinned weights changed")
    return runtime, config


def proof_settings(folder):
    receipt = json.loads((folder / "probe.json").read_text())["receipts"][0]
    return receipt["size"], receipt["steps"]


def copy_proof(source, target, config):
    """Activate only already verified synthetic evidence under the setup lock."""
    if not tested(source, config):
        raise ValueError("BLOCKED_RUNTIME: cached probe artifact read-back failed")
    target.mkdir(mode=0o700, parents=True, exist_ok=True)
    if target.is_symlink():
        raise ValueError("BLOCKED_RUNTIME: invalid probe cache path")
    (target / "probe.json").unlink(missing_ok=True)
    for name in PROBE_FILES:
        _atomic_bytes(target / name, (source / name).read_bytes())
    _atomic_bytes(target / "probe.json", (source / "probe.json").read_bytes())
    if not tested(target, config):
        (target / "probe.json").unlink(missing_ok=True)
        raise ValueError("BLOCKED_RUNTIME: activated probe artifact read-back failed")


def select_probe(runtime, config, production, size=None, steps=None):
    """One active legacy proof, with verified per-setting cache for safe switching."""
    from film.maintenance import Gatekeeper
    current_ok = tested(runtime, config)
    if size is None:
        size, steps = proof_settings(runtime) if current_ok else ("256x320", 4)
    if size not in lii.SIZES or type(steps) is not int or not 4 <= steps <= 40:
        raise ValueError("BLOCKED_RUNTIME: invalid canvas or steps")
    if current_ok:
        current_size, current_steps = proof_settings(runtime)
        if current_size == size and current_steps >= steps:
            return True
    cache = runtime / "probe-cache"
    if cache.is_symlink():
        raise ValueError("BLOCKED_RUNTIME: invalid probe cache path")
    cache.mkdir(mode=0o700, exist_ok=True)
    # Preserve the currently verified proof before switching. A failed larger
    # probe never invalidates the previous active preview.
    if current_ok:
        previous = cache / f"{current_size}-{current_steps}"
        if not tested(previous, config):
            copy_proof(runtime, previous, config)
    for count in range(steps, 41):
        candidate = cache / f"{size}-{count}"
        if not candidate.is_symlink() and tested(candidate, config) and proof_settings(candidate) == (size, count):
            copy_proof(candidate, runtime, config)
            return True
    # Never dispatch unmeasured settings under a smaller observed peak.
    Gatekeeper.lii_cpu_admission(runtime, lii.CPU_CAP_BYTES // 1024**2)
    destination = cache / f"{size}-{steps}"
    if destination.is_symlink():
        raise ValueError("BLOCKED_RUNTIME: invalid probe cache path")
    destination.mkdir(mode=0o700, exist_ok=True)
    print(f"LII · verifying {size}, {steps} steps in two bounded synthetic passes", flush=True)
    probe(runtime, size, steps, production=production, evidence_dir=destination)
    copy_proof(destination, runtime, config)
    return False


def startup_probe(root, *, wait_seconds=60, size=None, steps=None):
    """Native startup only. Reuse verified evidence or run the fixed local probe.

    No project, private input, download, or creative permission is accepted.
    Keep the existing setup/runtime/production leases through final read-back.
    """
    from contextlib import ExitStack
    from film import managed
    from film.maintenance import Gatekeeper
    from film.lii_v1.lii.core import LIIError

    if ((size is None) != (steps is None)) or (size is not None and (size not in lii.SIZES or type(steps) is not int or not 4 <= steps <= 40)):
        return dict(status="blocked", code="BLOCKED_RUNTIME", message="Invalid canvas or step count.")
    target = platform.system() == "Darwin" and platform.machine() == "x86_64" and platform.mac_ver()[0].split(".")[0] == "11"
    if not target:
        return dict(status="blocked", code="UNVERIFIED_ON_MAC", message="Intel Big Sur verification is required.")
    if not root.is_dir():
        return dict(status="blocked", code="BLOCKED_MISSING_WEIGHTS", message="Install the pinned local SD 1.5 weights in Studio's normal build.")
    deadline = time.monotonic() + wait_seconds
    while True:
        with ExitStack() as stack:
            try:
                setup = stack.enter_context((root / "setup.lock").open("a"))
                fcntl.flock(setup, fcntl.LOCK_EX | fcntl.LOCK_NB)
                stack.enter_context(managed.acquire_runtime())
                production = stack.enter_context(managed.acquire_production())
            except (BlockingIOError, ValueError):
                if time.monotonic() >= deadline:
                    return dict(status="blocked", code="LII_RESOURCE", message="Another local render or maintenance is active. Retry verification after it finishes.")
            else:
                try:
                    runtime, config = installed_runtime(root)
                    reused = select_probe(runtime, config, production, size, steps)
                    if not tested(runtime, config):
                        raise ValueError("BLOCKED_RUNTIME: local probe artifact read-back failed")
                    record = json.loads((runtime / "probe.json").read_text())
                    first = record["receipts"][0]
                    digest = Gatekeeper.lii_preview_runtime(
                        {"size": first["size"], "steps": first["steps"]}, runtime, config)
                    return dict(status="ready", code="ARTIFACT_VERIFIED",
                                message="Local CPU character probe verified; Generate requires your approval.",
                                size=first["size"], maxSteps=first["steps"], probeDigest=digest,
                                peakRSSBytes=max(m["peakRSSBytes"] for m in record["execution"]),
                                cpuProfile=record["execution"][0]["cpuProfile"], reused=reused)
                except lii.CpuLimitError as exc:
                    print("LII startup blocked: " + str(exc), file=sys.stderr, flush=True)
                    return dict(status="blocked", code=exc.code, message=str(exc))
                except lii.NativeFailure as exc:
                    print("LII startup worker failed: " + str(exc), file=sys.stderr, flush=True)
                    return dict(status="blocked", code=exc.code, message=str(exc) + " No settings were reduced.")
                except LIIError as exc:
                    print("LII startup blocked: " + str(exc), file=sys.stderr, flush=True)
                    return dict(status="blocked", code=exc.code, message=str(exc))
                except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as exc:
                    message = str(exc)
                    code = next((c for c in ("BLOCKED_MISSING_WEIGHTS", "BLOCKED_RUNTIME")
                                 if message.startswith(c + ":")), "FAILED_LOCAL_PROVIDER_PROBE")
                    print("LII startup incomplete: " + message, file=sys.stderr, flush=True)
                    return dict(status="blocked", code=code,
                                message=message if code != "FAILED_LOCAL_PROVIDER_PROBE" else
                                "Local probe failed. Review the synthetic worker log in Open Logs.")
        time.sleep(min(2, max(0, deadline - time.monotonic())))


def ensure(root, strict=False):
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (root / "setup.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        runtime = (root / "current").resolve()
        cli = runtime / "sd-cli"
        model = runtime / "model.safetensors"
        args = ["--download-sd15"]
        if runtime.exists():
            config = json.loads((runtime / "install.json").read_text())
            good = model.is_file() and lii.digest(model) == config["model"]
            if good:
                args = [str(model), config["model"]]
            elif config["model"] != lii.DEFAULT_MODEL:
                raise ValueError(
                    "Restore the licensed custom checkpoint before rebuilding LII."
                )
            if (
                good
                and config.get("revision") == REVISION
                and (platform.system() != "Darwin" or config.get("cpuGuard") == lii.native_guard_fingerprint())
                and cli.is_file()
                and os.access(cli, os.X_OK)
                and lii.digest(cli) == config["engine"]
            ):
                if strict or not tested(runtime, config):
                    print("LII · exercising text and reference generation", flush=True)
                    probe(runtime)
                else:
                    print(
                        "LII · verified hashes and matching probe receipts", flush=True
                    )
                return
        print("LII · installing and probing local CPU generation", flush=True)
        subprocess.run(["bash", str(HERE / "install-lii.sh"), *args], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--strict", action="store_true")
    parser.add_argument("--startup-probe", action="store_true", help="native startup; local verification only")
    parser.add_argument("--probe-only", action="store_true",
                        help="verify existing local weights and render synthetic character; no downloads")
    parser.add_argument("--size", choices=lii.SIZES)
    parser.add_argument("--steps", type=int, choices=range(4, 41))
    args = parser.parse_args()
    if not (args.probe_only or args.startup_probe) and (args.size is not None or args.steps is not None):
        parser.error("--size and --steps require a local probe")
    if args.startup_probe:
        if args.probe_only or args.strict or ((args.size is None) != (args.steps is None)):
            parser.error("--startup-probe accepts an optional paired size and steps")
        result = startup_probe(lii.ROOT, size=args.size, steps=args.steps)
        print("LII_STARTUP_RESULT " + json.dumps(result, separators=(",", ":")), flush=True)
        sys.exit(0 if result["status"] == "ready" else 1)
    try:
        if args.probe_only:
            if not lii.ROOT.is_dir():
                raise ValueError("BLOCKED_MISSING_WEIGHTS: local SD 1.5 runtime is missing")
            with (lii.ROOT / "setup.lock").open("a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX)
                runtime, _ = installed_runtime(lii.ROOT)
                probe(runtime, args.size or "256x320", args.steps or 4)
        else:
            ensure(lii.ROOT, args.strict)
    except (
        OSError,
        ValueError,
        KeyError,
        TypeError,
        subprocess.SubprocessError,
    ) as exc:
        print(f"LII setup incomplete: {exc}", file=sys.stderr)
        sys.exit(1)
