"""Deterministic SME voice contracts and formatting for scored workflow proposals."""

from dataclasses import dataclass
from types import MappingProxyType

from .policy import score_delta


@dataclass(frozen=True)
class Voice:
    title: str
    pass_label: str
    primary_check: str
    follow_up: tuple


VOICES = MappingProxyType({
    "graphics": Voice(
        "Graphics & look-dev", "Decoded-frame parity", "pixel_match",
        ("Inspect edge halos and alpha mattes on transparent edges.",
         "Check color banding and tone/LUT drift, then compare proxy and full-res texture and mask resolution."),
    ),
    "cad": Voice(
        "CAD & scene", "Scene continuity parity", "continuity_match",
        ("Check camera sightlines and clearance through the shot.",
         "Inspect continuity anchors, mesh density, rig stability and spatial constraints in the scene."),
    ),
    "motion": Voice(
        "Motion & timing", "Audio/video output parity", "av_match",
        ("Scrub easing curves, frame holds, beat-sync snap and transition pacing.",
         "Check the feel of [FX: ...] and [PHYS: ...] beats at the cut points."),
    ),
    "render": Voice(
        "Render & pipeline", "Frame, audio and continuity gates", "all",
        ("Check chunk frame ranges, retry counts, disk writes and CPU saturation on a production render.",
         "Measure Draft and Final separately, and sample worker balance across local-mac, local-win and local-linux."),
    ),
})

SETTINGS = MappingProxyType({"render_threads": "Blender render threads", "png_compression": "Lossless PNG compression level"})
GATE_TEXT = MappingProxyType({
    "already-merged": "Already merged into main.",
    "stale-base": "Proposal is stale. Benchmark a new branch against current main.",
    "benchmark-failed": "Benchmark failed a workflow acceptance gate.",
    "auto-disabled": "Auto-merge is off.",
    "experimental": "Experimental could/ proposals require manual merge unless could-branch auto-merge is enabled.",
    "scope": "Proposal changes a setting outside the auto-merge allowlist.",
    "threshold": "Proposal score is below the auto-merge threshold.",
    "runtime": "Auto-merge evidence must match this platform and verified engine set.",
    "manual-evidence": "Idle auto-merge accepts only locally collected benchmarks.",
})


def settings_diff(base, candidate):
    return [{"setting": name, "before": base[name], "after": candidate[name]}
            for name in SETTINGS if base[name] != candidate[name]]


def _status(checks, key):
    passed = all(checks.values()) if key == "all" else checks[key]
    return "pass" if passed else "fail"


def format_report(summary, diff, voice_id):
    """Render a validated store projection. No telemetry sampling or decisions occur here."""
    if not isinstance(voice_id, str) or voice_id not in VOICES:
        raise ValueError("Choose an SME voice profile.")
    voice = VOICES[voice_id]
    branch = summary["branch"]
    path, rating = branch["name"], summary["rating"]
    left, right = summary["baseline"], summary["candidate"]
    category = "What should be better" if path.startswith("should/") else "What could be better"
    lines = [
        f"{voice.title} · {category}",
        f"{path} → main",
        f"Score delta {score_delta(rating):+.5g} points against the benchmark baseline",
        "",
        "Workflow diff",
    ]
    lines.extend(f"{SETTINGS[item['setting']]}  {item['before']} → {item['after']}" for item in diff)
    outcomes = {"pixel_match": "Decoded pixels", "av_match": "A/V output", "continuity_match": "Continuity"}
    lines.extend([
        "",
        f"Measured on {summary['platform']} · {summary['samples_per_side']} samples per side · "
        f"{summary['frames_per_sample']} frames per sample",
        f"Median elapsed  {left['ms_per_frame']:g} → {right['ms_per_frame']:g} ms/frame "
        f"({rating['elapsed_gain_percent']:+.2f}% gain)",
        f"Median peak RSS  {left['rss_mib']:g} → {right['rss_mib']:g} MiB ({rating['rss_gain_percent']:+.2f}% gain)",
        f"Failed frames across samples  {left['failed_frames']} → {right['failed_frames']}",
        f"{voice.pass_label}  {_status(left['checks'], voice.primary_check)} → "
        f"{_status(right['checks'], voice.primary_check)}",
    ])
    for name, label in outcomes.items():
        if not left["checks"][name] or not right["checks"][name]:
            lines.append(f"{label}  {_status(left['checks'], name)} → {_status(right['checks'], name)}")
    lines.extend(["", "Review separately", *voice.follow_up, "", "Merge and restore"])
    actions = summary["actions"]
    for action, label in (("manual", "Manual merge"), ("auto", "Opt-in auto-merge"),
                          ("idle_auto", "Idle scheduler")):
        reasons = actions[action]
        lines.append(label + " available" if not reasons else label + " blocked · " + " ".join(
            GATE_TEXT[reason] for reason in reasons))
    if branch["merged_commit"]:
        lines.append(f"Recorded {branch['merge_kind']} commit {branch['merged_commit']} · {branch['status']}")
        lines.append(f"Restore the pre-merge snapshot with rollback {branch['restore_commit']}")
    else:
        lines.append(f"Branch base {branch['base_commit']}")
    if branch["main_restores"]:
        lines.append(f"Current main restores snapshot {branch['main_restores']}")
    lines.append(f"Current main {branch['main_commit']}")
    return {"version": 1, "voice": voice_id, "title": voice.title, "category": category,
            **summary, "diff": diff, "follow_up": list(voice.follow_up), "text": "\n".join(lines)}
