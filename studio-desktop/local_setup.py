"""Opt-in per-user installation and capability probes for Studio dialogue tools."""
from functools import lru_cache
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile
from threading import Lock, Thread
import urllib.request
from zipfile import ZipFile

SHERPA_VERSION = "1.12.39"
INTEL_MAC_SHERPA_VERSION = "1.12.35"
INTEL_MAC_RUNTIME = "onnxruntime-1.23.2-macos11-x86_64.tar.gz"
INTEL_MAC_LIBRARY = "libonnxruntime.1.23.2.dylib"
INTEL_MAC_RUNTIME_UNAVAILABLE = (
    "Pocket TTS needs the Big Sur-compatible Intel runtime for this version of macOS. "
    "This Studio build is missing that runtime. Stock voices are available."
)
RHUBARB_PACKAGES = {
    # The upstream 1.14.0 Mac executable requires macOS 13.7.
    "darwin": ("1.13.0", "macOS", "2d25c0ad89c0435d864a0f9ddb9d44757def8bf354b86be28eb3b5e7e9d78f62"),
    "linux": ("1.14.0", "Linux", "a9a9074862cff47b2d59b8bf399a678a3b0b74f9452ad6ad94cb292913dd8667"),
}
POCKET_ARCHIVE = "sherpa-onnx-pocket-tts-int8-2026-01-26.tar.bz2"
POCKET_SHA = "f4da7c7bd465f7b91e89191487fe90504396a51d6f0bcf94d0787633e2657293"
POCKET_FILES = {
    "lm_flow": "lm_flow.int8.onnx", "lm_main": "lm_main.int8.onnx", "encoder": "encoder.onnx",
    "decoder": "decoder.int8.onnx", "text_conditioner": "text_conditioner.onnx",
    "vocab_json": "vocab.json", "token_scores_json": "token_scores.json",
}
LOCK = Lock()
JOBS = {}
PROBE = "import numpy; import sherpa_onnx as s; assert hasattr(s, 'OfflineTtsPocketModelConfig')"


def directory():
    if os.environ.get("LIGHTEK_STUDIO_TOOLS"):
        return Path(os.environ["LIGHTEK_STUDIO_TOOLS"]).expanduser().absolute()
    if sys.platform == "darwin":
        return Path.home() / "Library/Application Support/Lightek Studio/Local Tools"
    root = os.environ.get("LOCALAPPDATA" if os.name == "nt" else "XDG_DATA_HOME")
    return (Path(root) if root else Path.home() / ".local/share") / "lightek-studio/tools"


def check(args, timeout=25, env=None):
    return subprocess.run([str(arg) for arg in args], capture_output=True, text=True, errors="replace",
                          timeout=timeout, env=env)


@lru_cache(maxsize=8)
def rhubarb_works(path):
    try:
        probe = check([path, "--version"], timeout=5)
        return probe.returncode == 0 and "rhubarb" in (probe.stdout + probe.stderr).lower()
    except (OSError, subprocess.TimeoutExpired):
        return False


def rhubarb_folder():
    return "rhubarb-" + RHUBARB_PACKAGES.get(sys.platform, ("unsupported",))[0]


def rhubarb(system):
    candidates = [os.environ.get("LIGHTEK_RHUBARB"), directory() / rhubarb_folder() / "rhubarb", system]
    for candidate in candidates:
        if candidate and rhubarb_works(str(candidate)):
            return str(candidate)
    return None


def venv_python(root):
    return root / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def needs_intel_mac_runtime():
    if sys.platform != "darwin" or platform.machine() != "x86_64":
        return False
    version = platform.mac_ver()[0]
    return bool(version) and tuple(map(int, version.split(".")[:2])) < (15, 5)


def intel_mac_runtime_archive():
    root = Path(__file__).resolve().parent
    for folder in (root / "dependencies", root / "macos/voice-runtime"):
        archive = folder / INTEL_MAC_RUNTIME
        if archive.is_file() and archive.with_suffix(".gz.sha256").is_file():
            return archive
    return None


def pocket_folder():
    if needs_intel_mac_runtime():
        return "pocket-" + INTEL_MAC_SHERPA_VERSION + "-intel-mac"
    return "pocket-" + SHERPA_VERSION


@lru_cache(maxsize=8)
def pocket_runtime_works(python):
    try:
        return check([python, "-I", "-c", PROBE], timeout=5).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def pocket():
    models = os.environ.get("LIGHTEK_POCKET_MODELS")
    python = os.environ.get("LIGHTEK_VOICE_PYTHON")
    candidates = [(python or sys.executable, Path(models))] if models else []
    for name in dict.fromkeys((pocket_folder(), "pocket-" + SHERPA_VERSION)):
        root = directory() / name
        candidates.append((str(venv_python(root / "runtime")), root / "models"))
    for executable, folder in candidates:
        if all((folder / name).is_file() and (folder / name).stat().st_size > 0 for name in POCKET_FILES.values()):
            if pocket_runtime_works(executable):
                return executable, folder
    return None


def status(rhubarb_path, worker_present):
    with LOCK:
        jobs = {key: value.copy() for key, value in JOBS.items()}
    pocket_ready = bool(worker_present and pocket())
    pocket_unavailable = needs_intel_mac_runtime() and intel_mac_runtime_archive() is None
    pocket_status = {"ready": pocket_ready, "installable": bool(worker_present and not pocket_unavailable),
                     **jobs.get("pocket", {})}
    if worker_present and pocket_unavailable and not pocket_ready:
        pocket_status["message"] = INTEL_MAC_RUNTIME_UNAVAILABLE
    return {
        "firstRun": sys.platform == "darwin" and not (directory() / "setup-seen").is_file(),
        "rhubarb": {"ready": bool(rhubarb(rhubarb_path)), "installable": sys.platform in RHUBARB_PACKAGES,
                    **jobs.get("rhubarb", {})},
        "pocket": pocket_status,
    }


def download(url, destination, expected, limit):
    digest = hashlib.sha256()
    total = 0
    with urllib.request.urlopen(url, timeout=45) as source, destination.open("wb") as out:
        while chunk := source.read(1024 * 1024):
            total += len(chunk)
            if total > limit:
                raise ValueError("The dependency download exceeds its size limit.")
            digest.update(chunk)
            out.write(chunk)
    if digest.hexdigest() != expected:
        raise ValueError("The dependency download failed SHA-256 verification.")


def install_rhubarb(workspace, target):
    version, platform, digest = RHUBARB_PACKAGES[sys.platform]
    name = "Rhubarb-Lip-Sync-" + version + "-" + platform
    archive = workspace / "rhubarb.zip"
    download("https://github.com/DanielSWolf/rhubarb-lip-sync/releases/download/v" + version + "/" + name + ".zip",
             archive, digest, 125_000_000)
    target.mkdir()
    with ZipFile(archive) as package:
        for member in package.infolist():
            components = Path(member.filename).parts
            if (not components or components[0] != name or ".." in components or member.is_dir()
                    or len(components) < 2 or components[1] not in ("rhubarb", "res", "LICENSE.md")):
                continue
            out = target.joinpath(*components[1:])
            out.parent.mkdir(parents=True, exist_ok=True)
            with package.open(member) as source, out.open("wb") as output:
                shutil.copyfileobj(source, output)
    binary = target / "rhubarb"
    binary.chmod(0o700)
    if not (target / "res/sphinx/cmudict-en-us.dict").is_file() or not rhubarb_works(str(binary)):
        raise ValueError("The Rhubarb binary or speech resources could not run on this Mac.")


def setup_failure(stage, result):
    path = directory() / "pocket-setup.log"
    try:
        with open(path, "w", encoding="utf-8", opener=lambda file, flags: os.open(file, flags, 0o600)) as log:
            log.write(f"{stage}\n{result.stdout[-8000:]}\n{result.stderr[-8000:]}\n")
    except OSError:
        return ValueError(stage)
    return ValueError(stage + f" Details: {path}")


def install_intel_mac_library(python, runtime, archive):
    digest = hashlib.sha256()
    with archive.open("rb") as source:
        while chunk := source.read(1024 * 1024):
            digest.update(chunk)
    if digest.hexdigest() != archive.with_suffix(".gz.sha256").read_text(encoding="ascii").strip():
        raise ValueError("The Intel Pocket TTS runtime failed SHA-256 verification.")

    result = check([python, "-I", "-c", "import sysconfig; print(sysconfig.get_path('purelib'))"])
    if result.returncode:
        raise setup_failure("Studio could not locate the Pocket TTS package.", result)
    lib_dir = (Path(result.stdout.strip()) / "sherpa_onnx/lib").resolve()
    if not lib_dir.is_relative_to(runtime.resolve()) or not (lib_dir / INTEL_MAC_LIBRARY).is_file():
        raise ValueError("Studio could not find the expected Intel Pocket TTS library.")
    if (lib_dir / INTEL_MAC_LIBRARY).is_symlink():
        raise ValueError("The Intel Pocket TTS library has an unexpected layout.")
    with tarfile.open(archive, "r:gz") as package:
        member = package.getmember("./" + INTEL_MAC_LIBRARY)
        if not member.isfile() or not 0 < member.size < 100_000_000:
            raise ValueError("The Intel Pocket TTS archive has an invalid library.")
        with package.extractfile(member) as source, (lib_dir / INTEL_MAC_LIBRARY).open("wb") as output:
            shutil.copyfileobj(source, output)
    alias = lib_dir / "libonnxruntime.dylib"
    alias.unlink(missing_ok=True)
    alias.symlink_to(INTEL_MAC_LIBRARY)


def install_pocket(workspace, target):
    intel_mac = needs_intel_mac_runtime()
    intel_runtime = intel_mac_runtime_archive() if intel_mac else None
    if intel_mac and intel_runtime is None:
        raise ValueError(INTEL_MAC_RUNTIME_UNAVAILABLE)
    sherpa_version = INTEL_MAC_SHERPA_VERSION if intel_mac else SHERPA_VERSION
    runtime = target / "runtime"
    result = check([sys.executable, "-I", "-m", "venv", runtime], timeout=100)
    if result.returncode:
        raise setup_failure("Python could not create the isolated Pocket TTS environment.", result)
    python = venv_python(runtime)
    numpy = "1.26.4" if sys.version_info < (3, 13) else ("2.2.6" if sys.version_info < (3, 14) else "2.3.5")
    result = check([python, "-I", "-m", "pip", "--isolated", "install", "--disable-pip-version-check",
                    "--only-binary=:all:", "--index-url", "https://pypi.org/simple", "--no-deps",
                    "numpy==" + numpy, "sherpa-onnx==" + sherpa_version, "sherpa-onnx-core==" + sherpa_version],
                   timeout=480)
    if result.returncode:
        raise setup_failure("Pocket TTS could not install its Python packages.", result)
    if intel_runtime:
        install_intel_mac_library(python, runtime, intel_runtime)
    result = check([python, "-I", "-c", PROBE], timeout=10)
    if result.returncode:
        raise setup_failure("macOS could not load the Pocket TTS runtime." if sys.platform == "darwin" else
                            "Studio could not load the Pocket TTS runtime.", result)
    archive = workspace / "pocket.tar.bz2"
    download("https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/" + POCKET_ARCHIVE,
             archive, POCKET_SHA, 300_000_000)
    models = target / "models"
    models.mkdir(parents=True)
    accepted = {*POCKET_FILES.values(), "LICENSE", "LICENSE.txt", "README.md"}
    with tarfile.open(archive, "r:bz2") as package:
        for member in package:
            name = Path(member.name).name
            if member.isfile() and name in accepted and len(Path(member.name).parts) == 2:
                with package.extractfile(member) as source, (models / name).open("wb") as out:
                    shutil.copyfileobj(source, out)
    if not all((models / name).is_file() for name in POCKET_FILES.values()):
        raise ValueError("The Pocket TTS archive is missing model components.")
    verify = ("import json,sys,sherpa_onnx as s; "
              "p=s.OfflineTtsPocketModelConfig(**json.loads(sys.argv[1])); "
              "s.OfflineTts(s.OfflineTtsConfig(model=s.OfflineTtsModelConfig(pocket=p,num_threads=1,provider='cpu')))")
    result = check([python, "-I", "-c", verify, json.dumps({key: str(models / name) for key, name in POCKET_FILES.items()})],
                   timeout=120)
    if result.returncode:
        raise setup_failure("Pocket TTS could not open the downloaded model on this computer.", result)


def dismiss():
    root = directory()
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    (root / "setup-seen").touch(mode=0o600)


def install(which, worker_present):
    if which not in ("rhubarb", "pocket") or (which == "rhubarb" and sys.platform not in RHUBARB_PACKAGES):
        raise ValueError("This dependency installer is unavailable on this platform.")
    if which == "pocket" and not worker_present:
        raise ValueError("The Studio reference voice worker is missing.")
    if which == "pocket" and needs_intel_mac_runtime() and not intel_mac_runtime_archive():
        raise ValueError(INTEL_MAC_RUNTIME_UNAVAILABLE)
    with LOCK:
        if JOBS.get(which, {}).get("state") == "installing":
            return
        JOBS[which] = {"state": "installing"}

    def task():
        try:
            root = directory()
            root.mkdir(mode=0o700, parents=True, exist_ok=True)
            name = rhubarb_folder() if which == "rhubarb" else pocket_folder()
            installer = install_rhubarb if which == "rhubarb" else install_pocket
            with tempfile.TemporaryDirectory(dir=root, prefix=".setup-") as folder:
                workspace = Path(folder)
                staged = workspace / name
                installer(workspace, staged)
                final = root / name
                backup = workspace / "previous"
                if final.exists():
                    final.replace(backup)
                try:
                    staged.replace(final)
                except OSError:
                    if backup.exists():
                        backup.replace(final)
                    raise
            rhubarb_works.cache_clear()
            pocket_runtime_works.cache_clear()
            result = {"state": "complete"}
        except (OSError, ValueError, subprocess.TimeoutExpired, tarfile.TarError, KeyError) as error:
            result = {"state": "failed", "message": str(error)}
        with LOCK:
            JOBS[which] = result

    Thread(target=task, daemon=True).start()
