# Direct a 3D episode with Nevaeh

Save a Film & Television screenplay. Open **My projects**, select its saved
revision and choose **Nevaeh · 1080p 3D production**. Review the command
`Nevaeh.produce3D()` and click **Run Kaiso expression**. A local worker
renders the saved revision. Keep Studio open. Choose **Refresh Nevaeh job** or
**Execution history** on that revision. Once Studio validates the edit and
commits it to LOM, choose **Open 3D episode** or **Save master.mp4**. The
separate editorial project retains its source commit. No upload is needed.

## Example screenplay

```text
Title: The Other Shore

[[ANIMATION 6]]
[[SAMPLES 4]]
[[PROLOGUE Granny drowned the summer I turned twelve. Last night I saw her again.]]
[[EPILOGUE They pulled me from the water at dawn. In my hand was one of her gold earrings.]]
[[CAST Lia | 0.22 | coils | rounded | deep | indigo]]
[[CAST Granny | 0.92 | wrap | angular | warm | terracotta]]

EXT. FERRY PIER - DAWN

Lia steps closer.
Granny nods.

LIA
Granny? Am I dead?

GRANNY
Not yet. Swim back!
```

### Writing and direction

- The two optional narration cards add titles, local speech, an editable
  score stem, and water ambience for coastal locations. Coastal cards include
  held 3D inserts. When the closing line mentions an earring, the director
  frames the fitted stud on the shore. The credits use Studio branding.
- Each CAST line selects a name, normalized adult age from 0 to 1, hair
  (`coils` or `wrap`), face (`rounded`, `angular` or `balanced`),
  complexion (`deep` or `warm`) and wardrobe (`indigo` or `terracotta`).
  The bundled anatomy sources cover adult women. Omitting CAST uses a seeded
  design. Anatomical age is a morph value, not years.
- Begin each action with the character name. The director recognizes short
  steps, nods, waves, reaches and smiles. Steps use blocking keys. Dialogue
  drives jaw and mouth animation from measured audio energy. This is limited
  choreography, without arbitrary stunt solving or phonetic transcription.
- Use a standalone line like
  `[[DRAFT Jo | Mara | The last train was cancelled. Mara has two tickets.]]`
  for original lines from the configured local Nevaeh Ollama model. Missing
  or invalid output stops the job. `[[BEAT Jo | Mara | leave tonight | The
  station is locked]]` uses the existing fixed three-turn template. Spoken
  screenplay lines stay verbatim. System voices can sound synthetic.
- Up to eight roles can be named in a scene. Larger groups are split
  into paired establishing angles and individual speaking shots to stay
  within the stage triangle budget.
- Scene headings choose architecture and lighting. Dialogue automatically
  receives reverse angles. Explicit WORLD/BLOCK and related stage directives
  and manual shot timing are outside this workflow.

### Rendering and limits

The default is 1920 × 1080, 24 distinct animation poses per second and 16
samples per pixel on the character shots. `[[SAMPLES 4]]` is the faster
proof setting. Supported values are 4, 8, 16, 32 and 64. `[[ANIMATION 6]]`
renders six poses per second, held for four frames apiece. Other choices
are 4, 8, 12 or 24. The encoded timeline stays at 24 fps. Audio stays at
normal speed. Higher settings can take hours on an Intel laptop.

LOM's realistic character profile sets the material recipe. Stage objects
contain skin weights, facial targets, garment meshes, fitted brows and joint
channels. OpenMesh and OpenSubdiv generate jewellery geometry. Bullet settles
the set bench. Ozz blends the character poses. Mitsuba renders the opening
with an OpenVDB atmosphere. Hosted Cycles (local Blender) and standalone
Cycles alternate coverage. MaterialX, OpenImageIO, OpenEXR, OpenColorIO and
OIDN handle materials and image processing. OpenTimelineIO stores the edit.
Different renderers can produce visible changes in color and lighting.
The project stores editable scenes and audio. The MP4 includes native
rendering and finishing effects that the live editor preview may not match.
The EXR, VDB and material graph represent the first wide shot. Keep the
OTIO file next to master.mp4.

Allow 15 seconds per speech turn including padding, up to 360 clips including
titles and one hour of timeline. The editable document must fit in 96 MB.
Anatomical scenes embed substantial mesh data, so the size limit can arrive
after just a few shots. Split long scripts into smaller productions. Individual
job downloads have a 48 MB cap. One render runs at a time. The 3D episode
worker times out after 24 hours, with separate provider limits. A job can be
cancelled. Failed jobs retain intermediates for diagnosis.

### Reproduction

Use the full managed film runtime with both Cycles providers, local speech,
Node, FFmpeg and the repository's film assets. Run from studio-desktop.

```sh
python3 test/episode-3d.py /tmp/studio-episode
CHROMIUM=/path/to/chromium python3 test/episode-ui-3d.py /tmp/studio-episode
python3 test/film-direction.py
```

The browser test needs Playwright. Run test/episode-dialogue.py using the
managed film Python to check the simulated local-model contract.
