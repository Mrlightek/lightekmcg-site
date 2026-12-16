"""Voice Studio narration takes and editable Music Studio score delivery."""
from array import array
import math
import random
import sys
import textwrap
import wave

from .documentary_plan import FPS, write_json

RATE = 24000


def run(ffmpeg, voice, folder, *args):
    voice.run([ffmpeg, "-hide_banner", "-v", "error", "-nostdin", "-y", *args], cwd=folder)


def tempo(ratio):
    chain = []
    while ratio > 2:
        chain.append("atempo=2")
        ratio /= 2
    while ratio < .5:
        chain.append("atempo=0.5")
        ratio *= 2
    chain.append(f"atempo={ratio:.8f}")
    return ",".join(chain)


def srt_time(frame):
    ms = frame * 1000 // FPS
    return f"{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}"


def cue_text(narration):
    max_words = 13
    cues = []
    for sentence in textwrap.wrap(narration, width=85, break_long_words=False, break_on_hyphens=False):
        words = sentence.split()
        cues.extend(" ".join(words[first:first+max_words]) for first in range(0, len(words), max_words))
    return cues


def render_voice(project, root, voice, narrator):
    audio = root / "audio"
    audio.mkdir()
    ffmpeg = voice.find_executable("ffmpeg")
    if not ffmpeg:
        raise ValueError("Install FFmpeg for Documentary audio and delivery.")
    system = voice.discover_system()
    takes = []
    for shot in project["shots"]:
        for words in cue_text(shot["narration"]):
            key = f"line-{len(takes):03}"
            transcript = audio / (key + ".txt")
            raw = audio / (key + "-source.wav")
            transcript.write_text(words + "\n", encoding="utf-8")
            voice.speak_system(system, voice.Speech("Narrator", words, "SYSTEM", narrator, 165), transcript, raw)
            takes.append((shot, words, raw, voice.audio_details(raw)["duration_seconds"]))
    total_frames = FPS * project["duration"]
    sum_duration = sum(take[3] for take in takes)
    previous_frame = 0
    cumulative = 0
    cues = []
    for index, (shot, words, raw, seconds) in enumerate(takes):
        cumulative += seconds
        end = round(cumulative / sum_duration * total_frames) if index < len(takes)-1 else total_frames
        duration = (end - previous_frame) / FPS
        if duration <= 0:
            raise ValueError("Use a longer episode duration for the supplied narration.")
        # Voice may stretch mildly when a long scene holds. Fill the remainder with room for the score.
        ratio = max(.88, seconds / (duration * .94))
        if ratio > 2:
            raise ValueError("Use a longer episode duration. The narration would be too fast.")
        target = audio / f"take-{index:03}.wav"
        run(ffmpeg, voice, root, "-i", raw, "-af", tempo(ratio) + ",apad", "-t", f"{duration:.9f}",
            "-ac", "1", "-ar", str(RATE), "-c:a", "pcm_s16le", target)
        # Align each cue to the measured take. Picture cuts use these same start/end frames.
        cue_end = min(end, previous_frame + max(1, round(seconds / ratio * FPS)))
        cue = {"shot_id": shot["id"], "text": words, "start": previous_frame, "end": cue_end,
               "out": end, "audio": target.relative_to(root).as_posix(), "source_seconds": seconds}
        cues.append(cue)
        raw.unlink()
        shot.setdefault("start", previous_frame)
        shot["end"] = end
        previous_frame = end
    project["captions"] = cues
    project["narration_provider"] = system[0]
    with wave.open(str(audio / "narration.wav"), "wb") as stream:
        stream.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        for cue in cues:
            with wave.open(str(root / cue["audio"]), "rb") as take:
                stream.writeframesraw(take.readframes(take.getnframes()))
    (root / "captions.srt").write_text("\n".join(
        f"{i}\n{srt_time(c['start'])} --> {srt_time(c['end'])}\n{c['text']}\n"
        for i, c in enumerate(cues, 1)), encoding="utf-8")
    return ffmpeg


def score(project, root):
    rng = random.Random(project["seed"])
    tempo_bpm = min(78 + rng.randrange(15), 128*240//project["duration"])
    beat_seconds = 60 / tempo_bpm
    bars = min(128, 600*tempo_bpm//240, math.ceil(project["duration"] / (beat_seconds*4)))
    beats = min(bars*4, math.ceil(project["duration"] / beat_seconds))
    root_note = rng.choice((43, 45, 48, 50))
    progression = rng.choice(((0, 8, 3, 10), (0, 3, 8, 5)))
    keys = []
    for beat in range(0, beats, 2):
        chord = root_note + progression[(beat // 4) % len(progression)]
        keys.extend({"beat": beat, "length": min(1.8, bars*4-beat), "pitch": chord + interval,
                     "velocity": .37 if interval else .53} for interval in (0, 7, 12))
    # Raw, editable Music Studio format. The bounce uses the same note events.
    write_json(root / "score.music.json", {"version": 1, "name": project["series"] + " - Original Score", "swing": 0,
        "tempo": tempo_bpm, "bars": bars, "tracks": [{"id": "documentary-keys", "name": "Narrative pulse",
            "instrument": "keys", "gain": 1, "pan": 0, "muted": False, "solo": False,
            "cutoff": 18000, "delay": 0, "notes": keys}]})
    count = RATE * project["duration"]
    music = array("f", [0]) * count
    effects = array("f", [0]) * count
    for note in keys:
        freq = 440 * 2**((note["pitch"]-69)/12)
        start = int(note["beat"]*beat_seconds*RATE)
        n = min(count-start, round(note["length"]*beat_seconds*RATE))
        for i in range(n):
            t = i/RATE
            env = min(1, t*20, (n-i)/RATE*7) * math.exp(-2.2*t)
            music[start+i] += .11*note["velocity"]*env*(math.sin(math.tau*freq*t)+.19*math.sin(2*math.tau*freq*t))
    for shot in project["shots"][1:]:
        start = max(0, round(shot["start"] * RATE/FPS)-RATE//7)
        filtered = 0.
        for i in range(min(RATE//3, count-start)):
            filtered = .89*filtered + .11*rng.uniform(-1,1)
            effects[start+i] = .3*filtered*math.sin(math.pi*i/(RATE//3))**2
    for filename, samples in (("score.wav", music), ("transitions.wav", effects)):
        pcm = array("h", (max(-32767, min(32767, int(sample*32767))) for sample in samples))
        if sys.byteorder != "little":
            pcm.byteswap()
        with wave.open(str(root / "audio" / filename), "wb") as stream:
            stream.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            stream.writeframes(pcm.tobytes())
