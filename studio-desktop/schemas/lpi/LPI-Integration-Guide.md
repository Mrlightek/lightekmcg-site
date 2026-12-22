# LPI Integration Guide v1.0.0

## Order
1. Load `lpi_schema` $defs into the LOM type registry. 2. Import registries as records at revision 1. 3. Bind Kaiso names (all proposed). 4. Add probes; flip status only from lpi.Evidence.

## Storage
Same SQLite record/edge pattern as LCI and LBI. One store per project, offline.

```sql
PRAGMA foreign_keys=ON;
CREATE TABLE lpi_record(id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), type TEXT NOT NULL, schema_version TEXT NOT NULL, content_hash TEXT NOT NULL, recorded_at TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(id,revision));
CREATE TABLE lpi_head(id TEXT PRIMARY KEY, revision INTEGER NOT NULL, FOREIGN KEY(id,revision) REFERENCES lpi_record(id,revision));
CREATE TABLE lpi_edge(relation TEXT NOT NULL, src TEXT NOT NULL, src_rev INTEGER NOT NULL, dst TEXT NOT NULL, dst_rev INTEGER, PRIMARY KEY(relation,src,src_rev,dst), FOREIGN KEY(src,src_rev) REFERENCES lpi_record(id,revision));
CREATE INDEX lpi_edge_dst ON lpi_edge(dst,relation);
CREATE INDEX lpi_record_type ON lpi_record(type,id);
CREATE TABLE lpi_artifact(hash TEXT PRIMARY KEY, path TEXT NOT NULL, bytes INTEGER NOT NULL);
CREATE TABLE lpi_cache(input_key TEXT NOT NULL, platform TEXT NOT NULL, arch TEXT NOT NULL, engine_version TEXT NOT NULL, hash TEXT NOT NULL REFERENCES lpi_artifact(hash), PRIMARY KEY(input_key,platform,arch,engine_version));
CREATE TABLE lpi_frame(run TEXT, frame INTEGER CHECK(frame BETWEEN 0 AND 86400), hash TEXT, verified INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(run,frame));
CREATE TABLE lpi_journal(seq INTEGER PRIMARY KEY, run TEXT, kind TEXT NOT NULL, committed INTEGER NOT NULL DEFAULT 0, payload TEXT);
```
Cardinality is listed per relation in the relationship registry. N:1 and 1:N are enforced by the writer (SQLite PK above allows N:M).

**Revisions.** Records are immutable; an edit inserts revision n+1 and moves lpi_head in one transaction. Plans, receipts and approvals pin (id, revision) or content hash. Undo moves the head back; artifacts are never overwritten.

**External refs.** `lom:`, `lmmi:`, `lbi:`, `lci:`, `shot:`, `asset:` strings resolve in the owning store at the pinned project commit. LPI does not copy them. Shot ids disallow dots; map with an edge, don't rename.

**Cycles in graphs.** DFS three-colour check before commit on depends_on, library_requires, derived_from, supersedes (see `cycle()` below). Reject with LPI_CYCLE. The revise→replan loop creates a new Plan revision, so the DAG stays acyclic.

## LOM and Kaiso
Each capability gives a typed function, input/output ports, a visual node, timeline/storyboard flags, autocomplete text, action class, authorization, undo and receipt. All views edit one LOM revision. Conventions reused: LOM units and ACEScg working space; `lmmiSequence` fpsNumerator/Denominator semantics; frames = round(t·fps) computed from rationals. The LOM `time` rule and integer shot frames agree only when fps is applied once, at sampling.

## Mapping
| Existing | Treatment | Used by (lpi.cap.) |
|---|---|---|
| lmmi:Score | Reference | music.score |
| lmmi:Lens | Reference | camera.plan |
| lmmi:Lighting | Reference | light.rig |
| lmmi:Performance | Reference | body.animate |
| lmmi:Composition | Reference | music.score |
| lmmi:Arrangement | Reference | music.score |
| lmmi:GenreModel | Reference | music.score |
| lmmi:Note | Reference | music.score |
| lmmi:Instrument | Reference | music.score |
| lmmi:Harmony | Reference | music.score |
| lmmi:Sequence | Reference | edit.assemble |
| lmmi:Edit | Reference | edit.assemble |
| lmmi:Grade | Reference | color.grade |
| lmmi:Shot | Reference | camera.plan, shot.plan |
| lmmi:StoryBeat | Reference | intent.bind, storyboard.build |
| lmmi:Caption | Reference | edit.caption |
| lmmi:Rig | Reference | rig.solve |
| lmmi:Motion | Reference | body.animate |
| lmmi:Dynamics | Reference | physics.rigid |
| lmmi:Scene | Reference | composite.passes |
| lmmi:Typography | Reference | composite.titles |
| lmmi:Emitter | Reference | vfx.particles |
| lmmi:BroadcastGraph | Reference | — |
| lmmi:CreativeIntent | Extend: lpi.ProductionBrief references it | intent.bind, decide.select |
| lmmi:DependencyRule | Reuse for signal modulation only. Build dependencies are lpi.rel.depends_on | procedural.secondary |
| lmmi:Experiment | Reuse for metric/seed/split | experiment.compare |
| lmmi:Workspace | Reuse for review/budget metadata | schedule.plan, review.human |
| lmmi:RenderJob | Extend: resolution, fps, color live in lpi.DeliverySpec | schedule.plan |
| lmmi:Master | Extend: lpi.DeliverySpec adds color tags, alpha, stills, sequences | master.encode |
| lmmi:SignalAnalysis | Reference | voice.record_ingest |
| lmmi:RoomEnvironment | Reference | sound.design, sound.spatialize |
| lmmi:GlottalPhonationModel | Reference | voice.synthesize |
| lmmi:VocalTractFilter | Reference | voice.synthesize |
| lmmi:SingingPerformance | Reference | — |
| lmmi:AuthorizedIdentity | Reuse as consent gate | voice.record_ingest |
| lmmi:SeparationResult | Reference | voice.restore |
| lmmi:AudioRestoration | Reference | voice.restore |
| lmmi:AudioQualityReport | Reference | qa.automated |
| lmmi:VocalIntelligence | Reference | voice.synthesize |
| lmmi:AcousticIntelligence | Reference | sound.design |
| lmmi:MusicalIntelligence | Reference | music.mix |
| lmmi:VisualIntelligence | Reference | camera.plan |
| lmmi:ProductionIntelligence | Reuse as a mix/luma corrective action only. Not the LPI planner | plan.workflow, music.mix |
| lom:Scene | Reference | — |
| lom:Camera | Reference | camera.plan |
| lom:Light | Reference | — |
| lom:LightRig | Reference | light.rig |
| lom:World | Reference | environment.generate |
| lom:Mesh | Reference | asset.ingest, character.modular_build |
| lom:Skeleton | Reference | rig.build_3d |
| lom:JointLimit | Reference | rig.build_3d |
| lom:FaceAnatomy | Reference | identity.landmarks, anatomy.fit_landmarks |
| lom:FaceTissueStack | Reference | — |
| lom:FacialMuscle | Reference | — |
| lom:FACSChannel | Reference | face.morphs |
| lom:Eye | Reference | — |
| lom:SkinMaterial | Reference | material.author, material.reference_pigment |
| lom:HairMaterial | Reference | groom.generate |
| lom:HairGroom | Reference | groom.generate |
| lom:FabricMaterial | Reference | material.author, wardrobe.build |
| lom:PlaidSpec | Reference | wardrobe.build |
| lom:MetalMaterial | Reference | — |
| lom:PrincipledSurface | Reference | — |
| lom:GarmentSim | Reference | physics.cloth |
| lom:Physics | Reference | physics.rigid |
| lom:SecondaryMotion | Reference | procedural.secondary |
| lom:BlinkModel | Reference | face.dialogue_anim |
| lom:SaccadeModel | Reference | face.dialogue_anim |
| lom:ExpressionModel | Reference | face.dialogue_anim |
| lom:SpeechModel | Reference | face.dialogue_anim, face.lipsync_timing |
| lom:BreathingModel | Reference | procedural.secondary |
| lom:IdleModel | Reference | procedural.secondary |
| lom:GaitModel | Reference | body.animate |
| lom:Clip | Reference | — |
| lom:AnimCurve | Reference | — |
| lom:AnimLayer | Reference | — |
| lom:RenderSettings | Extend: lpi.DeliverySpec and quality tiers | render.cycles_host, render.cycles_standalone, render.denoise, render.realtime_preview |
| lom:StyleProfile | Reference | character.develop |
| intelligence-workflow.v1 | Reuse for its two settings | — |
| ltkshow-shot-pipeline.v1, png-chunk-manifest.v1, shot common | Reuse; 24 fps only | shot.plan, recovery.resume |
| blender-bridge job/result v1 | Reuse actions render_chunk, apply_camera_preset, extract_photo_layers, mesh_retarget_pass | see registry |
| SME report / telemetry | Reuse for A/B evaluation evidence | qa.sme_compare |
| university schemas and lab record | Not adopted (training domain) | — |
| production_styles / character_styles | Visual choices only; recipes hold execution | brief |
| LCI object/permission/library pattern | Pattern reused; LCI records not reused for media | render.distribute |
| LBI governance and evidence | Call LBI; don't duplicate | dialogue.*, rights.lineage |
| anime style | **Gap** in character_styles | — |

## Migration
- Additive change: minor version; old instances stay valid; consumers ignore unknown `ext` keys only (other unknown properties are rejected).
- Rename/removal/meaning change: major version. Ship a pure function `migrate_vX_to_vY(record)->record`, write new revisions, keep originals, alias Kaiso names for one major.
- Gate: run the checker on migrated records before moving heads; on any failure roll back the transaction.

## Fixtures
Valid: `lpi_validation_tests.fixtures.valid` and schema `examples`. Invalid: cases with `expect: invalid`.

## Validation report (2026-12-21)
Run in a Linux sandbox with Python `jsonschema` Draft 2020-12.

| Check | Result |
|---|---|
| MANIFEST SHA-256, 39 listed payload files | all match |
| Supplied *.schema.json (12) meta-validation | pass |
| waiting-room shot pipeline and chunk manifest fixtures vs their schemas | pass |
| LAB-BRG-302-01 | a lab definition; does not pair with the lab-record schema; no matching schema identified |
| LPI schema meta-validation | pass |
| 328 cases: 140 generated structural, 188 behavioral/reference/graph | 0 failed |
| All capability, library, recipe records and examples vs schema | 0 errors |
| Mutation: injected a recipe cycle and unknown capability | checker failed as expected |

**Not run:** Studio, any engine or probe, any render or audio, Kaiso parsing, SQL behavior, Big Sur, performance, visual or accent review, license files. (The DDL was executed once in in-memory SQLite: it loads; no behavior tested.) Rule cases test reference semantics in the checker, not Studio code. Versions are null except OpenSubdiv 3.6.0 and Ozz 0.16.0 (pinned in the engine registry); licenses are from general knowledge.

## Reproduce
Save as `lpi_check.py` beside the files; `pip install jsonschema`; `python3 lpi_check.py .`

```python
#!/usr/bin/env python3
"""Reference checker for the LPI spec package. Tests the DOCUMENTS and reference rule semantics, not Studio runtime."""
import json,sys,math
from jsonschema import Draft202012Validator as V
D=sys.argv[1] if len(sys.argv)>1 else "."
L=lambda n:json.load(open(f"{D}/{n}"))
S=L("lpi_schema_v1.0.0.json");CAP=L("lpi_capability_registry_v1.0.0.json");LIB=L("lpi_library_registry_v1.0.0.json")
REC=L("lpi_workflow_recipes_v1.0.0.json");STD=L("lpi_quality_standards_v1.0.0.json");HW=L("lpi_hardware_profiles_v1.0.0.json")
REN=L("lpi_render_profiles_v1.0.0.json");REL=L("lpi_relationship_registry_v1.0.0.json");T=L("lpi_validation_tests_v1.0.0.json")
V.check_schema(S)
def sv(typ): return V({"$schema":S["$schema"],"$defs":S["$defs"],"$ref":f"#/$defs/{typ}"})
def cycle(g):
    state={}
    def visit(n):
        if state.get(n)==1: return True
        if state.get(n)==2: return False
        state[n]=1
        if any(visit(m) for m in g.get(n,[])): return True
        state[n]=2; return False
    return any(visit(n) for n in list(g))
def stale(g,changed):
    out=set(changed)
    while True:
        add={n for n,deps in g.items() if n not in out and out&set(deps)}
        if not add: return sorted(out)
        out|=add
OPS={"<=":lambda a,b:a<=b,">=":lambda a,b:a>=b,"==":lambda a,b:a==b}
def rule(name,i):
    if name=="frames": return math.floor(i["t"]*i["num"]/i["den"]+0.5)
    if name=="delivery":
        for k in("width","height","fps","codec"):
            if k in i["locked"] and i["locked"][k]!=i["offered"].get(k):
                return "degraded_accepted" if i.get("acceptedBy") and k in i.get("waived",[]) else "blocked"
        return "ok"
    if name=="shot_contract":
        if i["fps"]!=24 or not(2<=i["width"]<=8192 and 2<=i["height"]<=8192) or not(1<=i["frames"]<=86400): return "unrepresentable_v1"
        return "ok"
    if name=="admit":
        if i["estimateMiB"] is None or i["ceilingMiB"] is None: return "probe_required"
        return "admit" if i["estimateMiB"]<=i["ceilingMiB"] else "block"
    if name=="storage":
        if i["free"] is None: return "probe_required"
        return "ok" if i["free"]>=i["need"]*1.25 else "block"
    if name=="select":
        c=[x for x in i["candidates"] if not x["blocked"] and not x.get("degraded")]
        if not c: return None
        inf=float("inf")
        return sorted(c,key=lambda x:(-round(x["score"],6),-x["verified"],x["mem"] if x["mem"] is not None else inf,x["sec"] if x["sec"] is not None else inf,x["id"]))[0]["id"]
    if name=="score":
        w=i["weights"];tot=sum(w.values());vals=i["values"]
        score=sum(w[k]*(vals[k] if vals.get(k) is not None else 0.5) for k in w)/tot
        conf=sum(w[k] for k in w if vals.get(k) is not None)/tot
        return [round(score,4),round(conf,4)]
    if name=="approval":
        if i["render"]!="succeeded": return "not_approvable"
        r=i["results"]
        if any(x=="fail" for x in r): return "rejected"
        if not r or any(x in("not_run","needs_review") for x in r) or not i.get("approver"): return "pending"
        return "approved" if i["approvedHash"]==i["hash"] else "pending"
    if name=="publish":
        ok=i["approvalHash"]==i["hash"] and i["rights"]=="granted" and i["grantChannel"]==i["channel"] and i["today"]<=i["expires"]
        return "allow" if ok else "deny"
    if name=="reuse":
        ok=i["storedKey"]==i["key"] and i["storedHash"]==i["actualHash"] and i["decodes"] and i["platform"]==i["cachePlatform"]
        return "reuse" if ok else "rebuild"
    if name=="resume": return [len([f for f in range(i["total"]) if f in set(i["valid"])]) , len([f for f in range(i["total"]) if f not in set(i["valid"])])]
    if name=="invalidate": return stale(i["graph"],i["changed"])
    if name=="cycle": return cycle(i["graph"])
    if name=="gate":
        s=next(x for x in STD["standards"] if x["id"]==i["standard"])
        if i["value"] is None: return s["onMissing"]
        return "pass" if OPS[s["operator"]](i["value"],s["threshold"]) else "fail"
    if name=="transition": return i["to"] in REL["transitions"].get(i["from"],[])
    if name=="zup_mm_to_lom_m":
        x,y,z=i["p"];return [x/1000,z/1000,-y/1000]
    raise ValueError(name)
caps={c["id"] for c in CAP["capabilities"]};libs={l["id"] for l in LIB["libraries"]};stds={s["id"] for s in STD["standards"]}
renders=set(REN["qualityTiers"]);deliv=set(REN["delivery"]);recs={r["id"]:r for r in REC["recipes"]}
def graph(r): return {s["key"]:s["after"] for s in r["stages"]}
def xref(kind):
    bad=[]
    if kind=="capability_providers": bad=[p for c in CAP["capabilities"] for p in c["providers"] if p not in libs]
    if kind=="stage_capabilities": bad=[s["capability"] for r in recs.values() for s in r["stages"] if s["capability"] not in caps]
    if kind=="stage_gates": bad=[g for r in recs.values() for s in r["stages"] for g in s["gates"] if g not in stds]
    if kind=="profiles": bad=[x for r in recs.values() for x in [r["renderProfile"]]+r["deliveryProfiles"] if x and x not in renders|deliv]
    if kind=="domains_covered": bad=sorted(set(S["x-meta"]["domain_types"])-{c["domain"] for c in CAP["capabilities"]}-set(T["domainsWithoutCapability"]))
    if kind=="families_covered": bad=sorted(set(T["requiredFamilies"])-{r["family"] for r in recs.values()})
    if kind=="engines_registered": bad=[] if sum(l["registeredEngine"] for l in LIB["libraries"])==14 else ["count"]
    if kind=="no_verified_libraries": bad=[l["id"] for l in LIB["libraries"] if l["status"]["verification"]=="verified"]
    if kind=="unique_ids":
        ids=[x["id"] for x in CAP["capabilities"]+LIB["libraries"]+REC["recipes"]+STD["standards"]+HW["profiles"]]
        bad=[x for x in set(ids) if ids.count(x)>1]
    if kind=="library_requires_acyclic": bad=["cycle"] if cycle({l["id"]:[] for l in LIB["libraries"]}) else []
    return not bad
def run(c):
    k=c["kind"]
    if k=="schema": return "valid" if sv(c["type"]).is_valid(c["input"]) else "invalid"
    if k=="rule": return rule(c["rule"],c["input"])
    if k=="recipe":
        r=recs[c["input"]];keys=[s["key"] for s in r["stages"]]
        ok=sv("Recipe").is_valid(r) and len(set(keys))==len(keys) and all(a in keys for s in r["stages"] for a in s["after"]) and not cycle(graph(r))
        return "valid" if ok else "invalid"
    if k=="xref": return xref(c["input"])
if __name__=="__main__":
    fails=[]
    for c in T["cases"]:
        try: got=run(c)
        except Exception as e: got=f"error {e!r}"
        if got!=c["expect"]: fails.append((c["id"],c["expect"],got))
    extra=[]
    for name,typ,items in [("caps","Capability",CAP["capabilities"]),("libs","Library",LIB["libraries"]),("recipes","Recipe",REC["recipes"])]:
        for x in items:
            e=list(sv(typ).iter_errors(x))
            if e: extra.append((name,x["id"],e[0].message[:150]))
    for e in S["examples"]:
        if not V(S).is_valid(e): extra.append(("example",e["id"],""))
    by={}
    for c in T["cases"]: by[c["kind"]]=by.get(c["kind"],0)+1
    print("cases",len(T["cases"]),by,"| failed",len(fails),"| registry/example errors",len(extra))
    for f in fails[:15]+extra[:15]: print(" ",f)
    sys.exit(bool(fails or extra))
```
