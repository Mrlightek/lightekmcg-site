#!/usr/bin/env python3
"""fetch_models.py - verified, local-only model setup. Stdlib only (py>=3.8). Downloads happen only when YOU run this.

  python fetch_models.py list
  python fetch_models.py inspect  [ids...]       read live license + file list + sha256 from Hugging Face, download nothing
  python fetch_models.py download [ids...] --accept-licenses
  python fetch_models.py convert                 sd15 -> q8_0 GGUF, CLIP-H -> f16 (uses bin/sd-cli), reports time + peak RSS
  python fetch_models.py verify                  re-hash everything against models/models.lock.json

Verification: Hugging Face's API (?blobs=true) reports each LFS file's size and sha256. The download is hashed and
must match that value (and the pinned sha256 in models.json where one exists). Anything the API cannot confirm is
reported, not silently accepted. Licence strings are read live from the model card at download time and appended
to models/LICENSES.txt. This is not legal advice; OpenRAIL licences carry use-based restrictions, read them.
"""
from __future__ import annotations
import argparse, hashlib, json, os, shutil, sys, time, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MANIFEST = json.loads((ROOT / "models.json").read_text())
LOCK = ROOT / "models" / "models.lock.json"
HF = "https://huggingface.co"
UA = {"User-Agent": "chibi_cpu/1.0 (local model fetch)"}


def components():
    out = {}
    for group in ("base", "accelerator", "identity"):
        for k, v in MANIFEST[group].items():
            out[k] = v
    return out


def api(repo, revision=None):
    url = "%s/api/models/%s%s?blobs=true" % (HF, repo, "/revision/" + revision if revision else "")
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return json.load(r)


def license_of(info):
    card = info.get("cardData") or {}
    lic = card.get("license")
    if not lic:
        lic = next((t.split(":", 1)[1] for t in info.get("tags", []) if t.startswith("license:")), None)
    return {"license": lic, "license_name": card.get("license_name"), "license_link": card.get("license_link")}


def find_file(info, wanted):
    sib = {s["rfilename"]: s for s in info.get("siblings", [])}
    if wanted in sib:
        return sib[wanted], None
    cands = sorted(n for n in sib if n.endswith(".safetensors"))
    return None, cands


def sha256_file(path, label=""):
    h, size, t0 = hashlib.sha256(), Path(path).stat().st_size, time.time()
    with open(path, "rb") as f:
        done = 0
        for chunk in iter(lambda: f.read(8 << 20), b""):
            h.update(chunk); done += len(chunk)
            if label and size > (256 << 20) and int(done / size * 20) != int((done - len(chunk)) / size * 20):
                print("  hashing %s %d%%" % (label, done * 100 // size), flush=True)
    return h.hexdigest()


def download(url, dest, expect_size):
    dest = Path(dest); dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_suffix(dest.suffix + ".part")
    have = part.stat().st_size if part.exists() else 0
    req = urllib.request.Request(url, headers=dict(UA, **({"Range": "bytes=%d-" % have} if have else {})))
    with urllib.request.urlopen(req, timeout=60) as r:
        if have and r.status != 206:
            have = 0
        mode = "ab" if have else "wb"
        total = expect_size or 0
        t0, last = time.time(), -1
        with open(part, mode) as f:
            done = have
            while True:
                b = r.read(4 << 20)
                if not b: break
                f.write(b); done += len(b)
                pct = int(done * 100 / total) if total else 0
                if pct // 5 != last // 5:
                    print("  %s %d%%  %.1f MiB/s" % (dest.name, pct, (done - have) / 1048576 / max(1, time.time() - t0)), flush=True); last = pct
    if expect_size and part.stat().st_size != expect_size:
        raise RuntimeError("size mismatch for %s: got %d, HF reports %d (delete the .part to restart)" % (dest.name, part.stat().st_size, expect_size))
    part.rename(dest)


def load_lock():
    return json.loads(LOCK.read_text()) if LOCK.exists() else {}


def cmd_list(a):
    for k, v in components().items():
        dest = ROOT / v["dest"]
        print("%-28s %-8s %-28s %s" % (k, ("%.2f GB" % v["approx_gb"]), v.get("license", "?"), "OK" if dest.exists() else "MISSING"))


def cmd_inspect(a):
    ok = True
    for k in (a.ids or components()):
        v = components()[k]
        try:
            info = api(v["repo"], v.get("revision"))
        except Exception as e:
            print("FAIL  %s: cannot reach Hugging Face (%s)" % (k, e)); ok = False; continue
        f, cands = find_file(info, v["file"])
        lic = license_of(info)
        print("%s\n  repo=%s  revision=%s\n  licence (live card)=%s  name=%s  link=%s\n  manifest licence (from memory, unverified)=%s"
              % (k, v["repo"], info.get("sha", "?")[:12], lic["license"], lic["license_name"], lic["license_link"], v.get("license")))
        if f:
            print("  file OK %s  size=%s  sha256=%s" % (f["rfilename"], f.get("size"), (f.get("lfs") or {}).get("sha256", "n/a")))
        else:
            ok = False; print("  file MISSING %s; .safetensors in repo: %s" % (v["file"], cands))
    return 0 if ok else 1


def cmd_download(a):
    if not a.accept_licenses:
        print("Refusing to download without --accept-licenses. Run `inspect` first and read each licence."); return 2
    lock, ids = load_lock(), (a.ids or [k for k in components()])
    for k in ids:
        v = components()[k]; dest = ROOT / v["dest"]
        info = api(v["repo"], v.get("revision")); f, cands = find_file(info, v["file"])
        if not f:
            print("FAIL %s: %s not in repo. Candidates: %s" % (k, v["file"], cands)); return 1
        lfs = (f.get("lfs") or {}); want = lfs.get("sha256"); size = f.get("size")
        need = (size or 0) * 2
        if shutil.disk_usage(str(ROOT)).free < need:
            print("FAIL %s: need ~%.1f GB free" % (k, need / 1e9)); return 1
        if not dest.exists():
            rev = v.get("revision") or info.get("sha")
            print("downloading %s (%.2f GB) from %s@%s" % (k, (size or 0) / 1e9, v["repo"], rev[:12]))
            download("%s/%s/resolve/%s/%s" % (HF, v["repo"], rev, v["file"]), dest, size)
        got = sha256_file(dest, k)
        pinned = v.get("sha256")
        status = []
        if want: status.append("HF-lfs " + ("match" if got == want else "MISMATCH"))
        if pinned: status.append("pinned " + ("match" if got == pinned else "MISMATCH"))
        if not want and not pinned: status.append("no reference hash available (recorded in lock only)")
        bad = (want and got != want) or (pinned and got != pinned)
        print("%s %s  sha256=%s  [%s]" % ("FAIL" if bad else "OK  ", k, got[:16] + "...", ", ".join(status)))
        if bad:
            print("  refusing to keep a file that does not match; deleting"); dest.unlink(); return 1
        lock[k] = {"path": v["dest"], "sha256": got, "size": dest.stat().st_size, "repo": v["repo"],
                   "revision": v.get("revision") or info.get("sha"), "licence_live": license_of(info),
                   "verified_against": [s for s in ("hf_lfs" if want else None, "pinned" if pinned else None) if s]}
        LOCK.parent.mkdir(parents=True, exist_ok=True); LOCK.write_text(json.dumps(lock, indent=2))
        with open(ROOT / "models" / "LICENSES.txt", "a") as lf:
            lf.write("%s  %s  %s@%s  licence=%s  %s\n" % (time.strftime("%Y-%m-%d"), k, v["repo"], lock[k]["revision"][:12],
                     lock[k]["licence_live"]["license"], lock[k]["licence_live"]["license_link"] or ""))
    return 0


def cmd_convert(a):
    sys.path.insert(0, str(ROOT)); import still
    if not still.SD_CLI.exists():
        print("MISSING bin/sd-cli (run bootstrap.sh)"); return 2
    jobs = [("sd15 -> q8_0 GGUF", "models/checkpoints/v1-5-pruned-emaonly.safetensors", "models/checkpoints/sd15.q8_0.gguf", "q8_0"),
            ("CLIP-H  -> f16", "models/clip_vision/clip_vision_h.safetensors", "models/clip_vision/clip_vision_h.f16.safetensors", "f16")]
    for label, src, dst, typ in jobs:
        if not (ROOT / src).exists(): print("MISSING %s (download first)" % src); continue
        if (ROOT / dst).exists() and not a.force: print("OK      %s already exists" % dst); continue
        (ROOT / "work").mkdir(exist_ok=True)
        cmd = [str(still.SD_CLI), "-M", "convert", "-m", src, "-o", dst, "--type", typ]
        rc, wall, cpu, rss = still.run_measured(cmd, str(ROOT), str(ROOT / "work" / ("convert_" + typ + ".log")))
        size = (ROOT / dst).stat().st_size / 2**30 if (ROOT / dst).exists() else 0
        if rc == 0 and size:
            dj = ROOT / "models" / "derived.json"
            d = json.loads(dj.read_text()) if dj.exists() else {}
            bi = ROOT / "bin" / "BUILD_INFO.json"
            d[dst] = {"source_path": src, "source_sha256": sha256_file(ROOT / src), "type": typ,
                      "tool": "sd-cli -M convert", "tool_commit": (json.loads(bi.read_text()).get("commit") if bi.exists() else None),
                      "converted_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "wall_seconds": wall, "peak_rss_mib": rss}
            dj.write_text(json.dumps(d, indent=2))
        print("%s %s  rc=%s  %.0fs wall  peak RSS %.0f MiB  output %.2f GiB" % ("OK  " if rc == 0 and size else "FAIL", label, rc, wall, rss, size))
    return 0


def cmd_verify(a):
    lock, bad = load_lock(), 0
    if not lock: print("no models/models.lock.json yet (run download)"); return 1
    for k, e in lock.items():
        p = ROOT / e["path"]
        if not p.exists(): print("MISSING", e["path"]); bad += 1; continue
        ok = sha256_file(p, k) == e["sha256"]; print("%-4s %s" % ("OK" if ok else "FAIL", e["path"])); bad += (not ok)
    return 1 if bad else 0


def main():
    ap = argparse.ArgumentParser(); sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list")
    for n in ("inspect", "download"):
        p = sub.add_parser(n); p.add_argument("ids", nargs="*")
        if n == "download": p.add_argument("--accept-licenses", action="store_true")
    c = sub.add_parser("convert"); c.add_argument("--force", action="store_true")
    sub.add_parser("verify")
    a = ap.parse_args()
    return {"list": cmd_list, "inspect": cmd_inspect, "download": cmd_download, "convert": cmd_convert, "verify": cmd_verify}[a.cmd](a) or 0


if __name__ == "__main__":
    sys.exit(main())
