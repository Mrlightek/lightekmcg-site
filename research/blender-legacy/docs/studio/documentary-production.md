# Lightek Originals Documentary Production Engine

Build the Documentary-enabled Studio add-on using your trusted 3.4.23 release and Blender 3.6 LTS. The packager validates the original ZIP against the reviewed SHA-256 before reading it. The existing 3.4.3-to-3.4.4 packaging command remains available.

```sh
python3 blender/lightek_workspace_addon/package.py \
  /path/to/Lightek-Studio-Blender-3.6-v3.4.23.zip /path/to/blender ./dist
python3 blender/package_nevaeh_bridge.py ./dist/Lightek-Nevaeh-Bridge.zip
```

Install and enable Studio 3.4.24 and the updated Nevaeh Bridge in Blender. From **Window → Open Documentary Workspace**, open the **Documentary** sidebar tab. Choose **WHAT IF?** or **Lightek Originals Documentary**, enter the topic, choose the length, and select an existing output folder. Install FFmpeg and make it discoverable through Voice Studio. macOS uses the system voice available to the existing Voice Studio adapter. Linux can use eSpeak or FFmpeg with Flite. Choose **Draft** for low-resolution CPU preview or **Final** for delivery resolution. Disable **Render all formats after generation** to review the editable cut and artwork first. Edit and save the production in Blender, then use **Render Latest Documentary** in the workspace that started the episode.

The producer runs in a new local Blender process. The workspace stays responsive. The output directory carries the editable `production.blend`, timed script, shot list, storyboard PNGs, source manifest, SRT, audio stems, Studio Music source, and promo artwork. Each delivery is an H.264/AAC MP4 with its own camera distances, environment layout, geography framing, text wrapping and caption safe area. Visual scenes, camera movement, captions and sound strips remain editable. Selected set pieces are marked as reusable Blender assets.

## Research and speculation

The starter Apollo 11 dossier cites NASA's [mission overview](https://www.nasa.gov/history/apollo-11-mission-overview/) and [Apollo program history](https://www.nasa.gov/specials/apollo50th/missions.html). For new topics, select a local JSON dossier.

```json
{
  "claims": [{
    "statement": "Apollo 11 launched from Cape Kennedy on July 16, 1969.",
    "url": "https://www.nasa.gov/history/apollo-11-mission-overview/",
    "evidence": "Apollo 11 launched from Cape Kennedy on July 16, 1969",
    "source_text": "Apollo 11 launched from Cape Kennedy on July 16, 1969",
    "date": "1969-07-16",
    "reviewed": true
  }],
  "locations": [[-80.60, 28.61, "Cape Kennedy"], [-169.15, 13.32, "Pacific recovery"]]
}
```

Supply the original source snapshot and a matching excerpt. Direct wording matches are checked automatically against that snapshot. Paraphrases require editorial review. This process verifies provenance against local files and leaves external source authentication and interpretation to the editor. Factual-only episodes require reviewed or directly matched claims. WHAT IF? can produce a clearly labeled research-pending draft from an unsupported topic. Hypothetical scenes stay labeled even when the topic has a verified record. Reconstructed environments and actors are marked illustrative.

You can enter the point of divergence and an optional local Ollama model tag for causal, hypothetical narration. The model receives only the topic and premise, works on loopback, and does not contribute factual claims. The offline writer remains available. Map outlines are simplified [Natural Earth](https://www.naturalearthdata.com/) 1:110m land data in the public domain. Add location coordinates to animate a route.

## Nevaeh

Connect the approved Blender window in **Nevaeh Bridge**. Use the existing local administrator bridge, which asks for confirmation in Blender before starting a production or render.

```
/blender tools documentary
/blender run documentary_generate {"topic":"What if Apollo 11 had aborted its landing?","series":"WHAT_IF","duration":64,"render":false}
/blender run documentary_status
/blender run documentary_render
```

Choose the output directory and optional dossier in Blender first. The bridge accepts typed production choices and leaves file selection to the creator. Production status reports the latest local worker message and episode folder name.

## Smoke test

```sh
python3 test/standalone/documentary_production_check.py \
  /path/to/blender ./dist/Lightek-Studio-Blender-3.6-v3.4.24.zip
```

The test uses Blender 3.6 with Cycles CPU, FFmpeg and ffprobe. It checks the reviewed/supported claims contract, chapter and caption timing, the registered bridge vocabulary, all three rendered files, and the saved editable layouts. For Intel Big Sur acceptance, install the two ZIPs on the target Mac and run a Draft episode using a local system voice.
