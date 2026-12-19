# Mission 001.2X — Native acoustic self-diagnosis

LMMI inspects its emitted signal before asking a human to judge it. This adds an
engineering-level diagnostic to the existing native pooled renderer, not a second
speech generator. No external AI, recording synthesis or new dependency is used.

## Creator workflow

Generate an original male/female research audition in the local Voice Corpus page.
The same existing reviewed-corpus and strict learned coverage requirements apply.
Each render automatically runs the signal diagnostic. The original is always
retained and playable. If a supported repair passes its checks, an additional
candidate is shown beside that voice. No candidate is interpreted as approved
speech; it is a separate listening option. The local server checks the source
and candidate WAV hashes against the receipt before serving a candidate.
The same behavior applies to explicitly tagged mixed-language auditions.

For local native renderer use:

```sh
node studio-desktop/scripts/lmmi-render-acoustic.mjs model.json request.json output.wav --self-diagnose
```

This writes the original WAV and normal renderer receipt, plus
`output.wav.self-diagnosis.json`, and only on a passing repair
`output.wav.candidate.wav`. Existing files are never overwritten. All local
auditions remain subject to existing corpus revocation and cleanup rules.
No source audio or private corpus is committed.

## Measured evidence

- Validate 24 kHz PCM length and continuous plan segment coverage.
- Measure peak, RMS, DC, near-clipping, quiet speech segments and actual energy
  in planned pauses. Do not treat all silence, fricatives or pauses as mistakes.
- Measure periodicity from native PCM in phone interiors (bounded autocorrelation).
  Estimates can suffer harmonic/octave errors; no periodicity is not evidence of
  mispronunciation. No pitch or pause values are classified as dialect errors.
- Locate actual sample jumps at a speech-to-silent-pause boundary (or the reverse).
  Flag when the jump reaches 0.035 full scale and 65% of adjacent local RMS.
- Only attempt a 4 ms raised-cosine taper inside a speech segment of at least
  30 ms, when the planned adjacent pause is effectively silent.
- Compare the before/candidate PCM: every targeted jump must fall by at least
  90%, no larger local derivative may be introduced, no new abrupt pause edge
  or clipping count change is allowed, and overall RMS must retain at least 95%.
  Otherwise abstain and keep the original. Preserve length, timestamps and
  samples outside the selected taper. CLI checks quantized PCM16.

These are deliberately conservative engineering thresholds, not thresholds
calibrated against Caribbean listeners. The repair targets one specific waveform
artifact; it does not correct words, accents, emotion, vocabulary or vocal
anatomy, change learned weights or alter an accepted voice. Pitch and timing
measurements are observational. The original waveform is the one used by the
Mission V/W listening workflow; X's candidates can be heard separately in the
local corpus page. A future independent listening gate can integrate them into
paired trials. The previous human-feedback correction gate remains unchanged.

## Engineering evidence

10 Node tests passed, including real native renderer execution with artificial
acoustic targets and two pitch profiles (not actual human voices). The lower
pitch fixture abstained. The higher pitch fixture's measured sample jump was
0.058675 full scale before repair and zero afterwards, with the other pause
edges unchanged. Four Python mock receipt-integrity tests, seven Mission W
adaptive tests and eight Mission V blind-audition tests passed locally.
Browser script syntax and Python compilation passed. Tests run in CI; CI results,
actual licensed speech, macOS acceptance and listener quality are not yet verified.

Next gate: fit and validate the licensed recordings, compare measured phoneme,
prosody and pronunciation distributions against held-out speakers, then test
candidate generation with independent listeners. No singing or rap approval.
