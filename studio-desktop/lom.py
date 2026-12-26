"""Lightek Object Engine v1. SQLite is an implementation detail of LOM.

All document shapes are losslessly projected from immutable, individually
versioned objects and typed relationships. No full project JSON is stored.
"""
import argparse
import copy
import base64
import binascii
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import uuid
import lom_realism as realism
import lom_lci as lci
import lci_service
import lom_multimedia as multimedia
import lom_styles as styles

SCHEMA = "lightek.object-engine/1"
LIMIT = 96_000_000
FORMATS = {"lightek.studio": "Studio.Project", "lightek.sequence": "Editorial.Sequence",
           "lightek.series": "Narrative.Series", "lightek.resource-catalog": "Library.Catalog",
           "lightek.music-label": "Music.Label", "lightek.template-library": "Library.Template"}
TYPES = {
    "actors":"Character.Instance", "rig":"Character.RigSettings", "chibiRig":"Rig.Character",
    "bones":"Rig.Bone", "parts":"Character.Part", "variants":"Character.Variant",
    "poses":"Performance.Pose", "animations":"Motion.Animation", "ik":"Motion.IK",
    "tracks":"Timeline.Track", "clips":"Timeline.Clip", "heldProps":"Performance.Prop",
    "shots":"Camera.Shot", "lines":"Dialogue.Line", "takes":"Voice.Take",
    "visualProfile":"Production.VisualStyleProfile", "castIdentity":"Character.IdentityProfile",
    "castPerformance":"Character.PerformanceProfile", "castStudy":"Production.LikenessStudy",
    "productionBrief":"Production.Brief", "productionReferences":"Production.CastReference",
    "planning":"Narrative.Plan", "showBible":"Narrative.Bible", "seriesBibles":"Narrative.Bible",
    "productionPack":"Production.Template", "segments":"Production.Segment",
    "lomComposition":"Composition.Procedure", "lomInheritance":"Object.Inheritance", "creativeCanvas":"Composition.Canvas", "scenes":"Narrative.Scene", "nodes":"Composition.Node",
    "connections":"Composition.Connection", "procedural":"Environment.Recipe",
    "weather":"Environment.Weather", "chair":"Environment.Prop", "props":"Environment.Prop",
    "effects":"VFX.Effect", "motionGraphics":"VFX.Composition", "cards":"VFX.Card",
    "material":"Material.Surface", "materials":"Material.Surface", "musicSession":"Music.Session",
    "sources":"Music.Source", "notes":"Music.Note", "performance":"Music.Performance",
    "automation":"Audio.Automation", "mastering":"Audio.Mastering", "titles":"Graphics.Title",
    "objects":"Stage.Object", "stage3d":"Stage.Scene", "resources":"Library.Resource",
    "entries":"Library.Entry", "masters":"Music.Master", "master":"Music.Master", "episodes":"Narrative.Episode",
    "lanes":"Music.RhythmLane", "rhythm":"Music.Rhythm", "pattern":"Music.Pattern", "characterComposition":"Character.Composition", "artistry":"Character.Artistry",
}
EDITABLE = {
    "Studio.Project":{"title":(1,100),"show":(1,100),"scene":(1,100),"bpm":(40,200),"musicGain":(0,1),"music":None},
    "Character.Instance":{"name":(1,100),"x":(0,1),"depth":(.65,1.8)},
    "Camera.Shot":{"name":(1,100),"focal":(8,800),"frameX":(-25,25),"frameY":(-25,25),"moveAmount":(1,25),"fadeIn":(0,2),"fadeOut":(0,2)},
    "Dialogue.Line":{"text":(1,450),"level":(0,1),"plannedDuration":(0,60)},
    "Environment.Weather":{"intensity":(0,1),"wind":(0,1)},
    "Editorial.Sequence":{"title":(1,100)},"Narrative.Series":{"title":(1,100)},
}
DDL = realism.DDL + """
CREATE TABLE IF NOT EXISTS lom_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS projects(
 id TEXT PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL, root TEXT NOT NULL,
 head TEXT NOT NULL, revision INTEGER NOT NULL, redo TEXT NOT NULL,
 origin_project TEXT, origin_commit TEXT, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS project_access(
 project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, opened TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS objects(id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
 type TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS versions(id TEXT PRIMARY KEY, object_id TEXT NOT NULL REFERENCES objects(id),
 name TEXT NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS edges(version TEXT NOT NULL REFERENCES versions(id),
 slot TEXT NOT NULL, relation TEXT NOT NULL, target TEXT NOT NULL REFERENCES objects(id),
 PRIMARY KEY(version,slot,relation,target));
CREATE TABLE IF NOT EXISTS assets(digest TEXT PRIMARY KEY, bytes BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS commits(id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
 parent TEXT, message TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS members(commit_id TEXT NOT NULL REFERENCES commits(id),
 object_id TEXT NOT NULL REFERENCES objects(id), version TEXT NOT NULL REFERENCES versions(id),
 PRIMARY KEY(commit_id,object_id));
CREATE TABLE IF NOT EXISTS object_lineage(
 object_id TEXT PRIMARY KEY REFERENCES objects(id), source_project TEXT NOT NULL REFERENCES projects(id),
 source_commit TEXT NOT NULL REFERENCES commits(id), source_object TEXT NOT NULL REFERENCES objects(id),
 source_version TEXT NOT NULL REFERENCES versions(id));
CREATE INDEX IF NOT EXISTS lom_objects_project ON objects(project,type);
CREATE INDEX IF NOT EXISTS lom_commits_project ON commits(project,created);
"""

def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",",":"), allow_nan=False)

def digest(value):
    return hashlib.sha256(canonical(value).encode("utf-8")).hexdigest()

def clock():
    return datetime.now(timezone.utc).isoformat()

def uid():
    return str(uuid.uuid4())

def require(condition, message):
    if not condition:
        raise ValueError(message)

def default_path():
    explicit = os.environ.get("LIGHTEK_OBJECT_DB")
    if explicit:
        return Path(explicit)
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "Lightek Studio" / "Objects" / "lightek.sqlite3"
    base = os.environ.get("LOCALAPPDATA") if os.name == "nt" else os.environ.get("XDG_DATA_HOME")
    return (Path(base) if base else Path.home()/".local/share")/"lightek-studio"/"objects"/"lightek.sqlite3"

# Film setup is a production target. Timeline duration and native render
# authorizations are deliberately independent of the requested master.
FILM_FORMATS = {
    "Feature Film": (90, 1, "Three acts and a scene breakdown"),
    "Television Series": (44, 8, "Season arc and recurring cast"),
    "Short Film": (10, 1, "One story and a compact shot list"),
    "Animated Series": (22, 8, "Episodes, recurring characters and sets"),
    "Limited Series": (50, 6, "One continuous story with a planned ending"),
    "Web Series": (8, 6, "Short episodes for online delivery"),
    "Social Short": (1, 1, "Vertical framing for mobile viewing"),
    "Custom Production": (5, 1, "Define your own structure"),
    "Start from Scratch": (1, 1, "An empty stage with no example content"),
}
FILM_STYLES = {
    "2D": {"Hand-drawn":"traditional_2d", "Vector":"vector_illustration", "Illustrated":"raster_painting", "Comic book":"tween_cutout"},
    "2.5D": {"Multiplane":"multiplane", "Dimensional illustration":"depth_projection", "Cinematic parallax":"multiplane"},
    "3D": {"Stylized":"stylized_character", "Cinematic":"cinematography_previz", "Realistic":"character_performance", "Photorealistic":"photoreal_human"},
    "Live Action": {"Filmed footage":"editorial_master", "Compositing":"compositing_passes", "Virtual production":"virtual_production"},
    "Hybrid": {"Mixed media":"hybrid_shot"},
}
FILM_CHOICES = dict(mode=["Manual","Assisted","Autonomous"], format=list(FILM_FORMATS),
    medium=list(FILM_STYLES), frame=["landscape","portrait"], resolution=["1080p","UHD 4K"],
    preview=["720p","540p","1080p"], quality=["Draft","Standard","Cinematic"],
    state=["draft","created"])
FILM_LOCKS = ["features","wardrobe","pigment","maturity","materials","comparison"]


def production_recipes(b):
    import lom_lpi
    suffixes = [FILM_STYLES[b["medium"]][b["style"]]]
    if b["episodes"] > 1 or b["seasons"] > 1:
        suffixes.append("episodic")
    if b["resolution"] == "UHD 4K":
        suffixes.append("uhd4k_video")
    suffixes.append("publish_social" if b["format"]=="Social Short" else "publish_tv_cinema")
    ids = ["lpi.recipe."+s for s in suffixes]
    require(all(k in lom_lpi.REC for k in ids), "Missing production recipe.")
    return ids


def validate_brief(b):
    require(type(b) is dict and b.get("schema")=="production-brief/1", "Unknown production brief.")
    for key, options in FILM_CHOICES.items():
        require(b.get(key) in options, "Invalid production "+key)
    require(type(b.get("style")) is str and b["style"] in FILM_STYLES[b["medium"]], "Invalid visual direction.")
    for key in ("vision","genre","audience","language","setting"):
        require(type(b.get(key)) is str and len(b[key]) <= (8000 if key=="vision" else 160), "Invalid "+key)
    for key, limit in (("seasons",100),("episodes",999),("seconds",86400)):
        require(type(b.get(key)) is int and 1<=b[key]<=limit, "Invalid "+key)
    require(b.get("fps")==24 and b.get("renderer")=="Local CPU" and b.get("audio")=="Stereo", "Unsupported output settings.")
    locks=b.get("overrides",[])
    require(type(locks) is list and len(locks)<=20 and all(type(k) is str and k in
            ("title","format","genre","audience","language","setting","medium","style","seasons","episodes","seconds","frame","resolution","preview") for k in locks), "Unknown production override.")
    policy = b.get("identity")
    require(type(policy) is dict and set(policy)==set(FILM_LOCKS) and all(type(v) is bool for v in policy.values()), "Invalid identity policy.")
    require(b.get("recipes")==production_recipes(b), "Production recipes are out of sync.")


def configure_production(source, fields):
    from copy import deepcopy
    doc = deepcopy(source)
    b = doc.get("productionBrief", {})
    require(b and type(fields) is dict and fields.keys() <= b.keys()-{"schema","recipes"}, "Edit an existing production brief.")
    b.update(fields)
    if type(b.get("medium")) is not str or type(b.get("style")) is not str or b.get("medium") not in FILM_STYLES or b.get("style") not in FILM_STYLES[b["medium"]]:
        raise ValueError("Choose a compatible medium and style.")
    require(type(b.get("episodes")) is int and type(b.get("seasons")) is int, "Invalid series count.")
    b["recipes"] = production_recipes(b)
    validate_brief(b)
    doc["deliveryFrame"]=b["frame"]
    doc["creator"]["intent"]=b["vision"][:600]
    return doc


def production_options(engine):
    import lom_lpi
    report = None
    try:
        path = Path.home()/".lightek-studio/film-managed/last-attempt.json"
        if path.stat().st_size < 4000000:
            attempt = json.loads(path.read_text())
            checks = attempt["engines"]
            if isinstance(checks,dict) and checks:
                failed = [name for name,v in checks.items() if v.get("verified") is not True]
                errors = [str(step["error"])[:800] for step in attempt.get("repairs",[])
                          if isinstance(step,dict) and step.get("error")]
                report = dict(total=len(checks),failed=failed,diagnosis=" · ".join(errors) if failed else "")
    except (OSError,ValueError,TypeError,AttributeError,KeyError):
        pass
    with engine.connect() as db:
        recipes = {}
        for key,r in lom_lpi.REC.items():
            stages = lom_lpi.readiness(db,r)
            recipes[key] = dict(title=r["title"],missing=sum(s["status"]!="providerProbed" for s in stages.values()))
    return dict(looks=list(styles.LOOKS),formats=FILM_FORMATS,styles=FILM_STYLES,choices=FILM_CHOICES,recipes=recipes,report=report)


def validate_cast_profiles(doc):
    visual=doc.get("visualProfile")
    if visual is not None:
        require(type(visual) is dict and visual.get("schema")=="visual-style/1","Invalid visual profile")
        for k in ("contrast","saturation","exposure"):
            require(type(visual.get(k)) is int and 40<=visual[k]<=160,"Invalid preview grade")
        require(visual.get("light") in ("Studio","Daylight","Sunset","Night"),"Invalid lighting preview")
    for actor in doc.get("actors",[]):
        identity=actor.get("castIdentity")
        if identity is not None:
            require(type(identity) is dict and identity.get("schema")=="cast-identity/1" and
                    identity.get("role") in ("Lead","Antagonist","Supporting","Recurring","Background","Narrator"),
                    "Invalid casting role")
            require(type(identity.get("locks")) is list and all(k in FILM_LOCKS for k in identity["locks"]),"Invalid cast locks")
        performance=actor.get("castPerformance")
        if performance is not None:
            require(type(performance) is dict and performance.get("schema")=="cast-performance/1" and
                    type(performance.get("line")) is str and len(performance["line"])<=180 and
                    type(performance.get("voice")) is dict,"Invalid audition")
            voice=performance["voice"]
            require(voice.get("emotion") in ("warm","quiet","neutral") and voice.get("accent") in ("trinidadEnglish","trinidadElder") and
                    type(voice.get("pace")) is int and 100<=voice["pace"]<=220 and
                    type(voice.get("f0Hz")) is int and 90<=voice["f0Hz"]<=260,"Invalid voice settings")
            if "take" in performance:
                take=performance["take"]
                require(type(take) is dict and isinstance(take.get("audio"),str) and
                        take["audio"].startswith("data:audio/wav;base64,") and len(take["audio"])<=2000000 and
                        type(take.get("cues")) is list and type(take.get("duration")) in (int,float) and
                        0<take["duration"]<=15,"Invalid local casting take")
        study=actor.get("castStudy")
        if study is not None:
            require(type(study) is dict and study.get("schema")=="cast-study/1" and
                    study.get("review") in ("pending","revise","accepted") and
                    type(study.get("preview")) is str and study["preview"].startswith("data:image/png;base64,") and
                    len(study["preview"])<=3000000 and
                    all(type(study.get(k)) is str and 0<len(study[k])<=128 for k in ("project","commit","source")) and
                    re.fullmatch("[0-9a-f]{64}",study["source"]),"Invalid 3D casting link")
            if "nativeReview" in study:
                proof=study["nativeReview"]
                require(type(proof) is dict and set(proof)=={"job","commit"} and proof["commit"]==study["commit"] and
                        type(proof["job"]) is str and re.fullmatch("[0-9a-f]{32}",proof["job"]),"Invalid native casting review link")


def check_document(doc):
    require(type(doc) is dict and doc.get("format") in FORMATS, "Unsupported Lightek document.")
    require(type(doc.get("version")) is int and doc["version"] == 1, "Unsupported document version.")
    require(len(canonical(doc).encode("utf-8")) <= LIMIT, "Document exceeds 96 MB.")
    if isinstance(doc.get("stage3d"),dict) and "frameLinks" in doc["stage3d"]:
        from film.frame_links import compile_links
        compile_links(doc["stage3d"])
    if any(k in doc for k in ("laiHistory","laiShots","laiBlobs")):
        from film.lai_v1.operations import validate_document
        validate_document(doc)
    if "productionBrief" in doc:validate_brief(doc["productionBrief"])
    if "lciReview" in doc:lci_service.validate_plan(doc["lciReview"])
    if "lci" in doc:lci.validate(doc["lci"])
    if "lmmi" in doc:multimedia.validate(doc)
    if "propertyLinks" in doc:
        from lom_members import resolve
        resolve(doc)
    if doc["format"] in ("lightek.studio","lightek.sequence"):
        if "productionStyle" in doc:styles.validate_record(doc["productionStyle"])
        composition=doc.get("lomComposition")
        if composition is not None:
            from lom_procedure import validate,Parser,VERSION
            require(type(composition) is dict and composition.get("version")==VERSION,"Unsupported procedural composition version.")
            graph,_=validate(composition.get("graph"))
            require(Parser(composition.get("program")).parse()==graph,"Lightek source and procedural nodes disagree.")
    if doc["format"] == "lightek.studio":
        for key in ("actors","shots","lines"):
            require(type(doc.get(key)) is list and all(type(x) is dict for x in doc[key]), "Invalid studio "+key+".")
            ids=[x.get("id") for x in doc[key]]
            require(all(type(x) is str and x for x in ids) and len(ids)==len(set(ids)), "Missing or duplicate "+key+" identity.")
        require(bool(doc["shots"]), "A scene needs a camera shot.")
        actors={x["id"] for x in doc["actors"]}
        for line in doc["lines"]:
            require(line.get("actor") in actors, "Dialogue refers to an unknown character.")
        validate_cast_profiles(doc)
        realism.check_cast(doc)
        if "realism" in doc:realism.validate(doc["realism"],bindings=realism.tags(doc))
        duration=doc.get("duration")
        require(type(duration) in (int,float) and 1<=duration<=60, "Invalid scene duration.")
        if "filmScene" in doc:
            import film_scene
            film_scene.validate(doc["filmScene"],doc["shots"],duration)
            import film_binding
            film_binding.validate(doc)
        for shot in doc["shots"]:
            target=shot.get("target")
            # Literal target modes are part of the established camera contract.
            require(target=="both" or target in actors, "Invalid camera target.")
            require(type(shot.get("focal")) in (int,float) and 8<=shot["focal"]<=800,"Invalid focal length.")
        for line in doc["lines"]:
            require(type(line.get("text")) is str and 1<=len(line["text"])<=450,"Invalid dialogue.")
        for card in doc.get("motionGraphics",{}).get("cards",[]):
            if card.get("kind")!="cinema":continue
            planes=card.get("planes",[])
            require(type(planes) is list and 1<=len(planes)<=24,"Invalid cinema layers.")
            require(len({p.get("id") for p in planes})==len(planes),"Duplicate cinema layer.")
            for plane in planes:
                r=plane.get("characterRig")
                if r:
                    require(r.get("format")=="chibirig" and r.get("version")==1,"Invalid cinema rig.")
                    bones=r.get("bones",[])
                    bm={b["name"]:b.get("parent") for b in bones}
                    require(1<=len(bm)<=32 and len(bm)==len(bones) and list(bm.values()).count(None)==1,"Invalid cinema rig root.")
                    for name in bm:
                        seen=set();cursor=name
                        while cursor is not None:
                            require(cursor in bm and cursor not in seen,"Invalid cinema rig dependency.")
                            seen.add(cursor);cursor=bm[cursor]
                    require(all(p.get("bone") in bm for p in r.get("parts",[])),"Invalid cinema rig part.")
        for actor in doc["actors"]:
            require(type(actor.get("name")) is str and 1<=len(actor["name"])<=100,"Invalid character name.")
            rig=actor.get("chibiRig")
            if rig:
                if "artistry" in rig.get("meta",{}):
                    from artistry.contract import validate as validate_artistry
                    validate_artistry(rig["meta"]["artistry"])
                bone_map={b["name"]:b.get("parent") for b in rig.get("bones",[])}
                for name in bone_map:
                    visited=set();cursor=name
                    while cursor is not None:
                        require(cursor not in visited and cursor in bone_map,"Invalid or cyclic rig dependency.")
                        visited.add(cursor);cursor=bone_map[cursor]
    elif doc["format"]=="lightek.sequence":
        for clip in doc.get("clips",[]):check_document(clip["scene"])
    elif doc["format"]=="lightek.series":
        for episode in doc.get("episodes",[]):check_document(episode["edit"])
    return doc

def name_of(doc, fallback):
    for key in ("name","title","label","id"):
        if isinstance(doc.get(key),str) and doc[key]:
            return doc[key][:180]
    return fallback[:180]

def type_of(path, doc, root_type):
    if not path:return root_type
    if isinstance(doc.get("format"),str) and doc["format"] in FORMATS:return FORMATS[doc["format"]]
    keys=[x[1] for x in path if x[0]=="field"]
    key=keys[-1] if keys else ""
    if keys[-2:]==["lci","records"]:return doc["type"]
    if keys[-2:]==["lmmi","specifications"] and doc.get("kind") in multimedia.TYPES:return doc["kind"]
    if key=="frameLinks":return "Dependency.Frame"
    if key=="propertyLinks":return "Dependency.Property"
    if key=="productionStyle":return "Production.Style"
    if keys[-2:]==["productionStyle","layers"]:return "Production.StyleLayer"
    if keys[-2:]==["realism","components"] and "component" in doc:
        return "Realism."+doc["component"]
    if "stage3d" in keys and "rig" in keys:
        stage_type={"rig":"Rig.Skeleton3D","nodes":"Rig.Joint3D","parts":"Rig.Mesh3D",
                    "skins":"Rig.Skin3D","morphs":"Rig.Morph3D","channels":"Motion.Channel3D"}.get(key)
        if stage_type:return stage_type
    if "artistry" in keys and key=="loft":return "Artistry.FaceLoft"
    if "artistry" in keys and key in ("surfaces","shapes"):return {"surfaces":"Artistry.Surface","shapes":"Artistry.PaintPath"}[key]
    if key=="keys" and "filmMotion" in keys:return "Motion.Key"
    if key.startswith("film"):
        from film_scene import TYPES as FILM_TYPES
        if key in FILM_TYPES:return FILM_TYPES[key]
    if key=="librarySelections":return "Library.SourceSelection"
    if key=="source" and "librarySelections" in keys:return "Library.SourceRevision"
    if key=="musicVideoDirection":return "Production.MusicVideoDirection"
    if key=="planes" and "motionGraphics" in keys:return "Composition.ImagePlane"
    if key=="characterRig" and "planes" in keys:return "Rig.Character"
    if key=="planeFX" and "planes" in keys:return "VFX.PlaneDeformation"
    if key=="optics" and "motionGraphics" in keys:return "Camera.OpticalRig"
    if key=="focus" and "optics" in keys:return "Camera.FocusKey"
    if key=="camera" and "motionGraphics" in keys:return "Camera.CinemaKey"
    if key=="whips" and "optics" in keys:return "Camera.WhipCue"
    if key=="lightCues" and "motionGraphics" in keys:return "VFX.LightCue"
    if key=="pulses" and "motionGraphics" in keys:return "Music.TransientCue"
    if key=="hookCues" and "musicVideoDirection" in keys:return "Music.VocalHookCue"
    if key=="performance" and "planes" in keys:return "Motion.PlaneKey"
    if key=="markers" and "musicVideoDirection" in keys:return "Music.PhraseMarker"
    if "characterComposition" in keys and "surface" in keys and "params" in keys:
        if isinstance(doc.get("points"),list) and isinstance(doc.get("brush"),str):return "Character.SurfaceStroke"
        if key=="surface":return "Character.Surface"
    # Map-keyed motion and waveform track entries have independently versioned identities.
    if len(keys)>1 and keys[-2] in ("animations","variants","tracks","ik"):
        return TYPES[keys[-2]]
    if key=="animations" and path[-1][0]=="field":return "Motion.Library"
    if key=="tracks" and "musicSession" in keys:return "Music.Track"
    if key=="clips" and "musicSession" in keys:return "Music.Clip"
    if key=="entries" and "resources" in keys:return "Library.Recipe"
    if key=="resources" and isinstance(doc.get("kind"),str):
        return "Library."+doc["kind"].title()
    if key=="identity" and "productionBrief" in keys:return "Production.IdentityPolicy"
    return TYPES.get(key,"Structure.Object")

def identity(item):
    if type(item) is dict:
        for key in ("id","uuid","name","key","time","start"):
            value=item.get(key)
            if type(value) in (str,int,float) and value!="":
                return [key,value]
    return None

import lom_delivery
import lom_intelligence

class Engine:
    def __init__(self, path=None):
        self.path=Path(path or default_path())
        self.path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)

    @contextmanager
    def connect(self, write=False):
        db=sqlite3.connect(str(self.path),timeout=30)
        db.row_factory=sqlite3.Row
        try:
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript(DDL+lci_service.DDL+lom_delivery.DDL+lom_intelligence.DDL)
            db.execute("INSERT OR IGNORE INTO lom_meta VALUES('schema',?)",(SCHEMA,))
            realism.register(db)
            multimedia.register(db)
            lci.register(db)
            styles.register(db)
            lom_intelligence.register(db)
            db.commit()
            require(db.execute("SELECT value FROM lom_meta WHERE key='schema'").fetchone()[0]==SCHEMA,
                    "Unsupported Lightek database schema.")
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield db
            db.commit()
        except BaseException:
            db.rollback()
            raise
        finally:
            db.close()

    @staticmethod
    def project(db,ident):
        row=db.execute("SELECT * FROM projects WHERE id=?",(ident,)).fetchone()
        require(row is not None,"Lightek project was not found.")
        return dict(row)

    @staticmethod
    def info(row):
        return {k:row[k] for k in ("id","title","kind","root","head","revision","origin_project","origin_commit","updated")}

    @staticmethod
    def expected(row,revision):
        require(type(revision) is int and row["revision"]==revision,
                "Project changed in another editor. Reopen the database revision before editing.")

    def write_graph(self,db,project_id,doc,parent,message):
        root_type=FORMATS[doc["format"]]
        ns=uuid.UUID(project_id)
        nodes={}
        assets={}
        def make_id(path):
            return str(uuid.uuid5(ns,canonical(path)))
        def value(v,path,edges,slot):
            if type(v) is dict:
                target=walk(v,path)
                edges.append((canonical(slot),"contains",target))
                return ["ref",target]
            if type(v) is list:
                keys=[identity(item) for item in v]
                # Named elements keep their identities when reordered. Ambiguous
                # or anonymous elements are deliberately positional.
                counts={}
                for x in keys:
                    if x is not None: counts[canonical(x)]=counts.get(canonical(x),0)+1
                return ["array",[value(x,path+[["item",keys[i]] if keys[i] is not None and counts[canonical(keys[i])]==1 else ["index",i]],edges,slot+[i]) for i,x in enumerate(v)]]
            if type(v) is str and v.startswith("data:") and ";base64," in v:
                prefix,encoded=v.split(",",1)
                if re.fullmatch(r"data:[\w.+/-]+;base64",prefix):
                    try:raw=base64.b64decode(encoded,validate=True)
                    except (ValueError,binascii.Error):raw=None
                    if raw is not None and base64.b64encode(raw).decode("ascii")==encoded:
                        sha=hashlib.sha256(raw).hexdigest();assets.setdefault(sha,raw)
                        return ["asset",sha,prefix]
            return ["scalar",v]
        embedded={}
        def walk(v,path):
            require(len(path)<100,"Composition hierarchy exceeds 100 levels.")
            oid=make_id(path);kind=embedded.get(id(v)) or type_of(path,v,root_type)
            if kind in lci.CONCRETE:lci.index_values(v,kind,embedded)
            links=[];body={k:value(x,path+[["field",k]],links,[k]) for k,x in sorted(v.items())}
            fallback=path[-1][1] if path and path[-1][0]=="field" else kind.split(".")[-1]
            nodes[oid]=(kind,name_of(v,str(fallback)),body,links,v,path)
            return oid
        walk(doc,[])
        require(len(nodes)<=100000,"Composition exceeds 100,000 objects.")
        # Semantic references are scoped to the containing scene/rig/session,
        # so two sequence clips with the same portable actor ID cannot alias.
        def scope(path,field):
            for i in range(len(path)-1,-1,-1):
                if path[i]==["field",field]:return canonical(path[:i+1])
            return None
        def scene_scope(path):
            for i in range(len(path),-1,-1):
                item=nodes.get(make_id(path[:i]))
                if item and item[0]=="Studio.Project":return canonical(path[:i])
            return None
        spatial={}
        components={}
        security={}
        plans={}
        actors={};bones={};motions={};sources={};scenes={};procedures={};surfaces={}
        for oid,(kind,name,body,links,source,path) in nodes.items():
            if kind in lci.CONCRETE:security[(scope(path,"lci"),source["id"])]=oid
            if kind in multimedia.TYPES:plans[(scope(path,"lmmi"),source["id"])]=oid
            if kind.startswith("Realism."):
                components[(scope(path,"realism"),source["id"])]=oid
            if kind=="Rig.Skeleton3D":
                for slot,_,child in links:
                    fields=json.loads(slot)
                    if len(fields)==2 and type(fields[1]) is int:
                        spatial[(scope(path,"rig"),nodes[child][0],fields[1])]=child
            if kind=="Character.Instance" and isinstance(source.get("id"),str):actors[(scene_scope(path),source["id"])]=oid
            if kind=="Artistry.Surface":surfaces[(scope(path,"artistry"),source.get("id"))]=oid
            if kind=="Rig.Bone":bones[(scope(path,"chibiRig"),source.get("name"))]=oid
            if kind=="Motion.Animation" and path[-1][0]=="field":motions[(scope(path,"chibiRig"),path[-1][1])]=oid
            if kind=="Music.Source" and isinstance(source.get("id"),str):sources[(scope(path,"musicSession"),source["id"])]=oid
            if kind=="Narrative.Scene" and isinstance(source.get("id"),str):scenes[(scene_scope(path),source["id"])]=oid
            if kind=="Composition.Node" and scope(path,"lomComposition") and isinstance(source.get("id"),str):procedures[(scope(path,"lomComposition"),source["id"])]=oid
        for oid,(kind,name,body,links,source,path) in nodes.items():
            scene=scene_scope(path);rig=scope(path,"chibiRig")
            if kind in lci.CONCRETE:
                for field,ref,_ in lci.references(source):
                    target=security.get((scope(path,"lci"),ref))
                    if target:links.append((canonical([field,ref]),"lci."+field,target))
            if kind in multimedia.TYPES:
                for field,spec in multimedia.TYPES[kind]["props"].items():
                    ref=source["values"].get(field)
                    if spec["type"]=="ref" and ref is not None:
                        target=plans.get((scope(path,"lmmi"),ref))
                        require(target and nodes[target][0]==spec["target"],"Missing LMMI reference "+field)
                        links.append((canonical(["values",field]),"referencesSpecification",target))
            if kind.startswith("Realism."):
                for field,spec in realism.OBJECTS[source["component"]]["props"].items():
                    if field not in source:continue
                    if spec["type"]=="asset":
                        sha=source[field]
                        require(sha in assets or db.execute("SELECT 1 FROM assets WHERE digest=?",(sha,)).fetchone(),
                                "Missing realism asset "+sha)
                    if spec["type"]=="ref" or (kind=="Realism.AnimCurve" and field=="target"):
                        target=components.get((scope(path,"realism"),source[field].split(".")[0]))
                        if target:links.append((canonical([field]),"animates" if field=="target" else "references",target))
            if kind in ("Rig.Joint3D","Rig.Mesh3D","Rig.Skin3D","Motion.Channel3D"):
                def spatial_link(slot,index,relation,target_type):
                    if type(index) is not int:return
                    target=spatial.get((scope(path,"rig"),target_type,index))
                    if target:links.append((canonical(slot),relation,target))
                for field,relation,target_type in (("parent","parentJoint","Rig.Joint3D"),("node","usesNode","Rig.Joint3D"),
                                                   ("skin","usesSkin","Rig.Skin3D"),("material","usesMaterial","Material.Surface")):
                    spatial_link([field],source.get(field),relation,target_type)
                if kind=="Rig.Skin3D" and isinstance(source.get("joints"),list):
                    for i,index in enumerate(source["joints"]):spatial_link(["joints",i],index,"bindsJoint","Rig.Joint3D")
            def link(field,relation,refmap,context):
                target=source.get(field)
                if isinstance(target,str) and (context,target) in refmap:
                    links.append((canonical([field]),relation,refmap[(context,target)]))
            for field,rel in (("actor","performs"),("actorId","references"),("target","focuses"),("listener","reactsTo")):
                link(field,rel,actors,scene)
            if kind=="Composition.Node" and scope(path,"lomComposition"):
                for port,ref in source.get("inputs",{}).items():
                    target=procedures.get((scope(path,"lomComposition"),ref))
                    if target:links.append((canonical(["inputs",port]),"evaluatesFrom",target))
            if kind in ("Library.SourceSelection","Rig.Character"):
                meta=source.get("meta")
                pin=source.get("source") if kind=="Library.SourceSelection" else meta.get("templateSource") if isinstance(meta,dict) else None
                if isinstance(pin,dict) and all(isinstance(pin.get(k),str) for k in ("project","commit","object","version")):
                    found=db.execute("SELECT 1 FROM members m JOIN objects o ON o.id=m.object_id JOIN commits c ON c.id=m.commit_id WHERE m.commit_id=? AND m.object_id=? AND m.version=? AND o.project=? AND c.project=?",(pin["commit"],pin["object"],pin["version"],pin["project"],pin["project"])).fetchone()
                    if found:links.append((canonical(["source"]),"derivedFrom",pin["object"]))
            if kind=="Artistry.Surface":link("parent","attachesToSurface",surfaces,scope(path,"artistry"))
            if kind=="Rig.Bone":link("parent","parentBone",bones,rig)
            if kind=="Character.Part":link("bone","bindsBone",bones,rig)
            if kind=="Timeline.Clip":link("name","usesMotion",motions,rig)
            if kind=="Music.Clip":link("sourceId","usesAudio",sources,scope(path,"musicSession"))
            link("scene","stages",scenes,scene)
            if isinstance(source.get("cast"),list):
                for i,actor in enumerate(source["cast"]):
                    if isinstance(actor,str) and (scene,actor) in actors:links.append((canonical(["cast",i]),"casts",actors[(scene,actor)]))
            db.execute("INSERT OR IGNORE INTO objects VALUES(?,?,?)",(oid,project_id,kind))
            prior=db.execute("SELECT type FROM objects WHERE id=?",(oid,)).fetchone()[0]
            require(prior==kind,"Object identity changed type; create a new object instead.")
        for sha,raw in assets.items():
            db.execute("INSERT OR IGNORE INTO assets VALUES(?,?)",(sha,raw))
        versions=[]
        for oid,(kind,name,body,links,source,path) in nodes.items():
            vid=digest([oid,kind,name,body,sorted(links)])
            db.execute("INSERT OR IGNORE INTO versions VALUES(?,?,?,?)",(vid,oid,name,canonical(body)))
            db.executemany("INSERT OR IGNORE INTO edges VALUES(?,?,?,?)",[(vid,*e) for e in links])
            versions.append((oid,vid))
        # A no-op commit does not manufacture a new revision.
        if parent and sorted(versions)==[tuple(r) for r in db.execute(
                "SELECT object_id,version FROM members WHERE commit_id=? ORDER BY object_id",(parent,))]:
            return parent
        commit=uid()
        db.execute("INSERT INTO commits VALUES(?,?,?,?,?)",(commit,project_id,parent,message[:200],clock()))
        db.executemany("INSERT INTO members VALUES(?,?,?)",[(commit,*m) for m in versions])
        return commit

    def materialize(self,db,row,commit=None,object_id=None):
        commit=commit or row["head"]
        require(db.execute("SELECT 1 FROM commits WHERE id=? AND project=?",(commit,row["id"])).fetchone() is not None,
                "Unknown project revision.")
        nodes={r["object_id"]:json.loads(r["body"]) for r in db.execute(
            "SELECT m.object_id,v.body FROM members m JOIN versions v ON m.version=v.id WHERE m.commit_id=?",(commit,))}
        def obj(oid,stack):
            require(oid in nodes and oid not in stack,"Invalid or cyclic composition dependency.")
            return {k:val(v,stack|{oid}) for k,v in nodes[oid].items()}
        def val(v,stack):
            if v[0]=="scalar":return v[1]
            if v[0]=="array":return [val(x,stack) for x in v[1]]
            if v[0]=="ref":return obj(v[1],stack)
            if v[0]=="asset":
                asset=db.execute("SELECT bytes FROM assets WHERE digest=?",(v[1],)).fetchone()
                require(asset is not None,"Missing content-addressed media.")
                require(hashlib.sha256(asset[0]).hexdigest()==v[1],"Media integrity check failed.")
                return v[2]+","+base64.b64encode(asset[0]).decode("ascii")
            raise ValueError("Unknown LOM field encoding.")
        return obj(object_id or row["root"],set())

    def create(self,db,doc,message,origin=None,ident=None):
        check_document(doc)
        ident=ident or uid();root=str(uuid.uuid5(uuid.UUID(ident),canonical([])))
        db.execute("INSERT INTO projects VALUES(?,?,?,?,?,?,?,?,?,?)",
            (ident,name_of(doc,"Untitled"),FORMATS[doc["format"]],root,"",0,"[]",
             origin["id"] if origin else None,origin["head"] if origin else None,clock()))
        commit=self.write_graph(db,ident,doc,None,message)
        db.execute("UPDATE projects SET head=?,revision=1 WHERE id=?",(commit,ident))
        return self.project(db,ident)

    def save(self,db,row,doc,message):
        check_document(doc)
        require(FORMATS[doc["format"]]==row["kind"],"Document type cannot change.")
        if db.execute("SELECT 1 FROM members m JOIN objects o ON o.id=m.object_id WHERE m.commit_id=? AND o.type LIKE 'lci.%' LIMIT 1",(row["head"],)).fetchone():
            previous=self.materialize(db,row)
            lci.preserve(previous.get('lci',{}),doc.get('lci',{}))
        commit=self.write_graph(db,row["id"],doc,row["head"],message)
        if commit!=row["head"]:
            db.execute("UPDATE projects SET head=?,revision=revision+1,title=?,redo='[]',updated=? WHERE id=?",
                (commit,name_of(doc,"Untitled"),clock(),row["id"]))
        return self.project(db,row["id"])

    def move(self,db,row,action):
        redo=json.loads(row["redo"])
        if action=="undo":
            parent=db.execute("SELECT parent FROM commits WHERE id=?",(row["head"],)).fetchone()[0]
            require(parent is not None,"No earlier database revision.")
            redo.append(row["head"]);target=parent
        else:
            require(bool(redo),"No database revision to redo.")
            target=redo.pop()
        doc=self.materialize(db,row,target)
        db.execute("UPDATE projects SET head=?,revision=revision+1,redo=?,title=?,updated=? WHERE id=?",
            (target,canonical(redo),name_of(doc,"Untitled"),clock(),row["id"]))
        return self.project(db,row["id"]),doc

    def query(self,db,row,request):
        kind=request.get("type","");search=request.get("query","")
        require(type(kind) is str and type(search) is str and len(search)<=200,"Invalid object search.")
        offset=request.get("offset",0);limit=request.get("limit",100)
        require(type(offset) is int and 0<=offset<=100000 and type(limit) is int and 1<=limit<=500,"Invalid query page.")
        sql="""FROM members m JOIN objects o ON o.id=m.object_id JOIN versions v ON v.id=m.version
               WHERE m.commit_id=? AND (?='' OR o.type=?) AND instr(lower(v.name),lower(?))>0"""
        params=(row["head"],kind,kind,search)
        total=db.execute("SELECT COUNT(*) "+sql,params).fetchone()[0]
        items=[dict(r) for r in db.execute("SELECT o.id,o.type,v.id AS version,v.name "+sql+
            " ORDER BY o.type,v.name,o.id LIMIT ? OFFSET ?",params+(limit,offset))]
        types=[dict(r) for r in db.execute("SELECT o.type,COUNT(*) AS count FROM members m JOIN objects o ON o.id=m.object_id WHERE m.commit_id=? GROUP BY o.type ORDER BY o.type",(row["head"],))]
        return {"objects":items,"total":total,"types":types}

    def inspect(self,db,row,oid):
        record=db.execute("""SELECT o.id,o.type,v.id AS version,v.name,v.body FROM members m
            JOIN objects o ON o.id=m.object_id JOIN versions v ON v.id=m.version
            WHERE m.commit_id=? AND o.id=?""",(row["head"],oid)).fetchone()
        require(record is not None,"Object is not in this revision.")
        result=dict(record);body=json.loads(result.pop("body"))
        # Expose only scalar editable fields, not enormous asset data.
        result["fields"]={k:v[1] for k,v in body.items() if v[0]=="scalar" and len(canonical(v[1]))<=4096}
        result["editableFields"]=[k for k in result["fields"] if k in EDITABLE.get(result["type"],{})]
        result["relationships"]=[dict(r) for r in db.execute("""SELECT e.slot,e.relation,e.target,o.type,v.name
            FROM edges e JOIN members m ON m.object_id=e.target AND m.commit_id=?
            JOIN objects o ON o.id=e.target JOIN versions v ON v.id=m.version WHERE e.version=?
            ORDER BY e.relation,e.slot""",(row["head"],result["version"]))]
        result["lineage"]=[dict(r) for r in db.execute("SELECT * FROM object_lineage WHERE object_id=?",(oid,))]
        if body.get("lomInheritance",[])[0:1]==["ref"]:
            result["inheritance"]=self.materialize(db,row,object_id=body["lomInheritance"][1])
        return result

    def reuse(self,db,row,request):
        require(row["kind"]=="Studio.Project","Open a scene to reuse a character.")
        source=self.project(db,request.get("sourceProject"));pinned=request.get("sourceCommit")
        record=db.execute("""SELECT o.type,m.version FROM members m JOIN objects o ON o.id=m.object_id
            JOIN commits c ON c.id=m.commit_id WHERE c.project=? AND m.commit_id=? AND o.id=?""",
            (source["id"],pinned,request.get("sourceObject"))).fetchone()
        require(record is not None and record["type"] in ("Character.Instance","Stage.Object") and record["version"]==request.get("sourceVersion"),
                "Choose a pinned character or stage object revision.")
        actor=self.materialize(db,source,pinned,request["sourceObject"])
        new_id=request.get("newId") or uid()
        try:require(str(uuid.UUID(new_id))==new_id,"Invalid new character ID.")
        except (ValueError,TypeError,AttributeError):raise ValueError("Invalid new character ID.") from None
        doc=self.materialize(db,row)
        if record["type"]=="Stage.Object":
            stage=doc.setdefault("stage3d",{"objects":[],"floor":"#444b55","sky":"#252936","light":75})
            objects=stage["objects"]
            require(len(objects)<24 and not any(o["id"]==new_id for o in objects),
                    "The stage is full or this identity is already in use.")
            require(actor.get("kind") in ("box","sphere","cylinder","sign","mesh","character"),
                    "Choose a complete stage object.")
            actor["id"]=new_id
            # Blocking and constraints belong to the original scene.
            for key in ("motion","blocking","drop","power","clipStart"):
                actor.pop(key,None)
            objects.append(actor)
            doc["use3D"]=True
            path=[["field","stage3d"],["field","objects"]]
        else:
            require(not any(a["id"]==new_id for a in doc["actors"]),"This scene cannot accept that character ID.")
            from lom_procedure import inherit
            pin={"project":source["id"],"commit":pinned,"object":request["sourceObject"],"version":record["version"],"kind":"Character.Instance"}
            actor=inherit(actor,{"id":new_id,"overrides":{"name":request["name"]} if "name" in request else {}},pin)
            # Scene blocking keys and prop handoffs are not reusable rig definition.
            actor.pop("poses",None);actor.pop("heldProps",None)
            if "name" in request:
                require(type(request["name"]) is str and 1<=len(request["name"])<=100,"Invalid character name.")
                actor["name"]=request["name"]
            doc["actors"].append(actor)
            path=[["field","actors"]]
        check_document(doc)
        if request["action"]=="previewReuse":return {"project":self.info(row),"document":doc,"newId":new_id}
        require(request.get("newId") == new_id,"Review the proposed character first.")
        row=self.save(db,row,doc,"Reuse pinned object")
        oid=str(uuid.uuid5(uuid.UUID(row["id"]),canonical(path+[["item",["id",new_id]]])))
        db.execute("INSERT INTO object_lineage VALUES(?,?,?,?,?)",(oid,source["id"],pinned,request["sourceObject"],record["version"]))
        return {"project":self.info(row),"document":doc,"newId":new_id}

    def patch(self,db,row,request):
        obj=self.inspect(db,row,request.get("object"))
        require(request.get("version")==obj["version"],"Object changed. Inspect it again.")
        changes=request.get("set")
        require(type(changes) is dict and bool(changes) and changes.keys()<=set(obj["editableFields"]),"Choose existing scalar object fields.")
        for k,v in changes.items():
            require(k not in ("id","uuid","key","format","version","kind") and (type(v) is type(obj["fields"][k]) or (type(v) in (int,float) and type(obj["fields"][k]) in (int,float)))
                    and len(canonical(v))<=4096,"Scalar edit changes the schema or identity.")
            bounds=EDITABLE[obj["type"]][k]
            if bounds is not None:
                n=len(v) if type(v) is str else v
                require(bounds[0]<=n<=bounds[1],"Object field is outside its supported range.")
        # Resolve the target via the persisted containment path; no fragile name/index lookup.
        parents={}
        for r in db.execute("""SELECT m.object_id,e.slot,e.target FROM members m JOIN edges e ON e.version=m.version
                               WHERE m.commit_id=? AND e.relation='contains'""",(row["head"],)):
            parents[r["target"]]=(r["object_id"],json.loads(r["slot"]))
        cursor=obj["id"];steps=[]
        while cursor!=row["root"]:
            require(cursor in parents and len(steps)<100,"Object is not reachable from project.")
            cursor,slot=parents[cursor];steps.insert(0,slot)
        doc=self.materialize(db,row);target=doc
        for slot in steps:
            for key in slot:target=target[key]
        target.update(changes);check_document(doc)
        if request["action"]=="previewPatch":return {"project":self.info(row),"document":doc}
        row=self.save(db,row,doc,"Edit "+obj["name"])
        return {"project":self.info(row),"document":doc}

    def action(self,request):
        require(type(request) is dict,"Expected typed LOM request.")
        action=request.get("action")
        if action in ("intelligenceRun","intelligenceHistory"):
            return lom_intelligence.action(self,request)
        if action=="castTemplates":
            import lom_lpi
            return lom_lpi.templates()
        if action=="castRevision":
            with self.connect() as db:
                row=self.project(db,request.get("project"))
                revision=request.get("commit")
                require(isinstance(revision,str) and revision,"Select a saved study revision.")
                stage=self.materialize(db,row,revision)
                require(stage.get("artistryFit",{}).get("source") or stage.get("conceptSource"),"Choose a casting study.")
                return dict(document=stage)
        if action in ("laiOperation","laiArtifact","laiCatalog"):
            from film.lai_v1 import operations as lai
            if action=="laiCatalog":return dict(types=lai.TYPES,operations=list(lai.OPS))
            try:return (lai.action if action=="laiOperation" else lai.read_artifact)(self,request)
            except lai.c.LAIError as exc:raise ValueError(str(exc)) from exc
        if action=="castAssets":
            from film.lai_v1.library import prepare_cast
            from film_jobs import run_native
            doc=copy.deepcopy(request["document"])
            require(doc.get("stage3d",{}).get("objects"),"Choose a 3D study.")
            prepare_cast(doc)
            check_document(doc)
            if request.get("atelier"):
                doc=run_native(dict(operation="atelier",doc=doc,request=request["atelier"]))
                check_document(doc)
            return dict(document=doc)
        if action=="castStudy":
            from film.cast_study import request as study
            return study(request)
        if action=="productionOptions":
            return production_options(self)
        if action=="productionLook":
            scene=request.get("scene")
            check_document(scene)
            require(scene["format"]=="lightek.studio","Choose a Studio scene.")
            result,_=styles.apply_document(scene,"Production.Style",dict(style=request.get("look"),
                groups=["environment","lighting","cinematography"]))
            check_document(result)
            return dict(scene=result)
        if action=="castGallery":
            query=request.get("query","")
            offset=request.get("offset",0)
            kind=request.get("kind","all")
            require(type(query) is str and len(query)<=200 and type(offset) is int and 0<=offset<2**31 and
                    kind in ("all","Character.Instance","Portrait.Reference"),"Invalid gallery search.")
            with self.connect() as db:
                rows=db.execute("""SELECT p.id AS project,p.title,p.head,o.id,v.name,v.id AS version,
                    CASE WHEN o.type='Character.Instance' THEN o.type ELSE 'Portrait.Reference' END AS category
                    FROM projects p JOIN members m ON m.commit_id=p.head
                    JOIN objects o ON o.id=m.object_id JOIN versions v ON v.id=m.version
                    WHERE p.kind IN ('Studio.Project','Editorial.Sequence') AND
                    (o.type='Character.Instance' OR EXISTS (
                      SELECT 1 FROM members root JOIN edges e ON e.version=root.version
                      WHERE root.commit_id=p.head AND root.object_id=p.root AND e.slot='["portraitBrief"]' AND e.target=o.id))
                    AND (?='all' OR category=?)
                    AND instr(lower(p.title || ' ' || v.name),lower(?))>0
                    ORDER BY category DESC,p.updated DESC,p.id,v.name,o.id LIMIT 7 OFFSET ?""",(kind,kind,query.strip(),offset)).fetchall()
                items=[]
                for record in rows[:6]:
                    item=dict(record)
                    item["type"]=item.pop("category")
                    art=json.loads(db.execute("SELECT body FROM versions WHERE id=?",(item["version"],)).fetchone()[0]).get("art")
                    if art and art[0]=="asset" and art[2] in ("data:image/png;base64","data:image/jpeg;base64","data:image/webp;base64"):
                        blob=db.execute("SELECT bytes FROM assets WHERE digest=? AND length(bytes)<=750000",(art[1],)).fetchone()
                        if blob and hashlib.sha256(blob[0]).hexdigest()==art[1]:
                            item["preview"]=art[2]+","+base64.b64encode(blob[0]).decode("ascii")
                    elif art and art[0]=="scalar" and isinstance(art[1],str) and art[1].startswith("assets/"):
                        item["preview"]=art[1]
                    items.append(item)
                return dict(items=items,more=len(rows)>6)
        if action=="productionReferences":
            query=request.get("query","")
            require(type(query) is str and len(query)<=200,"Invalid portrait search.")
            with self.connect() as db:
                rows=db.execute("""SELECT p.id AS project,p.title,p.head,m.object_id AS id,
                    v.id AS version,v.name,'Portrait.Reference' AS type
                    FROM projects p JOIN members root ON root.commit_id=p.head AND root.object_id=p.root
                    JOIN edges e ON e.version=root.version AND e.slot='["portraitBrief"]'
                    JOIN members m ON m.commit_id=p.head AND m.object_id=e.target
                    JOIN versions v ON v.id=m.version
                    WHERE p.kind='Studio.Project' AND instr(lower(p.title || ' ' || v.name),lower(?))>0
                    ORDER BY p.updated DESC,p.id LIMIT 50""",(query,)).fetchall()
                return dict(items=[dict(r) for r in rows])
        if action=="productionReference":
            pin=request.get("pin")
            require(type(pin) is dict and set(pin)=={"object","project","commit","kind","version"} and
                    pin.get("kind")=="Portrait.Reference","Choose a pinned portrait.")
            with self.connect() as db:
                row=self.project(db,pin["project"])
                require(db.execute("""SELECT 1 FROM commits c JOIN members root ON root.commit_id=c.id
                    JOIN edges e ON e.version=root.version AND e.slot='["portraitBrief"]'
                    JOIN members m ON m.commit_id=c.id AND m.object_id=e.target
                    WHERE c.project=? AND c.id=? AND root.object_id=? AND m.object_id=? AND m.version=?""",
                    (row["id"],pin["commit"],row["root"],pin["object"],pin["version"])).fetchone(),
                    "This portrait revision is unavailable.")
                source=self.materialize(db,row,pin["commit"])
                portrait=source["portraitBrief"]
                require(isinstance(portrait,dict) and isinstance(portrait.get("name"),str),"Missing portrait name.")
                measured=None
                if source.get("artistrySource"):
                    import lom_lpi
                    measured=lom_lpi.identity(source["artistrySource"])
                    require(not portrait.get("artistry") or measured==portrait["artistry"],"Review the changed source likeness first.")
                return dict(reference=dict(name=portrait["name"],source=pin,portrait=portrait,measured=measured),raw=source.get("artistrySource"))
        if action=="productionCast":
            from lom_procedure import pinned, inherit
            pin=request.get("pin")
            require(type(pin) is dict and set(pin)=={"object","project","commit","kind","version"} and
                    pin.get("kind")=="Character.Instance","Choose a pinned actor.")
            with self.connect() as db:
                actor=inherit(pinned(self,db,pin,True),dict(id=str(uuid.uuid4()),overrides={}),pin)
                actor.pop("poses",None)
                actor.pop("heldProps",None)
                return dict(actor=actor)
        if action=="productionOpening":
            import nevaeh_director
            brief=request.get("vision")
            require(type(brief) is str and 0<len(brief.strip())<=8000,"Describe your story first.")
            result=nevaeh_director.local_json(
                "Draft one original opening scene in Fountain. Start with INT. or EXT. and include concrete action. Return only the screenplay in script.",
                dict(vision=brief[:3000]),dict(type="object",required=["script"],additionalProperties=False,
                properties=dict(script=dict(type="string",maxLength=3000))),.7)
            script=result.get("script")
            require(type(script) is str and len(script)<=3000 and re.match(r"^(INT|EXT)\.\s",script.strip()),"No usable opening returned. Try revising the brief.")
            return dict(script=script.strip())
        if action=="lpiTemplates":
            import lom_lpi
            return lom_lpi.templates(request.get('key'))
        if action=="lpiMeasure":
            import lom_lpi
            return dict(artistry=lom_lpi.identity(request.get('source')))
        if action=="saveEpisodeCut":
            from film.episode import save
            return save(self,request)
        if action=="lciAuthorize":return lci_service.handle(self,request)
        if action=="lciSchema":
            return dict(definition=json.loads(lci.RAW),digest=lci.SHA)
        if action=="lciValidate":
            return dict(valid=bool(lci.validate_record(request.get("record"),request.get("kind"))))
        if action=="syncKaiso":
            from lom_procedure import Parser,validate,source_code
            import lom_members
            with self.connect() as db:
                row=self.project(db,request.get("project"))
                self.expected(row,request.get("revision"))
                require(row["kind"] in ("Studio.Project","Editorial.Sequence"),"Choose a production.")
                require(("program" in request)!=("graph" in request),"Choose a single draft representation.")
                if "program" in request:
                    objects=lom_members.index(self.materialize(db,row)) if row["kind"]=="Studio.Project" else {}
                    graph=Parser(request["program"],objects,styles.starters(db)).parse()
                else:
                    graph=request["graph"]
                graph,types=validate(graph)
                if row["kind"]=="Editorial.Sequence":
                    require(all(n["type"] in styles.SELECTORS or n["type"] in ("Project.Source","Production.Output")
                                for n in graph["nodes"]),"Choose sequence-compatible style nodes.")
                program=source_code(graph)
                require(Parser(program).parse()==graph,"Lossy Kaiso conversion.")
                return dict(graph=graph,program=program,outputs=types,revision=row["revision"])
        if action=="createStarter":
            from lom_procedure import cases_for
            name=request.get("name")
            require(type(name) is str and re.fullmatch("[a-z][a-z0-9_]{0,47}",name),
                    "Use a lowercase starter name with digits or underscores.")
            params=request.get("params")
            styles.normalize("Production.Style",params)
            require(len(canonical(params))<=16000 and not params.get("targets"),"Choose a reusable recipe without project IDs.")
            with self.connect(True) as db:
                existing=styles.starters(db)
                require(name not in existing,"Choose an unused starter name.")
                cases_for("template",[*existing,name])
                db.execute("INSERT INTO lom_starters VALUES(?,?)",(name,canonical(params)))
            return {"name":name}
        if action in ("intelligenceCatalog","productionHistory","productionArtifact"):
            import film_jobs
            with self.connect() as db:
                if action=="intelligenceCatalog":return {"schemas":lom_delivery.catalog(db),"capabilities":lom_intelligence.catalog(db)}
                row=self.project(db,request["project"])
                if action=="productionHistory":
                    return {"prints":lom_delivery.history(db,row)}
                return lom_delivery.artifact(db,row["id"],request["job"],request["file"],film_jobs.ARTIFACTS)
        if action=="kaisoHelp":
            from lom_procedure import language_help
            with self.connect() as catalog:
                result=language_help(styles.starters(catalog))
                result["schemas"]=lom_delivery.catalog(catalog)
                result["intelligences"]=lom_intelligence.catalog(catalog)
            if request.get("project"):
                import lom_members
                with self.connect() as db:
                    row=self.project(db,request["project"])
                    self.expected(row,request.get("revision"))
                    if row["kind"]=="Studio.Project":
                        document=self.materialize(db,row)
                        result["objects"]=lom_members.index(document)
                        if "lciReview" in document:
                            result["reviewPlan"]=document["lciReview"]
                            result["reviewPermission"]=lci_service.CAPS[document["lciReview"]["capability"]]["required_permission"]
                        if "lci" in document:
                            result["securityReview"]=lci.review(document["lci"]["records"])
                            result["securitySuggestions"]=lci.discover(document["lci"]["records"])
                        result["links"]=document.get("propertyLinks",[])
                        if sys.platform.startswith("linux") and document.get("stage3d") and document.get("use3D",True):
                            import shutil,ctypes.util
                            if shutil.which("node") and ctypes.util.find_library("EGL") and ctypes.util.find_library("GLESv2"):
                                result["stageRender"]=["still"]+(["clip"] if shutil.which("ffmpeg") and document["duration"]<=15 else [])
                        result["frameLinks"]=(document.get("stage3d") or {}).get("frameLinks",[])
            return result
        if action=="verandaPrograms":
            from nevaeh_director import veranda_programs
            with self.connect() as db:
                row=self.project(db,request.get("project"))
                self.expected(row,request.get("revision"))
                return {"programs":dict(veranda_programs(self.info(row)))}
        if action=="productionStyles":
            with self.connect() as db:
                saved=db.execute("""SELECT p.title,p.id AS project,p.head AS head,o.id AS object
                    FROM projects p JOIN members m ON m.commit_id=p.head JOIN objects o ON o.id=m.object_id
                    WHERE o.type='Production.Style' AND p.kind='Studio.Project'
                    ORDER BY p.updated DESC LIMIT 500""").fetchall()
                return {"definition":json.loads(canonical(styles.SPEC)),"selectors":dict(styles.SELECTORS),
                        "saved":[dict(x) for x in saved]}
        if action=="readProductionStyle":
            with self.connect() as db:
                row=self.project(db,request.get("project"))
                commit=request.get("head");oid=request.get("object")
                require(db.execute("""SELECT 1 FROM objects o JOIN members m ON m.object_id=o.id
                    WHERE o.project=? AND o.id=? AND o.type='Production.Style' AND m.commit_id=?""",
                    (row["id"],oid,commit)).fetchone(),"Choose a pinned production style.")
                record=self.materialize(db,row,commit,oid)
                styles.validate_record(record)
                # Copy the palette, never the other production's cast or track IDs.
                layers=record["layers"]
                return {"params":{"style":record["style"],"groups":[x["id"] for x in layers],
                        "recipes":{x["id"]:x["recipe"] for x in layers},
                        "overrides":{x["id"]:x["overrides"] for x in layers}}}
        if action=="characterStyles":
            return {"definition":json.loads(canonical(realism.STYLES))}
        if action=="lmmiSchema":
            return {"language":"Kaiso","digest":multimedia.SHA,"definition":json.loads(multimedia.RAW)}
        if action=="realismSchema":
            return {"language":"Kaiso","selectors":dict(realism.SELECTORS),"digest":realism.SHA,"definition":json.loads(canonical(realism.SPEC))}
        if action=="reusableObjects":
            query=request.get("query","")
            offset=request.get("offset",0)
            require(type(query) is str and len(query)<=200 and type(offset) is int and offset>=0,
                    "Invalid asset search.")
            with self.connect() as db:
                rows=db.execute("""SELECT p.id AS project,p.title,p.head,o.id,o.type,v.name,v.id AS version
                    FROM projects p JOIN members m ON m.commit_id=p.head
                    JOIN objects o ON o.id=m.object_id JOIN versions v ON v.id=m.version
                    WHERE p.kind IN ('Studio.Project','Editorial.Sequence')
                    AND o.type IN ('Character.Instance','Stage.Object')
                    AND instr(lower(p.title || ' ' || v.name),lower(?))>0
                    ORDER BY p.updated DESC,p.id,v.name,o.id LIMIT 51 OFFSET ?""",(query,offset)).fetchall()
                items=[]
                for record in rows[:50]:
                    item=dict(record)
                    body=json.loads(db.execute("SELECT body FROM versions WHERE id=?",(item["version"],)).fetchone()[0])
                    for key,label in (("id","bind"),("characterType","characterType")):
                        field=body.get(key)
                        if field and field[0]=="scalar" and isinstance(field[1],str):
                            item[label]=field[1]
                    if "characterType" in item:
                        item["suggestedStyle"]=realism.STYLES["defaults"].get(item["characterType"])
                    items.append(item)
                return {"items":items,"more":len(rows)>50}
        if action in ("studioOriginals","openOriginal"):
            import production_shelf
            if action=="studioOriginals":
                return {"originals":[*production_shelf.veranda_originals(),*production_shelf.catalog().values()]}
            if request.get("id") in production_shelf.VERANDA:
                return {"project":production_shelf.install_veranda(self,request["id"])}
            return {"project":production_shelf.install(self,request.get("id"))}
        if action in ("artistryEdit","artistrySource","artistryCompile","artistryPortrait","artistryFace","artistryCamera","artistryBody","artistryPerformance"):
            from artistry import service
            if action=="artistryEdit":
                from artistry.contract import validate
                return {"source":service.edit(validate(request.get("source")),request.get("edits"))}
            if action=="artistrySource":return {"source":service.source(request.get("template","granny"))}
            if action in ("artistryFace","artistryCamera","artistryBody","artistryPerformance"):return service.compile(request.get("source"),view=action)
            return service.compile(request.get("source"),request.get("preview",False) is True,request.get("crop") if action=="artistryPortrait" else None)
        if action=="photoTemplateLibrary":
            import lom_photo_templates
            return lom_photo_templates.action(self,request)
        if action in ("filmPhotoTemplateIntake","filmInventory","filmPreset","filmAssetCatalog","filmBuildHuman","filmBindStage","filmContactBake","filmSetLibrary","filmStart","filmJob","filmCancel","filmArtifact","filmInspectAnatomy","filmSubdivideAnatomy","filmBlendPose","filmBakePhysics","filmAddMaterial"):
            import film_jobs
            return film_jobs.action(self,request)
        if action in ("planProductionStyle","planCharacterStyle","planProduction","previewProgram","applyProgram","previewGraph","applyGraph","readGraph","previewRebase","applyRebase"):
            import lom_procedure
            return lom_procedure.action(self,request)
        if action in ("recentProjects","projectOpened"):
            kinds=("Studio.Project","Editorial.Sequence","Narrative.Series")
            with self.connect(action=="projectOpened") as db:
                if action=="projectOpened":
                    row=self.project(db,request.get("project"))
                    require(row["kind"] in kinds,"Choose a production document.")
                    db.execute("INSERT OR REPLACE INTO project_access VALUES(?,?)",(row["id"],clock()))
                    return {"ok":True}
                rows=db.execute("""SELECT p.*,max(p.updated,coalesce(a.opened,p.updated)) AS recent
                    FROM projects p LEFT JOIN project_access a ON p.id=a.project
                    WHERE p.kind IN (?,?,?) ORDER BY recent DESC,p.id LIMIT 20""",kinds)
                return {"projects":[dict(self.info(dict(r)),recent=r["recent"]) for r in rows]}
        require(action in {"list","import","open","commit","query","inspect","history","undo","redo","fork","previewPatch","patch","previewReuse","reuse","registerBuiltins","registerTemplate","stats"},"Unknown LOM operation.")
        with self.connect(action in {"import","commit","undo","redo","fork","patch","reuse","registerBuiltins","registerTemplate"}) as db:
            if action=="list":
                return {"schema":SCHEMA,"projects":[self.info(dict(r)) for r in db.execute(
                    "SELECT * FROM projects ORDER BY updated DESC LIMIT 1000")]}
            if action=="stats":
                return {"schema":SCHEMA,**{t:db.execute("SELECT COUNT(*) FROM "+t).fetchone()[0] for t in ("projects","objects","versions","edges","assets","commits")},
                    "assetBytes":db.execute("SELECT coalesce(sum(length(bytes)),0) FROM assets").fetchone()[0]}
            if action in ("registerBuiltins","registerTemplate"):
                doc=request["document"]
                if action=="registerBuiltins":
                    require(doc.get("format")=="lightek.resource-catalog" and doc.get("title")=="Studio built-in library",
                            "Invalid bundled resource catalog.")
                else:
                    check_document(doc)
                    require(doc["format"]=="lightek.studio","Choose a Studio production template.")
                    doc={"format":"lightek.template-library","version":1,"title":doc["title"]+" · source template","template":doc}
                ident=str(uuid.uuid5(uuid.NAMESPACE_URL,"lightek:bundle:"+digest(doc)))
                row=self.project(db,ident) if db.execute("SELECT id FROM projects WHERE id=?",(ident,)).fetchone() else self.create(db,doc,"Register bundled immutable recipe",ident=ident)
                result={"project":self.info(row)}
                if action=="registerTemplate":result["document"]=self.materialize(db,row)["template"]
                return result
            if action=="import":
                require(request["document"].get("format") in ("lightek.studio","lightek.sequence","lightek.series"),"Import a portable production document.")
                row=self.create(db,request["document"],"Import portable Lightek document")
                return {"project":self.info(row)}
            row=self.project(db,request.get("project"))
            if action=="open":return {"project":self.info(row),"document":self.materialize(db,row)}
            if action=="query":return self.query(db,row,request)
            if action=="inspect":return self.inspect(db,row,request.get("object"))
            if action=="history":
                return {"project":self.info(row),"redo":len(json.loads(row["redo"])),
                        "canUndo":db.execute("SELECT parent FROM commits WHERE id=?",(row["head"],)).fetchone()[0] is not None,
                        "commits":[dict(r) for r in db.execute("SELECT * FROM commits WHERE project=? ORDER BY created DESC LIMIT 1000",(row["id"],))]}
            require(row["kind"] in ("Studio.Project","Editorial.Sequence","Narrative.Series"),"Edit this library through its authorized Studio operations.")
            self.expected(row,request.get("revision"))
            if action=="commit":
                row=self.save(db,row,request["document"],"Studio edit")
                return {"project":self.info(row)}
            if action in ("undo","redo"):
                row,doc=self.move(db,row,action)
                return {"project":self.info(row),"document":doc}
            if action=="fork":
                doc=self.materialize(db,row);title=request.get("title")
                if title is not None:
                    require(type(title) is str and 0<len(title)<=160,"Enter a variation name.")
                    doc["title"]=title
                fork=self.create(db,doc,"Fork pinned source revision",row)
                return {"project":self.info(fork),"document":doc}
            if action in ("previewReuse","reuse"):return self.reuse(db,row,request)
            return self.patch(db,row,request)

def act(request,path=None):
    return Engine(path).action(request)

if __name__=="__main__":
    parser=argparse.ArgumentParser(description="Execute a typed Lightek object operation from JSON on stdin.")
    parser.add_argument("--database",type=Path)
    args=parser.parse_args()
    try:print(canonical(act(json.load(sys.stdin),args.database)))
    except (ValueError,KeyError,TypeError,OSError,sqlite3.Error) as error:
        print(canonical({"error":str(error)}),file=sys.stderr);sys.exit(1)
