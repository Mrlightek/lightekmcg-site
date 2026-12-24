#!/usr/bin/env python3
"""Private, offline scoring of blind human listening trials (not an admission gate).

Manifest and responses are JSON arrays. Keep the reference manifest private until
listeners submit their transcripts and ratings. No automatic rating or ASR.
"""
import argparse
import json
import re
import statistics
import unicodedata
from collections import defaultdict

RATINGS = ("intelligibility", "naturalness", "regional_credibility", "continuity")


def tokenise(text):
    # Case and punctuation vary between listeners; diacritics remain meaningful.
    text = unicodedata.normalize("NFC", text).casefold().replace("’", "'")
    return re.findall(r"[^\W_]+(?:'[^\W_]+)*", text, flags=re.UNICODE)


def edits(ref, hyp):
    row = list(range(len(hyp) + 1))
    for i, word in enumerate(ref, 1):
        nxt = [i]
        for j, heard in enumerate(hyp, 1):
            nxt.append(min(row[j] + 1, nxt[-1] + 1, row[j - 1] + (word != heard)))
        row = nxt
    return row[-1]


def identifier(value):
    return isinstance(value, str) and bool(re.fullmatch(r"[A-Za-z0-9_-]{1,80}", value))


def score(manifest, responses):
    if not isinstance(manifest, list) or not manifest or not isinstance(responses, list):
        raise ValueError("Expected nonempty manifest and response arrays")
    trials, groups = {}, defaultdict(list)
    prompts = set()
    for trial in manifest:
        keys = {"trial_id", "variety", "voice", "condition", "prompt_id", "references"}
        if not isinstance(trial, dict) or set(trial) != keys:
            raise ValueError("Invalid manifest trial fields")
        tid = trial["trial_id"]
        labels = [trial[k] for k in ("variety", "voice", "condition", "prompt_id")]
        refs = trial["references"]
        if not identifier(tid) or tid in trials or not all(map(identifier, labels)):
            raise ValueError("Invalid or duplicate trial identifier")
        if not isinstance(refs, list) or not refs or not all(isinstance(r, str) and tokenise(r) for r in refs):
            raise ValueError("Each trial requires nonempty reviewed reference text")
        group, prompt = tuple(labels[:3]), labels[3]
        if (group, prompt) in prompts:
            raise ValueError("Duplicate prompt within voice/condition")
        prompts.add((group, prompt))
        trials[tid] = trial
        groups[group].append(tid)
    observations = defaultdict(dict)
    for row in responses:
        if not isinstance(row, dict) or set(row) != {"trial_id", "listener_id", "transcript", *RATINGS}:
            raise ValueError("Invalid listening response fields")
        tid, listener = row["trial_id"], row["listener_id"]
        if not identifier(tid) or tid not in trials or not identifier(listener) or listener in observations[tid]:
            raise ValueError("Unknown trial or duplicate/invalid listener")
        if not isinstance(row["transcript"], str) or any(type(row[k]) is not int or not 1 <= row[k] <= 5 for k in RATINGS):
            raise ValueError("Use text transcript and integer ratings from 1 to 5")
        hyp = tokenise(row["transcript"])
        # Explicit variants must be frozen before the trial, never added after scoring.
        options = [(edits(ref, hyp), len(ref)) for ref in map(tokenise, trials[tid]["references"])]
        err, count = min(options, key=lambda p: (p[0] / p[1], p[0], -p[1]))
        observations[tid][listener] = (err, count, {k: row[k] for k in RATINGS})

    results = []
    for (variety, voice, condition), ids in sorted(groups.items()):
        # Only listeners who rated every prompt count towards the pilot threshold.
        common = set.intersection(*(set(observations[t]) for t in ids))
        per_listener = []
        for listener in sorted(common):
            rows = [observations[t][listener] for t in ids]
            err, words = sum(r[0] for r in rows), sum(r[1] for r in rows)
            per_listener.append({"wer": err / words, **{k: statistics.median(r[2][k] for r in rows) for k in RATINGS}})
        metrics = {k: statistics.median(x[k] for x in per_listener) if per_listener else None
                   for k in ("wer", *RATINGS)}
        enough = len(ids) >= 3 and len(common) >= 5
        meets = enough and metrics["wer"] <= 0.10 and metrics["naturalness"] >= 4 and metrics["regional_credibility"] >= 4
        results.append(dict(variety=variety, voice=voice, condition=condition, prompts=len(ids),
                            complete_listeners=len(common), ratings_per_trial={t:len(observations[t]) for t in ids},
                            median_listener_metrics=metrics,
                            pilot_status="meets_proposed_scores" if meets else ("below_proposed_scores" if enough else "insufficient_evidence")))
    return {"groups": results, "founder_approval": "not_evaluated",
            "human_provenance": "not_verified_by_scorer",
            "release_authorized": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("private_manifest")
    parser.add_argument("responses")
    args = parser.parse_args()
    with open(args.private_manifest, encoding="utf-8") as f:
        manifest = json.load(f)
    with open(args.responses, encoding="utf-8") as f:
        responses = json.load(f)
    print(json.dumps(score(manifest, responses), indent=2, ensure_ascii=False, allow_nan=False))


if __name__ == "__main__":
    main()
