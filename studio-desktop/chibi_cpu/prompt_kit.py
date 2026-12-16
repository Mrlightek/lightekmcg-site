"""prompt_kit.py - wardrobe/hair/accessory/skin/eyes/expression -> token-budgeted SD1.5 prompt.

Pure stdlib. Python >= 3.8.
"""
from __future__ import annotations
import json, math, re
from pathlib import Path

HERE = Path(__file__).resolve().parent
WARDROBE = json.loads((HERE / "wardrobe.json").read_text())

# Style block. Swap `style_trigger` for your checkpoint's trigger word (e.g. 'modern disney style' for Mo-Di).
DEFAULT_STYLE = "3d animated film style, chibi caricature, big head, small body, glossy eyes"
NEGATIVE = ("photo, realistic, bad anatomy, extra fingers, bad hands, extra limbs, cropped, text, "
            "watermark, blurry, lowres, deformed, ugly")

# lower number = dropped last
PRIORITY = {"style": 0, "subject": 1, "outfit": 2, "hair": 3, "framing": 4, "skin": 5, "bg": 6,
            "accessories": 7, "eyes": 8, "expression": 9}

TOKEN_BUDGET = 140  # sd.cpp encodes CLIP prompts in 77-token chunks (verified in src/conditioning/conditioner.hpp);
                    # two chunks. Core tags (style/subject/outfit/hair/framing) sit first, so they land in chunk 1.


def est_tokens(text: str) -> int:
    """Rough CLIP-BPE estimate without the tokenizer (~1 token per 5 letters, 1 per punctuation/digit-run).
    Real counts are usually a bit lower; the CLIP window is 77 incl. BOS/EOS."""
    n = 0
    for w in re.findall(r"[A-Za-z]+|\d+|[^\sA-Za-z\d]", text):
        n += max(1, math.ceil(len(w) / 5)) if w[0].isalpha() else 1
    return n


def pick(group: str, key):
    if key is None or key == "":
        return ""
    if key.lower().startswith("custom:"):
        return key.split(":", 1)[1].strip()
    return WARDROBE.get(group, {}).get(key, key)


FRAMING = {  # legacy --mode values; named poses live in wardrobe.json["poses"]
    "fullbody": "full body, standing, hand on hip, head-to-toe, shoes visible",
    "portrait": "head and shoulders portrait, looking at camera",
}


def build_prompt(*, outfit=None, hair=None, accessories=None, bg=None, skin=None, eyes=None,
                 expression="smile", subject="woman", mode="fullbody", scene="", pose=None,
                 style=DEFAULT_STYLE, budget=TOKEN_BUDGET):
    """Return (prompt, report). Lowest-priority parts are dropped until the estimate fits `budget`."""
    parts = {
        "style": style,
        "subject": subject,
        "outfit": pick("outfits", outfit),
        "hair": pick("hair", hair),
        "framing": (scene if mode == "scene" and scene else pick("poses", pose) if pose else FRAMING.get(mode, FRAMING["fullbody"])),
        "skin": pick("skin", skin),
        "eyes": pick("eyes", eyes),
        "accessories": pick("accessories", accessories),
        "expression": pick("expressions", expression),
        "bg": pick("backgrounds", bg),
    }
    parts = {k: v for k, v in parts.items() if v}
    dropped = []
    order = sorted(parts, key=lambda k: PRIORITY[k], reverse=True)  # drop highest number first

    def join():
        return ", ".join(parts[k] for k in sorted(parts, key=lambda k: list(PRIORITY).index(k)))

    while est_tokens(join()) > budget and order:
        k = order.pop(0)
        if k in ("style", "subject"):
            break
        parts.pop(k, None)
        dropped.append(k)
    prompt = join()
    return prompt, {"est_tokens": est_tokens(prompt), "budget": budget, "dropped": dropped}


if __name__ == "__main__":
    p, r = build_prompt(outfit="painterly_blouse", hair="chestnut_curls", accessories="turquoise_pendant", bg="burgundy",
                        skin="brown", eyes="brown")
    print(p); print(r)
