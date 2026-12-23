"""Desktop owns prompt resolution and private sources. Linux only receives built-in shot keys."""

from contextlib import closing
import base64, hashlib, http.client, json, os, subprocess, sys
from uuid import uuid4
from film import production_assets as library, lightek_runtime as rt, image_studio as images, surface_library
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
    seen = set()
    for ident, revision, digest in s.db.execute(
        "SELECT id,revision,digest FROM lii_record "
        "WHERE tenant=? AND project=? AND type='artwork' ORDER BY rowid DESC",
        (s.t, s.p),
    ):
        if digest in seen:
            continue
        pin = dict(id=ident, revision=revision, digest=digest)
        try:
            s.visible(pin)
            if s.references_in([pin]):
                continue
        except LIIError:
            continue
        seen.add(digest)
        key = "art-" + digest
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


def preflight(s, rows, result):
    """Check each distinct source once, including transitive requirements."""
    checked = {}
    for number, shot in enumerate(result["shots"], 1):
        shot["sources"] = {}
        for key in shot.get("dependencies", {}):
            row = rows[key]
            if "layers" in row:
                continue
            try:
                if key not in checked:
                    if "pin" in row:
                        s.visible(row["pin"])
                        raw = s.blob(s.rec(row["pin"], "artwork")["blob"])
                    elif row["kind"] == "Surface":
                        raw = texture(key[8:])
                    else:
                        raw = (rt.ART / rt.FILES[key.split("-")[0]]).read_bytes()
                    require(raw, "Empty source")
                    checked[key] = hashlib.sha256(raw).hexdigest()
                shot["sources"][key] = checked[key]
            except (OSError, ValueError, LIIError):
                result["questions"].append(dict(
                    shot=number, phrase="", choices=[],
                    reason="Restore or replace " + row["name"] + " before rendering."
                ))
    return result


def inputs(s, byid, shots):
    private = {}
    pins = []
    stacks = {}
    for shot in shots:
        if "layers" in shot:
            stacks[shot["keys"][0]] = shot["layers"]
        sources = [x["source"] for x in shot["layers"]] if "layers" in shot else shot["keys"]
        for k in set(sources):
            row = byid[k]
            if row["kind"] == "Project":
                pin = row["pin"]
                s.visible(pin)
                pins.append(pin)
                private[k] = s.blob(s.rec(pin, "artwork")["blob"])
            if row["kind"] == "Surface" and k not in private:
                private[k] = texture(k[8:])
    return private, pins, stacks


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
        if action == "saveAsset":
            with store.tx(db):
                rows = library.read(db,p,catalog(s))
                current = dict(db.execute("SELECT phrase,asset FROM runtime_alias WHERE project=?", (p,)))
                return library.save(db,p,rows,current,b)
        byid = library.read(db,p,catalog(s))
        items = list(byid.values())
        aliases = dict(
            db.execute("SELECT phrase,asset FROM runtime_alias WHERE project=?", (p,))
        )
        if action == "thumbnail":
            item = byid.get(b["asset"], {})
            if "layers" in item:
                key = item["id"]
                library.dependencies(byid, [key])
                shots = [dict(keys=[key], layers=item["layers"], seconds=1, grade="natural", camera="hold")]
                private, pins, stacks = inputs(s, byid, shots)
                out = rt.render(shots, private, True, stacks, thumbnail=True)
                for pin in pins:
                    s.visible(pin)
                return dict(image=out["media"])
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
            choices = [x["id"] for x in items if phrase in map(rt.normalize,x["tags"])]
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
        result = library.prepare(rt.plan(b["prompt"], items, aliases), byid)
        preflight(s, byid, result)
        result["digest"] = hashlib.sha256(
            json.dumps(result, sort_keys=True).encode()
        ).hexdigest()
        if action == "plan":
            return result
        require(
            not result["questions"] and b.get("digest") == result["digest"],
            "Resolve open questions and review the current plan",
        )
        private, pins, stacks = inputs(s, byid, result["shots"])
        still = b.get("still") is True
        if private or stacks:
            out = rt.render(result["shots"], private, still, stacks)
        else:
            out = send(
                dict(
                    schema=rt.VERSION,
                    action="render",
                    shots=[
                        {field: shot[field] for field in ("keys", "grade", "camera", "seconds")}
                        for shot in result["shots"]
                    ],
                    still=still,
                )
            )
        for shot in result["shots"]:
            for key, digest in shot["sources"].items():
                require(out["assets"].get(key, digest) == digest, "Source changed. Review shots again.")
        with store.tx(db):
            for pin in pins:
                s.visible(pin)
            current = library.read(db,p,catalog(s))
            for shot in result["shots"]:
                require(library.dependencies(current,shot["keys"]) == shot["dependencies"],
                        "Assets changed during render. Review shots again.")
            receipt = dict(
                result,
                still=still,
                frames=out["frames"],
                sha256=out["sha256"],
                assets=out["assets"],
                worker=(
                    "native"
                    if private or stacks or not os.getenv("LIGHTEK_RUNTIME_PORT")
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
