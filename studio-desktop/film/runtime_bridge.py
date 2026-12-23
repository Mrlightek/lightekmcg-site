"""Desktop owns prompt resolution and private sources. Linux only receives built-in shot keys."""

from contextlib import closing
import base64, hashlib, http.client, json, os, subprocess, sys
from uuid import uuid4
from film import lightek_runtime as rt, image_studio as images, surface_library
from film.lii_v1.lii.core import LIIError
from film.lii_v1.lii import store
from film.lightek_runtime import require


def send(request):
    port = os.getenv("LIGHTEK_RUNTIME_PORT")
    if not port:
        return rt.worker(request)
    token = os.getenv("LIGHTEK_RUNTIME_TOKEN", "")
    require(len(token) >= 32, "Configure the local worker token")
    c = http.client.HTTPConnection("127.0.0.1", int(port), timeout=300)
    try:
        c.request(
            "POST",
            "/v1/jobs",
            json.dumps(request),
            {"Authorization": "Bearer " + token, "Content-Type": "application/json"},
        )
        r = c.getresponse()
        require(r.status == 200, "Runtime rejected the job")
        result = json.loads(r.read(45000000))
        require(result["schema"] == rt.VERSION, "Wrong runtime version")
        if request["action"] == "render":
            keys = {k for shot in request["shots"] for k in shot["keys"]}
            wanted = {
                k: hashlib.sha256(
                    (rt.ART / rt.FILES[k.split("-")[0]]).read_bytes()
                ).hexdigest()
                for k in keys
            }
            require(result["assets"] == wanted, "Worker assets differ from Studio")
            prefix, encoded = result["media"].split(",", 1)
            require(
                prefix
                == (
                    "data:image/png;base64"
                    if request.get("still")
                    else "data:video/mp4;base64"
                )
                and hashlib.sha256(base64.b64decode(encoded, validate=True)).hexdigest()
                == result["sha256"],
                "Damaged result",
            )
        return result
    finally:
        c.close()


def surfaces():
    return [
        dict(
            id="surface-" + m["id"],
            name=m["name"],
            kind="Surface",
            group=m["group"],
            color=m["color"],
            tags=[m["name"], m["group"]],
        )
        for m in surface_library.catalog()
    ]


def texture(key):
    script = 'from film.surface_library import maps;import sys;print(maps(sys.argv[1])["texture"])'
    managed = images.lii.ROOT.parent / "film-managed/current/bin/python"
    for py in dict.fromkeys([str(managed), sys.executable]):
        try:
            value = subprocess.check_output(
                [py, "-c", script, key],
                cwd=rt.ROOT,
                stderr=subprocess.DEVNULL,
                timeout=30,
            )
            return images.read_png(value.decode().strip())
        except (OSError, subprocess.SubprocessError):
            continue
    raise ValueError("Surface generation needs the managed film runtime")


def catalog(s):
    rows = rt.catalog() + surfaces()
    for row in images.gallery(s)["records"]:
        if row["type"] != "artwork":
            continue
        pin = row["pin"]
        if s.references_in([pin]):
            continue
        key = "art-" + pin["digest"]
        if any(x["id"] == key for x in rows):
            continue
        rows.append(
            dict(
                id=key,
                pin=pin,
                kind="Project",
                name="Frame " + key[4:12],
                tags=["frame " + key[4:12]],
            )
        )
    return rows


def dispatch(b):
    action = b["action"]
    if action == "projects":
        return images.dispatch(dict(operation="catalog"))["projects"]
    if action == "health":
        return send(dict(action="health", schema=rt.VERSION))
    p = b["project"]
    with closing(images.open_project(p)) as db:
        s = images.Studio(db, p)
        db.execute(
            "CREATE TABLE IF NOT EXISTS runtime_alias(project TEXT,phrase TEXT,asset TEXT,PRIMARY KEY(project,phrase))"
        )
        db.execute(
            "CREATE TABLE IF NOT EXISTS runtime_receipt(project TEXT,id TEXT,plan TEXT,PRIMARY KEY(project,id))"
        )
        items = catalog(s)
        byid = {x["id"]: x for x in items}
        aliases = dict(
            db.execute("SELECT phrase,asset FROM runtime_alias WHERE project=?", (p,))
        )
        if action == "thumbnail":
            item = byid.get(b["asset"], {})
            require("pin" in item, "Choose eligible project artwork")
            pin = item["pin"]
            s.visible(pin)
            data = images.pixels(
                s.blob(s.rec(pin, "artwork")["blob"]), dict(kind="fit", size=[180, 160])
            )
            s.visible(pin)
            return dict(image=images.url(data))
        if action == "catalog":
            for item in items:
                item["aliases"] = [k for k, v in aliases.items() if v == item["id"]]
            return dict(
                items=items,
                worker=(
                    "Linux bridge"
                    if os.getenv("LIGHTEK_RUNTIME_PORT")
                    else "Native CPU"
                ),
                recent=[
                    json.loads(x[0])
                    for x in db.execute(
                        "SELECT plan FROM runtime_receipt WHERE project=? ORDER BY rowid DESC LIMIT 10",
                        (p,),
                    )
                ],
            )
        if action in ("map", "remove"):
            phrase = rt.normalize(b["phrase"])
            require(
                phrase
                and len(phrase.split()) <= 8
                and len(phrase) <= 96
                and not set(phrase.split())
                & {"then", "next", "no", "not", "without", "except", "never"}
                and phrase not in rt.SKIP | set(rt.CAMERA) | set(rt.GRADE)
                and not phrase.isdecimal(),
                "Choose a distinct keyword or short phrase",
            )
            choices = [x["id"] for x in items if phrase in x["tags"]]
            require(b.get("confirmed") is True, "Confirm this project mapping")
            with store.tx(db):
                prior = db.execute(
                    "SELECT asset FROM runtime_alias WHERE project=? AND phrase=?",
                    (p, phrase),
                ).fetchone()
                if action == "remove":
                    require(prior and prior[0] == b["asset"], "Mapping changed")
                    db.execute(
                        "DELETE FROM runtime_alias WHERE project=? AND phrase=?",
                        (p, phrase),
                    )
                else:
                    require(
                        b["asset"] in byid and len(choices) != 1 and not prior,
                        "Choose an available asset or remove the existing mapping first",
                    )
                    db.execute(
                        "INSERT INTO runtime_alias VALUES(?,?,?)",
                        (p, phrase, b["asset"]),
                    )
            return dict(ok=True)
        require(action in ("plan", "render"), "Unknown runtime action")
        result = rt.plan(b["prompt"], items, aliases)
        result["digest"] = hashlib.sha256(
            json.dumps(result, sort_keys=True).encode()
        ).hexdigest()
        if action == "plan":
            return result
        require(
            not result["questions"] and b.get("digest") == result["digest"],
            "Resolve open questions and review the current plan",
        )
        private = {}
        pins = []
        for shot in result["shots"]:
            for k in shot["keys"]:
                row = byid[k]
                if row["kind"] == "Project":
                    pin = row["pin"]
                    s.visible(pin)
                    pins.append(pin)
                    private[k] = s.blob(s.rec(pin, "artwork")["blob"])
                if row["kind"] == "Surface" and k not in private:
                    private[k] = texture(k[8:])
        still = b.get("still") is True
        if private:
            out = rt.render(result["shots"], private, still)
        else:
            out = send(
                dict(
                    schema=rt.VERSION,
                    action="render",
                    shots=result["shots"],
                    still=still,
                )
            )
        with store.tx(db):
            for pin in pins:
                s.visible(pin)
            receipt = dict(
                result,
                still=still,
                frames=out["frames"],
                sha256=out["sha256"],
                assets=out["assets"],
                worker=(
                    "native"
                    if private or not os.getenv("LIGHTEK_RUNTIME_PORT")
                    else "bridge"
                ),
            )
            db.execute(
                "INSERT INTO runtime_receipt VALUES(?,?,?)",
                (p, uuid4().hex, json.dumps(receipt)),
            )
        return dict(receipt=receipt, media=out["media"])


def act(b):
    try:
        return dispatch(b)
    except (LIIError, subprocess.SubprocessError, http.client.HTTPException) as exc:
        raise ValueError("Check the model vault or local worker") from exc
