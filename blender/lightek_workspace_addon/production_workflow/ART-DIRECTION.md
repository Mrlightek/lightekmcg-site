# Art Direction Studio 3.4.31

The existing Production Command Center has an **Art Direction Studio** subpanel. Save the project and initialize its workflow. Record each reference and testable requirement, then compare the imported reference with a rendered still. Reference regions use normalized coordinates from the top left. Pins and color-sample locations use one pair, boxes and highlights use two corners, and freehand marks use successive pairs. The comparison plate draws the marks on the left image.

File import accepts local stills, clips, documents, or audio for review. The two-up Blender Image Editor view accepts stills. Use **Open Reference** for other media. Source descriptions, attribution, and permitted use are recorded as human-entered metadata. An inspiration record supplies no license or historical verification. No external service is involved.

Focus a task from the existing Production panel to assign its department and operator. The task's existing evidence requirements and prerequisites still apply. Local manual evidence uses the worker identity `Studio/<your OS username>`. A worker may claim an assigned task under the matching identity. This is a local assignment check. Shared folder access and an interactive director confirmation are the current trust boundary.

Include the rendered evidence in the associated task's submitted `supporting_files` or its normal dailies artifacts. The artistic requirement review records the reviewer, comparison notes, revision and submitted deliverable SHA-256. Reference changes, revised task evidence and requests for revision reopen affected review branches. Keep prior reference files and rendered evidence in the project folder when revising. Required unresolved criteria block governed rendering and publishing. Nevaeh receives requirement and assignment fields through the existing workflow status receipt.

## Portable fields and backend boundary

`production-workflow.json` retains schema version 1. The optional `art_direction` object has its own `schema_version: 1` and an `entries` dictionary. Each entry records the scope and subject, category, source, attribution, rights, usage, normalized annotation, evidence basis, task, department, Studio tool, acceptance criteria, revision and review status. Parsed annotations can represent observation, inference, a creative decision, an unsupported assumption or a capability gap. The last two require resolution before approval. Each ledger task can record a department and an assignment with an operator type and name.

The engine-neutral `partition(state, chain)` resolves explicit overrides over an ordered list of scope and subject pairs supplied by a caller. A single project currently keeps its own board; there is no replicated corporate library. Governance checks all mandatory requirements recorded for that project. Desktop consumers can read the versioned fields while the existing Blender adapters perform scene builds and review renders. The views and mesh operations remain Blender-specific.

## Current migration inventory

Desktop comparison was against `studio/standalone-desktop` at `37638bf57994176a8e6351bf1338de2e62d089e5`. Mac remains the first verification target.

| Capability | Existing Blender path | Existing desktop path | Native work and validation |
| --- | --- | --- | --- |
| Art direction and GATE | Production ledger, four gates, Blender subpanel | AppKit application and local shot/render controls | Read portable ledger fields, integrate folder integrity checks, implement review and approval UI, test dependency invalidation and final-render blocking |
| Weighted human | MakeHuman topology with Character Creator dimensions, skin UVs, weights, and garment fitting | Model I/O import and existing mesh/rig tooling | Map the character spec to native deformation and garment fitting, compare joint alignment, UVs and render output |
| Materials and lighting | Blender shader graphs, Cycles, existing cameras and lighting | MetalKit viewport and texture/PBR inputs | Author native equivalents for skin scattering, woven surfaces and lighting, verify pixels and memory on Intel Big Sur |
| Performance and voice | Rig, gaze and audio/viseme tools, including separate experimental paths | Existing voice rack, storyboard and timing exchange | Confirm equivalent deformations and clip/voice alignment on the same sequence |
| Publishing | Local governed export; host publishing is separate | Cloud outbox and local editorial export | Connect approved master fingerprints to authenticated handoff, verify no unauthorized publishing |

## Rights inventory

The shipped MakeHuman asset subset is pinned by `character_cc0.json`. The package builder verifies its hashes and preserves the upstream `LICENSE.ASSETS.md`. This review covers the pinned subset. Track textures, fonts, source code and real-world references individually when importing new material. The reference examples from director review are inspiration with unknown reproduction permissions. They are outside the distributed add-on.

Keep the existing Blender-dependent Python and bundled notices intact. This increment adds independent data definitions for planning and review, with Blender-coupled implementation for images and materials. No Blender source was copied into a native implementation. Any proposed redistribution or relicensing of the existing add-on, desktop dependencies, or third-party libraries needs a source-by-source licensing review.

## Verification

Rebuild using the released Studio 3.4.30 and Bridge 1.2.8 zips. The earlier combined patch remains in the PR for the preceding release. The revised packaging entry point verifies the prior releases' version and the weighted asset subset before applying the increment.

Run `tests/test_art_direction.py <installed Studio package path>` under CPython. With both add-ons installed, run `blender --background --factory-startup --python-exit-code 1 --python tests/board_runtime.py` and the existing weighted-character test. On the Intel Mac use the Blender app's executable and one CPU task at a time. After the background checks, compare an imported still in the Production sidebar and inspect render warnings before any director decision. Native macOS UI and performance acceptance are pending.
