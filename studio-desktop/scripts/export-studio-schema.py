#!/usr/bin/env python3
"""Export a schema-only LS/Nevaeh handoff from an empty initialized store.
No live project database, reference image, prompts, identity, or API keys are read.
"""
import argparse
import ast
import hashlib
import json
import re
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
import lom
import studio_asset_library
from film.lii_v1.lii import store as lii_store
from lightek_intelligence.store import WorkflowStore
from lightek_intelligence.university.ledger import University

LAZY = [
    "film/lai_v1/operations.py", "film/image_studio.py", "film/lii_library.py",
    "film/production_assets.py", "film/runtime_bridge.py",
]
CREATE = re.compile(r"^\s*CREATE\s+(?:TABLE|(?:UNIQUE\s+)?INDEX|VIRTUAL\s+TABLE|TRIGGER|VIEW)\b", re.I)


def constants(path):
    tree = ast.parse(path.read_text())
    return sorted([(n.lineno, n.value) for n in ast.walk(tree) if isinstance(n, ast.Constant)
                   and isinstance(n.value,str) and CREATE.match(n.value)], key=lambda n:n[0])


def catalog(db):
    result = []
    for typ, name, table, ddl in db.execute("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 WHEN 'view' THEN 2 ELSE 3 END,name"):
        entry = dict(type=typ,name=name,table=table,ddl=ddl)
        quoted = '"' + name.replace('"','""') + '"'
        if typ == "table":
            entry["columns"] = [dict(zip(("cid","name","type","notnull","default","pk"),r)) for r in db.execute(f"PRAGMA table_info({quoted})")]
            entry["foreignKeys"] = [dict(zip(("id","seq","target","from","to","onUpdate","onDelete","match"),r)) for r in db.execute(f"PRAGMA foreign_key_list({quoted})")]
        result.append(entry)
    return result


def dump(db,name,out):
    spec = catalog(db)
    sql = "PRAGMA foreign_keys=ON;\n" + "\n\n".join(x["ddl"].rstrip(";")+";" for x in spec)+"\n"
    (out/(name+".sql")).write_text("-- Schema only; no private rows. This is a DDL snapshot, not an app migration.\n"+sql)
    (out/(name+".json")).write_text(json.dumps(spec,indent=2)+"\n")
    # Test rebuilding the empty schema and compare columns/FKs/indexes exactly.
    with sqlite3.connect(":memory:") as rebuilt:
        rebuilt.executescript(sql)
        assert catalog(rebuilt)==spec
        assert rebuilt.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
    return sum(x["type"]=="table" for x in spec)


def route_map():
    path = HERE/"studio.py"
    data = path.read_text()
    routes = []
    for n,line in enumerate(data.splitlines(),1):
        if ("path ==" in line or "path[:" in line or "path.startswith(" in line or "path in (" in line) and ("/api" in line or '"api"' in line):
            routes.append(dict(line=n,condition=line.strip()))
    return routes


def copy_contracts(out):
    roots = [
        HERE/"schemas", HERE/"film/lii_v1/schemas", HERE/"film/lii_v1/registry",
        HERE/"film/lii_v1/sql", HERE/"film/lai_v1/schemas", HERE/"film/lai_v1/registry",
        HERE/"chibi_cpu/schema", HERE/"film/photo_template",
    ]
    copied=[]
    for root in roots:
        for p in sorted(root.rglob("*")):
            if not p.is_file() or "fixtures" in p.parts or "__pycache__" in p.parts:continue
            if p.suffix not in (".json",".sql") or (root.name=="photo_template" and not p.name.endswith(".schema.json")):continue
            if p.suffix==".json": json.loads(p.read_text())
            dest=out/"contracts"/p.relative_to(HERE);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,dest)
            copied.append(str(dest.relative_to(out)))
    return copied


def main():
    p=argparse.ArgumentParser()
    p.add_argument("--out",required=True,type=Path)
    p.add_argument("--revision",required=True)
    args=p.parse_args();out=args.out.resolve();out.mkdir(parents=True,exist_ok=True)
    counts={}
    with tempfile.TemporaryDirectory(prefix="ls-schema-only-") as temp:
        temp=Path(temp); dbpath=temp/"lom.sqlite"
        with lom.Engine(dbpath).connect():pass
        with sqlite3.connect(dbpath) as db:
            db.execute("PRAGMA foreign_keys=ON")
            counts["01-lom-core"]=dump(db,"01-lom-core",out)
            lii_store.migrate(db)
            for rel in LAZY:
                for _,sql in constants(HERE/rel):db.executescript(sql)
            counts["02-lom-all"]=dump(db,"02-lom-all",out)
        db=studio_asset_library.open_catalog(temp/"asset-library")
        try:counts["03-local-still-catalog"]=dump(db,"03-local-still-catalog",out)
        finally:db.close()
        with WorkflowStore(temp/"intelligence.sqlite") as ws:
            counts["04-nevaeh-workflow-store"]=dump(ws.db,"04-nevaeh-workflow-store",out)
        uni=temp/"university.sqlite";University(uni).init()
        with sqlite3.connect(uni) as db:counts["05-university-ledger"]=dump(db,"05-university-ledger",out)
    (out/"lom-object-types.json").write_text(json.dumps(dict(schema=lom.SCHEMA,formats=lom.FORMATS,types=lom.TYPES,editable=lom.EDITABLE),indent=2)+"\n")
    (out/"desktop-api-route-index.json").write_text(json.dumps(route_map(),indent=2)+"\n")
    files=copy_contracts(out)
    src=[]
    for folder in [HERE,HERE/"film",HERE/"lightek_intelligence"]:
        for path in sorted(folder.rglob("*.py") if folder!=HERE else folder.glob("*.py")):
            if "__pycache__" in path.parts or not path.is_file():continue
            data=constants(path)
            if data: src.append({"file":str(path.relative_to(HERE)),"gitBlob":hashlib.sha1(b"blob "+str(path.stat().st_size).encode()+b"\0"+path.read_bytes()).hexdigest(),"statements":[dict(line=n,sql=sql) for n,sql in data]})
    (out/"source-ddl-index.json").write_text(json.dumps(src,indent=2)+"\n")
    (out/"manifest.json").write_text(json.dumps(dict(revision=args.revision,sqliteVersion=sqlite3.sqlite_version,tableCounts=counts,
        contractFiles=files,verified="Rebuilt each SQL schema in empty in-memory SQLite; catalog equality and integrity_check passed",scope="LS desktop and Nevaeh local SQLite; schema only"),indent=2)+"\n")
    print(json.dumps(counts))
if __name__=="__main__":main()
