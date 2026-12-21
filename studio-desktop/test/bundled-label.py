import base64, hashlib, json, os, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from music_label_library import act
with tempfile.TemporaryDirectory() as folder:
    os.environ["LIGHTEK_MUSIC_LIBRARY"] = folder
    masters = act({"action":"list"})["masters"]
    catalog = json.loads((Path(__file__).resolve().parent.parent/"web/assets/label/catalog.json").read_text())
    assert len(masters) == len(catalog["masters"]); assert sum(m["kind"] == "master" for m in masters) == 3; assert sum(m["kind"] == "sample" for m in masters) == 4
    for original in catalog["masters"]:
        item = next(m for m in masters if m["id"] == "bundled-"+original["id"])
        assert item["bundled"] is True
        result = act({"action":"get","id":item["id"]})
        data = base64.b64decode(result["data"].split(",",1)[1])
        assert len(data) == original["bytes"]
        assert hashlib.sha256(data).hexdigest() == original["sha256"]
        print(item["title"],len(data),"bytes: exact SHA-256 verified.")
