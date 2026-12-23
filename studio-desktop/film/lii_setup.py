"""Build-time LII provisioning. Reuse a verified runtime across app builds."""

import argparse
import fcntl
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import tempfile

from film import lii

HERE = Path(__file__).resolve().parent
REVISION = "addada676a2a1f23b49c69ad416185b72b74084d"


def probe(runtime):
    request = dict(
        prompt="a blue ceramic bowl on a wooden table", size="256x320", steps=4, seed=42
    )
    print("LII 1/2 · generating a CPU preview", flush=True)
    first = lii.generate(request, runtime)
    print("LII 2/2 · using that preview as a reference", flush=True)
    second = lii.generate(dict(request, reference=first["art"]), runtime)
    receipts = [first["receipt"], second["receipt"]]
    if receipts[0]["sha256"] == receipts[1]["sha256"]:
        raise ValueError("LII returned identical probe images")
    evidence = dict(
        platform=platform.platform(),
        adapter=lii.digest(HERE / "lii.py"),
        receipts=receipts,
    )
    with tempfile.NamedTemporaryFile(mode="w", dir=runtime, delete=False) as f:
        json.dump(evidence, f)
    os.replace(f.name, runtime / "probe.json")


def tested(runtime, config):
    try:
        record = json.loads((runtime / "probe.json").read_text())
        first, second = record["receipts"]
        return (
            record["platform"] == platform.platform()
            and record["adapter"] == lii.digest(HERE / "lii.py")
            and first["mode"] == "txt2img"
            and second["mode"] == "img2img"
            and first["sha256"] != second["sha256"]
            and all(
                r["engine"] == config["engine"]
                and r["model"] == config["model"]
                and len(r["sha256"]) == 64
                for r in (first, second)
            )
        )
    except (OSError, ValueError, KeyError, TypeError):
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
    try:
        ensure(lii.ROOT, parser.parse_args().strict)
    except (
        OSError,
        ValueError,
        KeyError,
        TypeError,
        subprocess.CalledProcessError,
    ) as exc:
        print(f"LII setup incomplete: {exc}", file=sys.stderr)
        sys.exit(1)
