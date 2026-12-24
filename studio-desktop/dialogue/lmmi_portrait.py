"""Run Studio's local speech and mixer modules on the revision-owned source."""
import json
import os
import hashlib
import stat
from pathlib import Path
import shutil
import subprocess

from film.managed import CURRENT

ROOT=Path(__file__).resolve().parents[1]


def render(cue,brief):
    managed=CURRENT/'bin/node'
    node=str(managed) if managed.is_file() else shutil.which('node')
    if not node:
        raise ValueError('Repair the Studio Node runtime to render LMMI dialogue.')
    cadence=json.loads((ROOT/'dialogue/tt-cadence.json').read_text())
    unit=brief.get('unit')
    if unit is not None and (not isinstance(unit,dict) or not isinstance(unit.get('pcm'),str)
                             or len(unit['pcm'])>640000):
        raise ValueError('Choose a recorded LMMI unit of up to fifteen seconds.')
    payload=dict(cue=cue,cadence=cadence,unit=unit)
    # A reviewed pooled model is a local operator choice, not a per-request
    # path or private corpus. An explicitly selected recorded span still wins.
    model_path=os.environ.get("LIGHTEK_LMMI_ACOUSTIC_MODEL")
    model_digest=None
    if model_path and not (unit and unit.get("text")==cue.get("text")):
        try:
            model_file=Path(model_path)
            if not stat.S_ISREG(model_file.stat().st_mode):
                raise ValueError("Expected regular acoustic model file")
            with model_file.open("rb") as source:
                raw=source.read(16*1024*1024+1)
            if len(raw)>16*1024*1024:
                raise ValueError("Acoustic model exceeds 16 MiB")
            model=json.loads(raw)
            if not isinstance(model,dict) or model.get("evidence")!="reviewed_speech":
                raise ValueError("Reviewed speech model required")
            model_digest=hashlib.sha256(raw).hexdigest()
            payload["acousticModel"]=model
        except (OSError,ValueError) as exc:
            raise ValueError("Configured local LMMI acoustic model is unavailable or invalid.") from exc
    reply=subprocess.run([node,str(ROOT/'web/lmmi-portrait.mjs')],
        input=json.dumps(payload),text=True,capture_output=True,timeout=30)
    if reply.returncode:
        raise ValueError('LMMI portrait voice failed. '+reply.stderr[:600])
    result=json.loads(reply.stdout)
    if model_digest:
        # The existing provider field is provenance, not a new LOM table.
        for take in (result["dry"],result["mixed"]):
            take["provider"]+=" · sha256:"+model_digest
    return result
