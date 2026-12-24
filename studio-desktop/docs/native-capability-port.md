# Native capability port — development acceptance

This increment preserves the current Studio implementation, takes source from
the retained LMMI 001.2 and Cloud OS alpha-2 snapshots, and ports the editable
documentary delivery concept from the Blender archive. It does not restore a
Blender dependency, add routes or change LOM, LPI, LII or LAI schemas.

## LMMI

The existing portrait dialogue path and voice-processing mixer remain canonical.
The local pooled acoustic research generator can use reviewed speaker-independent
learned prosody, transitions, conversation, expression and immersion components.
The trainers in `scripts/lmmi-train-*.py` use local reviewed manifests, pooled
statistics and held-out groups. They do not acquire recordings or use external AI.

The operator can explicitly configure `LIGHTEK_LMMI_ACOUSTIC_MODEL` to point to
a local reviewed pooled acoustic JSON model (16 MiB max). A matching authorized
recorded span retains precedence; otherwise a configured but invalid or
incomplete model fails closed, not silently reverting to the vocal tract.
The default remains the existing vocal tract when no model was selected.
Only the model digest is added to provider provenance; model bytes do not enter
project revisions. Research-only evidence is not voice likeness consent,
human-listening acceptance or a claim of full language coverage.

Local smoke test: `python3 test/lmmi-acoustic-portrait.py`. The test trains from
artificial tones, generates and mixes PCM, writes and reads back both WAVs,
checks their exact sample clocks and digests, and tests fixture rejection in
the production CLI. Reviewed human-corpus quality and Mac runtime remain
unverified; optional learned conversation/expression/immersion coverage requires
separately validated models.

## Documentary

Native documentary reels are validated against the source plan before return.
`verifyDocumentaryCut` exports a caption sidecar in SRT from the same editable
sequence, and `verifyDocumentaryDraft` verifies the exact saved cut and subtitle
text and their digests. The receipt is for the editable draft, not render
quality, director approval, or delivery permission. The established plan review
and source authentication requirements remain unchanged. The archive's rendered
multi-aspect masters and artwork need further native integration/acceptance.

Local smoke test: `node test/documentary-production.mjs`.

## Cloud OS

See `packages/lightek-linux/README.md` for build-only verification and opt-in
enrollment. No real infrastructure is modified by the tests.

## Hardware and privacy

No change to `lpi.hardware.mbp2013_bigsur`, CPU-only, one heavy job, 5120 MiB
admission ceiling, provider proof, Gatekeeper authorization, or private
reference handling. No live LII dispatch unlocked by these tests.
