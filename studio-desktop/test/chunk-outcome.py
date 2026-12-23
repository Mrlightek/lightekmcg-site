"""Start with a delivery clip, then require the inputs to reproduce it."""
import hashlib
import json
import os
import queue
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from threading import Event,RLock

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from chunk_queue import ChunkQueue,BACKENDS

with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    q=ChunkQueue.__new__(ChunkQueue)
    q.root=root;q.jobs={};q.active={};q.pending=queue.Queue();q.lock=RLock()
    q.executable=shutil.which;q.blender=lambda:"/local/blender"
    q.save=lambda job:None
    inputs=root/"episode"/"inputs-source"
    inputs.mkdir(parents=True)
    asset=inputs/"reference.png";asset.write_bytes(b"input")
    job=dict(id="chunk",episodeId="episode",batchId="source",referencePaths=["reference.png"],
             backend=BACKENDS[0],status="queued",quality="final",width=96,height=64,duration=1,
             inputDigests={"reference.png":hashlib.sha256(b"input").hexdigest()})
    q.jobs[("episode","chunk")]=job
    assert q.dispatch("check",{"episodeId":"episode"})["ready"]
    asset.write_bytes(b"changed")
    assert not q.dispatch("check",{"episodeId":"episode"})["ready"]
    try:
        q.dispatch("run",{"episodeId":"episode"})
    except ValueError as exc:
        assert "changed" in str(exc).lower()
    else:
        raise AssertionError("Changed inputs scheduled")
    assert not q.active and job["status"]=="queued"
    asset.write_bytes(b"input")
    q.dispatch("run",{"episodeId":"episode"})
    assert q.pending.get_nowait()==("episode","chunk")
    ffmpeg=shutil.which("ffmpeg")
    if not ffmpeg:raise RuntimeError("Install FFmpeg to exercise delivery")
    source=root/"source.mp4"
    subprocess.run([ffmpeg,"-v","error","-f","lavfi","-i","color=blue:s=96x64:r=24:d=0.5",
                    "-c:v","libx264","-threads","2",str(source)],check=True)
    q.finish(ffmpeg,job,source,inputs,Event())
    probe=json.loads(subprocess.check_output([shutil.which("ffprobe"),"-v","error","-show_streams","-of","json",str(root/"clip.mp4")]))
    video=next(s for s in probe["streams"] if s["codec_type"]=="video")
    assert (video["width"],video["height"],video["nb_frames"])==(96,64,"24")
    assert any(s["codec_type"]=="audio" for s in probe["streams"])
print("Chunk prerequisites and actual 24-frame synchronized delivery passed")
