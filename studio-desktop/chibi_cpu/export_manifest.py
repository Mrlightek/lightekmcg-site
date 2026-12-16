#!/usr/bin/env python3
"""export_manifest.py - build an import manifest for Lightek's existing asset library from the asset directories.

The asset directories are the source of truth; the manifest is derived and can be rebuilt any time. No database.

  python export_manifest.py                       # writes library/export/manifest.ndjson (one asset per line)
  python export_manifest.py --format json         # writes library/export/manifest.json
  python export_manifest.py --verify              # re-hash every stored file; non-zero exit if anything is missing/corrupt
  python export_manifest.py --since 2026-12-01    # only assets created on/after a date (idempotent import: uuid is content-addressed)

Each manifest record = the asset's full asset.json plus 'base_dir' (library-relative) so an importer can resolve
files.<name>.path. Reruns of an identical request share one uuid; the earliest record per uuid is exported.
"""
from __future__ import annotations
import argparse, json, os, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import assetlib  # noqa: E402
from paths import asset_root


def load_all(library):
    seen, out, bad = {}, [], []
    for f in assetlib.iter_assets(library):
        try:
            meta = json.loads(f.read_text())
        except Exception as e:
            bad.append((str(f), "unreadable asset.json: %s" % e)); continue
        probs = assetlib.validate(meta)
        if probs:
            bad.append((str(f), "; ".join(probs))); continue
        meta["base_dir"] = f.parent.name
        u = meta["uuid"]
        if u not in seen or meta["created_at"] < seen[u]["created_at"]:
            seen[u] = meta
    out = sorted(seen.values(), key=lambda m: (m["created_at"], m["uuid"]))
    return out, bad


def verify(library):
    n_ok = n_bad = 0
    for f in assetlib.iter_assets(library):
        meta = json.loads(f.read_text())
        for name, e in meta["files"].items():
            p = f.parent / e["path"]
            if not p.exists(): print("MISSING %s/%s" % (f.parent.name, e["path"])); n_bad += 1; continue
            if assetlib.sha256_file(p) != e["sha256"]: print("CORRUPT %s/%s" % (f.parent.name, e["path"])); n_bad += 1; continue
            n_ok += 1
        for r in meta["references"]:
            p = f.parent / r["path"]
            if not p.exists() or assetlib.sha256_file(p) != r["sha256"]: print("BAD     %s/%s" % (f.parent.name, r["path"])); n_bad += 1
            else: n_ok += 1
    print("verified files: %d ok, %d bad" % (n_ok, n_bad))
    return 1 if n_bad else 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--library", default=str(asset_root()))
    ap.add_argument("--format", choices=["ndjson", "json"], default="ndjson")
    ap.add_argument("--since"); ap.add_argument("--verify", action="store_true"); ap.add_argument("--out")
    a = ap.parse_args()
    lib = Path(a.library)
    if not lib.is_dir(): print("MISSING library dir", lib); return 2
    if a.verify: return verify(lib)
    metas, bad = load_all(lib)
    if a.since: metas = [m for m in metas if m["created_at"][:10] >= a.since]
    for p, why in bad: print("SKIP   %s: %s" % (p, why))
    out = Path(a.out) if a.out else lib / "export" / ("manifest." + a.format)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(out.suffix + ".tmp")
    with open(tmp, "w") as f:
        if a.format == "ndjson":
            for m in metas: f.write(json.dumps(m, sort_keys=True) + "\n")
        else:
            json.dump({"schema": "lightek.still-manifest/1", "count": len(metas), "assets": metas}, f, indent=1, sort_keys=True)
    os.replace(tmp, out)
    print("OK  %d assets -> %s%s" % (len(metas), out, ("  (%d skipped)" % len(bad)) if bad else ""))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
