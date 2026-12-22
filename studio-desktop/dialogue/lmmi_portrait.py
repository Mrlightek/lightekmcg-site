"""Run Studio's local speech and mixer modules on the revision-owned source."""
import json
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
    reply=subprocess.run([node,str(ROOT/'web/lmmi-portrait.mjs')],
        input=json.dumps(dict(cue=cue,cadence=cadence,unit=unit)),text=True,capture_output=True,timeout=30)
    if reply.returncode:
        raise ValueError('LMMI portrait voice failed. '+reply.stderr[:600])
    return json.loads(reply.stdout)
