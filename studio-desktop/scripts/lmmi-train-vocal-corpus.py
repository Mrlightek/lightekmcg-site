#!/usr/bin/env python3
"""Offline, speaker-independent prosody estimation; no waveform retrieval."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import wave
import numpy as np

LANGUAGES = {"en-TT", "en-JM", "en-DM", "ht-native", "jam-native", "kweyol-dm-native"}
PHONE = re.compile(r"[A-Z]{1,12}")
FEATURES = ("bias", "position", "position_squared", "stress", "initial", "final")
TARGETS = ("log_duration_ms", "relative_pitch_start_st", "relative_pitch_end_st", "relative_energy_db")

def checked_file(root, name, digest):
    p = (root / name).resolve()
    if not p.is_relative_to(root) or not p.is_file():
        raise ValueError("Corpus path outside root or missing")
    if not re.fullmatch(r"[a-f0-9]{64}", digest) or hashlib.sha256(p.read_bytes()).hexdigest() != digest:
        raise ValueError("Corpus hash mismatch")
    return p

def read_pcm(path):
    with wave.open(str(path), "rb") as w:
        rate = w.getframerate()
        if w.getnchannels() != 1 or w.getsampwidth() != 2 or not 8000 <= rate <= 48000 or w.getnframes() > rate * 60:
            raise ValueError("Expected mono PCM16, 8–48 kHz, at most 60 seconds")
        return np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(float) / 32768, rate

def pitch(x, rate):
    # Search periodicity after removing DC; return missing on unvoiced frames.
    x = x - np.mean(x)
    if len(x) < rate * .025 or np.sqrt(np.mean(x*x)) < .005:
        return None
    lo, hi = int(rate / 400), min(int(rate / 65), len(x)//2)
    if hi <= lo + 2:
        return None
    corr = np.array([np.dot(x[:-lag], x[lag:]) /
        max(1e-12, np.linalg.norm(x[:-lag])*np.linalg.norm(x[lag:])) for lag in range(lo, hi+1)])
    peaks = [i for i in range(1, len(corr)-1) if corr[i] >= corr[i-1] and corr[i] > corr[i+1]]
    if not peaks:
        return None
    peak = max(corr[i] for i in peaks)
    if peak < .65:
        return None
    lag = lo + next(i for i in peaks if corr[i] >= max(.65, .9*peak))
    return rate / lag

def features(position, stress, initial, final):
    return [1., position, position*position, stress / 2., float(initial), float(final)]

def observations(clip, path):
    samples, rate = read_pcm(path)
    phones = clip["phones"]
    if not phones or len(phones) > 500 or clip.get("alignment") != "reviewed":
        raise ValueError("Reviewed, timed phoneme alignment required")
    rows, previous = [], 0
    for i, p in enumerate(phones):
        phone, start, end, stress = (p[k] for k in ("phone", "start_ms", "end_ms", "stress"))
        if not PHONE.fullmatch(phone) or stress not in (0,1,2) or not previous <= start < end <= len(samples)*1000/rate or not 15 <= end-start <= 2000:
            raise ValueError("Invalid phoneme alignment")
        previous = end
        if phone == "REST":
            continue
        x = samples[round(start*rate/1000):round(end*rate/1000)]
        window = min(len(x), round(rate*.045))
        f0a, f0b = pitch(x[:window],rate), pitch(x[-window:],rate)
        energy = 20*math.log10(max(1e-5, np.sqrt(np.mean(x*x))))
        rows.append((phone, features(i/max(1,len(phones)-1),stress,i==0,i==len(phones)-1),
                     [math.log(end-start), f0a, f0b, energy]))
    if not rows:
        raise ValueError("No speech phones")
    f0s = [v for _,_,y in rows for v in y[1:3] if v is not None]
    ref = np.median(f0s) if f0s else None
    energy_ref = np.median([y[3] for _,_,y in rows])
    for phone, x, y in rows:
        yield phone, x, [y[0], *[12*math.log2(v/ref) if v and ref else None for v in y[1:3]], y[3]-energy_ref]

def fit(manifest_path):
    root = manifest_path.resolve().parent
    m = json.loads(manifest_path.read_text())
    if m.get("version") != 1 or m.get("evidence") not in ("reviewed_speech", "synthetic_fixture"):
        raise ValueError("Unknown corpus manifest")
    sources, seen, groups, rows = {}, set(), {}, {}
    for s in m["sources"]:
        if s["id"] in sources or s.get("commercial_training_reviewed") is not True or s.get("identity_policy") != "pooled_no_imitation" or not s.get("reviewer") or not s.get("license") or not s.get("url"):
            raise ValueError("Source requires explicit documented training review")
        checked_file(root,s["notice_path"],s["notice_sha256"])
        sources[s["id"]] = {**s, "notice": (root / s["notice_path"]).read_text()}
    for c in m["clips"]:
        if c["source"] not in sources or c["language"] not in LANGUAGES or c["split"] not in ("train","test") or not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", c["speaker_group"]):
            raise ValueError("Invalid clip provenance")
        g, split = c["speaker_group"],c["split"]
        if g in groups and groups[g] != split:
            raise ValueError("Speaker leakage across split")
        groups[g] = split
        path = checked_file(root,c["path"],c["sha256"])
        if c["sha256"] in seen:
            raise ValueError("Duplicate recording")
        seen.add(c["sha256"])
        for phone,x,y in observations(c,path):
            rows.setdefault((c["language"],phone),[]).append((split,g,x,y))
    models = {}
    for (language,phone), data in sorted(rows.items()):
        train = [r for r in data if r[0]=="train"]
        test = [r for r in data if r[0]=="test"]
        if len({r[1] for r in train}) < 3 or not test:
            continue
        coeffs, metrics = {}, {}
        for j,name in enumerate(TARGETS):
            t = [r for r in train if r[3][j] is not None]
            h = [r for r in test if r[3][j] is not None]
            if len({r[1] for r in t}) < 3 or not h:
                continue
            X, Y = np.array([r[2] for r in t]), np.array([r[3][j] for r in t])
            # Each anonymous speaker gets equal total weight.
            counts = {g:sum(r[1]==g for r in t) for g in {r[1] for r in t}}
            W = np.array([1/counts[r[1]] for r in t])
            reg = np.diag([1e-6,.3,.3,.3,.3,.3])
            beta = np.linalg.solve(X.T @ (W[:,None]*X) + reg, X.T @ (W*Y))
            Xh, Yh = np.array([r[2] for r in h]), np.array([r[3][j] for r in h])
            coeffs[name] = beta.tolist()
            metrics[name] = {"n":len(h),"mae":float(np.mean(abs(Xh@beta-Yh))),
                             "constant_baseline_mae":float(np.mean(abs(np.average(Y,weights=W)-Yh)))}
        if coeffs:
            models.setdefault(language,{})[phone] = {"coefficients":coeffs,"heldout":metrics}
    if not models:
        raise ValueError("No supported phones: require three training speakers and a held-out speaker")
    return {"version":1,"kind":"lmmi-pooled-prosody","evidence":m["evidence"],
            "features":FEATURES,"targets":TARGETS,"models":models,
            "corpus_sha256":hashlib.sha256(manifest_path.read_bytes()).hexdigest(),
            "source_notices":[{"id":s["id"],"url":s["url"],"license":s["license"],"notice_sha256":s["notice_sha256"],"notice":s["notice"]} for s in sources.values()],
            "acceptance":"research_only"}

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("output",type=Path)
    args = parser.parse_args()
    result = fit(args.manifest)
    args.output.write_text(json.dumps(result,indent=2,allow_nan=False)+"\n")
