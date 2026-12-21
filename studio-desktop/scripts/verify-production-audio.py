"""Fail source builds if bundled production audio is missing or corrupt."""
import hashlib
import json
from pathlib import Path
import sys

assets=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parent.parent/"web/assets"
def checked(data, sha, length, name):
    if len(data)!=length or hashlib.sha256(data).hexdigest()!=sha:
        raise ValueError("Production audio does not match manifest: "+name)
label=assets/"label"
catalog=json.loads((label/"catalog.json").read_text())
for m in catalog["masters"]:
    checked(b"".join((label/p).read_bytes() for p in m["parts"]),m["sha256"],m["bytes"],m["title"])
directory=assets/"instruments"
count=0
for manifest in ("acoustic-expansion.json","caribbean.json"):
    doc=json.loads((directory/manifest).read_text())
    packs={}
    for p in doc["packs"]:
        packs[p["name"]]=(directory/p["name"]).read_bytes()
        checked(packs[p["name"]],p["sha256"],p["bytes"],p["name"])
    for p in doc["patches"]:
        for s in p["samples"]:
            checked(packs[s["pack"]][s["offset"]:s["offset"]+s["bytes"]],s["sha256"],s["bytes"],s["source"])
            count+=1
print("Verified",len(catalog["masters"]),"label recordings and",count,"acoustic recordings.")
