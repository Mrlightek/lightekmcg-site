#!/usr/bin/env bash
# bootstrap.sh - build stable-diffusion.cpp (CPU only) with flags chosen from the CPU's ACTUAL instruction support.
#   ./bootstrap.sh --detect-only     print detected ISA + the cmake flags it would use, build nothing
#   ./bootstrap.sh                   python venv + build sd-cli + static checks
#   ./bootstrap.sh --no-python       skip the venv
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
SDCPP_REPO="https://github.com/leejet/stable-diffusion.cpp"
SDCPP_PIN="627d25774f28b1f7e5f2bc13a6465b0bf1ef5cce"          # commit the dgl/*.dgl scripts were written against; sd.cpp's DGL syntax is explicitly unstable
SRC="$ROOT/third_party/stable-diffusion.cpp"
BUILD="$ROOT/build"
DETECT_ONLY=0; WITH_PY=1; VOCAB=auto
for a in "$@"; do case "$a" in --detect-only) DETECT_ONLY=1;; --no-python) WITH_PY=0;; --slim-vocab) VOCAB=slim;; --full-vocab) VOCAB=full;; *) echo "unknown arg $a"; exit 2;; esac; done

mkdir -p "$ROOT/bin" "$ROOT/work" "$ROOT/out" "$ROOT/third_party" \
         "$ROOT/models/checkpoints" "$ROOT/models/loras" "$ROOT/models/clip_vision" "$ROOT/models/ipadapter"

# ---- 1. host + CPU instruction detection ------------------------------------------------------------------
OS="$(uname -s)"; ARCH="$(uname -m)"
if [ "$OS" = "Darwin" ]; then
  BRAND="$(sysctl -n machdep.cpu.brand_string 2>/dev/null || echo unknown)"
  FEATS="$(sysctl -n machdep.cpu.features machdep.cpu.leaf7_features 2>/dev/null | tr 'A-Z' 'a-z' | tr '\n' ' ')"
  RAM_GB=$(( $(sysctl -n hw.memsize) / 1073741824 )); NCPU="$(sysctl -n hw.ncpu)"
  has() { case " $FEATS " in *" $1 "*) return 0;; esac; return 1; }
  HAS_SSE42=0; has "sse4.2" && HAS_SSE42=1; HAS_AVX=0; has "avx1.0" && HAS_AVX=1
else
  BRAND="$(grep -m1 'model name' /proc/cpuinfo | cut -d: -f2- | sed 's/^ *//')"
  FEATS="$(grep -m1 '^flags' /proc/cpuinfo | cut -d: -f2-)"
  RAM_GB=$(( $(awk '/MemTotal/ {print $2}' /proc/meminfo) / 1048576 )); NCPU="$(nproc)"
  has() { case " $FEATS " in *" $1 "*) return 0;; esac; return 1; }
  HAS_SSE42=0; has sse4_2 && HAS_SSE42=1; HAS_AVX=0; has avx && HAS_AVX=1
fi
HAS_AVX2=0; has avx2 && HAS_AVX2=1
HAS_FMA=0;  has fma && HAS_FMA=1
HAS_F16C=0; has f16c && HAS_F16C=1
HAS_BMI2=0; has bmi2 && HAS_BMI2=1
HAS_A512=0; if [ "$OS" = "Darwin" ]; then has avx512f && HAS_A512=1; else has avx512f && HAS_A512=1; fi

echo "host   : $OS $ARCH, $NCPU logical cpus, ${RAM_GB} GiB RAM"
echo "cpu    : $BRAND"
echo "isa    : sse4.2=$HAS_SSE42 avx=$HAS_AVX avx2=$HAS_AVX2 fma=$HAS_FMA f16c=$HAS_F16C bmi2=$HAS_BMI2 avx512f=$HAS_A512"

CPUFLAGS="-DGGML_NATIVE=OFF"
if [ "$ARCH" = "x86_64" ]; then
  b() { [ "$1" = 1 ] && echo ON || echo OFF; }
  CPUFLAGS="$CPUFLAGS -DGGML_SSE42=$(b $HAS_SSE42) -DGGML_AVX=$(b $HAS_AVX) -DGGML_AVX2=$(b $HAS_AVX2) -DGGML_FMA=$(b $HAS_FMA) -DGGML_F16C=$(b $HAS_F16C) -DGGML_BMI2=$(b $HAS_BMI2) -DGGML_AVX512=$(b $HAS_A512)"
  if [ "$HAS_AVX2" = 0 ]; then
    echo "WARNING: no AVX2 on this CPU (Ivy Bridge or older, e.g. an Early-2013 MacBook Pro). The build will work but"
    echo "         expect it to be markedly slower; the 'preview' profile is the realistic one."
  fi
  if [ "$HAS_AVX" = 0 ]; then echo "ERROR: no AVX; this build does not target SSE-only CPUs."; exit 1; fi
else
  CPUFLAGS="-DGGML_NATIVE=ON"
fi
EXTRA="-DSD_METAL=OFF -DSD_OPENSSL=OFF -DSD_WEBP=OFF -DSD_WEBM=OFF"   # CPU only; downloads are done by fetch_models.py
[ "$OS" = "Darwin" ] && EXTRA="$EXTRA -DGGML_OPENMP=OFF -DCMAKE_OSX_DEPLOYMENT_TARGET=11.0"
echo "cmake  : $CPUFLAGS $EXTRA"

# build parallelism: each C++ translation unit can need >1 GiB; keep it low on 8 GiB machines
JOBS=$(( RAM_GB / 3 )); [ "$JOBS" -lt 1 ] && JOBS=1; [ "$JOBS" -gt "$NCPU" ] && JOBS="$NCPU"
echo "jobs   : $JOBS"
[ "$DETECT_ONLY" = 1 ] && exit 0

# ---- 2. python env (optional) -------------------------------------------------------------------------------
if [ "$WITH_PY" = 1 ]; then
  PY=""
  for c in python3.12 python3.11 python3.10 python3.9 python3; do
    if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if (3,9)<=sys.version_info[:2]<=(3,12) else 1)'; then PY="$c"; break; fi
  done
  if [ -z "$PY" ]; then echo "MISSING python 3.9-3.12 (Apple's CLT python 3.8 is too old for the NumPy pin). Install from python.org, then re-run."; exit 1; fi
  [ -d "$ROOT/.venv" ] || "$PY" -m venv "$ROOT/.venv"
  "$ROOT/.venv/bin/python" -m pip install -q --upgrade pip
  "$ROOT/.venv/bin/python" -m pip install -q -r "$ROOT/requirements.txt"
  echo "OK     python venv ($("$ROOT/.venv/bin/python" -V))"
fi

# ---- 3. toolchain ------------------------------------------------------------------------------------------
command -v git >/dev/null || { echo "MISSING git (macOS: xcode-select --install)"; exit 1; }
command -v c++ >/dev/null || { echo "MISSING C++ compiler (macOS: xcode-select --install)"; exit 1; }
CMAKE="$(command -v cmake || true)"
if [ -z "$CMAKE" ] || ! "$CMAKE" --version | head -1 | awk '{split($3,v,"."); exit !(v[1]>3 || (v[1]==3 && v[2]>=16))}'; then
  echo "cmake >= 3.16 not found; installing the pip wheel into the venv"
  "$ROOT/.venv/bin/python" -m pip install -q cmake; CMAKE="$ROOT/.venv/bin/cmake"
fi
echo "OK     cmake: $("$CMAKE" --version | head -1)   c++: $(c++ --version | head -1)"

# ---- 4. source at the pinned commit -------------------------------------------------------------------------
if [ ! -d "$SRC/.git" ]; then git clone --no-checkout "$SDCPP_REPO" "$SRC"; fi
git -C "$SRC" fetch --quiet origin "$SDCPP_PIN" 2>/dev/null || git -C "$SRC" fetch --quiet origin
git -C "$SRC" checkout --quiet "$SDCPP_PIN"
git -C "$SRC" submodule update --init --recursive --quiet
# vocab.cpp embeds ~100 MB of tokenizer tables; GCC needed >3.9 GB to compile it. SD1.5 only needs the CLIP merges.
git -C "$SRC" checkout --quiet -- src/tokenizers/vocab/vocab.cpp
if [ "$VOCAB" = auto ]; then if [ "$RAM_GB" -lt 12 ]; then VOCAB=slim; else VOCAB=full; fi; fi
if [ "$VOCAB" = slim ]; then cp "$ROOT/patches/vocab_slim.cpp" "$SRC/src/tokenizers/vocab/vocab.cpp"; echo "OK     slim vocab applied (SD1.5 only; use --full-vocab to restore)"; else echo "OK     full upstream vocab (compiling vocab.cpp may need >4 GB RAM)"; fi
echo "OK     source at $(git -C "$SRC" rev-parse --short HEAD)"

# ---- 5. configure + build -----------------------------------------------------------------------------------
T0=$(date +%s)
# shellcheck disable=SC2086
"$CMAKE" -S "$SRC" -B "$BUILD" -DCMAKE_BUILD_TYPE=Release $CPUFLAGS $EXTRA
"$CMAKE" --build "$BUILD" --target sd-cli -j "$JOBS"
cp "$BUILD/bin/sd-cli" "$ROOT/bin/sd-cli"
T1=$(date +%s)
cat > "$ROOT/bin/BUILD_INFO.json" <<'INFOEOF_1'
{"note": "see git/cmake output; fields below are filled by bootstrap.sh"}
INFOEOF_1
printf '{"commit":"%s","cmake_flags":"%s %s","cpu":"%s","build_seconds":%s,"jobs":%s,"vocab":"%s"}\n' \
  "$SDCPP_PIN" "$CPUFLAGS" "$EXTRA" "$BRAND" "$((T1-T0))" "$JOBS" "$VOCAB" > "$ROOT/bin/BUILD_INFO.json"
echo "OK     built bin/sd-cli in $((T1-T0))s"

# ---- 6. static validation of the generation scripts (no weights needed) -------------------------------------
FAIL=0
for s in t2i t2i_cfg ipa ipa_cfg; do
  if "$ROOT/bin/sd-cli" -M dgl --script "$ROOT/dgl/$s.dgl" --check >"$ROOT/work/check_$s.log" 2>&1; then echo "OK     dgl/$s.dgl --check"; else echo "FAIL   dgl/$s.dgl --check (see work/check_$s.log)"; FAIL=1; fi
done
for f in bin/sd-cli dgl/t2i.dgl dgl/ipa.dgl still.py matte.py fetch_models.py; do [ -e "$ROOT/$f" ] && echo "OK     $f" || echo "MISSING $f"; done
exit $FAIL
