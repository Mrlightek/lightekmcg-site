import sys
import os
import tempfile
import base64
import pathlib
import wave
import io
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from music_label_library import act
with tempfile.TemporaryDirectory() as folder:
    os.environ["LIGHTEK_MUSIC_LIBRARY"] = folder
    os.environ["LIGHTEK_BUNDLED_LABEL"] = folder
    audio=io.BytesIO()
    with wave.open(audio,"wb") as w:
        w.setnchannels(2);w.setsampwidth(2);w.setframerate(8000);w.writeframes(b"\x01\x00\x02\x00"*800)
    source="data:audio/wav;base64,"+base64.b64encode(audio.getvalue()).decode()
    assert act({"action":"list"})=={"masters":[]}
    saved=act({"action":"save","title":"Original sample.wav","data":source,"duration":.1,"peaks":[.2,.3]})["master"]
    assert act({"action":"list"})["masters"]==[saved]
    assert act({"action":"get","id":saved["id"]})["data"]==source
    assert act({"action":"save","title":"Original sample.wav","data":source,"duration":.1})["master"]["id"]==saved["id"]
    try:act({"action":"get","id":"../private"})
    except ValueError:pass
    else:raise AssertionError("unsafe filename")
    path=pathlib.Path(folder)/(saved["id"]+".audio");path.write_bytes(b"changed")
    try:act({"action":"get","id":saved["id"]})
    except ValueError:pass
    else:raise AssertionError("tamper not detected")
print("Private label persistence, byte identity, deduplication, path and checksum validation passed.")
