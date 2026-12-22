#!/usr/bin/env python3
"""Reference checker for the LPI spec package. Tests the DOCUMENTS and reference rule semantics, not Studio runtime."""

import json, sys, math
from jsonschema import Draft202012Validator as V
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import lom_lpi

D = sys.argv[1] if len(sys.argv) > 1 else lom_lpi.ROOT
L = lambda n: json.load(open(f"{D}/{n}"))
S = L("lpi_schema_v1.0.0.json")
CAP = L("lpi_capability_registry_v1.0.0.json")
LIB = L("lpi_library_registry_v1.0.0.json")
REC = L("lpi_workflow_recipes_v1.0.0.json")
STD = L("lpi_quality_standards_v1.0.0.json")
HW = L("lpi_hardware_profiles_v1.0.0.json")
REN = L("lpi_render_profiles_v1.0.0.json")
REL = L("lpi_relationship_registry_v1.0.0.json")
T = L("lpi_validation_tests_v1.0.0.json")
V.check_schema(S)


def sv(typ):
    return V({"$schema": S["$schema"], "$defs": S["$defs"], "$ref": f"#/$defs/{typ}"})


def cycle(g):
    state = {}

    def visit(n):
        if state.get(n) == 1:
            return True
        if state.get(n) == 2:
            return False
        state[n] = 1
        if any(visit(m) for m in g.get(n, [])):
            return True
        state[n] = 2
        return False

    return any(visit(n) for n in list(g))


def stale(g, changed):
    out = set(changed)
    while True:
        add = {n for n, deps in g.items() if n not in out and out & set(deps)}
        if not add:
            return sorted(out)
        out |= add


OPS = {"<=": lambda a, b: a <= b, ">=": lambda a, b: a >= b, "==": lambda a, b: a == b}


def rule(name, i):
    if name == "frames":
        return math.floor(i["t"] * i["num"] / i["den"] + 0.5)
    if name == "delivery":
        for k in ("width", "height", "fps", "codec"):
            if k in i["locked"] and i["locked"][k] != i["offered"].get(k):
                return (
                    "degraded_accepted"
                    if i.get("acceptedBy") and k in i.get("waived", [])
                    else "blocked"
                )
        return "ok"
    if name == "shot_contract":
        if (
            i["fps"] != 24
            or not (2 <= i["width"] <= 8192 and 2 <= i["height"] <= 8192)
            or not (1 <= i["frames"] <= 86400)
        ):
            return "unrepresentable_v1"
        return "ok"
    if name == "admit":
        if i["estimateMiB"] is None or i["ceilingMiB"] is None:
            return "probe_required"
        return "admit" if i["estimateMiB"] <= i["ceilingMiB"] else "block"
    if name == "storage":
        if i["free"] is None:
            return "probe_required"
        return "ok" if i["free"] >= i["need"] * 1.25 else "block"
    if name == "select":
        c = [x for x in i["candidates"] if not x["blocked"] and not x.get("degraded")]
        if not c:
            return None
        inf = float("inf")
        return sorted(
            c,
            key=lambda x: (
                -round(x["score"], 6),
                -x["verified"],
                x["mem"] if x["mem"] is not None else inf,
                x["sec"] if x["sec"] is not None else inf,
                x["id"],
            ),
        )[0]["id"]
    if name == "score":
        w = i["weights"]
        tot = sum(w.values())
        vals = i["values"]
        score = sum(w[k] * (vals[k] if vals.get(k) is not None else 0.5) for k in w) / tot
        conf = sum(w[k] for k in w if vals.get(k) is not None) / tot
        return [round(score, 4), round(conf, 4)]
    if name == "approval":
        if i["render"] != "succeeded":
            return "not_approvable"
        r = i["results"]
        if any(x == "fail" for x in r):
            return "rejected"
        if not r or any(x in ("not_run", "needs_review") for x in r) or not i.get("approver"):
            return "pending"
        return "approved" if i["approvedHash"] == i["hash"] else "pending"
    if name == "publish":
        ok = (
            i["approvalHash"] == i["hash"]
            and i["rights"] == "granted"
            and i["grantChannel"] == i["channel"]
            and i["today"] <= i["expires"]
        )
        return "allow" if ok else "deny"
    if name == "reuse":
        ok = (
            i["storedKey"] == i["key"]
            and i["storedHash"] == i["actualHash"]
            and i["decodes"]
            and i["platform"] == i["cachePlatform"]
        )
        return "reuse" if ok else "rebuild"
    if name == "resume":
        return [
            len([f for f in range(i["total"]) if f in set(i["valid"])]),
            len([f for f in range(i["total"]) if f not in set(i["valid"])]),
        ]
    if name == "invalidate":
        return stale(i["graph"], i["changed"])
    if name == "cycle":
        return cycle(i["graph"])
    if name == "gate":
        s = next(x for x in STD["standards"] if x["id"] == i["standard"])
        if i["value"] is None:
            return s["onMissing"]
        return "pass" if OPS[s["operator"]](i["value"], s["threshold"]) else "fail"
    if name == "transition":
        return i["to"] in REL["transitions"].get(i["from"], [])
    if name == "zup_mm_to_lom_m":
        x, y, z = i["p"]
        return [x / 1000, z / 1000, -y / 1000]
    raise ValueError(name)


caps = {c["id"] for c in CAP["capabilities"]}
libs = {l["id"] for l in LIB["libraries"]}
stds = {s["id"] for s in STD["standards"]}
renders = set(REN["qualityTiers"])
deliv = set(REN["delivery"])
recs = {r["id"]: r for r in REC["recipes"]}


def graph(r):
    return {s["key"]: s["after"] for s in r["stages"]}


def xref(kind):
    bad = []
    if kind == "capability_providers":
        bad = [p for c in CAP["capabilities"] for p in c["providers"] if p not in libs]
    if kind == "stage_capabilities":
        bad = [
            s["capability"] for r in recs.values() for s in r["stages"] if s["capability"] not in caps
        ]
    if kind == "stage_gates":
        bad = [g for r in recs.values() for s in r["stages"] for g in s["gates"] if g not in stds]
    if kind == "profiles":
        bad = [
            x
            for r in recs.values()
            for x in [r["renderProfile"]] + r["deliveryProfiles"]
            if x and x not in renders | deliv
        ]
    if kind == "domains_covered":
        bad = sorted(
            set(S["x-meta"]["domain_types"])
            - {c["domain"] for c in CAP["capabilities"]}
            - set(T["domainsWithoutCapability"])
        )
    if kind == "families_covered":
        bad = sorted(set(T["requiredFamilies"]) - {r["family"] for r in recs.values()})
    if kind == "engines_registered":
        bad = [] if sum(l["registeredEngine"] for l in LIB["libraries"]) == 14 else ["count"]
    if kind == "no_verified_libraries":
        bad = [l["id"] for l in LIB["libraries"] if l["status"]["verification"] == "verified"]
    if kind == "unique_ids":
        ids = [
            x["id"]
            for x in CAP["capabilities"]
            + LIB["libraries"]
            + REC["recipes"]
            + STD["standards"]
            + HW["profiles"]
        ]
        bad = [x for x in set(ids) if ids.count(x) > 1]
    if kind == "library_requires_acyclic":
        deps = lom_lpi.library_graph(lom_lpi.index(LIB["libraries"]))
        bad = ["cycle"] if cycle(deps) else []
    return not bad


def run(c):
    k = c["kind"]
    if k == "schema":
        return "valid" if sv(c["type"]).is_valid(c["input"]) else "invalid"
    if k == "rule":
        return rule(c["rule"], c["input"])
    if k == "recipe":
        r = recs[c["input"]]
        keys = [s["key"] for s in r["stages"]]
        ok = (
            sv("Recipe").is_valid(r)
            and len(set(keys)) == len(keys)
            and all(a in keys for s in r["stages"] for a in s["after"])
            and not cycle(graph(r))
        )
        return "valid" if ok else "invalid"
    if k == "xref":
        return xref(c["input"])


if __name__ == "__main__":
    fails = []
    for c in T["cases"]:
        try:
            got = run(c)
        except Exception as e:
            got = f"error {e!r}"
        if got != c["expect"]:
            fails.append((c["id"], c["expect"], got))
    extra = []
    for name, typ, items in [
        ("caps", "Capability", CAP["capabilities"]),
        ("libs", "Library", LIB["libraries"]),
        ("recipes", "Recipe", REC["recipes"]),
    ]:
        for x in items:
            e = list(sv(typ).iter_errors(x))
            if e:
                extra.append((name, x["id"], e[0].message[:150]))
    for e in S["examples"]:
        if not V(S).is_valid(e):
            extra.append(("example", e["id"], ""))
    by = {}
    for c in T["cases"]:
        by[c["kind"]] = by.get(c["kind"], 0) + 1
    print("cases", len(T["cases"]), by, "| failed", len(fails), "| registry/example errors", len(extra))
    for f in fails[:15] + extra[:15]:
        print(" ", f)
    sys.exit(bool(fails or extra))
