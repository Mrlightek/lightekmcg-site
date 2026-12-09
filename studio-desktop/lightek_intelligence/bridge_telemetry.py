"""Normalize bridge acceptance evidence and maintain review-only workflow branches."""

from datetime import datetime, timezone
import json
import re
from pathlib import Path

from .policy import DIGEST, check, content_id
from .university.lab_record import tier, validate

RUBRIC = json.loads((Path(__file__).resolve().parents[1] / "schemas/fixtures/LAB-BRG-302-01.json").read_text())
LIMIT = RUBRIC["thresholds"]
PRESETS = {"wide_24": 24000, "standard_35": 35000, "portrait_85": 85000}
STATES = {"ready", "blender_missing", "addon_missing", "incompatible_version", "bridge_failed", "camera_anchor_mismatch"}
MODES = {"bridge", "standalone"}


def number(value, limit):
    return type(value) is int and 0 <= value <= limit


def telemetry(data):
    check(type(data) is dict and data.keys() == {"version", "readiness", "preset_mode", "cameras", "png",
                                                "roundtrip", "metal", "intel_big_sur"}
          and type(data["version"]) is int and data["version"] == 1
          and data["readiness"] in STATES and data["preset_mode"] in {"draft", "final"}
          and type(data["intel_big_sur"]) is bool, "Invalid bridge acceptance envelope.")
    fields = {"receipt_sha256", "mount_mm", "aim_mdeg", "focal_delta_um", "framing_delta_ppm", "frames"}
    cameras = data["cameras"]
    check(type(cameras) is dict and cameras.keys() <= PRESETS.keys(), "Unknown bridge camera preset.")
    for camera in cameras.values():
        check(type(camera) is dict and camera.keys() == fields
              and type(camera["receipt_sha256"]) is str and DIGEST.fullmatch(camera["receipt_sha256"])
              and all(number(camera[k], 200000000) for k in fields - {"receipt_sha256"})
              and 1 <= camera["frames"] <= 240, "Invalid bridge receipt projection.")
    check(data["png"] is None or (type(data["png"]) is dict and data["png"].keys() == {"frames", "filter_applied", "av_match"}
          and 1 <= data["png"]["frames"] <= 240 and number(data["png"]["frames"], 240)
          and all(type(data["png"][k]) is bool for k in ("filter_applied", "av_match"))), "Invalid PNG evidence.")
    for key in ("roundtrip", "metal"):
        check(type(data[key]) is dict and data[key].keys() <= MODES, "Invalid acceptance mode.")
    check(all(type(flag) is bool for flag in data["roundtrip"].values()), "Invalid round-trip check.")
    for captured in data["metal"].values():
        check(type(captured) is dict and captured.keys() == {"samples", "p95_ms", "max_ms"}
              and all(number(value, 10000) for value in captured.values())
              and 1 <= captured["samples"] <= 300 and 1 <= captured["p95_ms"] <= captured["max_ms"],
              "Invalid Metal sample summary.")
    return data


def outcomes(data):
    data = telemetry(data)
    cameras, png = data["cameras"], data["png"]
    metal = data["metal"]
    complete_gpu = data["intel_big_sur"] and metal.keys() == MODES and all(
        v["samples"] >= LIMIT["minimum_metal_samples"] for v in metal.values())
    return {
        "bridge": data["readiness"] == "ready" and cameras.keys() == PRESETS.keys(),
        "camera": cameras.keys() == PRESETS.keys() and all(
            row["mount_mm"] <= LIMIT["mount_mm"] and row["aim_mdeg"] <= LIMIT["aim_mdeg"]
            and row["focal_delta_um"] <= LIMIT["focal_um"] and row["framing_delta_ppm"] <= LIMIT["framing_ppm"]
            for row in cameras.values()),
        "png": bool(png and png["filter_applied"] and png["av_match"]),
        "roundtrip": data["roundtrip"].keys() == MODES and all(data["roundtrip"].values()),
        "device": complete_gpu and all(v["max_ms"] < LIMIT["stall_ms"] for v in metal.values()),
    }


def findings(data):
    passed = outcomes(data)
    results = []
    if not passed["bridge"]:
        results.append(("should", "bridge-capability", "render_pipeline", "Restore the compatible Blender/add-on pair and recover all preset PNG receipts."))
    if data["readiness"] == "camera_anchor_mismatch" or (data["cameras"] and not passed["camera"]):
        results.append(("should", "camera-parity", "cad_spatial", "Check the camera mount, focal length and anchor sightline against Studio’s CAD projection."))
    if data["png"] is not None and not passed["png"]:
        results.append(("should", "png-handoff", "graphics_lookdev", "Check the evaluated raster filter, PNG frame inventory and H.264/AAC timing."))
    if any(not value for value in data["roundtrip"].values()):
        results.append(("should", "signed-roundtrip", "render_pipeline", "Reopen the edited Signed project and check the timeline export in the affected mode."))
    timings = data["metal"]
    if any(v["max_ms"] >= LIMIT["stall_ms"] for v in timings.values()):
        results.append(("should", "iris-frame-stall", "motion_timing", "Inspect the Metal delivery stall during continuous playback."))
    elif any(v["p95_ms"] > LIMIT["target_p95_ms"] for v in timings.values()):
        results.append(("could", "iris-frame-budget", "motion_timing", "Benchmark viewport quality against the p95 frame budget."))
    return results


def ingest(store, data):
    proposal = findings(data)
    digest = content_id(data)
    with store.write():
        existing = {r["branch"] for r in projected(store)}
        snapshot = store.main()["commit"]
        for prefix, slug, role, note in proposal:
            name = f"{prefix}/{slug}-{digest[:12]}"
            if name not in existing:
                store.event({"kind": "bridge-finding", "branch": name, "snapshot": snapshot, "role": role,
                             "note": note, "evidence_sha256": digest, "evidence": data})
    return [row for row in projected(store) if row["evidence_sha256"] == digest]


def projected(store):
    rows = {}
    for revision, raw in store.db.execute("SELECT revision, payload FROM events ORDER BY revision"):
        row = json.loads(raw)
        if row["kind"] == "bridge-reset":
            if row["branch"] in rows:
                rows[row["branch"]]["reset"] = True
        elif row["kind"] == "bridge-finding":
            data, digest = row["evidence"], row["evidence_sha256"]
            check(content_id(telemetry(data)) == digest, "Bridge evidence digest mismatch.")
            expected = {f"{prefix}/{slug}-{digest[:12]}": (role, note)
                        for prefix, slug, role, note in findings(data)}
            check(expected.get(row["branch"]) == (row["role"], row["note"]), "Bridge branch routing mismatch.")
            store.snapshot(row["snapshot"])
            rows[row["branch"]] = {**row, "revision": revision, "reset": False}
    return list(rows.values())


def reset(store, branch, snapshot):
    with store.write():
        row = next((item for item in projected(store) if item["branch"] == branch and not item["reset"]), None)
        check(row is not None and row["snapshot"] == snapshot, "Reset requires the finding’s original main snapshot.")
        store.snapshot(snapshot)
        store.event({"kind": "bridge-reset", "branch": branch, "snapshot": snapshot})


def lab_record(data, candidate, branches=(), *, recorded_at=None):
    passed = outcomes(data)
    alias = candidate == RUBRIC["engine_candidate"]
    check(alias or (type(candidate) is str and re.fullmatch(r"(?:engine-)?[a-f0-9]{32}", candidate)),
          "Use an opaque 32-hex learner reference or engine_li_001.")
    learner = "engine-" + content_id(candidate)[:32] if alias else candidate
    engine = learner.startswith("engine-")
    checks = [{"name": row["name"], "score": row["points"] if passed[row["id"]] else 0,
               "max_score": row["points"], "passed": passed[row["id"]]} for row in RUBRIC["checks"]]
    score = sum(row["score"] for row in checks)
    threshold = RUBRIC["mastery_threshold"]
    evidence_id = content_id(data)
    receipt = content_id({"lab": RUBRIC["id"], "learner": learner, "evidence": data})
    recorded = {branch["branch"]: branch for branch in branches}
    branch_rows = []
    for prefix, slug, _, note in findings(data):
        name = f"{prefix}/{slug}-{evidence_id[:12]}"
        branch = recorded.get(name)
        status = ("deferred" if branch["reset"] else "active") if branch is not None else "recommended"
        branch_rows.append({"branch_name": name, "branch_type": prefix, "focus": note,
                            "target_ref": RUBRIC["id"].lower(), "status": status})
    recorded_at = recorded_at or datetime.now(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")
    record = {"schema_version": "1.0.0", "recorded_at": recorded_at, "learner_ref": learner,
              "track": "intelligence_systems" if engine else "pipeline_systems",
              "course_id": "intelligence" if engine else RUBRIC["course_id"], "module_id": RUBRIC["module_id"],
              "lab": {"lab_id": RUBRIC["id"].lower(), "title": RUBRIC["title"],
                      "preset_mode": data["preset_mode"], "passed": score >= threshold and all(passed.values()), "checks": checks},
              "mastery": {"score": score, "threshold": threshold, "level": tier(score), "previous_score": 0, "delta": score},
              "branches": branch_rows,
              "credential_ledger": {"entry_id": receipt, "target_branch": "main", "status": "pending",
                                    "credential_id": None, "verified_hash": receipt}}
    return validate(record)
