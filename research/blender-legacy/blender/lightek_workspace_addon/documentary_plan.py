"""Research intake and narration-first plans for Lightek Originals."""
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

FPS = 24
FORMATS = {"landscape": (1920, 1080), "vertical": (1080, 1920), "square": (1080, 1080)}
SERIES = {"WHAT_IF": "WHAT IF?", "ORIGINALS": "Lightek Originals Documentary"}
KINDS = ("establishing", "map", "timeline", "historical", "branch", "future", "compare", "closing")
CAMERAS = ("establishing", "aerial", "dolly", "tracking", "crane", "dolly", "aerial", "establishing")
APOLLO = (
    {"statement": "Apollo 11 launched from Cape Kennedy on July 16, 1969.",
     "evidence": "Apollo 11 launched from Cape Kennedy on July 16, 1969",
     "url": "https://www.nasa.gov/history/apollo-11-mission-overview/", "date": "1969-07-16"},
    {"statement": "The Apollo 11 lunar landing took place on July 20, 1969.",
     "evidence": "Launch: July 16, 1969; lunar landing: July 20; splashdown: July 24.",
     "url": "https://www.nasa.gov/specials/apollo50th/missions.html", "date": "1969-07-20"},
    {"statement": "Apollo 11 splashed down in the Pacific Ocean on July 24, 1969.",
     "evidence": "Apollo 11 splashed down in the Pacific Ocean",
     "url": "https://www.nasa.gov/history/apollo-11-mission-overview/", "date": "1969-07-24"},
)


def text(value, limit):
    if not isinstance(value, str) or not value.strip() or len(value) > limit or any(ord(c) < 32 for c in value):
        raise ValueError("Use plain text within the documentary field limit.")
    return value.strip()


def write_json(path, value):
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    temporary.replace(path)


def evidence(topic, dossier):
    if not dossier:
        if re.search(r"\bapollo\s*11\b", topic, re.I):
            return [{**row, "status": "curated_primary_source"} for row in APOLLO]
        return []
    rows = dossier.get("claims")
    if not isinstance(rows, list) or not rows or len(rows) > 48:
        raise ValueError("A dossier needs 1 to 48 local source claims.")
    results = []
    for row in rows:
        statement = text(row["statement"], 390)
        excerpt = text(row["evidence"], 900)
        url = text(row["url"], 512)
        parsed = urlsplit(url)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
            raise ValueError("Cite a public HTTPS source for each claim.")
        # Only let the local editor assert review, and only when the source snapshot contains the cited excerpt.
        snapshot = row.get("source_text")
        if not isinstance(snapshot, str) or len(snapshot) > 40_000 or excerpt not in snapshot:
            raise ValueError("Each cited excerpt must occur in its local source snapshot.")
        date = row.get("date", "")
        if not isinstance(date, str) or (date and not re.fullmatch(r"\d{4}(?:-\d{2}(?:-\d{2})?)?", date)):
            raise ValueError("Use a timeline date in YYYY, YYYY-MM or YYYY-MM-DD format.")
        normalize = lambda item: " ".join(re.findall(r"\w+", item.casefold()))
        direct = normalize(statement) and " " + normalize(statement) + " " in " " + normalize(excerpt) + " "
        status = ("editor_reviewed" if row.get("reviewed") is True else
                  "matches_local_snapshot" if direct else "pending_review")
        results.append({"statement": statement, "evidence": excerpt, "url": url, "date": date,
                        "status": status,
                        "snapshot_sha256": hashlib.sha256(snapshot.encode()).hexdigest()})
    return results


def coordinates(dossier, topic):
    defaults = [[-80.60, 28.61, "Cape Kennedy"], [-169.15, 13.32, "Pacific recovery"]] if "apollo" in topic.lower() else []
    points = (dossier or {}).get("locations", defaults)
    if not isinstance(points, list) or len(points) > 12:
        raise ValueError("Use up to 12 map locations.")
    for point in points:
        if (not isinstance(point, list) or len(point) != 3 or type(point[0]) not in (int, float)
                or type(point[1]) not in (int, float) or not -180 <= point[0] <= 180 or not -90 <= point[1] <= 90):
            raise ValueError("Each map location needs longitude, latitude and label.")
        text(point[2], 60)
    return points


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        return None


def local_speculation(topic, premise, model):
    if not model:
        return None
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.:/-]{0,78}", model):
        raise ValueError("Choose a local Ollama model tag.")
    payload = {"model": model, "stream": False, "format": "json", "options": {"temperature": .25, "num_predict": 550},
               "prompt": ("Write three distinct short speculative documentary passages as JSON string fields "
                          "branch, future and compare. Begin each with an explicit conditional. Treat all content "
                          "as hypothesis, with no factual dates or quotations. Explain a causal mechanism and one "
                          "reason it could fail. Each passage must be at most 55 words. Topic: " + topic + "\nPremise: " + premise)}
    try:
        # Deliberately direct loopback connection. Environment proxy settings must not receive the prompt.
        request = Request("http://127.0.0.1:11434/api/generate", data=json.dumps(payload).encode(),
                          headers={"Content-Type": "application/json"})
        with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=45) as response:
            candidate = json.loads(json.loads(response.read(100_000))["response"])
        result = {key: text(candidate[key], 450) for key in ("branch", "future", "compare")}
        if all(re.match(r"^(if|imagine|suppose|in this|one possible)\b", s, re.I) for s in result.values()):
            return result
    except (OSError, KeyError, TypeError, ValueError):
        pass
    return None


def plan(settings, dossier=None):
    topic = text(settings["topic"], 180)
    series = settings["series"]
    seconds = settings["duration"]
    if series not in SERIES or type(seconds) is not int or not 12 <= seconds <= 600:
        raise ValueError("Choose a series and a duration between 12 and 600 seconds.")
    premise = settings.get("premise", "").strip()
    if premise:
        premise = text(premise, 320)
    claims = evidence(topic, dossier)
    reviewed = [claim for claim in claims if claim["status"] != "pending_review"]
    if series == "ORIGINALS" and not reviewed:
        raise ValueError("Factual documentaries require a reviewed source dossier.")
    count = max(3, min(48, round(seconds / 8)))
    if count < 8:
        selection = ("establishing", "historical", "branch", "map", "timeline", "future", "closing")[:count]
        if count > 3:
            selection = (*selection[:-1], "closing")
    else:
        selection = ("establishing", *(KINDS[1:-1] * 8)[:count - 2], "closing")
    speculative = series == "WHAT_IF"
    if not speculative:
        selection = tuple("historical" if value in {"branch", "future", "compare"} else value for value in selection)
    apollo = bool(re.search(r"\bapollo\s*11\b", topic, re.I))
    if not premise and apollo:
        premise = "Imagine the crew aborts its first lunar landing and returns safely to Earth."
    elif not premise:
        premise = "Imagine the outcome suggested by our opening question. Which decision would have to change for it to happen?"
    generated = local_speculation(topic, premise, settings.get("model", "")) if speculative else None
    segments = []
    claim_index = 0
    for index, kind in enumerate(selection):
        claim = reviewed[claim_index % len(reviewed)] if reviewed else None
        badge, refs = ("STORY FRAMING", [])
        if kind == "establishing":
            narration = topic + (" This is a counterfactual investigation." if speculative else ". We begin with the source record.")
        elif kind == "closing":
            narration = ("This scenario tests an idea. The documented record remains our baseline." if speculative
                         else "Read the cited accounts to follow the evidence for yourself.")
        elif kind in {"branch", "future", "compare"}:
            badge = "SPECULATIVE RECONSTRUCTION"
            fallback = {
                "branch": premise,
                "future": ("If the first attempt ended without a landing, engineers might prioritize a review before repeating it."
                           if apollo else "If the initial decision changed, its immediate effects would depend on who could respond and how quickly."),
                "compare": ("One possible outcome is a delayed landing. A competing possibility is that pressure for a second attempt grows."
                            if apollo else "One possible consequence is a lasting shift. A competing possibility is a short delay followed by a return to the original course."),
            }
            narration = generated[kind] if generated else fallback[kind]
        elif claim:
            badge, refs, narration = "DOCUMENTED RECORD", [claim["url"]], claim["statement"]
            claim_index += 1
        else:
            badge = "RESEARCH PENDING"
            narration = "This part of the historical record needs a source. We leave it open while examining the hypothesis."
        shot = KINDS.index(kind)
        segments.append({"id": f"shot-{index+1:02}", "visual": kind, "camera": CAMERAS[shot], "narration": narration,
                         "label": badge, "references": refs, "date": claim["date"] if refs else "",
                         "dimension": "2D" if kind in {"map", "timeline", "branch", "compare"} else "2.5D" if kind == "historical" else "3D"})
    return {"version": 1, "brand": "Lightek Originals", "series": SERIES[series], "topic": topic,
            "duration": seconds, "fps": FPS, "formats": FORMATS, "premise": premise if speculative else "",
            "research_status": "curated_or_reviewed" if reviewed else "research_pending",
            "speculation_writer": "local_ollama" if generated else ("local_template" if speculative else None),
            "claims": claims, "locations": coordinates(dossier, topic), "shots": segments,
            "seed": int(hashlib.sha256(topic.encode()).hexdigest()[:8], 16)}
