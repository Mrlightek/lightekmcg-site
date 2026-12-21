# Producing a screenplay in Studio

Save a screenplay in Film & Television. In the screenplay inspector or **My projects**, choose **Nevaeh · Produce episode**. You can also open **Storyboard · New Kaiso variation → Nevaeh · Intelligence registry** and run the following on the saved source.

```swift
Nevaeh.produceEpisode()
```

Studio compiles the saved revision, prepares the cast and sets, generates dialogue audio locally, stages the scenes and saves a new editable episode in My projects. It opens that cut and starts a 1280 × 720, 24 fps MP4 export. Keep Studio open and choose where to save the finished movie. If encoding fails, reopen the saved episode to export again. Cancel during preparation stops between operations. Cancel during export leaves the saved cut intact.

## Screenplay input

Use Fountain-style scene headings, speaker cues and blank lines between speeches. The existing screenplay parser recognizes explicit camera notes such as `[[SHOT 1.5 A]]`. Explicit cues replace automatic coverage for that scene. Without cues, Nevaeh creates an establishing shot and speaker coverage. A silent scene gets a closer shot.

```text
Title: Last Crossing

EXT. FERRY QUAY - NIGHT

Mara waves.

MARA
Ready?

JO
Yes!

INT. STATION - DAWN

Jo nods.

JO
We made it.

MARA
Welcome home.
```

Optional conflict beats draft a three-line exchange from two speakers, a goal and an obstacle. For example, use `[[BEAT Asha | Zane | save the orchids | A storm is coming]]` on its own line. This is a fixed dialogue pattern. Authored speeches keep their text. Stock voices use the existing local voice service. Mouth cues follow audio amplitude. No voice cloning or external inference is required.

Assigned Studio actors take priority. Missing roles get locally painted human ChibiRigs. Named actions including walking, entering, crossing, exiting, running, waving, nodding and dancing can drive staging and animation. Other action prose is retained in scene notes. Keep one named action per line. Sets use Studio's procedural interior, street, park, quay, coast and Castara recipes based on the heading. This workflow uses the 2D stage. 3D stage direction tags require a separate workflow.

## Scope and recovery

Each scene supports eight actors. Automatic coverage divides long dialogue into clips of up to 60 seconds and 47 speeches. Split long scenes with explicit camera timing manually. Studio enforces its 450-character line limit and episode limits of 360 clips including titles, one hour and 96 MB. Embedded speech and artwork can reach the size limit much earlier. Long exports require disk space for uncompressed audio and individual PNG frames.

The local LOM intelligence call compiles the plan with Node and records its source commit. A raw API call returns the plan with status `studioRenderRequired`. The running Studio client owns character painting, audio decoding, animation and the final export. The LOM save transaction rejects stale and unrelated runs. The episode stores the source project and commit as its origin and references the intelligence run. Saving another version of the source during preparation requires starting a new run.

From studio-desktop, run `python3 test/episode-plan.py` to check the planner and revision boundaries. Run `python3 test/episode-production.py` for the browser integration test. It requires Playwright Chromium, Node, FFmpeg, FFprobe and a supported local voice provider. Set CHROMIUM to select a browser executable. The test uses a temporary database, drives Studio's Kaiso registry, reopens the cut, checks character continuity, decodes the MP4 and checks duration and audio.
