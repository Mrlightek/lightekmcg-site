"""Project overlays for the production catalog. Source pins stay in the vault."""
import json
from uuid import uuid4

from film import lightek_runtime as rt
from film.lightek_runtime import require

RELATIONS = {"related", "uses", "matches", "requires"}


def read(db, project, sources):
    db.execute("""CREATE TABLE IF NOT EXISTS production_asset(
        project TEXT, id TEXT, body TEXT NOT NULL, PRIMARY KEY(project,id))""")
    rows = {x["id"]: x for x in sources}
    for key, raw in db.execute("SELECT id,body FROM production_asset WHERE project=?", (project,)):
        if key not in rows and not key.startswith("stack-"):
            continue
        item = rows.setdefault(key, dict(id=key, kind="Composition", tags=[]))
        item.update(json.loads(raw))
        item["tags"] = list(dict.fromkeys(item["keywords"] + item["tags"]))
    for item in rows.values():
        item.setdefault("category", item["kind"])
        if item.get("crop"):
            item.setdefault("family", "seat-" + str(item["crop"][1]))
    return rows


def check_layers(layers, rows):
    require(isinstance(layers, list) and 1 <= len(layers) <= 12,
            "Add 1–12 independently editable layers")
    for layer in layers:
        require(isinstance(layer, dict) and set(layer) == {"source","x","y","endX","endY","size"},
                "Provide a source, size and both positions")
        source = layer["source"]
        require(isinstance(source, str) and source in rows and not source.startswith("stack-"),
                "Replace unavailable layers with individual source assets")
        for field in ("x", "y", "endX", "endY", "size"):
            require(type(layer[field]) is int and (5 if field == "size" else 0) <= layer[field] <= 100,
                    "Use whole percentages from 0 to 100, size at least 5")


def save(db, project, rows, aliases, body):
    key = body.get("asset") or "stack-" + uuid4().hex
    old = rows.get(key, {})
    require(old or not body.get("asset"), "Source unavailable")
    require(body.get("revision") == old.get("revision", 0), "Asset changed. Reopen the library.")
    record = dict(revision=uuid4().hex)
    for field, limit in (("name", 96), ("category", 48), ("notes", 2000)):
        value = body.get(field, "")
        require(isinstance(value, str) and len(value) <= limit and (field == "notes" or value.strip()),
                "Check " + field)
        record[field] = value.strip()
    tags = body.get("keywords")
    require(isinstance(tags, list) and len(tags) <= 32, "Use up to 32 keywords")
    record["keywords"] = list(dict.fromkeys(rt.normalize(t) for t in tags))
    for tag in record["keywords"]:
        require(tag and len(tag.split()) <= 8 and len(tag) <= 96 and not tag.isdecimal()
                and not set(tag.split()) & {"then","next","no","not","without","except","never"}
                and tag not in rt.SKIP | set(rt.CAMERA) | set(rt.GRADE)
                and aliases.get(tag,key) == key, "Reserved or mapped keyword · " + tag)
    links = body.get("links", [])
    require(isinstance(links, list) and len(links) <= 64, "Check relationships")
    record["links"] = []
    for link in links:
        require(isinstance(link, dict) and link.get("type") in RELATIONS
                and link.get("target") in rows and link["target"] != key, "Invalid relationship")
        pair = dict(type=link["type"], target=link["target"])
        if pair not in record["links"]:
            record["links"].append(pair)
    if key.startswith("stack-"):
        check_layers(body.get("layers"), rows)
        record["layers"] = body["layers"]
        parent = old.get("parent") or body.get("parent")
        if parent:
            require(parent in rows and parent != key, "Choose a variant source")
            record.update(parent=parent, family=rows[parent].get("family",parent))
        require(record["keywords"], "Give the composition a distinct shot keyword")
        first = record["keywords"][0]
        require(not any(first in map(rt.normalize, x["tags"]) for k,x in rows.items() if k != key),
                "Choose a unique first keyword for this variant")
    else:
        require(not body.get("layers"), "Create a variant to add layers")
    dependencies({**rows, key: record}, [key])
    db.execute("INSERT OR REPLACE INTO production_asset VALUES(?,?,?)",
               (project,key,json.dumps(record)))
    return dict(id=key)


def dependencies(rows, keys):
    # Iterative traversal also handles long chains supplied by project authors.
    done, active = {}, set()
    todo = [(k,False) for k in keys]
    while todo:
        key, leaving = todo.pop()
        if key in done:
            continue
        require(key in rows, "Restore or replace missing dependency " + key)
        item = rows[key]
        if leaving:
            active.remove(key)
            done[key] = item.get("revision",0)
            continue
        require(key not in active, "Circular required relationship")
        active.add(key)
        todo.append((key,True))
        todo.extend((x["target"],False) for x in item.get("links",[]) if x["type"] == "requires")
        if "layers" in item:
            check_layers(item["layers"],rows)
            todo.extend((x["source"],False) for x in item["layers"])
    return done


def prepare(plan, rows):
    for i, shot in enumerate(plan["shots"],1):
        try:
            keys = shot["keys"]
            shot["dependencies"] = dependencies(rows,keys)
            stacks = [k for k in keys if "layers" in rows[k]]
            if stacks:
                require(len(keys)==1, "Add other sources inside the composition or use a separate shot")
                shot["layers"] = rows[stacks[0]]["layers"]
        except ValueError as error:
            plan["questions"].append(dict(shot=i,phrase="",reason=str(error),choices=[]))
    return plan
