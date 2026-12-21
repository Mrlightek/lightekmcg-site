# Nevaeh 3D episode preview

Save a Film & Television screenplay and select the saved production in the
object browser. In the Kaiso intelligence panel run `Nevaeh.produce3D()`.
Use **Refresh Nevaeh job** or **Execution history** on that revision, then
**Open 3D episode** or **Save master.mp4**. The new editorial project points
to the source commit. Changes to a shot belong to the new cut.

```text
Title: Breakwater

EXT. PIER - DAWN

Mara waves.
Jo walks.

MARA
The sea is singing.

JO
It's calling us home.
```

Replace the spoken turns with one of these standalone cues to draft dialogue.

- `[[DRAFT Mara | Jo | They hear a missing fishing boat's bell under the pier.]]`
  requests three original turns from the configured local Nevaeh Ollama model.
  Studio stops on missing or invalid model output. It never sends the script to
  a remote model. Check the generated text and the embedded speech takes.
- `[[BEAT Mara | Jo | save the orchids | The tide is rising]]` expands the
  existing offline three-line template. Supplied lines are preserved.

## Scope

The scene heading selects procedural architecture, lighting and background.
Names seed stylized character geometry and colors. Start an action line with
the character name. Waving, pointing, nodding, dancing and walking are
short joint and blocking cues in the opening shot. All scenes use a falling
parcel as a physics prop. Camera coverage is automatic. Arbitrary stunts,
custom world directives and user-specified shot timing are unsupported.

The local worker requires the full managed film runtime, including the Blender
host for hosted Cycles, standalone Cycles, Node, system speech and FFmpeg.
Each scene starts with Mitsuba and alternates hosted and standalone Cycles
for coverage, adding reaction footage if necessary. Lighting and framing can
differ across providers. The preview is 384 × 216 at 24 fps and four samples
per pixel. The EXR, VDB and material graph represent the first wide shot.
The OTIO references the adjacent master.mp4. The cut embeds scene and audio data.

Allow up to eight cast members per scene, 15 seconds per turn including padding,
360 clips, 95 MB of serialized clip data, one hour of timeline and one hour
of worker time. CPU rendering and disk space usually limit the practical length
first. Individual job downloads are capped at 48 MB. Use the registered cut
for larger edits. Only one production job runs at a time.

Run `python3 test/episode-3d.py` with a configured runtime for a real render,
and run `test/episode-dialogue.py` using the film Python for a simulated
local-model response test.
