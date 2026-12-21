"""Check spectral and timing behavior of the same Swift processor used by the app."""
from array import array
import json
from math import cos, pi, sin, hypot
from pathlib import Path
import subprocess
import sys
import tempfile
import wave

HZ = 24000


def write_tone(path, tones):
    samples = array("h", (round(sum(4300 * sin(2 * pi * f * i / HZ) for f in tones))
                          for i in range(2 * HZ)))
    with wave.open(str(path), "wb") as audio:
        audio.setparams((1, 2, HZ, 0, "NONE", ""))
        audio.writeframes(samples.tobytes())


def power(samples, frequency, start, duration=.16):
    section = samples[round(start*HZ):round((start+duration)*HZ)]
    angle = 2 * pi * frequency / HZ
    return hypot(sum(value * cos(i * angle) for i, value in enumerate(section)),
                 sum(value * sin(i * angle) for i, value in enumerate(section))) / len(section)


def run(binary, root, source, name, **changes):
    settings = dict(pitch=0, rate=1, range=100, warmth=0, presence=0, air=0,
                    automation=False, steps=[dict(pitch=0, rate=1)]*8)
    settings.update(changes)
    recipe = root / "rack.json"
    recipe.write_text(json.dumps(settings))
    output = root / (name + ".wav")
    subprocess.run([binary, "--process-voice-rack", str(source), str(output), str(recipe)],
                   check=True, timeout=45)
    with wave.open(str(output), "rb") as audio:
        assert (audio.getframerate(), audio.getnchannels(), audio.getsampwidth()) == (HZ, 1, 2)
        samples = array("h", audio.readframes(audio.getnframes()))
    assert samples and max(abs(v) for v in samples) > 500
    return samples


def main(binary):
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        tone = root / "tone.wav"
        write_tone(tone, [220])
        fast = run(binary, root, tone, "fast", rate=1.25)
        pitched = run(binary, root, tone, "octave", pitch=12)
        assert abs(len(fast)/HZ-1.6) < .002
        assert abs(len(pitched)/HZ-2) < .002
        assert power(fast, 220, .4) > 4 * max(1, power(fast, 275, .4))
        assert power(pitched, 440, .4) > 4 * max(1, power(pitched, 220, .4))
        assert power(fast, 220, 1.36, .07) > 400, "The tempo render lost its tail."
        steps = [dict(pitch=0, rate=1)]*4 + [dict(pitch=12, rate=1.25)]*4
        stepped = run(binary, root, tone, "stepped", automation=True, steps=steps)
        assert abs(len(stepped)/HZ-1.8) < .002
        assert power(stepped, 220, .45) > 4 * max(1, power(stepped, 440, .45))
        assert power(stepped, 440, 1.34) > 4 * max(1, power(stepped, 220, 1.34))
        compressed = run(binary, root, tone, "range", automation=True, range=0, steps=steps)
        assert len(compressed) == len(stepped)
        assert power(compressed, 220, 1.34) > 4 * max(1, power(compressed, 440, 1.34))
        spans = [dict(frames=3000, inputFrames=2500 if i < 8 else 3500,
                      pitch=0 if i < 8 else 12) for i in range(16)]
        grid = run(binary, root, tone, "vocal-grid", pitch=-5, range=17,
                   beatPlan=dict(leadFrames=1200, spans=spans))
        assert len(grid) == 49200
        assert max(abs(value) for value in grid[:1200]) == 0
        assert power(grid, 220, .45) > 4 * max(1, power(grid, 440, .45))
        assert power(grid, 440, 1.45) > 4 * max(1, power(grid, 220, 1.45))
        broad = root / "sample.wav"
        write_tone(broad, [100, 2500, 9000])
        for control, frequency in (("warmth",100),("presence",2500),("air",9000)):
            eq = run(binary, root, broad, control, **{control: 8})
            assert len(eq) == 2 * HZ
            assert power(eq, frequency, .4) > 1.5 * 2150, control
        print("Verified native EQ, independent tempo and pitch, step automation with pitch range, and fixed-beat vocal rendering.")


if __name__ == "__main__":
    main(sys.argv[1])
