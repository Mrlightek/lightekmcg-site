"""sysinfo.py - actual CPU instruction support + RAM, for build flags and run reports. Stdlib only (py>=3.8)."""
from __future__ import annotations
import os, platform, re, subprocess, sys

WANT = ["sse4_2", "avx", "avx2", "fma", "f16c", "bmi2", "avx512f"]


def _sh(*cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=10).stdout.strip()
    except Exception:
        return ""


def cpu_features():
    """Return {'brand':..., 'flags': {name: bool}} read from the OS (sysctl on macOS, /proc/cpuinfo on Linux)."""
    brand, raw = platform.processor() or "", ""
    if sys.platform == "darwin":
        brand = _sh("sysctl", "-n", "machdep.cpu.brand_string") or brand
        raw = " ".join(_sh("sysctl", "-n", k) for k in
                       ("machdep.cpu.features", "machdep.cpu.leaf7_features", "machdep.cpu.extfeatures")).lower()
        toks = set(re.split(r"[\s,]+", raw))
        # macOS spellings: SSE4.2, AVX1.0, AVX2, FMA, F16C, BMI2, AVX512F
        norm = {"sse4_2": "sse4.2", "avx": "avx1.0", "avx2": "avx2", "fma": "fma", "f16c": "f16c",
                "bmi2": "bmi2", "avx512f": "avx512f"}
        flags = {k: (v in toks) for k, v in norm.items()}
    else:
        try:
            txt = open("/proc/cpuinfo").read()
            m = re.search(r"model name\s*:\s*(.*)", txt)
            brand = m.group(1) if m else brand
            m = re.search(r"flags\s*:\s*(.*)", txt)
            toks = set((m.group(1) if m else "").split())
        except OSError:
            toks = set()
        flags = {k: (k in toks) for k in WANT}
    return {"brand": brand, "arch": platform.machine(), "flags": flags}


def ram_gib():
    try:
        if sys.platform == "darwin":
            return int(_sh("sysctl", "-n", "hw.memsize")) / 2**30
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30
    except Exception:
        return 0.0


def summary():
    f = cpu_features()
    return {"cpu": f["brand"], "arch": f["arch"], "isa": [k for k, v in f["flags"].items() if v],
            "cores": os.cpu_count(), "ram_gib": round(ram_gib(), 2), "os": platform.platform(),
            "python": platform.python_version()}


if __name__ == "__main__":
    import json
    print(json.dumps(summary(), indent=2))
