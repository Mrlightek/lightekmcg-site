"""Voice direction markup and local PCM post-processing."""

from array import array
from dataclasses import dataclass, replace
import math
from pathlib import Path
import re
import sys
import wave

from .voice_engine import run


OUTPUT_RATE = 24000
DIRECTIVE = re.compile(r"\{\s*(pause|rest|tone|pace|beats)\b([^{}]*)\}", re.IGNORECASE)
FRACTION = re.compile(r"([0-9]+)\s*/\s*([0-9]+)(\.)?")
NUMBER = re.compile(r"[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)")


@dataclass(frozen=True)
class Phrase:
    text: str = ""
    silence: float = 0
    pitch: float = 0
    pace: int = 165
    duration: float = 0


def number(raw):
    if not NUMBER.fullmatch(raw):
        raise ValueError(f'Invalid voice-score value "{raw}".')
    value = float(raw)
    if not math.isfinite(value):
        raise ValueError("Use a finite voice-score value.")
    return value


def score(text, bpm, pace, pitch):
    result = []
    style = Phrase(pitch=pitch, pace=pace)
    cursor = 0

    def attach(value):
        nonlocal style
        if value.strip():
            result.append(replace(style, text=value.strip()))
            style = replace(style, duration=0)

    for match in DIRECTIVE.finditer(text):
        attach(text[cursor:match.start()])
        cursor = match.end()
        tag, value = match[1].lower(), match[2].strip().lower()
        if tag == "pause":
            suffix = "ms" if value.endswith("ms") else "s" if value.endswith("s") else ""
            if not suffix:
                raise ValueError("Set pause length with ms or s, for example {pause 250ms}.")
            seconds = number(value[:-len(suffix)].strip()) * (.001 if suffix == "ms" else 1.)
            if not 0 <= seconds <= 600:
                raise ValueError("Pause must be between 0 and 600 seconds.")
            result.append(Phrase(silence=seconds))
        elif tag == "rest":
            fraction = FRACTION.fullmatch(value)
            if not fraction or not int(fraction[2]):
                raise ValueError("Use a note value such as {rest 1/8} or {rest 1/4.}.")
            seconds = 240 / bpm * int(fraction[1]) / int(fraction[2]) * (1.5 if fraction[3] else 1.)
            if seconds > 600:
                raise ValueError("Rest must be no longer than 600 seconds.")
            result.append(Phrase(silence=seconds))
        elif tag == "tone":
            semitones = number(value[:-2].strip() if value.endswith("st") else value)
            if not -12 <= semitones <= 12:
                raise ValueError("Set tone from -12 to +12 semitones.")
            style = replace(style, pitch=semitones)
        elif tag == "pace":
            speed = number(value)
            if not speed.is_integer() or not 90 <= speed <= 255:
                raise ValueError("Set pace from 90 to 255 whole words per minute.")
            style = replace(style, pace=int(speed))
        else:
            beats = number(value)
            if not 0 < beats <= 64:
                raise ValueError("Set the next phrase length from above zero to 64 beats.")
            style = replace(style, duration=beats * 60 / bpm)
    attach(text[cursor:])
    if not any(phrase.text for phrase in result):
        raise ValueError("Enter a line of dialogue to generate.")
    return result


def tempo_filters(tempo):
    filters = []
    while tempo > 2:
        filters.append("atempo=2")
        tempo /= 2
    while tempo < .5:
        filters.append("atempo=0.5")
        tempo *= 2
    if abs(tempo-1) > 1e-6:
        filters.append(f"atempo={tempo:.8f}")
    return filters


def transform(executable, rubberband, original, target, phrase):
    pitch = 2 ** (phrase.pitch / 12)
    with wave.open(str(original), "rb") as wav:
        rate = wav.getframerate()
        duration = wav.getnframes() / rate
    tempo = duration / phrase.duration if phrase.duration else 1
    filters = []
    if rubberband and phrase.pitch:
        filters.append(f"rubberband=pitch={pitch:.8f}:tempo={tempo:.8f}:formant=preserved")
    else:
        if phrase.pitch:
            filters.extend([f"asetrate={round(rate*pitch)}", f"aresample={rate}"])
            tempo /= pitch
        filters.extend(tempo_filters(tempo))
    if filters:
        run([executable, "-v", "error", "-nostdin", "-i", original, "-af", ",".join(filters),
             "-ac", "1", "-ar", str(OUTPUT_RATE), "-c:a", "pcm_s16le", target])
        return target
    return original


def read_mono(path):
    with wave.open(str(path), "rb") as wav:
        if wav.getsampwidth() != 2:
            raise ValueError("The speech processor expects 16-bit PCM WAV from the engine.")
        channels, rate = wav.getnchannels(), wav.getframerate()
        data = array("h", wav.readframes(wav.getnframes()))
    if sys.byteorder == "big":
        data.byteswap()
    if channels > 1:
        data = array("h", (round(sum(data[i:i + channels]) / channels) for i in range(0, len(data), channels)))
    if not data:
        raise ValueError("The speech engine returned no usable samples.")
    if rate == OUTPUT_RATE:
        return data
    output_count = round(len(data) * OUTPUT_RATE / rate)
    step = rate / OUTPUT_RATE
    output = array("h")
    for i in range(output_count):
        index = i * step
        a = min(int(index), len(data) - 1)
        b = min(a + 1, len(data) - 1)
        output.append(round(data[a] + (data[b] - data[a]) * (index - a)))
    return output


def eq(samples, bands):
    if not any(bands):
        return samples
    # Parallel complementary bands. Flat gains sum back to the original signal.
    low_gain, mid_gain, high_gain = (10 ** (db/20) for db in bands)
    low_a = 1 - math.exp(-math.tau * 180 / OUTPUT_RATE)
    high_a = 1 - math.exp(-math.tau * 3500 / OUTPUT_RATE)
    low = mid_low = 0.
    filtered = array("f")
    peak = 1.
    for sample in samples:
        low += low_a * (sample - low)
        mid_low += high_a * (sample - mid_low)
        value = low * low_gain + (mid_low - low) * mid_gain + (sample - mid_low) * high_gain
        peak = max(peak, abs(value))
        filtered.append(value)
    level = min(1., 32700 / peak)
    return array("h", (round(value * level) for value in filtered))


def render_score(phrases, audio_files, destination, bands, ffmpeg=None, rubberband=False):
    samples = array("h")
    records = []
    files = iter(audio_files)
    for index, phrase in enumerate(phrases, 1):
        start = len(samples)
        if phrase.text:
            file = next(files)
            if phrase.pitch or phrase.duration:
                file = transform(ffmpeg, rubberband, file, file.with_name(f"{file.stem}-adjusted.wav"), phrase)
            data = read_mono(file)
            if phrase.duration:
                wanted = round(phrase.duration * OUTPUT_RATE)
                data = data[:wanted]
                if len(data) < wanted:
                    data.extend(array("h", [0]) * (wanted - len(data)))
            samples.extend(data)
        elif phrase.silence:
            samples.extend(array("h", [0]) * round(phrase.silence * OUTPUT_RATE))
        records.append({"text": phrase.text, "start_seconds": start / OUTPUT_RATE,
                        "end_seconds": len(samples) / OUTPUT_RATE,
                        "pitch_semitones": phrase.pitch if phrase.text else None})
    samples = eq(samples, bands)
    if sys.byteorder == "big":
        samples.byteswap()
    with wave.open(str(destination), "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(OUTPUT_RATE)
        output.writeframes(samples.tobytes())
    return records
