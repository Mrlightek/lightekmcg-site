# Speaking portraits

Open Granny-Veranda.ltkstudio in Studio and save a local revision in LOM. In its object browser, choose **Nevaeh · Speaking portrait**. Run the selected Kaiso expression. Reopen **Execution history** on that revision to check progress and open the new project.

```swift
Nevaeh.createHuman()
```

The worker uses the configured local Cycles host, the managed film runtime, FFmpeg and Flite SLT. The portrait is a vertical 2160 × 3840 PNG. The short review MP4 uses 432 × 768 at 12 fps. The editable project contains the rig, materials, camera, voice take and timed facial curves. Re-running from the brief regenerates the actor and does not preserve manual mesh edits.

## Direction

Choose **Vary portrait brief** to change dialogue, styling, pitch, delivery and framing. Saving creates a separate project. The current adult female preset supports a fitted headwrap with temple curls and hoops or sculpted coils with studs. Choose a balanced, rounded or angular face. Choose the complexion, age blend from 0 to 1, indigo or terracotta wardrobe, and focal length from 65 to 90 mm. The current look uses teal plaid. Text, voice pace, pitch and emotion are explicit artist choices. The Trinidadian English pronunciation setting is experimental.

Inspect the fictional context without starting a render with `Nevaeh.lbi.buildContextPack()`. Only original fictional direction is supported here. The local adapter packages an Agent in a ContextPack for LMMI. It does not accept reference recordings or derive physical traits from community identity. It does not implement general LBI archival, grant adjudication or historical evidence workflows.

## Verification

From the studio-desktop directory with the local runtime installed, run the following commands in order. The contract and render tests use jsonschema. The UI test uses Playwright and Chromium. Use a fresh fixture directory for each run.

```sh
fixture=$(mktemp -d)
python3 test/portrait-contract.py
python3 test/portrait-human.py "$fixture"
python3 test/portrait-ui.py "$fixture"
```
