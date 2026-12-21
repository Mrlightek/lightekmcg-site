# Standalone Studio documentary and production workflow — initial native port of #524/#525

Open **Plan → Documentary production**. Choose WHAT IF? or Lightek Originals, length, topic and a point of divergence (WHAT IF? only). Paste an optional local JSON dossier:

```json
{"claims":[{"statement":"A seed sprouted.","url":"https://example.org/local","evidence":"A seed sprouted.","source_text":"A seed sprouted.","reviewed":true}]}
```

This is a synthetic fixture, not factual research. Real factual documentaries need authentic editor-supplied snapshots. The local evidence match is not external source authentication. The original WHAT IF? dossier and rights decisions remain separate.

Build documentary plan creates a saveable .ltkpack and native editable reels. Assemble editable episode creates the native .ltkcut sequence, with 24 fps frame-exact captions, camera coverage, chapter titles, per-shot source IDs/URLs and narration notes. Open existing Timeline and Render controls to edit shots and render; the generated sets are generic illustrative drafts, not authentic historical environments. Save the episode separately before replacing it. There is no Blender dependency in this path.

The initial Command Center presents the nine stages from #525, records explicit local reviewer notes and SHA-256 revision-bound *plan* review, and detects edits that invalidate that review. Save the pack or project to persist it. Recheck the saved review when reopening. This does not attest artistic QA, authenticate a director, approve final masters, or authorize publishing.

## Port boundary

- #524: offline source-dossier validation, fact/speculation distinction, native draft planning, frame-exact native editable scenes and captions are implemented. Existing editing and render queue remain available. Automatic researched narration/voice stems, independently composed three aspect deliveries, location-map animation, promo artwork and native Nevaeh documentary commands remain to port and accept.
- #525: nine-stage command center and revision-bound local plan review are implemented. The scoped parallel task graph, artifact integrity/worker lease management, four objective dailies gates, approved checkpoint rendering, master media verification and governed distribution are not implemented by this initial port. Existing Studio modeling, rig, artwork and camera tools are reused; specialized reference reconstruction, art-direction, STEM and stippling acceptance still need explicit parity testing. The original Blender PRs remain open until these features are verified.
- Tests use actual native project/sequence/production modules with synthetic input. Local Node tests and JS syntax checks do not establish macOS Big Sur launch, native Metal rendering, audio or cinematic quality.

Run `node studio-desktop/test/documentary-production.mjs` and `node --check studio-desktop/web/studio.mjs`.
