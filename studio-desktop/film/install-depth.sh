#!/bin/bash
# Optional, public Depth Anything V2 Small ONNX weights. No Studio data sent.
set -euo pipefail
umask 077
root="$HOME/.lightek-studio/lii"
mkdir -p "$root"
py="$HOME/.lightek-studio/film-managed/current/bin/python"
[[ -x "$py" ]] || py=python3
tmp=$(mktemp -d "$root/stage.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
printf "%s\n" "onnxruntime==1.19.2 --hash=sha256:68e7051bef9cfefcbb858d2d2646536829894d72a4130c24019219442b1dd2ed --hash=sha256:477b93df4db467e9cbf34051662a4b27c18e131fa1836e05974eae0d6e4cf29b" > "$tmp/requirements.txt"
"$py" -m pip install --only-binary=:all: --target "$tmp/runtime" --require-hashes --no-deps -r "$tmp/requirements.txt"
curl --fail --location --proto '=https' --proto-redir '=https' --retry 2 -o "$tmp/depth.onnx" https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_quantized.onnx
echo "fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d  $tmp/depth.onnx" | shasum -a 256 -c -
PYTHONPATH="$tmp/runtime" "$py" - "$tmp/depth.onnx" <<'PY'
import sys, numpy, onnxruntime, scipy, PIL
s=onnxruntime.InferenceSession(sys.argv[1],providers=['CPUExecutionProvider'])
depth=s.run(None,{'pixel_values':numpy.zeros((1,3,112,112),dtype='float32')})[0]
assert numpy.isfinite(depth).all() and depth.size==112*112
PY
mv "$tmp/runtime" "$root/ort-$(basename "$tmp")"
ln -s "$root/ort-$(basename "$tmp")" "$tmp/depth-python"
"$py" -c 'import sys,os;os.replace(*sys.argv[1:])' "$tmp/depth-python" "$root/depth-python"
mv "$tmp/depth.onnx" "$root/depth.onnx"
