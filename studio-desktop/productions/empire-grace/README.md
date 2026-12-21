# Empire of Grace

Open Music and find Empire of Grace in the label library. Start with an empty session for the measured tempo. Arrange 8 bars appends three editable tracks. The twelve cuts are overlapping spectral estimates containing spill. Their parent digest and offsets refer to the supplied stereo master. No external voice or instrumental recording was used for these samples.

To reproduce the 24 fps motion edit from the Studio source directory, use Python 3 and FFmpeg with libass, libx264 and DejaVu fonts.

```sh
python - <<'PY'
import json,pathlib
root=pathlib.Path('web/assets/label')
song=next(m for m in json.loads((root/'catalog.json').read_text())['masters'] if m['id']=='empire-grace')
pathlib.Path('productions/empire-grace/Empire_of_Grace.mp3').write_bytes(b''.join((root/p).read_bytes() for p in song['parts']))
PY
python lmmi_visual_album.py productions/empire-grace productions/empire-grace
```

The timeline indexes the seven supplied stills sorted by filename. Edit shot lengths in frames, horizontal anchor x, zoom scale and inward direction. Preserve total frames. This is a source render recipe. It does not create skeletal rigs. To analyze another full mix use python lmmi_label.py INPUT.mp3 EMPTY_OUTPUT_DIRECTORY with NumPy and SciPy installed. Review estimates before adding new material to the catalog.

## Rigged performance

In Music, choose Empire of Grace → Performance. Apply edits for a preview, save the revision, then render the MP4. Source rendering needs local Node and FFmpeg with H.264 and AAC. The command-line equivalent from studio-desktop is `PYTHONPATH=. python3 film/perform_song.py /path/to/label.sqlite output.mp4`.

The performance stores the audio, 13 reference textures, the sampled envelope and the Kaiso performance block together in LOM. The timeline uses 24 frames per second. Each shot can use a compatible pose goal via `toward: .chorus` and independent push. Set camera and light to zero to inspect the movement without the traveling camera or particle highlights. The sampled guide is a center-channel estimate, not phoneme alignment or a captured actor track. The generated 2.5D surface uses authored head, jaw, shoulder, elbow and wrist relationships in image coordinates. Edits to existing scores take precedence over bundled defaults.

Run `node test/label-stage.mjs` for the locked-camera test and `PYTHONPATH=. python3 test/label-stage.py` for database-only replay and revision conflicts. To verify Granny’s cadence variant run `PYTHONPATH=. python3 test/lmmi-render.py /tmp/cadence-test --cadence`.
