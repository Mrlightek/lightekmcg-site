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


def probe(runtime, size="256x320", steps=4):
    """Provisioning-only synthetic probe; never takes private user input."""
    if size not in lii.SIZES or type(steps) is not int or not 4 <= steps <= 40:
        raise ValueError("Invalid local probe dimensions or steps")
    # Invalidate earlier evidence before attempting a new run.
    (runtime / "probe.json").unlink(missing_ok=True)
    for name in (*PROBE_FILES, "probe-worker.log"):
        (runtime / name).unlink(missing_ok=True)
    # Log only the fixed synthetic probe; never enable this for user photos.
    diagnostics = runtime / "probe-worker.log"
    print(f"LII · synthetic worker log: {diagnostics}", flush=True)
    limit = lii.verify_cpu_limit()
    host = host_observation(runtime)
    request = dict(
        prompt="original stylized Caribbean woman character, teal blouse, gold earrings, expressive eyes, illustrated character portrait",
        size=size, steps=steps, seed=42
    )
    measured = [{}, {}]
    print("LII 1/2 · generating a synthetic character on CPU", flush=True)
    first = lii.generate(request, runtime, _measurement=measured[0], _diagnostics=diagnostics)
    print("LII 2/2 · restyling the synthetic character reference on CPU", flush=True)
    second = lii.generate(dict(request, reference=first["art"]), runtime, _measurement=measured[1], _diagnostics=diagnostics)
    receipts = [_probe_artifact(runtime / name, result, mode, size)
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
    _atomic_bytes(runtime / "probe.json", json.dumps(evidence, indent=2).encode())
    config = json.loads((runtime / "install.json").read_text())
    if not tested(runtime, config):
        (runtime / "probe.json").unlink(missing_ok=True)
        raise ValueError("Local character probe failed final read-back")
    print("LII · verified synthetic character artifact receipts:", flush=True)
    for name, receipt, measurement in zip(PROBE_FILES, receipts, measured):
        print(f"  {runtime / name} SHA256={receipt['sha256']} "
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
            and limit["oversizedMappingRejected"] is True
            and len(execution) == 2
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
    parser.add_argument("--probe-only", action="store_true",
                        help="verify existing local weights and render synthetic character; no downloads")
    parser.add_argument("--size", choices=lii.SIZES, default="256x320")
    parser.add_argument("--steps", type=int, choices=range(4, 41), default=4)
    args = parser.parse_args()
    if not args.probe_only and (args.size != "256x320" or args.steps != 4):
        parser.error("--size and --steps require --probe-only")
    try:
        if args.probe_only:
            if not lii.ROOT.is_dir():
                raise ValueError("BLOCKED_MISSING_WEIGHTS: local SD 1.5 runtime is missing")
            with (lii.ROOT / "setup.lock").open("a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX)
                runtime = (lii.ROOT / "current").resolve()
                if not all((runtime / name).is_file() for name in
                           ("install.json", "sd-cli", "model.safetensors")):
                    raise ValueError("BLOCKED_MISSING_WEIGHTS: local SD 1.5 runtime is missing")
                config = json.loads((runtime / "install.json").read_text())
                if (config.get("revision") != REVISION
                        or config["model"] != lii.DEFAULT_MODEL
                        or lii.digest(runtime / "model.safetensors") != config["model"]
                        or lii.digest(runtime / "sd-cli") != config["engine"]
                        or not os.access(runtime / "sd-cli", os.X_OK)):
                    raise ValueError("BLOCKED_RUNTIME: local engine or pinned weights changed")
                probe(runtime, args.size, args.steps)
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
