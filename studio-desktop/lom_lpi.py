"""Production contracts, dependency planning and local review execution."""

from pathlib import Path
from graphlib import TopologicalSorter
import hashlib
import json
import os
import platform
import shutil
import subprocess
import nevaeh_lpi

ROOT = Path(__file__).resolve().parent / "schemas/lpi"
VERSION = "lpi/1.0.0"
DATA = {p.name[4:-12]: json.loads(p.read_text()) for p in sorted(ROOT.glob("lpi_*_v1.0.0.json"))}


def encode(x):
    return json.dumps(x, sort_keys=True, separators=(",", ":"), allow_nan=False)


def digest(x):
    return hashlib.sha256(encode(x).encode()).hexdigest()


def index(rows):
    items = {r["id"]: r for r in rows}
    if len(items) != len(rows):
        raise ValueError("Duplicate LPI id")
    return items


def order(graph):
    if any(d not in graph for ds in graph.values() for d in ds):
        raise ValueError("Missing LPI dependency")
    return list(TopologicalSorter(graph).static_order())


def graph(recipe):
    stages = {s["key"]: s["after"] for s in recipe["stages"]}
    if len(stages) != len(recipe["stages"]):
        raise ValueError("Duplicate stage")
    order(stages)
    return stages


def invalidated(recipe, changed):
    deps = graph(recipe)
    dirty = set(changed)
    if not dirty <= deps.keys():
        raise ValueError("Unknown stage")
    for k in order(deps):
        if dirty.intersection(deps[k]):
            dirty.add(k)
    return sorted(dirty)


def library_graph(libraries):
    names = {x["name"].casefold(): k for k, x in libraries.items()}
    result = {
        k: [names[d.casefold()] for d in row["dependencies"] if d.casefold() in names]
        for k, row in libraries.items()
    }
    order(result)
    return result


CAP = index(DATA["capability_registry"]["capabilities"])
LIB = index(DATA["library_registry"]["libraries"])
REC = index(DATA["workflow_recipes"]["recipes"])
QA = index(DATA["quality_standards"]["standards"])
FUN = DATA["kaiso_contracts"]["functions"]
SHA = digest(DATA)


def validate():
    from film.engine_registry import TOOLS

    if {l["name"]: l["component"] for l in LIB.values() if l["registeredEngine"]} != {
        k: v["component"] for k, v in TOOLS.items()
    }:
        raise ValueError("LPI registry differs from film registry")
    library_graph(LIB)
    if len(FUN) != len(CAP) or {f["capability"]: f["name"] for f in FUN} != {
        k: c["kaiso"] for k, c in CAP.items()
    }:
        raise ValueError("LPI Kaiso mismatch")
    for c in CAP.values():
        if not set(c["providers"]) <= LIB.keys():
            raise ValueError("Unknown LPI provider")
    for recipe in REC.values():
        graph(recipe)
        for stage in recipe["stages"]:
            if stage["capability"] not in CAP or not set(stage["gates"]) <= QA.keys():
                raise ValueError("Invalid capability or quality gate")


def register(db):
    row = db.execute("SELECT digest FROM lom_schemas WHERE schema_id=?", (VERSION,)).fetchone()
    if row:
        if row[0] != SHA:
            raise ValueError("LPI registry conflict")
        return
    validate()
    db.execute("INSERT INTO lom_schemas VALUES(?,?,?)", (VERSION, SHA, encode(DATA)))
    for collection in (CAP, LIB, REC, QA):
        for key, item in collection.items():
            db.execute(
                "INSERT INTO lpi_record VALUES(?,?,?,?,?,CURRENT_TIMESTAMP,?)",
                (key, 1, item.get("type", "lpi.QualityStandard"), "1.0.0", digest(item), encode(item)),
            )
            db.execute("INSERT INTO lpi_head VALUES(?,1)", (key,))
    for src, links in [(k, c["providers"]) for k, c in CAP.items()] + [
        (k, {s["capability"] for s in r["stages"]}) for k, r in REC.items()
    ]:
        db.executemany("INSERT INTO lpi_edge VALUES(?,?,1,?,1)", [("requires", src, d) for d in links])


def hardware(folder):
    sys = platform.system()
    arch = platform.machine()
    profile = {
        "Linux": "linux",
        "Windows": "windows",
        "Darwin": "apple_silicon"
        if arch == "arm64"
        else "mbp2013_bigsur"
        if platform.mac_ver()[0].startswith("11.")
        else "intel_mac_modern",
    }.get(sys, "cpu_only")
    spec = next(x for x in DATA["hardware_profiles"]["profiles"] if x["id"] == "lpi.hardware." + profile)
    memory = None
    if sys == "Darwin":
        memory = (
            int(subprocess.check_output(["/usr/sbin/sysctl", "-n", "hw.memsize"], timeout=10)) // 1048576
        )
    elif hasattr(os, "sysconf") and "SC_PHYS_PAGES" in os.sysconf_names:
        memory = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") // 1048576
    return dict(
        profile=spec["id"],
        arch=arch,
        platform=sys,
        memoryMiB=memory,
        threads=os.cpu_count(),
        ceilingMiB=min(spec["admissionCeilingMiB"] or memory, memory * 3 // 4) if memory else None,
        freeMiB=shutil.disk_usage(folder).free // 1048576,
    )


def selected_hardware(folder):
    from film import vm_transport
    config=vm_transport.configuration()
    return vm_transport.call(config,"hardware")["result"] if config else hardware(folder)


def stage_providers(cap,recipe,doc):
    """Resolve the registry's abstract Cycles stage to the actual chosen provider."""
    keys=cap["providers"]
    if cap["id"]=="lpi.cap.render.cycles_host":
        from film.lpi_inputs import review_renderer,portrait_renderer
        ops={s["capability"][8:] for s in recipe["stages"]}
        chosen=portrait_renderer(doc) if {"face.lipsync_timing","identity.correspond"}<=ops else review_renderer(doc)
        return ["lpi.lib.cycles" if chosen in ("cycles-host","cycles-core") else "lpi.lib.cycles_standalone"]
    return keys


def schedule(ctx, recipe, hw):
    """Resolve an immutable, revision-pinned work graph without submitting side effects."""
    probes = latest(ctx["db"])
    source = digest(ctx["doc"])
    lookup = {s["key"]: s for s in recipe["stages"]}
    rows = {}
    for k in order(graph(recipe)):
        stage = lookup[k]
        cap = CAP[stage["capability"]]
        providers = [LIB[p]["name"] for p in stage_providers(cap,recipe,ctx["doc"])]
        versions = {
            name: probes[name]["componentVersion"]
            for name in providers
            if name in probes and probes[name]["outcome"] == "pass"
        }
        parents = [rows[a] for a in stage["after"]]
        inputs = [i["inputKey"] for i in parents] or [source]
        key = digest(
            dict(
                capability=cap["id"],
                revision=cap["revision"],
                inputs=inputs,
                parameters=recipe["parameters"],
                engines=versions,
                providers=providers,
                platform=hw["platform"],
                arch=hw["arch"],
                registry=SHA,
                seed=ctx["doc"].get("seed"),
            )
        )
        wave = max([i["ext"]["wave"] for i in parents], default=-1) + 1
        rows[k] = observation(
            "WorkItem",
            "work_item",
            state=stage["state"],
            subject="lom:commit/" + ctx["row"]["head"],
            inputKey=key,
            stale=False,
            ext=dict(
                recipe=recipe["id"],
                stage=k,
                wave=wave,
                dependencies=[i["id"] for i in parents],
                versions=versions,
                requiresProbe=bool(set(providers)-set(versions)),
            ),
        )
    return rows


def record_plan(db, run, p):
    if not p.get("workItems"):
        return
    for item in p["workItems"].values():
        snapshot(db, item)
    if p.get("zToA"):
        nevaeh_lpi.journal(db, run, "blocked", dict(recipe=p["recipe"],
                revision=p["revision"], graph=p["zToA"]))
    db.execute(
        "INSERT INTO lpi_journal(run,kind,committed,payload) VALUES(?,?,1,?)",
        (
            run,
            "planned",
            encode(
                dict(
                    recipe=p["recipe"],
                    revision=p["revision"],
                    workItems={k: v["id"] for k, v in p["workItems"].items()},
                )
            ),
        ),
    )


def source_plan(doc, recipe):
    """Walk back from all terminal stages. Only exact, upstream outputs are candidates."""
    edges = graph(recipe)
    stages = {s["key"]: s for s in recipe["stages"]}
    ancestors, bindings = {}, {}
    operations = set()
    for key in order(edges):
        cap = CAP[stages[key]["capability"]]
        operations.add(cap["id"].removeprefix("lpi.cap."))
        prior = set(edges[key])
        for parent in edges[key]:
            prior.update(ancestors[parent])
        ancestors[key] = prior
        bindings[key] = {}
        for field in cap["inputs"]:
            producers = {k for k in prior if field in CAP[stages[k]["capability"]]["outputs"]}
            # A transformation shadows the earlier version along its own branch.
            bindings[key][field] = sorted(k for k in producers if not any(
                k in ancestors[later] for later in producers))
    blockers = []
    scene = doc.get("filmScene") or {}
    seconds = doc.get("duration", 0)
    if {"face.lipsync_timing", "identity.correspond"} <= operations:
        if not doc.get("portraitBrief"):
            blockers.append("Bind an Artistry portrait brief")
        if not doc.get("artistrySource"):
            blockers.append("Import a .ltkcharacter in the portrait brief")
        if not blockers:
            try:
                import lom_lbi
                lom_lbi.context_for_document(doc)
                if identity(doc["artistrySource"])!=doc["portraitBrief"].get("artistry"):
                    raise ValueError("Artistry ratios changed. Reimport the source.")
            except (ValueError,TypeError,KeyError) as exc:
                blockers.append(str(exc))
    elif {"resource.admit", "render.cycles_host"} <= operations:
        if not scene.get("stageBinding") or scene.get("renderer") not in ("cycles-host", "cycles-core", "cycles"):
            blockers.append("Bind a Cycles character stage for UHD review.")
        if type(seconds) not in (int,float) or not 0 < seconds <= 15:
            blockers.append("UHD review supports shots up to 15 seconds")
        if not blockers:
            from film.lpi_inputs import cycles_stage_blockers
            blockers.extend(cycles_stage_blockers(doc))
    else:
        from film.lpi_inputs import review_blockers
        blockers.extend(review_blockers(doc,operations,delivery(recipe),recipe["media"]==["audio"]))
    return dict(outcomes=recipe["outputs"], inputs=recipe["requiredInputs"],
                reverseOrder=list(reversed(order(edges))), bindings=bindings, blockers=blockers)


def plan(ctx, recipe="auto"):
    doc = ctx["doc"]
    if recipe == "auto":
        if not doc.get("portraitBrief"):
            workflow = doc.get("productionBrief", {}).get("recipes", [])
            if workflow:
                return plan(ctx, workflow[0])
            return dict(status="chooseRecipe", recipes={k: r["title"] for k, r in REC.items()})
        recipe = next(
            k
            for k, r in REC.items()
            if {"lpi.cap.identity.measure_ratios", "lpi.cap.face.lipsync_timing"}
            <= {s["capability"] for s in r["stages"]}
            and "lpi.delivery.vertical4k_png" in r["deliveryProfiles"]
        )
    if recipe not in REC:
        raise ValueError("Unknown LPI recipe")
    r = REC[recipe]
    hw = selected_hardware(ctx["engine"].path.parent)
    stages = order(graph(r))
    needs = {c for s in r["stages"] for c in stage_providers(CAP[s["capability"]],r,doc)}
    za_graph = nevaeh_lpi.backward_graph(r, CAP, QA)
    # lpi.plan is an inspection capability; gate status is not a dispatch grant.
    # The existing intelligence context has an optional local LCI credential.
    # It is never enclosed in the graph or journal.
    za_graph["authorization"] = nevaeh_lpi.gatekeeper_blockers(
        ctx["db"],ctx["row"]["id"],"desktop-"+str(os.getuid()) if hasattr(os,"getuid") else "",
        ctx.get("grant"),ctx["row"]["head"],ctx["row"]["revision"])
    return dict(
        requestedDeliveries=r["deliveryProfiles"],
        inputs=r["requiredInputs"],
        graph=dependencies(r),
        sourcePlan=source_plan(doc, r),
        zToA=za_graph,
        workItems=schedule(ctx, r, hw),
        readiness=readiness(ctx["db"], r,doc),
        recipe=recipe,
        title=r["title"],
        registry=SHA,
        revision=ctx["row"]["head"],
        hardware=hw,
        stages=stages,
        providers=sorted(needs),
        parameters=r["parameters"],
        quality="review",
        finalApproved=False,
    )


def identity_review(ctx):
    return portrait_job(ctx,True)


def portrait(ctx):
    return portrait_job(ctx,False)


def portrait_job(ctx,preview):
    import film_jobs, lom_lbi
    from film.portrait_landmarks import from_bytes

    p = plan(ctx)
    if "recipe" not in p:
        raise ValueError("Select an Artistry portrait project")
    raw = ctx["doc"].get("artistrySource")
    if not isinstance(raw, str):
        raise ValueError("Import a .ltkcharacter in the portrait brief")
    art = from_bytes(raw.encode())
    if ctx["doc"]["portraitBrief"].get("artistry") != art:
        raise ValueError("Artistry ratios changed. Reimport the source.")
    from film.lpi_inputs import portrait_renderer
    lom_lbi.context_for_document(ctx["doc"])
    renderer=portrait_renderer(ctx["doc"])
    check_recipe_runtime(ctx["doc"],{"render.cycles_host","render.denoise","voice.synthesize"},{"container":"mp4"},master=not preview,portrait=True,selected_renderer=renderer)
    source = lom_lbi.direct(ctx)
    from film.production_admission import admit,portrait_frames,portrait_scratch
    source["admission"]=admit(ctx["engine"].path.parent,portrait_scratch(portrait_frames(source["performanceTake"]),renderer,preview))
    p.update(
        identity=art,
        identityContract=identity_record(art),
        jobClass="portraitReview",
        durationPolicy="fitDialogue",
        delivery=dict(still=[2160, 3840], clip=[1920, 1080], fps=[24, 1]),
    )
    source.update(lpi=p, artistrySource=raw,identityReview=preview,renderer=renderer)
    if preview:
        p.update(jobClass="identityReview",delivery=dict(still=[864,1536]))
        return film_jobs.direct(ctx["engine"],ctx["row"],source,dict(mode="still",identityReview=True,lpi=True))
    return film_jobs.direct(
        ctx["engine"], ctx["row"], source, dict(mode="clip", portrait=True, lpi=True)
    )


def delivery(record):
    return DATA["render_profiles"]["delivery"][record["deliveryProfiles"][0]]


def master_recipe(ctx, recipe):
    return run_recipe(ctx, recipe, master=True)


def check_recipe_runtime(doc,ops,profile,audio_only=False,master=False,portrait=False,selected_renderer=None):
    """Check the selected provider and its real worker dependencies before allocation."""
    import film_jobs
    from film.lpi_inputs import runtime_modules,review_renderer
    from film.managed import acquire_runtime,CURRENT
    modules=runtime_modules(ops,profile,audio_only,master=master,doc=doc)
    renderer=(selected_renderer or review_renderer(doc)) if "render.cycles_host" in ops else None
    scene=doc.get("filmScene") or {}
    atmosphere=scene.get("filmAtmosphere") or {}
    options=dict(modules=modules,renderer=renderer,volume="volume.store" in ops,portrait=portrait,
                 denoise=bool(renderer and "render.denoise" in ops and (master or portrait or doc.get("portraitBrief"))),
                 sparse_stage=bool(renderer and atmosphere.get("density",0)>0 and atmosphere.get("field")))
    from film import vm_transport
    config=vm_transport.configuration()
    if config:
        result=vm_transport.call(config,"recipeCheck",options=options,voice="voice.synthesize" in ops)["result"]
        if result != {"verified":True,"options":options}:
            raise ValueError("Guest recipe dependency receipt mismatch")
        return
    with acquire_runtime():
        try:
            python=film_jobs.command()[0]
            if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
                raise ValueError("Install local FFmpeg and FFprobe before this recipe")
            if "voice.synthesize" in ops and not (CURRENT/"bin/node").is_file() and not shutil.which("node"):
                raise ValueError("Repair the local Node runtime before synthesizing dialogue")
            subprocess.run([python,"-c","import sys,json; from film.lpi_inputs import verify_runtime_inputs; verify_runtime_inputs(**json.loads(sys.argv[1]))",json.dumps(options)],
                           cwd=ROOT.parent.parent,capture_output=True,text=True,timeout=90,check=True)
        except (OSError,subprocess.SubprocessError) as exc:
            detail=getattr(exc,"stderr",None) or str(exc)
            raise ValueError("Install or repair the local film runtime before this recipe: "+(detail.strip().splitlines() or [type(exc).__name__])[-1]) from exc


def run_recipe(ctx, recipe, master=False):
    """Start one local review job. Release and approval remain separate operations."""
    import film_jobs
    if recipe not in REC:
        raise ValueError("Choose a registered recipe")
    record = REC[recipe]
    blockers = source_plan(ctx["doc"], record)["blockers"]
    if blockers:
        raise ValueError(" · ".join(blockers))
    ops = {s["capability"][8:] for s in record["stages"]}
    if "face.lipsync_timing" in ops and "identity.correspond" in ops:
        if plan(ctx).get("recipe") != recipe:
            raise ValueError("Bind an Artistry portrait brief")
        return portrait(ctx)
    if "resource.admit" in ops and "render.cycles_host" in ops:
        return uhd(ctx)
    doc=ctx["doc"]
    check_recipe_runtime(doc,ops,delivery(record),record["media"]==["audio"],master)
    seconds = doc.get("duration",0)
    p = plan(ctx, recipe)
    profile=delivery(record)
    mode = "still" if profile["container"] in ("png","tiff") else "clip"
    frames = 1 if mode == "still" else round(24*seconds)
    size = profile["size"] or {"width":1920,"height":1080}
    pixels = size["width"]*size["height"] if master else 720*900
    cameras = len(doc.get("shots",[])) if "render.cycles_host" in ops else 1
    if cameras>16 and mode=="clip":raise ValueError("Split this review into at most sixteen shots")
    if p["hardware"]["freeMiB"] < 256 + (pixels*frames*(14+max(1,cameras)*10)//1048576):

        raise ValueError("Free space for the review frames first")
    return film_jobs.direct(ctx["engine"],ctx["row"],doc,
        dict(mode=mode,lpi=True,lpiRecipe=recipe,registry=SHA,master=master))


def bind(capability, definitions):
    capability("lpi.renderMaster","Render a local candidate in the recipe delivery format. No publishing.",
               examples=dict(recipe=next(iter(REC))), schemas=(VERSION,))(master_recipe)
    definitions["lpi.renderMaster"]["scope"]="savedOperation"
    capability("lpi.runRecipe", "Render the selected production recipe for local review.",
               examples=dict(recipe=next(iter(REC))), schemas=(VERSION,))(run_recipe)
    definitions["lpi.runRecipe"]["scope"]="savedOperation"
    capability("lpi.identityReview","Fit the original character and render an editable likeness study.",
               requires=("lbi.buildContextPack",),schemas=(VERSION,))(identity_review)
    definitions["lpi.identityReview"]["scope"]="savedOperation"
    capability(
        "lpi.uhdReview",
        "Render a 24 fps UHD HEVC 10-bit review from a bound Cycles shot.",
        schemas=(VERSION,),
    )(uhd)
    capability(
        "lpi.recommend",
        "Rank review recipes by provider coverage.",
        examples=dict(family="all"),
        schemas=(VERSION,),
    )(recommend)
    capability(
        "lpi.assess",
        "Check delivered frames, audio peak and source identity.",
        examples=dict(job="JOB_ID"),
    )(assess)
    capability(
        "lpi.execute",
        "Submit an independently bound film operation on the pinned stage.",
        examples=dict(operation="lpiMaterialAuthor", target="auto"),
        schemas=(VERSION,),
    )(execute)
    capability(
        "lpi.invalidate",
        "Trace the affected stages before editing.",
        examples=dict(recipe=next(iter(REC)), stage=next(iter(REC.values()))["stages"][0]["key"]),
    )(invalidate)
    capability("lpi.verify", "Run isolated native film probes and store local evidence.")(probes)
    capability(
        "lpi.plan",
        "Inspect a production recipe on the saved revision.",
        examples=dict(recipe="auto"),
        schemas=(VERSION,),
    )(plan)
    capability(
        "lpi.portrait",
        "Create an Artistry-based 4K and 1080p review.",
        requires=("lbi.buildContextPack",),
        schemas=(VERSION,),
    )(portrait)
    for key in (
        "lpi.execute",
        "lpi.invalidate",
        "lpi.assess",
        "lpi.plan",
        "lpi.portrait",
        "lpi.uhdReview",
        "lpi.recommend",
    ):
        definitions[key]["scope"] = "savedOperation"


DDL = """
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS lpi_record(id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), type TEXT NOT NULL, schema_version TEXT NOT NULL, content_hash TEXT NOT NULL, recorded_at TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(id,revision));
CREATE TABLE IF NOT EXISTS lpi_head(id TEXT PRIMARY KEY, revision INTEGER NOT NULL, FOREIGN KEY(id,revision) REFERENCES lpi_record(id,revision));
CREATE TABLE IF NOT EXISTS lpi_edge(relation TEXT NOT NULL, src TEXT NOT NULL, src_rev INTEGER NOT NULL, dst TEXT NOT NULL, dst_rev INTEGER, PRIMARY KEY(relation,src,src_rev,dst), FOREIGN KEY(src,src_rev) REFERENCES lpi_record(id,revision));
CREATE INDEX IF NOT EXISTS lpi_edge_dst ON lpi_edge(dst,relation);
CREATE INDEX IF NOT EXISTS lpi_record_type ON lpi_record(type,id);
CREATE TABLE IF NOT EXISTS lpi_artifact(hash TEXT PRIMARY KEY, path TEXT NOT NULL, bytes INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lpi_cache(input_key TEXT NOT NULL, platform TEXT NOT NULL, arch TEXT NOT NULL, engine_version TEXT NOT NULL, hash TEXT NOT NULL REFERENCES lpi_artifact(hash), PRIMARY KEY(input_key,platform,arch,engine_version));
CREATE TABLE IF NOT EXISTS lpi_frame(run TEXT, frame INTEGER CHECK(frame BETWEEN 0 AND 86400), hash TEXT, verified INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(run,frame));
CREATE TABLE IF NOT EXISTS lpi_journal(seq INTEGER PRIMARY KEY, run TEXT, kind TEXT NOT NULL, committed INTEGER NOT NULL DEFAULT 0, payload TEXT);
"""


def compliance(video, audio, target, count):
    sdr = DATA["render_profiles"]["colorPipelines"]["sdr"]["delivery"]
    profile = DATA["render_profiles"]["delivery"]["lpi.delivery.fhd_h264"]
    expected = dict(
        width=target["clip"][0],
        height=target["clip"][1],
        r_frame_rate="%d/%d" % tuple(target["fps"]),
        codec_name=profile["videoCodec"],
        pix_fmt="yuv420p",
        color_space=sdr["matrix"],
        color_transfer=sdr["transfer"],
        color_primaries=sdr["primaries"],
        color_range="tv",
        nb_frames=str(count),
    )
    mismatches = [key for key, v in expected.items() if video.get(key) != v]
    if audio.get("codec_name") != profile["audioCodec"]:
        mismatches.append("audioCodec")
    for name, stream in (("audio", audio), ("video", video)):
        if abs(float(stream.get("duration", -1)) - count / 24) > 1 / 24:
            mismatches.append(name + "Duration")
    return mismatches


def review(out, p):
    import struct

    def dimensions(path):
        with path.open("rb") as stream:
            return list(struct.unpack(">II", stream.read(24)[16:24]))

    target = p["delivery"]
    streams = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(out / "master.mp4")]
        )
    )["streams"]
    video = next(s for s in streams if s["codec_type"] == "video")
    audio = next(s for s in streams if s["codec_type"] == "audio")
    count = int(video["nb_frames"])
    if (
        dimensions(out / "portrait.png") != target["still"]
        or [video["width"], video["height"]] != target["clip"]
        or video["r_frame_rate"] != "24/1"
        or video["codec_name"] != "h264"
        or abs(float(audio["duration"]) - count / 24) > 1 / 24
    ):
        raise ValueError("LPI delivery mismatch")
    from film.lpi_media import inspect_media
    delivered=inspect_media(out/"master.mp4",count,*target["clip"],True)
    still=inspect_media(out/"portrait.png",1,*target["still"],False)
    hashes = []
    for i in range(count):
        frame = out / "resolved" / ("frame-%04d.png" % i)
        if dimensions(frame) != target["clip"]:
            raise ValueError("Invalid resolved frame")
        hashes.append(hashlib.sha256(frame.read_bytes()).hexdigest())
    if len(set(hashes)) < 2:
        raise ValueError("Frozen dialogue performance")
    issues = compliance(video, audio, target, count)
    return dict(
        plan=p,
        deliveryMismatches=issues,
        frames=count,
        frameHashes=hashes,
        deliveryEvidence=dict(still=still,performance=delivered),
        technical="fail" if issues else "pass",
        approval="pending",
        humanReview=["identity", "skin and eyes", "expression", "accent and age", "rights"],
        outputs={
            f: hashlib.sha256((out / f).read_bytes()).hexdigest() for f in ("portrait.png", "master.mp4")
        },
    )


def evidence(checks, target=None):
    from datetime import datetime, timezone
    import uuid

    when = datetime.now(timezone.utc).isoformat()
    rows = []
    for name, check in checks.items():
        observed = check.get("observation") or {}
        outcome = (
            "fail"
            if not check["verified"]
            else "pass"
            if observed.get("componentVersion")
            else "partial"
        )
        rows.append(
            dict(
                id="lpi.evidence." + uuid.uuid4().hex,
                type="lpi.Evidence",
                revision=1,
                schema_version="1.0.0",
                kind="probe",
                platform=target["system"] if target else platform.system(),
                arch=target["architecture"] if target else platform.machine(),
                osVersion=target["osVersion"] if target else platform.mac_ver()[0] or platform.release(),
                componentVersion=observed.get("componentVersion"),
                observedAt=when,
                source=name,
                artifactHash=digest(check),
                outcome=outcome,
                ext=dict(observation=observed, registry=SHA, **({"executionTarget":target} if target else {})),
            )
        )
    return rows


def persist(db, rows):
    for r in rows:
        db.execute(
            "INSERT INTO lpi_record VALUES(?,?,?,?,?,?,?)",
            (r["id"], 1, r["type"], r["schema_version"], digest(r), r["observedAt"], encode(r)),
        )
        db.execute("INSERT INTO lpi_head VALUES(?,1)", (r["id"],))


def probes(ctx):
    import film_jobs

    from film import lpi_probes
    from film.managed import acquire_runtime

    from film import vm_transport
    config=vm_transport.configuration()
    if config:
        result=film_jobs.action(ctx["engine"],dict(action="filmInventory",verify=True))
        reply=vm_transport.call(config,"supplemental")
        supplemental=reply["result"]
        rows=evidence(supplemental,target=reply["target"])
        with ctx["engine"].connect(True) as db:
            persist(db,rows)
        result["supplemental"]=rows
        result["untested"]=[x["name"] for x in LIB.values() if x["name"] not in set(supplemental)|set(result["engines"])]
        return result
    with acquire_runtime():
        result = film_jobs.action(ctx["engine"], dict(action="filmInventory", verify=True))
        supplemental = lpi_probes.verify(film_jobs.command()[0])
        rows = evidence(supplemental)
        with ctx["engine"].connect(True) as db:
            persist(db, rows)
        result["supplemental"] = rows
        covered = set(supplemental) | set(result["engines"])
        result["untested"] = [x["name"] for x in LIB.values() if x["name"] not in covered]
        return result


def latest(db):
    from datetime import datetime, timezone, timedelta

    from film import vm_transport
    config=vm_transport.configuration()
    scope=(vm_transport.connection_id(config),config["sourceRevision"],vm_transport.fingerprints()) if config else None
    now = datetime.now(timezone.utc)
    seen = {}
    for row in db.execute(
        "SELECT body FROM lpi_record WHERE type='lpi.Evidence' ORDER BY recorded_at DESC"
    ):
        r = json.loads(row[0])
        if r["source"] in seen or r["kind"] != "probe":
            continue
        target=r.get("ext",{}).get("executionTarget")
        if scope:
            if not target or (target.get("connectionId"),target.get("sourceRevision"),target.get("contracts"))!=scope or (r["platform"],r["arch"])!=("Linux","x86_64"):
                continue
        elif target:
            continue
        elif (r["platform"], r["arch"], r["osVersion"]) != (
            platform.system(),
            platform.machine(),
            platform.mac_ver()[0] or platform.release(),
        ):
            continue
        if r["ext"]["registry"] != SHA:
            continue
        age = now - datetime.fromisoformat(r["observedAt"])
        if timedelta(0) <= age < timedelta(days=1):
            seen[r["source"]] = r
    return seen


def identity(raw):
    from film.portrait_landmarks import from_bytes, validate

    if not isinstance(raw, str):
        raise ValueError("Choose a character source")
    try:
        art = from_bytes(raw.encode())
        validate(art)
    except (KeyError, TypeError, ArithmeticError, AttributeError, IndexError, ValueError) as exc:
        raise ValueError("Invalid Artistry face contours") from exc
    return art


def shot_to_lom(position):
    # Invert cycles_host.py's actual right-handed (x,-z,y) export.
    x, y, z = position
    return [x / 1000, z / 1000, -y / 1000]


def dependencies(recipe):
    return {
        s["key"]: dict(
            after=s["after"],
            operation=CAP[s["capability"]]["kaiso"],
            gates=s["gates"],
            failure=s["onFail"],
        )
        for s in recipe["stages"]
    }


def readiness(db, recipe, doc=None):
    checks = latest(db)
    results = {}
    for stage in recipe["stages"]:
        cap = CAP[stage["capability"]]
        providers = [LIB[k]["name"] for k in stage_providers(cap,recipe,doc or {})]
        passed = [k for k in providers if checks.get(k, {}).get("outcome") == "pass"]
        results[stage["key"]] = dict(
            adapter="film.standaloneFrame" if cap["id"]=="lpi.cap.render.cycles_host" and "Cycles Standalone" in providers else adapter(cap["id"]),
            providers=providers,
            probed=passed,
            operation=cap["kaiso"],
            status="providerProbed" if providers and set(providers)==set(passed) else "probeRequired" if providers else "operationReview",
        )
    return results


def select(candidates):
    rules = DATA["workflow_recipes"]["selectionPolicy"]
    weights = rules["weights"]
    ranked = []
    for candidate in candidates:
        if candidate.get("blocked") or candidate.get("degraded"):
            continue
        data = candidate["scores"]
        if not data.keys() <= weights.keys() or not all(
            type(v) in (float, int) and 0 <= v <= 1 for v in data.values()
        ):
            raise ValueError("Invalid score")
        total = sum(weights.values())
        score = sum(w * data.get(k, rules["unknownValue"]) for k, w in weights.items()) / total
        ranked.append(
            dict(candidate, score=round(score, 6), confidence=sum(weights[k] for k in data) / total)
        )

    def key(c):
        return (
            -c["score"],
            -c["verifiedRatio"],
            *(c[k] if c.get(k) is not None else float("inf") for k in ("estPeakMiB", "estSeconds")),
            c["id"],
        )

    return sorted(ranked, key=key)


def recommend(ctx, family):
    choices = []
    for r in REC.values():
        if family != "all" and family != r["family"]:
            continue
        stages = readiness(ctx["db"], r,ctx["doc"])
        measured = [s for s in stages.values() if s["providers"]]
        ratio = sum(s["status"]=="providerProbed" for s in measured) / max(1, len(measured))
        choices.append(
            dict(
                id=r["id"],
                title=r["title"],
                verifiedRatio=ratio,
                scores={"reliability": ratio} if measured else {},
            )
        )
    return dict(candidates=select(choices), quality="planning", finalApproved=False)


def snapshot(db, item):
    """Write a content-addressed observation once and reject identity reuse."""
    key = item["id"]
    found = db.execute(
        "SELECT content_hash FROM lpi_record WHERE id=? AND revision=1", (key,)
    ).fetchone()
    if found:
        if found[0] != digest(item):
            raise ValueError("Conflicting LPI observation")
        return
    db.execute(
        "INSERT INTO lpi_record VALUES(?,?,?,?,?,CURRENT_TIMESTAMP,?)",
        (key, 1, item["type"], item["schema_version"], digest(item), encode(item)),
    )
    db.execute("INSERT INTO lpi_head VALUES(?,1)", (key,))


def observation(kind, prefix, **fields):
    return dict(
        id="lpi." + prefix + "." + digest(fields),
        type="lpi." + kind,
        schema_version="1.0.0",
        revision=1,
        **fields,
    )


def record_assessment(db, run, report):
    subject = "lom:film-job/" + report["job"]
    rows = []
    for key, gate in report["gates"].items():
        rows.append(
            observation(
                "QualityResult",
                "quality_result",
                subject=subject,
                subjectHash=report["subjectHash"],
                standard=key,
                method=QA[key]["method"],
                reviewer=None,
                value=gate["actual"],
                outcome="needs_review" if gate["status"] == "humanReview" else gate["status"],
            )
        )
    for item in [report["identity"], *rows]:
        snapshot(db, item)
    refs = [r["id"] for r in rows]
    db.execute(
        "INSERT INTO lpi_journal(run,kind,committed,payload) VALUES(?,?,1,?)",
        (
            run,
            "assessment",
            encode(dict(subject=subject, results=refs, disposition=report["disposition"])),
        ),
    )
    for i in range(report["frameCount"]):
        db.execute(
            "UPDATE lpi_frame SET verified=? WHERE run=? AND frame=?",
            (int(i not in report["corruptFrames"]), report["job"], i),
        )


def record_job(db, run, result):
    job = result.get("job")
    if not job:
        return
    info = result.get("receipt", {}).get("lpi")
    seq = db.execute(
        "INSERT INTO lpi_journal(run,kind,committed,payload) VALUES(?,?,1,?)",
        (run, result["status"], encode(dict(job=job, review=info, recipeReview=result.get("receipt", {}).get("recipeReview"), identityReview=result.get("receipt", {}).get("identityReview")))),
    ).lastrowid
    if not info:
        return
    plan = info["plan"]
    key = digest(
        dict(
            revision=plan["revision"],
            registry=plan["registry"],
            identity=plan["identity"],
            settings=plan["delivery"],
            hardware=plan["hardware"]["profile"],
            job=job,
        )
    )
    frames = []
    for i, h in enumerate(info["frameHashes"]):
        prior = db.execute(
            "SELECT hash,verified FROM lpi_frame WHERE run=? AND frame=?", (job, i)
        ).fetchone()
        if prior and prior[0] != h:
            raise ValueError("Frame hash differs from the first completed receipt")
        if not prior:
            db.execute("INSERT INTO lpi_frame VALUES(?,?,?,1)", (job, i, h))
        frames.append(
            dict(
                frame=i,
                hash=h,
                inputKey=digest([key, i]),
                verified=not prior or bool(prior[1]),
                path="resolved/frame-%04d.png" % i,
            )
        )
    if not db.execute("SELECT 1 FROM lpi_head WHERE id=?", ("lpi.checkpoint." + job,)).fetchone():
        snapshot(
            db,
            dict(
                id="lpi.checkpoint." + job,
                type="lpi.Checkpoint",
                revision=1,
                schema_version="1.0.0",
                run="lom:film-job/" + job,
                completedStages=[],
                frames=frames,
                journalSeq=seq,
                ext=dict(outputs=info["outputs"], registry=plan["registry"]),
            ),
        )


def uhd(ctx):
    import film_jobs

    doc = ctx["doc"]
    scene = doc.get("filmScene", {})
    if not scene.get("stageBinding") or scene.get("renderer") not in ("cycles-host", "cycles-core", "cycles"):
        raise ValueError("Bind a Cycles character stage for UHD review.")
    from film.lpi_inputs import cycles_stage_blockers
    blockers=cycles_stage_blockers(doc)
    if blockers:raise ValueError(" · ".join(blockers))
    if not 0 < doc["duration"] <= 15:
        raise ValueError("UHD review supports shots up to 15 seconds")
    hw = selected_hardware(ctx["engine"].path.parent)
    frames = round(24 * doc["duration"])
    if frames < 1 or hw["freeMiB"] < 1024 + frames * 96 or (hw["ceilingMiB"] or 0) < 4096:
        raise ValueError("UHD review needs 4 GiB memory and 96 MiB scratch per frame plus 1 GiB")
    check_recipe_runtime(doc,{"render.cycles_host","render.denoise"},{"container":"mp4"},master=True)
    return film_jobs.direct(ctx["engine"], ctx["row"], doc, dict(mode="clip", lpi=True, uhdReview=True))


def render_uhd(doc, folder):
    from film.cycles_runtime import render

    result = render(doc, folder, 3840, 2160, 8, "clip", publish=False)
    return encode_uhd(doc, folder, result)


def encode_uhd(doc, folder, result):
    from film_scene import decode_asset

    args = ["ffmpeg", "-v", "error", "-y", "-framerate", "24", "-i", str(folder / "frame-%04d.png")]
    # Use the editable line if this is a portrait. Retain its timeline offset.
    if doc.get("portraitBrief") and doc.get("lines"):
        line = doc["lines"][0]
        voice = next(v for v in line["takes"] if v["id"] == line["active"])
        import base64

        track = folder / "dialogue.wav"
        track.write_bytes(base64.b64decode(voice["audio"].split(",", 1)[1], validate=True))
        args += [
            "-f",
            "wav",
            "-i",
            str(track),
            "-af",
            "adelay=%d:all=1,apad" % round(1000 * float(line["start"])),
        ]
    else:
        scene = doc["filmScene"]
        if scene.get("score"):
            asset = next(a for a in scene["filmAssets"] if a["id"] == scene["score"])
            track = folder / "score.mp3"
            track.write_bytes(decode_asset(asset)[1])
            args += ["-f", "mp3", "-i", str(track), "-af", "apad"]
        else:
            args += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
    args += [
        "-t",
        str(result["frames"] / 24),
        "-c:v",
        "libx265",
        "-x265-params",
        "pools=2:frame-threads=2",
        "-pix_fmt",
        "yuv420p10le",
        "-tag:v",
        "hvc1",
        "-c:a",
        "aac",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-b:a",
        "256k",
        "-movflags",
        "+faststart",
        str(folder / "master.mp4"),
    ]
    subprocess.run(args, check=True, timeout=3600)
    streams = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(folder / "master.mp4")]
        )
    )["streams"]
    v = next(s for s in streams if s["codec_type"] == "video")
    a = next(s for s in streams if s["codec_type"] == "audio")
    if (
        v["width"],
        v["height"],
        v["codec_name"],
        v["pix_fmt"],
        int(v["nb_frames"]),
        a["sample_rate"],
        a["channels"],
    ) != (3840, 2160, "hevc", "yuv420p10le", result["frames"], "48000", 2):
        raise ValueError("UHD encode failed validation")
    from film.lpi_media import inspect_media
    evidence=inspect_media(folder/"master.mp4",result["frames"],3840,2160,True)
    result.update(jobClass="uhdReview", finalApproved=False,deliveryEvidence=evidence)
    return result


# Kaiso composition evaluates pure authoring operations. Expensive effects are
# explicit Nevaeh jobs; editing a graph must never submit or publish one.
NODES = {"LPI." + f["name"][3:]: f for f in FUN}


def compose(doc, kind, params, node):
    import lom_multimedia

    f = NODES[kind]
    cap = CAP[f["capability"]]
    required = {p["name"] for p in f["inputPorts"] if p["required"]}
    if not required <= params.keys() <= {p["name"] for p in f["inputPorts"]}:
        raise ValueError("Incorrect LPI ports")
    stage = dict(id=node, capability=cap["id"], inputs=params, registry=SHA, status="unbound")
    result = dict(doc)
    op = cap["id"][8:]
    if op == "decide.select" and isinstance(params["candidates"], list):
        stage.update(status="ranked", candidates=select(params["candidates"]))
    elif op == "experiment.compare" and isinstance(params["variants"], list):
        stage.update(status="compared", variants=select(params["variants"]))
    elif op == "resource.admit" and isinstance(params["estimate"], dict):
        profiles = DATA["hardware_profiles"]["profiles"]
        profile = next((v for v in profiles if v["id"] == params["hardwareProfile"]), None)
        amount = params["estimate"].get("peakMiB")
        ceiling = profile and profile["admissionCeilingMiB"]
        if not ceiling or type(amount) not in (float, int) or amount <= 0:
            stage.update(status="probeRequired")
        else:
            stage.update(status="withinBudget" if amount <= ceiling else "blocked", ceilingMiB=ceiling)
    elif op == "qa.automated" and isinstance(params["artifact"], dict) and params["standard"] in QA:
        key = params["standard"]
        stage.update(
            status="evaluated", gate=evaluate_quality({key: params["artifact"].get("value")})[key]
        )
    elif op == "voice.synthesize" and isinstance(params["script"], str) and doc.get("portraitBrief"):
        from dialogue.lmmi_portrait import render

        brief = dict(doc["portraitBrief"], text=params["script"])
        if brief.get("unit", {}).get("text") != params["script"]:
            brief.pop("unit", None)
        result["portraitBrief"] = brief
        result = lom_multimedia.apply(
            result,
            "LMMI.GlottalPhonationModel",
            dict(brief["voice"], text=params["script"], start=0.12),
            node,
            voice_source=lambda cue: render(cue, brief)["dry"],
        )
        stage.update(status="authored", provider=result["lmmiTakes"][node]["provider"])
    elif op in ("identity.landmarks", "identity.measure_ratios", "asset.hash_verify") and doc.get(
        "artistrySource"
    ):
        art = identity(doc["artistrySource"])
        if (
            op == "asset.hash_verify"
            and doc.get("portraitBrief", {}).get("artistry", {}).get("source") != art["source"]
        ):
            raise ValueError("Artistry digest mismatch")
        result["portraitBrief"] = dict(doc["portraitBrief"], artistry=art)
        stage.update(status="measured", source=art["source"])
    elif op in ("plan.workflow", "recipe.expand", "plan.stage_schedule"):
        recipe = next((v for v in params.values() if isinstance(v, str) and v in REC), None)
        if recipe:
            stage.update(status="planned", recipe=recipe, graph=dependencies(REC[recipe]))
    elif adapter(cap["id"]):
        stage.update(status="requiresJob", selectors=[adapter(cap["id"])])
    elif op in (
        "publish.release",
        "review.human",
        "rights.lineage",
        "dialogue.dialect_review",
        "dialogue.script_authorize",
    ):
        stage["status"] = "requiresReview"
    targets = ["LMMI." + r.split(":")[1] for r in cap["reuses"] if r.startswith("lmmi:")]
    for target in targets:
        if target not in lom_multimedia.TYPES:
            continue
        obj = lom_multimedia.TYPES[target]
        controls = next(
            (
                v
                for v in params.values()
                if isinstance(v, dict) and v and v.keys() <= obj["props"].keys() and "bind" not in v
            ),
            None,
        )
        if (
            stage["status"] == "unbound"
            and controls
            and obj["adapter"] != "rig"
            and target != "LMMI.GlottalPhonationModel"
        ):
            result = lom_multimedia.apply(result, target, controls, node)
            stage.update(status="authored", target=target)
            break
    steps = [s for s in result.get("lpiStages", []) if s["id"] != node]
    result["lpiStages"] = steps + [stage]
    return result, stage


def identity_record(art):
    ref = "asset:sha256/" + art["source"]
    names = dict(
        brow="brow_height",
        nose="nose_height",
        mouth="mouth_height",
        chin="chin_distance",
        noseWidth="nose_width",
        lipWidth="lip_width",
    )
    return dict(
        id="lpi.identity." + art["source"],
        type="lpi.IdentityContract",
        schema_version="1.0.0",
        revision=1,
        character=ref,
        landmarks=["eye_left", "eye_right", "brow", "ala", "lip_seam", "chin"],
        ratios=[
            dict(
                name=label,
                value=art["ratios"][key],
                unit="ratio",
                basis="measured",
                sourceView=ref,
                sigma=None,
            )
            for key, label in names.items()
        ],
        anatomy=[
            dict(
                name="nose_projection",
                value=None,
                unit="mm",
                basis="unknown",
                sourceView=None,
                sigma=None,
            )
        ],
        silhouettes=[],
        pigmentation={},
        hair={},
        distinctive=[],
        voice=None,
        expressionSignatures=[],
        representations=[],
        interpretations=[],
        culturalContext=None,
    )


def evaluate_quality(metrics):
    import operator

    comparison = {"<=": operator.le, ">=": operator.ge, "==": operator.eq}
    results = {}
    for key, rule in QA.items():
        actual = metrics.get(key)
        if rule["kind"] == "subjective":
            state = "humanReview"
        elif actual is None:
            state = "not_run"
        elif comparison[rule["operator"]](actual, rule["threshold"]):
            state = "pass"
        else:
            state = "fail"
        results[key] = dict(
            status=state,
            actual=actual,
            threshold=rule.get("threshold"),
            blocking=rule["blocking"],
            action=None if state == "pass" else rule.get("correctiveAction"),
        )
    return results


def compare_rest_mesh(doc, art):
    """Read actual neutral mesh vertices only on a registered topology."""
    from statistics import fmean

    rig = doc["stage3d"]["objects"][0]["rig"]
    parts = {p.get("name"): p for p in rig["parts"]}
    for binding in json.loads((ROOT.parent / "portrait-correspondences.json").read_text())["meshes"]:
        surface = parts.get(binding["surface"])
        if not surface or digest(surface["indices"]) != binding["topology"]:
            continue
        if any(name not in parts for name in [*binding["eyes"], binding["brows"]]):
            continue
        eyes = [parts[key]["points"] for key in binding["eyes"]]
        axis = lambda pts, k: fmean(p[k] for p in pts)
        span = abs(axis(eyes[0], 0) - axis(eyes[1], 0))
        if span <= 1e-6:
            raise ValueError("Degenerate eye separation")
        mid = fmean(axis(e, 1) for e in eyes)
        measured = {"brow": (axis(parts[binding["brows"]]["points"], 1) - mid) / span}
        for key, ids in binding["anchors"].items():
            mark = [surface["points"][i] for i in ids]
            measured[key] = (
                abs(mark[0][0] - mark[1][0]) if key.endswith("Width") else mid - axis(mark, 1)
            ) / span
        target = art["ratios"]
        errors = {k: abs(measured[k] - v) / v for k, v in target.items()}
        return dict(
            topology=binding["topology"],
            basis=binding["basis"],
            ratios=measured,
            relativeErrors=errors,
            maxRelativeError=max(errors.values()),
            calibrated=False,
        )
    return None


def assess(ctx, job):
    import film_jobs, re

    folder = film_jobs.folder_for(ctx["engine"], dict(job=job))
    meta = film_jobs.metadata(folder)
    if (meta["project"], meta["commit"]) != (ctx["row"]["id"], ctx["row"]["head"]):
        raise ValueError("Choose a job from this revision")
    result = film_jobs.state(folder).get("receipt", {}).get("lpi")
    if not result:
        raise ValueError("Choose a completed LPI portrait")
    expected = result["frameHashes"]
    prior = (
        ctx["db"]
        .execute("SELECT body FROM lpi_record WHERE id=? AND revision=1", ("lpi.checkpoint." + job,))
        .fetchone()
    )
    if prior:
        checkpoint = json.loads(prior[0])
        if (
            checkpoint["ext"]["outputs"] != result["outputs"]
            or [f["hash"] for f in checkpoint["frames"]] != expected
        ):
            raise ValueError("Job no longer matches its saved checkpoint")
    from film import vm_transport
    config=vm_transport.job_config(meta) if meta.get("executionTarget")=="cloud-os-utm" else None
    failures = []
    if config:
        check=vm_transport.call(config,"portraitFrames",job=vm_transport.job_pin(meta),hashes=expected)["result"]
        if check["frames"]!=len(expected):raise ValueError("Guest frame count mismatch")
        failures=check["corruptFrames"]
    else:
        for i, h in enumerate(expected):
            p = folder / "resolved" / ("frame-%04d.png" % i)
            if not p.is_file() or hashlib.sha256(p.read_bytes()).hexdigest() != h:
                failures.append(i)
    for name in ("portrait.png", "master.mp4"):
        if hashlib.sha256((folder / name).read_bytes()).hexdigest() != result["outputs"][name]:
            raise ValueError("Delivery hash mismatch. Rebuild before review.")
    proc = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-hide_banner",
            "-i",
            str(folder / "master.mp4"),
            "-vn",
            "-af",
            "ebur128=peak=true",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        check=True,
        timeout=120,
    )
    peaks = re.findall(r"Peak:\s+(-?\d+(?:\.\d+)?) dBFS", proc.stderr)
    metrics = {"lpi.std.temporal_integrity": len(failures)}
    streams = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(folder / "master.mp4")]
        )
    )["streams"]
    tracks = {s["codec_type"]: s for s in streams}
    issues = compliance(tracks["video"], tracks["audio"], result["plan"]["delivery"], len(expected))
    metrics["lpi.std.delivery_compliance"] = len(issues)
    if peaks:
        metrics["lpi.std.true_peak"] = float(peaks[-1])
    doc = json.loads((folder / "take.ltkstudio").read_text())
    art = identity(doc["artistrySource"])
    if art != result["plan"]["identity"] or art != doc["portraitBrief"]["artistry"]:
        raise ValueError("Rebind changed source measurements")
    correspondence = compare_rest_mesh(doc, art)
    if correspondence:
        if doc.get("artistryFit"):
            # NumPy is installed in the managed film interpreter, not necessarily Studio's host.
            if config:
                contour=vm_transport.call(config,"artistryCheck",input=doc)["result"]
            else:
                worker = subprocess.run(
                    [film_jobs.command()[0], "-m", "film.artistry_fit"],
                    input=encode(doc), capture_output=True, text=True,
                    cwd=Path(__file__).resolve().parent, timeout=90,
                )
                if worker.returncode:
                    raise ValueError("Unable to verify the fitted mesh in the film runtime")
                contour = json.loads(worker.stdout)
            correspondence["contours"]=contour
            correspondence["maxRelativeError"]=max(contour["maxRelativeError"],correspondence["maxRelativeError"])
            metrics["lpi.std.identity_consistency"] = correspondence["maxRelativeError"]
    return dict(
        job=job,
        correspondence=correspondence,
        identity=identity_record(art),
        frameCount=len(expected),
        subjectHash=digest(result["outputs"]),
        metrics=metrics,
        gates=evaluate_quality(metrics),
        disposition=assess_approval(ctx["db"], REC[result["plan"]["recipe"]], metrics,doc),
        corruptFrames=failures,
        deliveryMismatches=issues,
        finalApproved=False,
        accentClaim="requested",
        calibrated=False,
    )


# Only explicit adapter pairs may dispatch. A library name alone never grants
# execution or publication. Selectors are checked against the installed registry.
OPERATIONS = {
    "asset.ingest": "image_io",
    "anatomy.subdivide": "subdivision",
    "material.author": "material",
    "rig.solve": "blend",
    "physics.rigid": "physics",
    "light.reference_check": "lighting",
    "volume.store": "volume",
    "render.cycles_host": "core",
    "render.cycles_standalone": "standalone",
    "render.denoise": "denoise",
    "color.transform": "color",
    "edit.assemble": "timeline",
}


def adapter(cid):
    if cid in {"lpi.cap.identity.correspond", "lpi.cap.anatomy.fit_landmarks"}:
        return "lpi.identityReview"
    from film.direction import TASKS
    from film.engine_registry import TOOLS

    probe = OPERATIONS.get(cid.removeprefix("lpi.cap."))
    for provider in CAP[cid]["providers"]:
        name = LIB[provider]["name"]
        if name in TOOLS and TOOLS[name]["probe"] == probe:
            return "film." + TASKS[probe][0]
    return None


def file_digest(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1048576), b""):
            h.update(chunk)
    return h.hexdigest()


def cache_identity(ctx, cap, key, target):
    """Only a fresh operation probe on this platform permits reusing a derivative."""
    import lom_intelligence as li

    name = li.ACTIVE[key]["engine"]
    evidence = latest(ctx["db"]).get(name)
    if not evidence or evidence["outcome"] != "pass":
        return None
    version = evidence["componentVersion"]
    params = dict(
        source=digest(ctx["doc"]),
        project=ctx["row"]["id"],
        revision=ctx["row"]["head"],
        capability=cap["id"],
        capabilityRevision=cap["revision"],
        registry=SHA,
        selector=li.ACTIVE[key]["digest"],
        probe=evidence["ext"]["observation"].get("probeHash"),
        target=target,
        engine=name,
        version=version,
        platform=evidence["platform"],
        arch=evidence["arch"],
        release=evidence["osVersion"],
        connection=evidence["ext"].get("executionTarget",{}).get("connectionId"),
    )
    return dict(
        inputKey=digest(params), platform=params["platform"], arch=params["arch"], engineVersion=version
    )


def cache_args(identity):
    return tuple(identity[k] for k in ("inputKey", "platform", "arch", "engineVersion"))


def artifact_digest(folder, receipt):
    import film_jobs

    files = {}
    for name in [*receipt["artifacts"], "receipt.json"]:
        if name not in film_jobs.ARTIFACTS or (folder / name).is_symlink():
            raise ValueError("Unexpected output in cache")
        files[name] = file_digest(folder / name)
    return digest([folder.name, files]), sum((folder / n).stat().st_size for n in files)


def remember_job(db, engine, result):
    import film_jobs

    identity = result.get("task", {}).get("lpiCache")
    if not identity or result["status"] != "completed":
        return
    folder = film_jobs.folder_for(engine, result)
    h, size = artifact_digest(folder, result["receipt"])
    recorded = db.execute("SELECT hash FROM lpi_artifact WHERE path=?", (result["job"],)).fetchone()
    if recorded:
        return
    db.execute("INSERT OR IGNORE INTO lpi_artifact VALUES(?,?,?)", (h, result["job"], size))
    db.execute("INSERT OR REPLACE INTO lpi_cache VALUES(?,?,?,?,?)", (*cache_args(identity), h))


def cached_job(ctx, identity):
    import film_jobs

    row = (
        ctx["db"]
        .execute(
            """SELECT a.path,a.hash,a.bytes FROM lpi_cache c
        JOIN lpi_artifact a ON a.hash=c.hash WHERE input_key=? AND platform=? AND arch=? AND engine_version=?""",
            cache_args(identity),
        )
        .fetchone()
    )
    if not row:
        return None
    try:
        folder = film_jobs.folder_for(ctx["engine"], dict(job=row[0]))
        result = film_jobs.state(folder)
        if (result["project"], result["commit"]) != (ctx["row"]["id"], ctx["row"]["head"]):
            return None
        if result["task"].get("lpiCache") == identity and artifact_digest(folder, result["receipt"]) == (
            row[1],
            row[2],
        ):
            return dict(result, reused=True)
    except (KeyError, TypeError, ValueError, OSError):
        pass
    return None


def execute(ctx, operation, target):
    import lom_intelligence as li

    cap = next((c for c in CAP.values() if c["kaiso"] == operation), None)
    if cap is None:
        raise ValueError("Unknown production operation")
    key = adapter(cap["id"])
    if key == "lpi.identityReview":
        if target != "auto":
            raise ValueError("Fit uses the active portrait brief. Select auto.")
        return identity_review(ctx)
    if not key:
        raise ValueError("No independent film adapter for this operation")
    args = {"target": target} if "target" in li.ACTIVE[key]["parameters"] else {}
    identity = cache_identity(ctx, cap, key, args.get("target", "auto"))
    if identity:
        previous = cached_job(ctx, identity)
        if previous:
            return previous
    return li.HANDLERS[key](dict(ctx, lpiCache=identity), **args)


def invalidate(ctx, recipe, stage):
    if recipe not in REC:
        raise ValueError("Unknown recipe")
    return dict(recipe=recipe, invalidated=invalidated(REC[recipe], [stage]))


def assess_approval(db, recipe, metrics,doc=None):
    stages = readiness(db, recipe,doc)
    evidence = [k for k, s in stages.items() if s["status"]=="probeRequired"]
    gates = evaluate_quality(metrics)
    failed = sorted(
        {
            key
            for s in recipe["stages"]
            for key in s["gates"]
            if gates[key]["blocking"] and gates[key]["status"] != "pass"
        }
    )
    return dict(
        unverifiedStages=evidence,
        unmetGates=failed,
        approval="blocked" if failed or evidence else "humanReview",
    )


def templates(key=None):
    """Only bundled templates resolve local filenames."""
    root = ROOT.parents[1] / "examples"
    choices = json.loads((root / "lpi-templates.json").read_text())
    if key is None:
        return dict(templates=[dict(id=c["id"], title=c["title"]) for c in choices])
    item = next((x for x in choices if x["id"] == key), None)
    if item is None:
        raise ValueError("Choose a registered production template")
    doc = json.loads((root / item["project"]).read_text())
    doc["artistrySource"] = (root / item["character"]).read_bytes().decode()
    doc["portraitBrief"]["artistry"] = identity(doc["artistrySource"])
    return dict(document=doc)


