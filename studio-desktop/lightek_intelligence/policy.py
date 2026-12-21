"""Closed workflow settings, telemetry validation, and deterministic scoring."""

from fractions import Fraction
import math
import hashlib
import json
import re
from statistics import median
from types import MappingProxyType


DEFAULT_CONFIG = MappingProxyType({"render_threads": 2, "png_compression": 3})
SETTING_LIMITS = {"render_threads": (1, 4), "png_compression": (1, 6)}
DEFAULT_POLICY = MappingProxyType({"enabled": False, "min_score_delta": 4, "allow_could_branches": False, "allowed": ()})
DIGEST = re.compile(r"[0-9a-f]{64}\Z")
MEASUREMENTS = {
    "frames": (1, 86400), "elapsed_ms": (1, 86400000), "peak_rss_mib": (1, 1048576),
    "failed_frames": (0, 86400),
}
CHECKS = ("pixel_match", "av_match", "continuity_match")


def check(condition, message):
    if not condition:
        raise ValueError(message)


def content_id(data):
    canonical = json.dumps(data, sort_keys=True, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def integer(value, name, low, high):
    check(type(value) is int and low <= value <= high, f"{name} must be an integer from {low} to {high}.")


def configuration(value):
    check(type(value) is dict and value.keys() == SETTING_LIMITS.keys(), "Unknown or missing workflow settings.")
    for name, bounds in SETTING_LIMITS.items():
        integer(value[name], name, *bounds)
    return dict(value)


def auto_policy(value):
    if type(value) is dict and value.keys() == {"enabled", "min_score", "allowed"}:
        integer(value["min_score"], "Minimum auto-merge score", 8, 100)
        value = {"enabled": value["enabled"], "min_score_delta": value["min_score"] / 2,
                 "allow_could_branches": False, "allowed": value["allowed"]}
    check(type(value) is dict and value.keys() == DEFAULT_POLICY.keys(), "Unknown or missing auto-merge policy fields.")
    check(type(value["enabled"]) is bool and type(value["allow_could_branches"]) is bool,
          "Auto-merge flags must be booleans.")
    threshold = value["min_score_delta"]
    check(type(threshold) in (int, float) and 0 <= threshold <= 100 and math.isfinite(threshold),
          "Minimum auto-merge score delta must be from 0 to 100.")
    fields = value["allowed"]
    check(type(fields) in (list, tuple) and all(type(name) is str and name in SETTING_LIMITS for name in fields)
          and len(set(fields)) == len(fields), "Unknown or duplicate auto-merge setting.")
    check(not value["enabled"] or fields, "Opt-in requires at least one allowed setting.")
    return {**value, "allowed": sorted(fields)}


def score_delta(rating):
    """Map the relative performance score onto the contract's centered 0–100 scale."""
    return round(rating["score"] / 2, 5)


def telemetry(report):
    fields = {"version", "platform", "workload_sha256", "engine_set_sha256", "baseline", "candidate"}
    check(type(report) is dict and report.keys() == fields and type(report["version"]) is int and report["version"] == 1,
          "Expected workflow telemetry v1 and its exact fields.")
    check(report["platform"] in ("local-mac", "local-win", "local-linux"), "Unknown telemetry platform.")
    for name in ("workload_sha256", "engine_set_sha256"):
        check(type(report[name]) is str and DIGEST.fullmatch(report[name]), f"{name} must be a SHA-256 digest.")
    frame_counts, sample_counts = set(), set()
    for group in ("baseline", "candidate"):
        side = report[group]
        check(type(side) is dict and side.keys() == {"config", "samples"}, "Invalid telemetry measurement group.")
        configuration(side["config"])
        samples = side["samples"]
        check(type(samples) is list and 3 <= len(samples) <= 15, "Use three to fifteen samples per configuration.")
        sample_counts.add(len(samples))
        for sample in samples:
            check(type(sample) is dict and sample.keys() == set(MEASUREMENTS).union(CHECKS), "Invalid telemetry sample fields.")
            for key, bounds in MEASUREMENTS.items():
                integer(sample[key], key, *bounds)
            for key in CHECKS:
                check(type(sample[key]) is bool, f"{key} must be a boolean.")
            check(sample["failed_frames"] <= sample["frames"], "Failed frames exceed measured frames.")
            frame_counts.add(sample["frames"])
    check(len(frame_counts) == len(sample_counts) == 1, "Compare equal sample counts and the same frame range.")
    return report


def summarize(report):
    """Compute evidence and score before presentation. No environment or clock is consulted."""
    report = telemetry(report)
    baseline = report["baseline"]["samples"]
    candidate = report["candidate"]["samples"]
    base_time, new_time = (median(Fraction(sample["elapsed_ms"], sample["frames"]) for sample in group)
                           for group in (baseline, candidate))
    base_rss, new_rss = (median(Fraction(sample["peak_rss_mib"]) for sample in group) for group in (baseline, candidate))
    time_gain = (1 - new_time / base_time) * 100
    rss_gain = (1 - Fraction(new_rss) / Fraction(base_rss)) * 100
    # Clamp large outliers before weighting, and use raw ratios for hard regression gates.
    def bound(value):
        return max(-100, min(100, value))
    reasons = []
    if any(sample["failed_frames"] or not all(sample[key] for key in CHECKS) for sample in baseline + candidate):
        reasons.append("reference-or-output-check-failed")
    if time_gain < -5:
        reasons.append("elapsed-regression-over-5-percent")
    if rss_gain < -5:
        reasons.append("memory-regression-over-5-percent")
    def side(samples, elapsed, rss):
        return {"ms_per_frame": round(float(elapsed), 4), "rss_mib": float(rss),
                "failed_frames": sum(item["failed_frames"] for item in samples),
                "checks": {key: all(item[key] for item in samples) for key in CHECKS}}

    return {
        "platform": report["platform"], "frames_per_sample": baseline[0]["frames"],
        "samples_per_side": len(baseline), "baseline": side(baseline, base_time, base_rss),
        "candidate": side(candidate, new_time, new_rss),
        "rating": {
            "score": round(float((4 * bound(time_gain) + bound(rss_gain)) / 5), 4),
            "elapsed_gain_percent": round(float(time_gain), 4), "rss_gain_percent": round(float(rss_gain), 4),
            "passed": not reasons, "reasons": reasons, "evidence_sha256": content_id(report),
        },
    }


def evaluate(report):
    """Return the relative score and the existing hard-gate result."""
    return summarize(report)["rating"]


def recommend(report):
    """Suggest bounded changes to benchmark. Suggestions carry no apply authority."""
    baseline = telemetry(report)["baseline"]
    config, samples = baseline["config"], baseline["samples"]
    if any(sample["failed_frames"] or not all(sample[key] for key in CHECKS) for sample in samples):
        return []
    rss = median(sample["peak_rss_mib"] for sample in samples)
    ms = median(sample["elapsed_ms"] / sample["frames"] for sample in samples)
    suggestions = []
    if rss > 2500 and config["render_threads"] > 1:
        suggestions.append({"branch_prefix": "should", "rule": "reduce-memory-pressure",
                            "config": {**config, "render_threads": config["render_threads"] - 1}})
    if ms > 1000 and config["png_compression"] > 1:
        suggestions.append({"branch_prefix": "should", "rule": "reduce-lossless-compression-cost",
                            "config": {**config, "png_compression": config["png_compression"] - 1}})
    if ms > 1000 and rss < 1600 and config["render_threads"] < 4:
        suggestions.append({"branch_prefix": "could", "rule": "benchmark-extra-render-thread",
                            "config": {**config, "render_threads": config["render_threads"] + 1}})
    return suggestions
