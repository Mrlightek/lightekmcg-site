# Mission 001.2V — native blind voice audition

Prepare a repeatable, private listening trial using the existing LMMI conversational renderer, not another voice generator. This is a research workflow; no production/default voice changes, no Ollama, external speech AI, downloads or pretrained weights. No human recordings or trained models received during this mission.

## Creator workflow

Stop the local corpus server first. The CLI uses the same exclusive flock as the server. From the repo root create an owner-local prompt plan JSON (not in Git; sample below is illustrative and must be checked for absence from corpus). Specify 3–12 different, newly written prompts for **one** of `en-TT`, `en-JM`, `en-DM`, `ht-native`, `jam-native`, `kweyol-dm-native`. The canonical text and any native-review-approved spelling alternatives must be fixed before the trial.

```json
{
  "variety": "en-TT",
  "prompts": [
    {"id":"p1","text":"I was talking with my friend this morning.","variants":[]},
    {"id":"p2","text":"Come and tell me what happened yesterday.","variants":[]},
    {"id":"p3","text":"We can finish this together after lunch.","variants":[]}
  ]
}
```

```sh
python3 studio-desktop/scripts/lmmi-blind-audition.py ~/voice-prompts.json
```

Optionally specify `--corpus /path/to/private/corpus` (same default as corpus server). It requires an existing current reviewed-speech research model; if a prompt lacks required learned transition/conversation/immersion coverage, no packet is published. It uses the canonical Corpus.audition method for both original identities, then reruns the exact identity/seed/text/model as a generic learned baseline with only the Mission T immersion overlay disabled. Baseline is not the old untrained procedural renderer. No mixed-variety trials yet; the baseline cannot disable immersion in mixed mode.

The command prints a folder inside the local corpus auditions directory. Open `listener/index.html` or distribute ONLY the listener directory to consenting native listeners. The local browser page presents shuffled anonymous WAVs; it collects their own transcription and four 1–5 ratings. The listener saves one JSON file and returns it. No network service, no automatic scoring of human speech, no data uploads. Do not distribute `private/` which contains the answer key and technical receipts. Assign unique pseudonymous listener IDs. All listeners receive the same randomized ordering; order effects and intrinsic audibility of voices are limitations. Browser UI syntax checked; actual Safari interaction not verified.

Score the returned files in one command, while the source packet and same current corpus/model remain local:

```sh
python3 studio-desktop/scripts/lmmi-blind-audition.py "/path/from/command/blind-..." --score ~/reviews/review-*.json
```

The existing Mission U scorer reports each variety, original voice and condition independently, with complete-listener counts, median transcription word error and median ratings. Minimum three prompts, five complete listeners and proposed median WER <= 0.10, naturalness and regional credibility >=4/5. These are proposed pilot metrics, not production clearance; human listening and founder approval remain required. Prepare multiple test sets with unseen prompts and independently held-out speakers, not just a single packet.

## Engineering boundaries

- Preflight requires a current recorded model SHA and reviewed-speech research evidence. Pair receipts verify evidence, corpus fingerprint, identity, seed, prompt and applied vs disabled overlay. Existing lexical novelty check compares normalized whole transcripts, not proof that no phrases overlap with training.
- PCM16 mono 24 kHz output; bounded duration, reject near silence/clipping. Match full-file RMS with a common headroom-safe target, retain relative dynamics, no compression or limiter. RMS is not subjective loudness. Exported audio strips metadata and receives opaque random names; no prompt/condition metadata in listener HTML or filenames.
- All trial files created privately in corpus auditions, then staged directory renamed only after all 4 clips per prompt pass. Raw work folders removed after success or failure. Model and registry hashes checked before publishing. Local receipt stores pre/post gain waveform hashes, renderer receipts, fixed manifest hash, source hashes, no founder acceptance. Score command verifies manifest, registry, model, listener WAV hashes before reading responses. Hashes detect accidental changes, not malicious edits by the local owner; no independent consent, blinding, or listener identity verification.
- Corpus source changes already invalidate local auditions. Previously copied packets cannot be revoked automatically: the coordinator must withdraw them and avoid scoring stale results. No release or permission to share recordings implied.
- No source corpus audio is copied into a packet; only native synthesized outputs. Private trial folder and exported responses stay outside Git.
- Local CLI and file-based page are an engineering acceptance workflow, not yet native Studio UI.

## Verification

```sh
python3 studio-desktop/test/lmmi-mission-001-2-blind-audition.py
python3 studio-desktop/test/lmmi-mission-001-2-listening-review.py
```

Seven new cases passed locally using mock renderer receipts and artificial tones only: packet structure, blindness, hash integrity/gain matching, response scoring and tamper rejection, missing model and fixture rejection, duplicate/recorded prompt rejection, atomic failure cleanup and model mutation detection, clipping. Prior six scorer tests passed in Mission U. Python compilation and listener script Node syntax validation passed. CI configured, outcome not yet verified. No end-to-end real renderer audition or human evaluation performed; no naturalness, authenticity or Mac acceptance claim. Keep PR #554 draft. No singing/rap advancement until actual native human speech quality is approved.
