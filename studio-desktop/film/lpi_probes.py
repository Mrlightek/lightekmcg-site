"""Local operation probes for providers outside the film engine installer."""

import base64
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve()
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT))


def sha(data):
    return hashlib.sha256(data).hexdigest()


def require(condition):
    if not condition:
        raise ValueError("Provider returned invalid output")


def media(root):
    file = root / "sample.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=96x54:rate=24",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=500:sample_rate=48000",
            "-t",
            "0.25",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            str(file),
        ],
        check=True,
        timeout=20,
    )
    streams = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(file)], timeout=15
        )
    )["streams"]
    require({s["codec_name"] for s in streams} == {"h264", "aac"} and int(streams[0]["nb_frames"]) == 6)
    result = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-xerror",
            "-i",
            str(file),
            "-af",
            "ebur128=peak=true",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        check=True,
        timeout=15,
    )
    require(b"Peak:" in result.stderr)
    return subprocess.check_output(["ffmpeg", "-version"], text=True).splitlines()[0], file.read_bytes()


def voice(root):
    from dialogue.lmmi_portrait import render

    cue = dict(
        text="We are here.",
        accent="trinidadElder",
        emotion="warm",
        pace=156,
        f0Hz=164,
        breathinessNorm=0.1,
    )
    from lom_multimedia import params

    cue = params("LMMI.GlottalPhonationModel", cue)
    data = render(cue, {})["mixed"]
    samples = base64.b64decode(data["pcm"], validate=True)
    require(len(samples) > 4800 and any(samples) and data["phones"][-1][1] * 2 == len(samples))
    scripts = [
        ROOT / "web" / name for name in ("lmmi-portrait.mjs", "lmmi-speech.mjs", "lmmi-voice.mjs")
    ]
    return "sha256:" + sha(b"".join(p.read_bytes() for p in scripts)), samples


def array_math(root):
    import numpy as np

    a = np.array([[2, 1], [3, 4]])
    require(np.array_equal(a @ a, [[7, 6], [18, 19]]))
    return np.__version__, a.tobytes()


def tracking(root):
    import numpy as np, cv2

    a = np.zeros((80, 80), np.uint8)
    a[20:50, 20:50] = 255
    p = np.array([[[20, 20]]], dtype=np.float32)
    q, ok, _ = cv2.calcOpticalFlowPyrLK(a, np.roll(a, 3, axis=1), p, None)
    require(ok.all() and np.allclose(q - p, [3, 0], atol=0.2))
    return cv2.__version__, q.tobytes()


def atlas(root):
    import numpy as np, xatlas

    vm, indices, uv = xatlas.parametrize(
        np.array([[0, 0, 0], [1, 0, 0], [0, 1, 0]], np.float32), np.array([[0, 1, 2]], np.uint32)
    )
    require(
        indices.size == 3 and len(vm) == 3 and np.isfinite(uv).all() and np.ptp(uv, axis=0).min() > 0
    )
    return "sha256:" + sha(Path(xatlas.__file__).read_bytes()), uv.tobytes()


def font():
    for path in (
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/Library/Fonts/Arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "C:/Windows/Fonts/arial.ttf",
    ):
        if Path(path).is_file():
            return Path(path)
    raise ValueError("No test typeface found")


def text_shape(root):
    import uharfbuzz as hb

    face = hb.Face(font().read_bytes())
    buffer = hb.Buffer()
    buffer.add_str("Studio")
    buffer.guess_segment_properties()
    hb.shape(hb.Font(face), buffer)
    values = [(i.codepoint, p.x_advance) for i, p in zip(buffer.glyph_infos, buffer.glyph_positions)]
    require(values and all(g > 0 and w > 0 for g, w in values))
    return hb.version_string(), json.dumps(values).encode()


def raster_glyph(root):
    import freetype

    face = freetype.Face(str(font()))
    face.set_pixel_sizes(0, 48)
    face.load_char("S", freetype.FT_LOAD_RENDER)
    pixels = bytes(face.glyph.bitmap.buffer)
    require(any(pixels))
    return ".".join(map(str, freetype.version())), pixels


def draw(root):
    import skia

    surface = skia.Surface(64, 64)
    canvas = surface.getCanvas()
    canvas.clear(skia.ColorBLACK)
    path = skia.Path()
    path.moveTo(2, 2)
    path.lineTo(60, 2)
    path.lineTo(2, 60)
    path.close()
    canvas.drawPath(path, skia.Paint(Color=skia.ColorWHITE, AntiAlias=True))
    image = surface.makeImageSnapshot()
    grid = image.toarray()
    require(int(grid[8, 8, 0]) == 255 and int(grid[50, 50, 0]) == 0)
    return skia.__version__, bytes(image.encodeToData())


def scene_exchange(root):
    from pxr import Usd, UsdGeom

    file = root / "test.usda"
    stage = Usd.Stage.CreateNew(str(file))
    UsdGeom.Xform.Define(stage, "/Stage")
    UsdGeom.Sphere.Define(stage, "/Stage/Marker").GetRadiusAttr().Set(0.5)
    stage.GetRootLayer().Save()
    reopened = Usd.Stage.Open(str(file))
    require(UsdGeom.Sphere.Get(reopened, "/Stage/Marker").GetRadiusAttr().Get() == 0.5)
    return ".".join(map(str, Usd.GetVersion())), file.read_bytes()


def model(root):
    from film.cycles_runtime import host

    code = """
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_cube_add()
cube=bpy.context.object
bpy.ops.object.armature_add()
rig=bpy.context.object
cube.modifiers.new('Armature','ARMATURE').object=rig
if len(cube.data.vertices)!=8 or len(rig.data.bones)!=1: raise ValueError('Model check failed')
print('LPI_MODEL',bpy.app.version_string,len(cube.data.uv_layers))
"""
    result = subprocess.check_output(
        [
            host(),
            "-b",
            "--factory-startup",
            "--disable-autoexec",
            "--python-exit-code",
            "1",
            "--python-expr",
            code,
        ],
        cwd=root,
        text=True,
        timeout=45,
    )
    line = next(line for line in result.splitlines() if line.startswith("LPI_MODEL "))
    return line.split()[1], line.encode()


def compiled(root, flag, lib):
    source = HERE.with_name("lpi_native_probe.cpp")
    exe = root / "exercise"
    subprocess.run(
        ["c++", "-std=c++17", str(source), "-DLPI_" + flag, "-l" + lib, "-o", str(exe)],
        check=True,
        timeout=35,
        cwd=root,
    )
    result = subprocess.check_output([str(exe)], timeout=15, cwd=root)
    version = result.split()[0].decode()
    if flag == "AUDIO":
        version = subprocess.check_output(
            ["pkg-config", "--modversion", "spatialaudio"], text=True, timeout=5
        ).strip()
    return version, source.read_bytes() + result


def intersection(root):
    return compiled(root, "EMBREE", "embree4")


def parallel(root):
    return compiled(root, "TBB", "tbb")


def spatial(root):
    return compiled(root, "AUDIO", "spatialaudio")


def lip_sync(root):
    import wave, shutil

    binary = shutil.which("rhubarb")
    if not binary:
        raise RuntimeError("Rhubarb CLI is not installed")
    _, samples = voice(root)
    track = root / "speech.wav"
    with wave.open(str(track), "wb") as f:
        f.setparams((1, 2, 24000, 0, "NONE", ""))
        f.writeframes(samples)
    raw = subprocess.check_output(
        [binary, "-r", "phonetic", "-f", "json", "--threads", "1", str(track)], timeout=25
    )
    cues = json.loads(raw)["mouthCues"]
    require(any(c["value"] != "X" for c in cues) and all(c["end"] > c["start"] >= 0 for c in cues))
    return subprocess.check_output([binary, "--version"], text=True).strip(), json.dumps(cues).encode()


def exchange_cache(root):
    from film.cycles_runtime import host

    code = """
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_cube_add()
cube=bpy.context.object
cube.keyframe_insert(data_path="location",frame=1)
cube.location.x=2
cube.keyframe_insert(data_path="location",frame=2)
import os
path=os.path.abspath("model.abc")
bpy.ops.wm.alembic_export(filepath=path,start=1,end=2,as_background_job=False)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.alembic_import(filepath=path,as_background_job=False)
mesh=next(o for o in bpy.context.scene.objects if o.type=="MESH")
if len(mesh.data.vertices)!=8:raise ValueError("Alembic mismatch")
print("LPI_ABC",bpy.app.version_string)
"""
    interpreter = os.environ.get("LIGHTEK_ALEMBIC_PYTHON")
    command = (
        [interpreter, "-c", code]
        if interpreter
        else [
            host(),
            "-b",
            "--factory-startup",
            "--disable-autoexec",
            "--python-exit-code",
            "1",
            "--python-expr",
            code,
        ]
    )
    text = subprocess.check_output(command, cwd=root, text=True, timeout=45)
    version = next(line for line in text.splitlines() if line.startswith("LPI_ABC "))
    return "Blender Alembic adapter " + version.split()[1], (root / "model.abc").read_bytes()


PROBES = {
    "Rhubarb Lip Sync": lip_sync,
    "oneTBB": parallel,
    "Embree": intersection,
    "libspatialaudio": spatial,
    "Alembic": exchange_cache,
    "FreeType": raster_glyph,
    "HarfBuzz": text_shape,
    "Blender": model,
    "Skia": draw,
    "OpenUSD": scene_exchange,
    "FFmpeg": media,
    "LMMI": voice,
    "NumPy": array_math,
    "OpenCV": tracking,
    "xatlas": atlas,
}


def verify(python):
    checks = {}
    for name, op in PROBES.items():
        proc = subprocess.Popen(
            [python, str(HERE), name],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            start_new_session=True,
        )
        try:
            stdout, _ = proc.communicate(timeout=60)
            if proc.returncode:
                raise ValueError("Probe exited " + str(proc.returncode))
            checks[name] = dict(verified=True, observation=json.loads(stdout.splitlines()[-1]))
        except subprocess.TimeoutExpired:
            if os.name == "posix":
                os.killpg(proc.pid, signal.SIGKILL)
            else:
                proc.kill()
            proc.wait()
            checks[name] = dict(verified=False, reason="Timeout")
        except (IndexError, ValueError) as exc:
            checks[name] = dict(verified=False, reason=str(exc))
    return checks


if __name__ == "__main__":
    op = PROBES[sys.argv[1]]
    with tempfile.TemporaryDirectory() as tmp:
        version, data = op(Path(tmp))
        print(
            json.dumps(
                dict(
                    componentVersion=version,
                    probe=op.__name__,
                    probeHash=sha(HERE.read_bytes()),
                    outputs={"sample": sha(data)},
                )
            )
        )
