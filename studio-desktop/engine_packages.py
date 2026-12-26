"""Build and stage reproducible Studio engine packages pinned by digest."""

import argparse
import hashlib
from io import BytesIO
import json
from pathlib import Path
import re
import shutil
import sys
from zipfile import BadZipFile, ZIP_STORED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
REGISTRY = ROOT / "engines" / "registry.json"
LOCK = ROOT / "engines" / "engines.lock.json"
NAME = re.compile(r"[a-z][a-z0-9-]*\Z")
VERSION = re.compile(r"(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\Z")
PATH = re.compile(r"(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*/)*[a-zA-Z0-9_][a-zA-Z0-9_.-]*\Z")
DIGEST = re.compile(r"[0-9a-f]{64}\Z")


def check(condition, message):
    if not condition:
        raise ValueError(message)


def canonical(value):
    return (json.dumps(value, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")


def digest(value):
    return hashlib.sha256(value).hexdigest()


def registry():
    data = json.loads(REGISTRY.read_bytes())
    check(data.keys() == {"version", "engines"} and type(data["version"]) is int and data["version"] == 1,
          "Unknown engine registry version.")
    engines = data["engines"]
    paths = set()
    for name, engine in engines.items():
        check(NAME.fullmatch(name) and engine.keys() == {"version", "requires", "files"}
              and VERSION.fullmatch(engine["version"]), "Invalid engine declaration.")
        for required, major in engine["requires"].items():
            check(required in engines and type(major) is int and int(engines[required]["version"].split(".")[0]) == major,
                  f"{name} requires {required} major version {major}.")
        for path in engine["files"]:
            check(PATH.fullmatch(path) and path.casefold() not in paths
                  and all(not part.endswith(".") for part in path.split("/")), f"Invalid or duplicate engine path {path}.")
            paths.add(path.casefold())

    complete = set()

    def visit(name, active):
        if name not in complete:
            check(name not in active, "Engine dependencies contain a cycle.")
            for child in engines[name]["requires"]:
                visit(child, active | {name})
            complete.add(name)

    for name in engines:
        visit(name, set())
    return engines


def archive(name, engine):
    members = {}
    for path in engine["files"]:
        source = ROOT / path
        check(source.resolve() == source, f"Engine source cannot use symlinks: {path}.")
        members[path] = source.read_bytes()
    members["engine.json"] = canonical({"id": name, **engine})
    buffer = BytesIO()
    with ZipFile(buffer, "w", compression=ZIP_STORED) as package:
        for path, contents in sorted(members.items()):
            info = ZipInfo(path, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (0o100755 if path.endswith((".sh", ".command")) else 0o100644) << 16
            package.writestr(info, contents)
    return buffer.getvalue()


def pin(name, engine, payload):
    return {"version": engine["version"], "archive": f'{name}-{engine["version"]}.zip', "sha256": digest(payload)}


def read_lock(engines):
    lock = json.loads(LOCK.read_bytes())
    check(lock.keys() == {"version", "engines"} and type(lock["version"]) is int and lock["version"] == 1
          and lock["engines"].keys() == engines.keys(), "Engine lock and declarations differ.")
    for name, engine in engines.items():
        item = lock["engines"][name]
        check(item.keys() == {"version", "archive", "sha256"} and item["version"] == engine["version"]
              and item["archive"] == f'{name}-{engine["version"]}.zip' and DIGEST.fullmatch(item["sha256"]),
              f"Invalid lock for {name}.")
    return lock


def source_packages(engines):
    return {name: archive(name, engine) for name, engine in engines.items()}


def verified_packages(engines, cache=None):
    lock = read_lock(engines)
    packages = {}
    for name, engine in engines.items():
        item = lock["engines"][name]
        data = archive(name, engine) if cache is None else (cache / item["archive"]).read_bytes()
        check(digest(data) == item["sha256"], f"{name} {item['version']} does not match its engine lock.")
        with ZipFile(BytesIO(data)) as zipfile:
            names = zipfile.namelist()
            check(len(names) == len(engine["files"]) + 1 and set(names) == set(engine["files"]) | {"engine.json"}
                  and json.loads(zipfile.read("engine.json")) == {"id": name, **engine}, f"Invalid archive layout for {name}.")
            packages[name] = {path: zipfile.read(path) for path in engine["files"]}
    return lock, packages


def stage(destination, engines, cache=None):
    lock, packages = verified_packages(engines, cache)
    destination = destination.resolve()
    members = {path: content for package in packages.values() for path, content in package.items()}
    # Verify ownership before writing. The host stages into a fresh resources directory.
    for relative in [*members, "engines/registry.json", "engines/engines.lock.json"]:
        path = destination / relative
        check(path.resolve() == path and not path.exists(), f"Engine staging destination must be fresh: {relative}.")
    for relative, content in members.items():
        path = destination / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        if relative.endswith((".sh", ".command")):
            path.chmod(0o755)
    metadata = destination / "engines"
    metadata.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(REGISTRY, metadata / REGISTRY.name)
    shutil.copyfile(LOCK, metadata / LOCK.name)
    return digest(canonical(lock))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("lock")
    commands.add_parser("build").add_argument("directory", type=Path)
    commands.add_parser("verify").add_argument("--cache", type=Path)
    install = commands.add_parser("stage")
    install.add_argument("destination", type=Path)
    install.add_argument("--cache", type=Path)
    source = commands.add_parser("stage-host-assets")
    source.add_argument("destination", type=Path)
    args = parser.parse_args()
    try:
        engines = registry()
        if args.command == "lock":
            old = json.loads(LOCK.read_bytes())["engines"] if LOCK.exists() else {}
            pins = {name: pin(name, engines[name], payload) for name, payload in source_packages(engines).items()}
            for name, item in pins.items():
                if name in old and old[name]["sha256"] != item["sha256"]:
                    previous = tuple(map(int, old[name]["version"].split(".")))
                    updated = tuple(map(int, item["version"].split(".")))
                    check(updated > previous, f"Bump {name}'s version before locking changed bytes.")
            LOCK.write_bytes(json.dumps({"version": 1, "engines": pins}, sort_keys=True, indent=2).encode() + b"\n")
        elif args.command == "build":
            lock, _ = verified_packages(engines)
            args.directory.mkdir(parents=True, exist_ok=True)
            for name, payload in source_packages(engines).items():
                item = lock["engines"][name]
                check(digest(payload) == item["sha256"], f"{name} sources changed during build.")
                target = args.directory / item["archive"]
                check(not target.exists() or target.read_bytes() == payload, f"Release archive already exists: {target.name}.")
                target.write_bytes(payload)
        elif args.command == "verify":
            lock, _ = verified_packages(engines, args.cache)
            print(digest(canonical(lock)))
        elif args.command == "stage":
            print(stage(args.destination, engines, args.cache))
        else:
            owned = {path for engine in engines.values() for path in engine["files"]}
            owned.update({"engines/registry.json", "engines/engines.lock.json"})
            for directory in ("web", "schemas", "engines"):
                for source in sorted((ROOT / directory).rglob("*")):
                    relative = source.relative_to(ROOT).as_posix()
                    if source.is_file() and relative not in owned and relative not in {"web/blender-setup.mjs", "web/character-tools.mjs"}:
                        destination = args.destination / relative
                        destination.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copyfile(source, destination)
    except (ValueError, OSError, KeyError, TypeError, BadZipFile) as exc:
        print(f"Engine packages: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
