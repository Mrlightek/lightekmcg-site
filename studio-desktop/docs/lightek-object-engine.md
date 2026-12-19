# Lightek Object Engine / LOM — first product-reset increment

Founder direction: Studio is a database application with a creative interface. The Lightek Object Model (LOM) is the owned object and relationship contract; SQLite is the initial local storage implementation, not the public data model or query interface.

## Canonical objects and current integration

- The native authenticated loopback worker exposes `POST /api/lom` and advertises `lom` through its status contract. The same Python Engine class is callable by local intelligence and CLI. Nevaeh's existing endpoint permits typed object queries, inspection and edit previews; reviewed writes use the same LOM transaction endpoint as Studio. No remote inference, SQL strings, or UI click simulation.
- Each persisted document is a graph. Objects have project-scoped stable UUIDs, immutable content-addressed versions, typed containment and recognized semantic links. Every commit selects a version for each reachable object. Scalar arrays (vectors/keys) remain field values, not millions of individual key objects. Unknown structured fields are retained recursively. Named list elements keep identity across reorder when names/IDs are unique; anonymous and ambiguous elements use positional identity.
- The first concrete dependencies include scene cast, dialogue speaker/listener, camera target, storyboard scene, bone hierarchy/part binding, motion clips and music source clips. Containment evaluation reconstructs the existing native project contract, checks absent/cyclic references, and the current Studio evaluators produce the preview and export. A procedural runtime that executes arbitrary Lightek-language nodes is **not** implemented by this increment.
- Transactions use SQLite WAL, foreign keys, optimistic revision checking and rollback. Undo/redo restore a durable pinned commit; an edit after undo creates an independent new commit and keeps earlier commits. Forks record source project and commit. Character reuse copies a pinned character definition into a separate scene with fresh identity, sharing content-addressed artwork; scene-specific blocking/prop tracks are deliberately omitted. Its source object/version/commit remains inspectable. No live inheritance propagation or automatic canon promotion.
- Images and audio embedded as canonical base64 data URIs are binary blobs keyed by SHA-256. Original URI prefixes and byte contents survive interchange. Repository-packed instrument recordings remain verified packed assets; their instrument, sample and articulation definitions are registered as LOM objects.
- Existing scene, sequence and series editors are working projections. The normal edit hooks autosave local revisions, explicit Save commits to LOM, and export flushes current edits before rendering. My projects queries the DB, reopens saved work after restart, inspects typed objects and relationships, previews and applies supported scalar edits, provides durable undo/redo, creates independent variants, and reuses a pinned character in the current scene. Export project copy keeps .ltkstudio/.ltkcut as interchange/backup. Existing file opening validates through the original native editor contract and imports an independent production into LOM.
- The existing resource library endpoint now reads/writes an LOM catalog, migrating the former SQLite resource records on initial access without destroying them. Custom anatomy, motions, effects, assemblies, procedure and outcome records remain compatible with the existing editors. Still-render files and generation receipts stay in the verified legacy filesystem storage. The label endpoint migrates verified local and bundled recordings into LOM, with binary deduplication and the original API contract. New label saves do not write a second legacy recording.
- Studio registers source-shipped anatomy profiles, body/Kai templates, motion definitions, scene-effect recipes, sampled instrument definitions, and production starter recipes in an immutable content-versioned object catalog. A source-shipped definition remains an installed engine preset, not an editable global object; user derivatives go into the editable library or production. The approved Gatekeeper template is registered and round-tripped on use; editable copies are independent. Existing static preset evaluators remain in place.
- Ordinary projects are private local data. Data path: ~/Library/Application Support/Lightek Studio/Objects/lightek.sqlite3 on Mac, or the platform-local user data folder. Environment override: LIGHTEK_OBJECT_DB. No cloud sync, remote database access or duplicate business/financial records.

## First production: Granny’s Story

Import the existing authored `Grannys-Story-Scene-01.ltkstudio` from the file picker. The full project is retained privately and not bundled in the repository. In My projects select the production, then filter by Camera.Shot or Character.Instance. Inspect an object, change the focal length or another supported property, apply, return to the preview, undo and redo the database revision. Reopen from My projects after relaunch. Export a portable copy independently of the local DB. The private scene can also be imported with the JSON stdin CLI below.

Validation in the Linux local worker/Chromium harness on the actual 42-second scene:
- 932 live object identities, 1,071 typed relationships, 81 content-addressed media blobs (3,822,020 binary bytes).
- Complete round-trip deep equality; all 13 sampled 640x360 authored stage frames pixel identical.
- Change camera focal length to 49 through My projects; original actors unchanged. Undo/redo, page reload/reopen, and export of the modified portable document all passed.
- Five engine tests passed (actual scene round trip; versions/identity/rollback/reuse; old resource migration and conflict; music label migration; DB restart and fork). Built-in library registration exercised by browser test.
- These are engineering checks on the currently silent scene animatic, not artistic approval or proof of the native Intel Big Sur AppKit build.

Run:
```sh
cd studio-desktop
LTK_GRANNY_PROJECT="/path/to/Grannys-Story-Scene-01.ltkstudio" python3 test/lom-engine.py -v
python3 test/lom_http.py --database /tmp/lightek-lom-review.sqlite3
# separate terminal; Playwright and Chromium installed
LTK_GRANNY_PROJECT="/path/to/Grannys-Story-Scene-01.ltkstudio" node test/lom-studio.cjs
```

The browser harness uses the actual SQLite Engine and the repository web editor, not the complete Mac native worker. The harness uses a separate database. The source-built app automatically uses the normal authenticated worker.

### Typed command example (not SQL)

```sh
python3 lom.py --database /tmp/lightek-lom-review.sqlite3 <<'JSON'
{"action":"list"}
JSON
```

Operations: list, import, open, query, inspect, history, commit, previewPatch/patch, undo/redo, fork, previewReuse/reuse. Mutations require the current revision; object patch also requires its version. Preview operations do not persist. Direct scalar patching is bounded by known type and field contracts. Full scene edits continue to use existing editor validation.

## Remaining gates

Native Mac build and owner hands-on acceptance, crash/quit recovery testing, full node-level edit/creation API and dynamic dependency invalidation, first-class reusable object inheritance/controlled rebasing, per-domain typed validation (full document import currently relies on the Studio contract on the editor path), immutable distributed sync/authorship and integration with the Lightek language compiler, generated-still migration, raw packaged instrument storage, and additional intelligence/backend adapters remain to be implemented and reviewed. Not a replacement for authoritative Lightek Site, Gatekeeper or Dymond Bank operations. No product approval, merge, deployment or publication is implied.

## Procedural production and language

The native procedural transaction layer (`lom_procedure.py`) builds on these same object revisions. See [Lightek language × Object Engine](lightek-language-lom.md) for source/graph contracts, pinned inheritance, conflict-aware rebase, Nevaeh production review and actual rendering verification.
