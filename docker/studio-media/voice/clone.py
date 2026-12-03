#!/usr/bin/env python3
"""Synthesize a Studio take from an authorized, normalized reference WAV."""
import argparse
import os
from pathlib import Path
import sys
import wave

import numpy as np
import sherpa_onnx as sherpa


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--reference", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    text = sys.stdin.buffer.read(2001).decode("utf-8").strip()
    if not 1 <= len(text) <= 500 or "\0" in text:
        parser.error("Enter 1–500 characters of dialogue")

    with wave.open(args.reference, "rb") as reference:
        rate = reference.getframerate()
        frames = reference.getnframes()
        if (reference.getnchannels(), reference.getsampwidth(), rate) != (1, 2, 24000) or not 3 * rate <= frames <= 15 * rate:
            parser.error("Expected 3–15 seconds of normalized reference audio")
        samples = np.frombuffer(reference.readframes(frames), dtype="<i2")

    directory = Path(os.environ.get("LIGHTEK_POCKET_MODELS", "/opt/lightek-voice/pocket"))
    pocket = sherpa.OfflineTtsPocketModelConfig(
        lm_flow=str(directory / "lm_flow.int8.onnx"),
        lm_main=str(directory / "lm_main.int8.onnx"),
        encoder=str(directory / "encoder.onnx"),
        decoder=str(directory / "decoder.int8.onnx"),
        text_conditioner=str(directory / "text_conditioner.onnx"),
        vocab_json=str(directory / "vocab.json"),
        token_scores_json=str(directory / "token_scores.json"),
    )
    model = sherpa.OfflineTtsModelConfig(pocket=pocket, num_threads=1, provider="cpu")
    tts = sherpa.OfflineTts(sherpa.OfflineTtsConfig(model=model))
    config = sherpa.GenerationConfig()
    config.reference_audio = (samples.astype(np.float32) / 32768).tolist()
    config.reference_sample_rate = rate
    config.num_steps = 5
    config.extra = {"max_reference_audio_len": "15", "seed": "42"}
    audio = tts.generate(text, config)
    output = np.asarray(audio.samples)
    if not output.size or not np.isfinite(output).all() or np.max(np.abs(output)) < 0.0001:
        raise ValueError("Voice model generated no audible speech")
    with wave.open(args.output, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(audio.sample_rate)
        wav.writeframes((np.clip(output, -1, 1) * 32767).astype("<i2").tobytes())


if __name__ == "__main__":
    main()
