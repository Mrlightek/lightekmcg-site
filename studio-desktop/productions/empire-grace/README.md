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
