# Mission 001.2W — evidence-guided vocal correction

LMMI should learn from mistakes, not reinforce them. This is a bounded native research
feedback loop built on Mission V's blind listening packets, the existing acoustic
generator and the Mission T conversational overlay. No external models or AI services
are used. This is not new acoustic model training or a claim of human-quality speech.

## Procedure

Use a private corpus with a current reviewed-speech research model and a Mission V
discovery packet for one supported Caribbean variety. Stop the local corpus server
before running these commands. Use at least five listeners who have completed every
trial. Listener IDs must be independently assigned and identities managed by the
reviewer. Do not put listener data, models or recordings in Git.

```sh
python3 studio-desktop/scripts/lmmi-adaptive-vocal.py learn "$DISCOVERY" ~/reviews/discovery/*.json
python3 studio-desktop/scripts/lmmi-adaptive-vocal.py validate "$DISCOVERY" ~/fresh-prompts.json
python3 studio-desktop/scripts/lmmi-adaptive-vocal.py decide "$DISCOVERY" "$VALIDATION" ~/reviews/validation/*.json
```

Set DISCOVERY to the local Mission V packet path, and VALIDATION to the new packet
path printed by validate. Optional --corpus PATH goes before the subcommand. See
[lmmi-blind-voice-audition.md](lmmi-blind-voice-audition.md) for the prompt JSON schema
and distributing the anonymous listener-only folder. The validation prompts must be
different from discovery and include at least two prompts affected by the proposed
correction and one unaffected prompt. Use different listeners for validation.

## Decision gates

1. Compare matched transcripts and ratings across male and female identities,
   using paired medians for each prompt. Identify repeated worsening in WER
   (at least 10 percentage points) or naturalness (at least one rating point).
2. Look for a uniquely strongest timing or boundary overlay associated with at least
   two failing prompts in both voices, absent from all comparison prompts.
   Abstain on ties, insufficient data or loss of strict coverage.
3. Save a separate candidate with exactly one learned overlay entry removed.
   Do not alter other acoustic targets, identity, corpus, or the registered model.
4. Freeze a fresh current-versus-candidate blind trial. Preserve voice identity,
   seed, text and gain matching. Reject changed corpus/model/packet hashes.
5. Require a changed waveform on affected prompts and unchanged raw waveform on
   unaffected prompts. Require no median regressions in WER or any rating on any
   matched voice/prompt and meaningful improvement on at least two affected prompts
   for each voice. A single recorded decision retains the current model or prefers
   the candidate for further research.

A preferred candidate is NOT automatic release authorization. The registered model
is never overwritten by this tool. Evidence is a research association, not proof
of causality; five listeners is a small pilot, not statistical proof of naturalness.
Include native speakers and independent listening before founder acceptance.
A new model/corpus invalidates existing local packets; rerun the blind workflow.
There is no claim of secure audit signing or independent identity verification.

## Engineering verification

Local tests: 7 adaptive correction tests, 8 blind packet tests (including candidate
immutability and tamper rejection), 6 scoring tests. All use mock or synthetic
metadata, not human speech; actual native renderer with a trained corpus, macOS
installation, and real listening are unverified. No voices generated here.
CI runs the new regression suite along with the existing vocal suites.

Future: use licensed human speech to fit revised acoustic targets and expand
diagnostics to pronunciation, pitch, prosody, phoneme confusion and code-switching.
Keep human listening as the quality gate. Singing and rap remain gated.
