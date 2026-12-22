"""Render local review stems from the active LMMI take and Studio beat lane."""

import base64, io, wave
import numpy as np

RATE = 48000


def stem(doc, ops, frames, folder):
    n = frames * 2000
    mix = np.zeros((n, 2), np.float32)
    parts = []
    if "voice.synthesize" in ops:
        from dialogue.lmmi_portrait import render

        b = doc.get("portraitBrief")
        if not b or not b.get("text"):
            raise ValueError("Add a portrait dialogue brief")
        import lom_multimedia as lmmi

        take = {}

        def synthesize(cue):
            data = render(cue, b)
            take.update(data["mixed"])
            return data["dry"]

        scene = lmmi.apply(
            dict(
                format="lightek.studio", duration=frames / 24, shots=[dict(id="camera")]
            ),
            "LMMI.GlottalPhonationModel",
            dict(b["voice"], text=b["text"], start=0.12),
            "dialogue",
            voice_source=synthesize,
        )
        if not take:
            take = scene["lmmiTakes"]["dialogue"]
        pcm = base64.b64decode(take["pcm"], validate=True)
        lines = [(0.12, take["rate"], pcm)]
    elif {
        "music.mix",
        "face.dialogue_anim",
        "voice.restore",
        "edit.caption",
        "episode.manage",
    } & ops:
        lines = []
        for line in doc.get("lines", []):
            take = next(
                (t for t in line.get("takes", []) if t["id"] == line.get("active")),
                None,
            )
            if not take:
                continue
            data = take.get("audio", "")
            if not data.startswith("data:audio/wav;base64,"):
                raise ValueError("Choose an embedded WAV take")
            with wave.open(
                io.BytesIO(base64.b64decode(data.split(",")[1], validate=True))
            ) as f:
                if f.getnchannels() != 1 or f.getsampwidth() != 2:
                    raise ValueError("Expected mono PCM16")
                edit = line.get("edit", {})
                first = round(edit.get("inFrame", 0) * f.getframerate() / 24)
                count = (
                    round(edit["length"] * f.getframerate() / 24)
                    if "length" in edit
                    else f.getnframes() - first
                )
                if not 0 <= first < first + count <= f.getnframes():
                    raise ValueError("Invalid take trim")
                f.setpos(first)
                lines.append((line["start"], f.getframerate(), f.readframes(count)))
    else:
        lines = []
    for start, rate, pcm in lines:
        offset = round(start * RATE)
        sample = np.frombuffer(pcm, dtype="<i2").astype(float) / 32768
        length = round(len(sample) * RATE / rate)
        if not length or offset < 0 or offset + length > n:
            raise ValueError("Extend the timeline to fit the entire dialogue take")
        voice = np.interp(
            np.arange(length) * rate / RATE, np.arange(len(sample)), sample
        )
        if {"voice.restore", "edit.restore_media"} & ops:
            voice = voice - voice.mean()
            voice *= np.minimum(1, np.abs(voice) / 0.003)
        mix[offset : offset + length] += voice[:, None]
        parts.append("dialogue")
    bpm = doc.get("bpm", 96)
    if not 20 <= bpm <= 360:
        raise ValueError("Invalid score tempo")
    beat = 60 / bpm
    if "music.score" in ops or (doc.get("music") and doc.get("scoreNotes")):
        notes = doc.get("scoreNotes") or []
        if not notes:
            raise ValueError("Add notes to the Studio score lane")
        for i in range(int(n / (beat * RATE)) + 1):
            midi = notes[i % len(notes)]
            if not isinstance(midi, (int, float)) or not 0 <= midi <= 127:
                raise ValueError("Invalid score note")
            k = round(i * beat * RATE)
            t = np.arange(min(n - k, round(1.7 * beat * RATE))) / RATE
            angle = 2 * np.pi * 440 * 2 ** ((midi - 69) / 12) * t
            dry = (
                (
                    np.sin(angle)
                    + 0.32 * np.sin(2.002 * angle)
                    + 0.14 * np.sin(3.01 * angle)
                )
                * np.exp(-3.5 * t / beat)
                * np.minimum(t * 200, 1)
            )
            pan = 0.5 + 0.32 * np.sin(i * 1.7) if "sound.spatialize" in ops else 0.5
            mix[k : k + len(t)] += (
                dry[:, None] * np.sqrt([1 - pan, pan]) * doc.get("musicGain", 0.2)
            )
        parts.append("score")
    if "sound.design" in ops:
        rng = np.random.default_rng(14)
        t = np.arange(n) / RATE
        wind = np.convolve(rng.normal(size=n), np.hanning(96) / 48, mode="same")
        pan = 0.5 + 0.42 * np.sin(t * 2.7)
        mix += wind[:, None] * 0.25 * np.sqrt(np.stack([pan, 1 - pan], axis=1))
        for k in range(0, n, round(beat * RATE)):
            u = t[: min(n - k, RATE // 4)]
            step = np.exp(-24 * u) * (
                0.35 * np.sin(2 * np.pi * (100 - 95 * u) * u)
                + 0.14 * rng.normal(size=len(u))
            )
            mix[k : k + len(u)] += step[:, None] * np.sqrt([pan[k], 1 - pan[k]])
        parts.append("procedural footsteps and wind")
    if not parts:
        return []
    peak = float(np.max(abs(mix)))
    if not np.isfinite(peak) or peak < 1e-5:
        raise ValueError("Silent or invalid mix")
    mix *= min(1, 0.85 / peak)
    mix[-240:] *= np.linspace(1, 0, 240)[:, None]
    with wave.open(str(folder / "mix.wav"), "wb") as f:
        f.setparams((2, 2, RATE, 0, "NONE", ""))
        f.writeframes(np.rint(mix * 32767).astype("<i2").tobytes())
    return parts
