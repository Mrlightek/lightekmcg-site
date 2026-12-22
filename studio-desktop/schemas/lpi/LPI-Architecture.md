# LPI Architecture v1.0.0

Design spec against `Mrlightek/lightekmcg-site` develop `808dcca87a8d`. No LPI runtime exists here.

## Position
LPI is the planner and evidence ledger between intent and execution. It owns plans, recipes, stage graphs, capability/library status, quality results, approvals and production experience. It owns no media intelligence, culture, security, scene or character data.

```mermaid
flowchart LR
 Q[Request] --> N[Nevaeh] --> P[LPI plan] --> C[LOM capability discovery]
 C --> M[LMMI ops] & B[LBI context/rights] & A[LCI authorization where applicable]
 M & B & A --> K[Kaiso execution] --> E[Native engines] --> V[Evidence + quality]
 V -- fail --> P
 V -- pass --> H[Human approval] --> R[Master/deliver] --> X[Experience] --> P
 H -. separate .-> G[Publication grant]
```

| Concern | Owner | LPI holds |
|---|---|---|
| Direction, orchestration | Nevaeh | Brief, Plan, Candidate, explanation |
| Objects, revisions, anatomy, materials, render settings | LOM | ids and revision pins |
| Multimedia operations | LMMI | capability wrappers |
| Culture, dialect, rights, lineage, lessons | LBI | refs and calls (resolveRights, assessDialectFit, buildContextPack, transferLesson) |
| Security authorization | LCI | AuthorizationScope ref for external/distributed actions only |
| Learning/SME evaluation | lightek-intelligence | refs to SME reports and telemetry |
| Shot contracts, frame verification, delivery packages | engines/registry.json packages | reuse |

## Findings that change the design
1. LMMI: only 4 of 43 objects name an adapter (Score (score), Lens (lens), Lighting (stage), Performance (rig)). The rest declare `adapter: null`. Contracts exist; execution is not evidenced by this snapshot.
2. Coordinates conflict: LOM is right-handed Y-up, -Z forward, metres. Shot pipeline is right-handed Z-up, millimetres. LPI converts at the boundary `(x,y,z)mm -> (x, z, -y)/1000`. That assumes Blender-style -Y front; confirm before use.
3. Shot pipeline and PNG manifest v1 fix fps=24; the manifest also fixes render_engine=headless_blender. Other frame rates and engines need v2 contracts.
4. intelligence-workflow.v1 is two tunables (render_threads, png_compression), not a graph. LPI adds a stage DAG and keeps that schema for those settings.
5. LMMI DependencyRule is signal modulation. It is not reused as a build dependency.
6. Name collision: LMMI `ProductionIntelligence` is bounded mix/luma correction. Keep the `lmmi:` / `lpi.` namespaces explicit in UI copy.
7. RenderJob.device allows metal/distributed; LOM RenderSettings.device allows cpu only. Baseline plans use cpu.
8. Studio specialist guardrails (1 GiB, 512/720 px, 8 samples) cannot carry a 4K master. It needs an owner-approved job class. LPI blocks rather than overriding.
9. The LMMI v2 voice chain includes an authorized-clone path and an optional ONNX neural vocoder. Your Caribbean research rules exclude pretrained models and cloning. LPI treats both as disallowed unless a brief explicitly permits them.
10. The four Granny .kaiso files are not interchangeable: darling uses `.trinidadEnglish`/163 Hz, production `.trinidadElder`/154 Hz. A preset name is a request, not accent evidence.
11. LOM holds a `cinematic_stylized_granny` preset. LPI may reference it as data; no LPI rule names a character.
12. PyPI queried 2026-12-21: latest MaterialX, OpenTimelineIO, Mitsuba and pybullet releases list no Intel macOS wheel; latest opencv-python-headless needs macOS 15. Pins must be chosen for Big Sur.
13. LOM RenderSettings names Embree and oneTBB, outside the 14 entries. Registered separately.

## Domain model
50 typed domain objects in `lpi_schema` (`x-meta.domain_types`), each with id/type/revision/schema_version and an `ext` bag, plus planning, evidence and identity records. New techniques arrive as new capabilities, libraries and recipes; the stage graph and ports don't change.

## Planning
brief → candidate recipes → hard filters (rights, locked fields, hardware, storage, evidence for final) → weighted score → tie-break (score, verified ratio, memory, time, id). Unknowns score 0.5 and lower confidence. Every candidate carries its explanation and blockers. A locked resolution/fps/codec is never lowered; a degradation needs a named person and a per-field waiver.

With today's evidence, no library is `verified`, so every final-quality plan is **blocked** until probes run. That is intended. Preview plans may run unverified providers and are labelled preview.

## Identity
One `lpi.IdentityContract` spans concept, 2D, 2.5D, 3D, stylized, photoreal, age and costume variants. Each ratio and dimension carries basis (measured, inferred, artist_set, unknown), source view and sigma. One frontal view cannot establish depth: those stay `unknown` or `artist_set`. Cultural context is an LBI ref and never drives anatomy.

## Quality
Standards split into measurable and subjective. Thresholds are uncalibrated proposed defaults. Missing measurement = not_run or needs_review, never pass. Approval binds to a content hash; publication is a second record.

## State, invalidation, recovery
State is per work item (21 states), so branches run in parallel. A stage is reusable only if input key and output hash match on the same platform and engine version. See the relationship registry for the invalidation matrix. Example: 41 of 44 frames valid → rerender 3.

## Worked example: Granny, 2.5D → 3D
Recipe `lpi.recipe.granny_2_5d_to_3d`. Records: `lpi.identity.granny`, `lpi.brief.granny_portrait`, `lpi.claim.granny_accent` (schema examples). Targets assumed: 2160×3840 still, 1920×1080 24 fps, 144-frame clip.

| Step | Action | Gate / evidence | Status |
|---|---|---|---|
| Lock source | rights.lineage, asset.hash_verify on the 2.5D art | source hash | lineage via LBI |
| Feature transfer | landmarks → six ratios (brow height, nose height, mouth height, chin distance, nose width, lip width, each / eye separation) | values were not supplied, so they are null | owner-reported tooling |
| Correspondence | pair 2.5D landmarks to mesh vertices | residual ≤0.03 (proposed) | **gap** |
| Interpretation | artist decides depth, profile, stylization; each decision recorded | named artist | gap |
| Fit + transfer | fit adult base, topology transfer, UVs | landmark residual, uv stretch | fit reported; transfer and UV gap |
| Look | reference pigment, silver coil groom, headwrap, SkinMaterial/HairMaterial from cinematic_stylized | skin, hair, eye review | owner-reported |
| Rig + face | 3D rig, FACS morphs (14 reported for portrait rig; 3D mapping unproven) | joint limits, symmetry | partial |
| Portrait | Cycles host CPU, OIDN, 85 mm f/2 | non-finite, noise, clay planes, likeness sign-off | needs Big Sur probe |
| Dialogue | original line "Oh, I know that tune. Come nah, darling. Dance with me." with script grant | dialect review | authorization record to create |
| Voice | LMMI synthesis, accent *requested*; or the approved-for-testing American take with Trinidadian pitch contour, labelled as that | intelligibility; accent needs ≥2 named native reviewers (proposed) | authenticity unresolved |
| Performance | visemes, AU6/AU12 coupling, gaze leads head, smile onset after gaze | lipsync p95 ≤45 ms; A/V within 1 frame | |
| Finish | frame verify, assemble, automated QA, human review, encode, probe master | approval bound to hash | |
| Recovery | interrupt during render; resume from checkpoint, rerender only missing/mismatched frames | frame hashes | |

A take or preset changes the audio, visemes, affected frames, mix and encode. Rig and materials survive. Speech approval never implies accent acceptance. Likeness, skin and eye realism remain open from the last study; this design gates them, it does not solve them.

## Evidence held
One reported prior test: 2160×3840 still and 1920×1080/24 clip on **Linux**, Blender-hosted Cycles CPU, 41/44 frames reused. It is not evidence for standalone Cycles, Intel Big Sur, 4K motion or artistic acceptance. Those four are separate verification targets.

## Gaps, in build order
1. Probe harness writing lpi.Evidence on the 2013 MacBook (unblocks everything).
2. Stage DAG, input keys, journal, resume.
3. Identity correspondence, topology transfer, UV atlas, similarity metric.
4. Automated QA runners and review UI.
5. Shot contract v2 (frame rates, engines).
6. Text shaping, 2D raster, camera tracking, spatial audio, DCP packaging (no library proposed for DCP).
