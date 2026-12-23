"""Verify actual delivered audio duration, sample rate, channels and decodability."""
from pathlib import Path
import subprocess, sys, tempfile

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from film.lpi_media import inspect_media

with tempfile.TemporaryDirectory() as tmp:
    for name,length,channels,rate in (("valid",1,2,48000),("short",.25,2,48000),("mono",1,1,48000),("wrong_rate",1,2,44100)):
        path=Path(tmp)/(name+".wav")
        subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i",f"sine=frequency=440:duration={length}:sample_rate={rate}","-ac",str(channels),"-c:a","pcm_s24le",str(path)],check=True)
        if name=="valid":
            receipt=inspect_media(path,24,0,0,True)
            assert receipt["audioSeconds"]==1 and receipt["audioChannels"]==2 and receipt["audioRate"]==48000
        else:
            try:inspect_media(path,24,0,0,True)
            except ValueError as exc:assert "audio" in str(exc).lower() or "mix" in str(exc).lower()
            else:raise AssertionError("Accepted invalid "+name+" delivery")
print("Decoded WAV master matches required timing, channels and sample rate.")
