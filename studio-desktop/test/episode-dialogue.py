"""Exercise the screenplay compiler and dialogue contract without requiring a model."""
import json
from pathlib import Path
import subprocess
import sys
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from film.episode import COMPILE, ROOT
from film.production3d import write_dialogue

script="""EXT. STATION - NIGHT

MARA
Keep this.

[[DRAFT Jo | Mara | The last train was cancelled.]]

JO
Run!
"""
def compile_plan(enabled):
    return subprocess.run(['node','--input-type=module','-e',COMPILE],cwd=ROOT,text=True,
                          input=json.dumps(dict(script=script,title='Last Stop',production3D=enabled)),
                          capture_output=True)

assert compile_plan(False).returncode!=0
scene=json.loads(compile_plan(True).stdout)['scenes'][0]
with patch('nevaeh_director.http.client.HTTPConnection') as client:
    connection=client.return_value
    response=connection.getresponse.return_value
    response.status=200
    def reply(lines):
        response.read.return_value=json.dumps(dict(message=dict(content=json.dumps(lines)))).encode()
    reply(dict(opening='What?',response='What?',turn='What?'))
    try:
        write_dialogue(scene)
    except ValueError:
        pass
    else:
        raise AssertionError('Repetitive draft accepted')
    lines=dict(opening='A ticket? The board went dark.',response='Look at the date.',turn='Tomorrow. You knew.')
    reply(lines)
    write_dialogue(scene)
    assert client.call_args.args[0]=='127.0.0.1'
    assert json.loads(connection.request.call_args.args[2])['stream'] is False
    assert [c['text'] for c in scene['dialogue']]==['Keep this.',*lines.values(),'Run!']
    assert [c['speaker'] for c in scene['dialogue']]==['MARA','JO','MARA','JO','JO']
print('PASS local dialogue contract and preservation of authored lines')
