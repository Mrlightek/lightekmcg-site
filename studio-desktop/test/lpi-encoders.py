"""Codec exercises use generated test bars, never a substitute for scene acceptance."""

from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess, sys, json, zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import lom_lpi
from film.lpi_delivery import movie_args, package
from film.lpi_review import inspect_media
from film.lpi_audio import stem
import numpy as np, cv2


def check(out):
    for codec in ("fhd_h264", "uhd_h265", "fhd_prores4444", "fhd_prores422"):
        p = lom_lpi.DATA["render_profiles"]["delivery"]["lpi.delivery." + codec]
        path = out / ("test." + p["container"])
        args = [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=128x96:rate=24:duration=0.25",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=260:sample_rate=48000:duration=0.25",
        ]
        subprocess.run(
            args
            + movie_args(p)
            + ["-threads", "2", "-ac", "2", "-c:a", p["audioCodec"], str(path)],
            check=True,
            timeout=120,
        )
        inspect_media(path, 6, 128, 96, True)
        tracks = json.loads(
            subprocess.check_output(
                ["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(path)]
            )
        )["streams"]
        assert tracks[0]["codec_name"] == p["videoCodec"].split("_")[0]
        if p["alpha"]:
            assert "a" in tracks[0]["pix_fmt"]
        assert tracks[1]["codec_name"] == p["audioCodec"]
        print("PASS", codec, tracks[0]["pix_fmt"], flush=True)
    stem(dict(scoreNotes=[60, 63], bpm=120), {"music.score"}, 6, out)
    inspect_media(
        package(out, dict(container="wav", audioCodec="pcm_s24le"), 6, []),
        6,
        0,
        0,
        True,
    )
    for i in range(3):
        frame = np.zeros((96, 128, 3), np.uint8)
        frame[2:40, 4 + i : 60 + i] = [252, 124, 63]
        assert cv2.imwrite(str(out / ("review-%04d.png" % i)), frame)
    assert cv2.imwrite(str(out / "preview.png"), frame)
    inspect_media(package(out, dict(container="tiff"), 1, []), 1, 128, 96, False)
    with zipfile.ZipFile(package(out, dict(container="exr_sequence"), 3, [])) as z:
        assert len(z.namelist()) == 3
    (out / "test.mp4").rename(out / "master.mp4")
    with zipfile.ZipFile(
        package(
            out,
            dict(container="html_bundle"),
            6,
            [dict(name="<first>", first=0), dict(name="next", first=3)],
        )
    ) as z:
        assert b"&lt;first&gt;" in z.read("index.html")
    print("PASS WAV, TIFF, EXR sequence and escaped HTML branch bundle")
    # Use the actual portrait delivery encoder with the 24 kHz authored dialogue clock.
    from film.portrait_finish import encode_performance
    from shutil import copyfile
    resolved=out/"resolved";resolved.mkdir()
    for j in range(6):copyfile(out/("review-%04d.png"%(j%3)),resolved/("frame-%04d.png"%j))
    subprocess.run(["ffmpeg","-y","-v","error","-f","lavfi","-i",
                    "sine=frequency=260:sample_rate=24000:duration=0.25","-ac","2",str(out/"mix.wav")],check=True)
    encode_performance(out)
    proof=inspect_media(out/"master.mp4",6,128,96,True)
    assert proof["audioRate"]==48000 and proof["audioChannels"]==2
    print("PASS actual portrait encoder resamples 24 kHz authored dialogue to 48 kHz stereo delivery")


with TemporaryDirectory() as td:
    check(Path(td))
