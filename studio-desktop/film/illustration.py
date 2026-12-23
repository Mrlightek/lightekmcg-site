"""Explicit per-picture external illustration. Never called by automatic casting."""

import base64
import http.client
import json
import os
from pathlib import Path


def illustrate(request):
    if not isinstance(request, dict) or request.get("consent") != "send-one-edit":
        raise ValueError("Confirm this illustration before sending.")
    key = os.environ.get("OPENAI_API_KEY", "").strip()
    if not key:
        raise ValueError(
            "No OPENAI_API_KEY configured. Import a transparent illustration or launch Studio with the key configured."
        )
    prompt = request.get("prompt")
    photo = request.get("reference")
    if (
        not isinstance(prompt, str)
        or not 1 <= len(prompt) <= 4500
        or not isinstance(photo, str)
        or not photo.startswith("data:image/png;base64,")
        or len(photo) > 13000000
    ):
        raise ValueError("Choose a PNG reference and a short illustration brief.")
    if not base64.b64decode(photo.split(",", 1)[1], validate=True).startswith(
        b"\x89PNG\r\n\x1a\n"
    ):
        raise ValueError("Invalid reference.")
    guide = Path(__file__).resolve().parents[1] / "web/assets/production/shelly.webp"
    style = "data:image/webp;base64," + base64.b64encode(guide.read_bytes()).decode()
    data = dict(
        model="gpt-image-1.5",
        size="1024x1536",
        quality="high",
        background="transparent",
        output_format="png",
        prompt=prompt,
        images=[dict(image_url=p) for p in (photo, style)],
    )
    conn = http.client.HTTPSConnection("api.openai.com", timeout=240)
    try:
        conn.request(
            "POST",
            "/v1/images/edits",
            json.dumps(data).encode(),
            {"Content-Type": "application/json", "Authorization": "Bearer " + key},
        )
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError(
                f"Illustration service returned HTTP {response.status}. Check API access or import a transparent PNG."
            )
        art = json.loads(response.read(16000000))["data"][0]["b64_json"]
        if not base64.b64decode(art, validate=True).startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError()
        return dict(art="data:image/png;base64," + art)
    except (
        OSError,
        http.client.HTTPException,
        KeyError,
        IndexError,
        TypeError,
        json.JSONDecodeError,
    ) as exc:
        raise ValueError("Illustration unavailable. No automatic retry.") from exc
    finally:
        conn.close()
