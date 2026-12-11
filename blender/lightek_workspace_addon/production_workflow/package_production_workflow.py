"""Build the integrated workflow release over Studio 3.4.28 and Bridge 1.2.6."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import stat
import subprocess
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile

BASELINES = {
    "lightek_blender_tools": ((3, 4, 28), "Lightek-Studio-Blender-3.6-Production-Workflow-v3.4.30.zip"),
    "lightek_nevaeh_bridge": ((1, 2, 6), "Lightek-Nevaeh-Bridge-v1.2.8.zip"),
}


def unpack(archive, staging, package):
    with ZipFile(archive) as source:
        for member in source.infolist():
            path = Path(member.filename)
            if not path.parts or path.parts[0] != package or path.is_absolute() or ".." in path.parts:
                raise ValueError(f"Unexpected bundle member: {member.filename}")
            if stat.S_ISLNK(member.external_attr >> 16):
                raise ValueError("Add-on release inputs must contain regular files.")
            source.extract(member, staging)
    registration = (staging / package / "__init__.py").read_text(encoding="utf-8")
    if f'"version": {BASELINES[package][0]}' not in registration:
        raise ValueError(f"Unexpected baseline version for {package}.")


def copy_character_assets(staging, local):
    manifest = json.loads(Path(__file__).with_name("character_cc0.json").read_text(encoding="utf-8"))
    prefix = f"https://raw.githubusercontent.com/makehumancommunity/makehuman/{manifest['upstream_commit']}/"
    target = staging / "lightek_blender_tools" / "character_cc0"
    target.mkdir()
    for name, entry in manifest["files"].items():
        if local:
            payload = (local / name).read_bytes()
        else:
            with urlopen(prefix + entry["upstream_path"], timeout=30) as response:
                payload = response.read(3_000_000)
        if sha256(payload).hexdigest() != entry["sha256"]:
            raise ValueError(f"Asset checksum mismatch: {name}")
        (target / name).write_bytes(payload)
    (target / "asset-source.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--studio", type=Path, required=True)
    parser.add_argument("--bridge", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--character-assets", type=Path, help="Use a local copy of the pinned CC0 assets")
    args = parser.parse_args()
    patch = Path(__file__).with_name("Lightek-Production-Workflow.patch")
    args.output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="lightek-studio-workflow-") as folder:
        staging = Path(folder)
        for package, archive in zip(BASELINES, (args.studio, args.bridge)):
            unpack(archive, staging, package)
        subprocess.run(["git", "apply", "--check", str(patch)], cwd=staging, check=True)
        subprocess.run(["git", "apply", str(patch)], cwd=staging, check=True)
        copy_character_assets(staging, args.character_assets)
        for package, (_, name) in BASELINES.items():
            with ZipFile(args.output / name, "w", compression=ZIP_DEFLATED, compresslevel=6) as output:
                for file in sorted((staging / package).rglob("*")):
                    if file.is_file() and "__pycache__" not in file.parts and file.suffix != ".pyc":
                        output.write(file, file.relative_to(staging).as_posix())


if __name__ == "__main__":
    main()
