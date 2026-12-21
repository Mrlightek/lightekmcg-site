# Lightek language × Object Engine: executable production slice

**Branch:** `studio/product-reset`. **Scope:** LOM procedural runtime v1, initial Lightek workflow language, and the locally authored first scene of Granny's Story. This is an incremental production capability, not W1 visual acceptance or a completed general-purpose language.

## One data engine

The local worker exposes the same native LOM transactions to the Studio visual editor, the Lightek source editor, and Nevaeh's director. A workflow is parsed as typed, declarative messages. Source references resolve exact project, commit, object, type and version IDs. Nodes, parameter objects, source and dependencies are persisted in the normal object graph; `evaluatesFrom` is an inspectable typed relationship. The portable scene remains a projection, not the canonical store.

The runtime supports immutable `let` bindings, named workflow declarations, Objective-C-style receiver messages, typed input ports, JSON structured literals, comments, and a return binding. It does not execute arbitrary code, call external networks, start commands, or require a model. Syntax is deliberately an initial subset; general classes, inheritance declarations, units, compiler tooling and arbitrary production domains are unfinished.

Example (pins abbreviated for documentation; use the source generated in Studio for actual UUIDs/versions):

```
// LOM creates real production data through typed native capabilities.
workflow GrannyOpening {
  let story = [LOM project: {"project":"…","commit":"…"}];
  let elderSource = [LOM object: {"project":"…","commit":"…","object":"…","version":"…","kind":"Character.Instance"}];
  let elder = [elderSource inherit: {"id":"…","overrides":{"name":"Granny"}}];
  let boySource = [LOM object: {"project":"…","commit":"…","object":"…","version":"…","kind":"Character.Instance"}];
  let boy = [boySource inherit: {"id":"…","overrides":{"name":"Boy"}}];
  let scene = [story prepare: {"segment":0} granny: elder boy: boy];
  let yard = [LOM environment: {"recipe":"castara","seed":26}];
  let acting = [scene direct: {"profile":"granny-opening"} environment: yard];
  let coverage = [acting cover: {"profile":"granny-opening","lensScale":1}];
  let master = [coverage output: {"title":"Granny's Story · Scene 01"}];
  return master;
}
```

## Inheritance and evaluation

- `Object.Source` checks membership and type of the pinned immutable source, even when downstream cache entries exist.
- `Object.Inherit` supports nested schema-preserving overrides and multiple inheritance layers along a single chain. A distinct identity is allocated for cast instances. Overrides and source provenance are versioned on the instance, including when using the existing Reuse character operation. It is single inheritance, not a multiple-parent class system.
- Rebase is explicit: preview a newer pinned source commit and detect conflicts between upstream edits and local overrides before changing the source pin. No silent inheritance from a moving head.
- The evaluator validates dependency existence, required ports, types, cycles and reachability; parser, source and node editor converge on the same graph. Native capabilities emit existing Stage, Camera and Rig data contracts. No video import masquerades as object creation.
- A bounded process-local cache uses evaluator version, node type, parameters and dependency fingerprints; identical immutable inputs can reuse evaluation. Each result is copied before mutation. Changing the camera's lens scale invalidates coverage and its downstream master, not motion or source characters. Trace and source are stored on the composition.
- Preview has no write side effects. Apply verifies the exact reviewed document digest and optimistic project revision inside the transaction. Existing edits are three-way merged; competing manual and procedural edits fail explicitly. All commits stay under LOM undo/redo.
- Source references in a portable file require the original database pins for continued re-evaluation. Its projected scene is still independently editable and renderable. Portable transfer of the entire pinned dependency closure remains a follow-up. Do not replace an existing user database with a proof database.

## Use in Studio

1. Build from the product reset branch using `studio-desktop/macos/Build-Lightek-Studio.command`.
2. Open the existing Granny production with the authored story pack and both rigged characters. If the screenplay and cast are in separate database projects, open the screenplay project, open **Nevaeh**, choose stored cast and select its project.
3. Choose **Create and animate Scene 01**. The existing Granny Scene tools button also routes here with the updated native worker.
4. Scrub the actual draft in the Studio monitor. **Create database production** commits an independent production; source revisions stay unchanged.
5. In **My projects**, select the generated production and choose **Procedural composition**. Edit node parameters or input connections, then **Preview node changes**. Expand **Lightek source** to edit/preview the equivalent workflow. Apply the reviewed revision, or explicitly rebase a source object. Nodes can also be inspected as LOM objects, including typed dependency relationships.
6. Continue editing through the established Camera, Cast & Rig, Plan, Timeline, Voice and export tools. Manual edits stay in LOM. The original scripted three lines can receive aligned takes through ordinary Studio dialogue controls.

Nevaeh currently selects a specific authored production capability, not an unrestricted story-to-animation model. It reads the screenplay and pinned cast, strips prior scene-specific blocking/prop/clip tracks, rebuilds the 42-second scene from local direction cues, recomputes common-space handoff IK, produces expression/motion layers, set and eight cuts, and attaches the unchanged scripted dialogue. The previously authored art is reused; there is no new photo-to-character generation. Existing matching takes may be retained; otherwise dialogue remains unrecorded. The legacy browser-only staging routine remains for older workers/tests; updated native workers always route the Granny staging button through LOM.

## Verification

Run from studio-desktop:

```sh
python3 test/lom-procedure.py
LTK_GRANNY_PROJECT=/path/to/Grannys-Story-Scene-01.ltkstudio python3 test/lom-procedure.py
LTK_GRANNY_PROJECT=/path/to/Grannys-Story-Scene-01.ltkstudio python3 test/lom-engine.py
python3 test/lom_http.py --database /tmp/ltk-procedure-test.sqlite3 --port 18786
# In another terminal with Playwright installed:
LTK_GRANNY_PROJECT=/path/to/Grannys-Story-Scene-01.ltkstudio node test/lom-nevaeh.cjs
```

Validated here: four native procedural tests against synthetic and actual cast; five existing LOM tests including original scene round-trip; authenticated worker harness + actual Studio UI creates the production, rejects unreviewed writes, edits the coverage node (40→50 mm), then edits the Lightek workflow (50→60 mm); inherited actors stay identical. Thirteen distinct sampled rendered frames. Full scene render using Studio stage renderer: 42 s, 960×540, 24 fps, 1,008 H.264 frames (silent animatic). Two projects, 1,916 objects, 2,203 edges, 81 deduplicated media blobs in separate verification database. Integrity and foreign keys verified. AppKit/macOS launch and production quality remain founder review; no merge or deployment to main.
