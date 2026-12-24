# LMMI Mission 001.2Z — Independent human voice validation

Status: engineering pilot, awaiting consented natural Caribbean speech. The current corpus research archive is not a recording corpus. No listening quality, intelligibility or release claim follows from this mission's synthetic engineering tests.

## Why this is separate

Mission 001.2Y compares against training-development calibration speakers. Those speakers may already affect model tuning. For a meaningful independent pilot, keep new speakers and natural conversation excerpts under evaluator custody, outside the training corpus, until the generator is frozen. Do not expose these clips or prompts to development or use them to choose variants, seeds, settings or vocabulary. The tool checks exact overlap with the currently retained corpus but does not identify speakers acoustically, prove consent, prove prior absence from old/deleted data, or prove that an evaluator's attestation is true.

The frozen snapshot pins the current reviewed-acoustic model, its corpus and registry, native renderer/lexicon and LMMI Python source files, plus Node/Python/NumPy/SciPy versions. The freeze requires at least three training speakers and two calibration speakers for the selected variety. Any change to the snapshot invalidates the pilot. This is a local integrity check, not a cryptographic signature against an adversarial local operator.

## Local workflow

With a current fitted reviewed-speech model, stop the local corpus server. From the repository root:

```sh
python3 studio-desktop/scripts/lmmi-independent-voice-validation.py freeze en-TT --unseen-references
```

Use the flag only if references are not exposed to the model development/training process. Record the emitted frozen pilot folder and full freeze JSON hash. Keep independent recordings separate from the training corpus; do not import them into the corpus server. The evaluator prepares a separate private folder with 3–12 excerpts, each from a distinct consenting adult speaker and distinct natural conversation, and a reviewed transcript (up to 240 characters) and optional frozen spelling variants. Mono PCM16 WAV, 8–48 kHz, 0.25–16s; no nearly silent or clipped material. An evaluator should use consistent anonymous speaker codes and consent references across all collections, and check that no participant in a source conversation contributed development data.

Name the manifest `evaluation.json` in this separate folder. Example structure (placeholders only, no audio or consent included):

```json
{
  "version": 1,
  "evidence": "reviewed_speech",
  "language": "en-TT",
  "freeze_sha256": "FULL_HASH_PRINTED_BY_FREEZE",
  "never_used_in_training_or_tuning": true,
  "evaluator": "Private evaluator reference",
  "clips": [
    {
      "id": "excerpt-01",
      "speaker_code": "independent-speaker-code",
      "consent_reference": "Private consent record",
      "conversation_id": "independent-conversation-code",
      "conversation_sha256": "FULL_SHA256_OF_ORIGINAL_CONVERSATION",
      "source_kind": "natural_conversation",
      "adult_consent_for_private_listening": true,
      "transcript_reviewed": true,
      "reviewer": "Private reviewer reference",
      "text": "Actual reviewed words spoken in the excerpt",
      "variants": [],
      "path": "excerpt-01.wav",
      "sha256": "FULL_SHA256_OF_EXCERPT"
    }
  ]
}
```

Repeat the clip structure for at least three different speakers/conversations. The original conversation hash is an evaluator-supplied provenance assertion, not a verification of an entire recording. Exact source/clip hashes, consent references, speaker codes and normalized transcript overlaps are rejected across all profiles of the retained development registry. Transformed copies, renamed speakers and partial transcript overlap are not automatically detectable.

```sh
python3 studio-desktop/scripts/lmmi-independent-voice-validation.py prepare "FROZEN_PILOT_FOLDER" "EVALUATOR_VAULT"
```

Run with `--corpus /private/training/path` before the subcommand if using a non-default corpus. The existing native acoustic renderer generates original male and female identities with fixed seeds from the reviewed text only; no reference audio is passed to it and no retraining or fallback is performed. Learned conversational, transition and immersion coverage must be present. If any excerpt is unsupported the entire preparation fails without publishing a partial pack. Do not silently replace failed excerpts or alter the frozen model to improve test results.

The private packet contains randomized, RMS-matched human references and generated male/female WAV files with anonymous trial IDs, and an HTML listening form. Open the emitted `listener/index.html` locally. Keep the `private/` folder confidential. The listener folder includes real contributor audio, so only make it available to authorized private listeners under the recorded permission; do not publish or redistribute it. No data leaves the machine by default.

Each listener transcribes what they hear and rates intelligibility, naturalness, regional credibility and continuity. The form exports a JSON response. Return it to the local evaluator, not to training.

```sh
python3 studio-desktop/scripts/lmmi-independent-voice-validation.py score "FROZEN_PILOT_FOLDER" "EVALUATOR_VAULT" review-01.json review-02.json
```

Only whole-packet listeners count. Existing listening scoring uses a proposed pilot minimum of 3 prompts and 5 complete listeners, median word error rate <=10%, and median naturalness and regional credibility >=4/5. Human reference scores contextualize the generated groups. This repeated-text pilot can benefit from listeners hearing the same sentence more than once; a larger counterbalanced, single-exposure study with region-qualified listeners is required for stronger claims. Listening ratings and speaker identity/consent are not independently verified by the software. No passing score authorizes release, and founder listening approval remains separate.

The packet and freeze live in the training corpus' private auditions directory, so training-side invalidation removes them. Evaluation-side consent revocation or changes make scoring fail; the evaluator must also delete affected packets and reclaim authorized listener copies. The CLI prevents a second prepared packet at the same freeze path, but local deletion is not tamper-proof. Do not reuse exposed test material for a later independent claim; reserve a new set of unseen references.

## Development status

The automated test uses artificial waveforms and mock receipts exclusively to verify the software contract. Synthetic evidence is expressly rejected. There is no new voice model, audio-quality improvement claim, human validation or Studio UI integration until actual licensed/consented recordings are received and tested. All generation uses the existing LMMI engine and requires no hosted AI or Ollama. This is a research pilot, not a release.
