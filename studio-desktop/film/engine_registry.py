"""Local engine contracts. Only packaged definitions can select installation adapters."""
import json
import platform
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
REGISTRY = json.loads((HERE/"engine_registry.json").read_text())
COMPONENTS = REGISTRY["components"]
TOOLS = REGISTRY["engines"]
ENGINES = tuple(TOOLS)


def order(components):
    done, visiting = [], set()
    def visit(key):
        if key in done:
            return
        if key in visiting or key not in components:
            raise ValueError("Invalid dependency at "+key)
        visiting.add(key)
        for parent in components[key].get("requires", []):
            visit(parent)
        visiting.remove(key)
        done.append(key)
    for key in components:
        visit(key)
    return done


ORDER = order(COMPONENTS)
if REGISTRY["schema"] != 1 or {v["component"] for v in TOOLS.values()} != set(ORDER):
    raise ValueError("Incomplete film engine registry")


def plan(failed):
    failed = set(failed)
    if failed.difference(TOOLS):
        raise ValueError("Unregistered engine")
    result = []
    for key in ORDER:
        names = [n for n in ENGINES if TOOLS[n]["component"] == key]
        targets = [n for n in names if n in failed]
        if not targets:
            continue
        affected = {key}
        for child in ORDER:
            if affected.intersection(COMPONENTS[child].get("requires", [])):
                affected.add(child)
        result.append(dict(component=key, adapter=COMPONENTS[key]["adapter"], failed=targets,
                           recheck=[n for n in ENGINES if TOOLS[n]["component"] in affected]))
    return result


def machine():
    profile = REGISTRY["profile"]
    version = platform.mac_ver()[0]
    supported = platform.system() == profile["system"] and platform.machine() == profile["machine"]
    if version:
        supported &= int(version.split(".")[0]) >= int(profile["minimumOS"].split(".")[0])
    return dict(system=platform.system(), architecture=platform.machine(), macOS=version,
                freeBytes=shutil.disk_usage(Path.home()).free, profile=profile, compatible=supported)


def diagnostics():
    from film.managed import ROOT, CURRENT
    attempts = []
    for path in (ROOT/"diagnosis.json", ROOT/"last-attempt.json", CURRENT/"verification.json"):
        try:
            data = json.loads(path.read_text())
            checks = data["engines"]
            if path.name=="diagnosis.json" and len(checks)==1 and set(checks).issubset(TOOLS):
                scope = tuple(checks)
            else:
                scope = ENGINES
            failed = [n for n in scope if checks[n]["verified"] is not True]
            if type(data["time"]) not in (float,int):
                continue
            attempts.append(dict(status="failed" if failed else "verified", time=data["time"],
                        operation=data.get("operation","build"),scope=list(scope),
                        failed=failed, plan=plan(failed), total=len(scope),
                        failures={n:str(checks[n].get("reason",""))[:500] for n in failed}))
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            continue
    return max(attempts,key=lambda a:a["time"],default=dict(status="untested",total=len(ENGINES),plan=[]))
