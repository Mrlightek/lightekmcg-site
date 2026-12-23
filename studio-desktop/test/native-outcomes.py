"""A native request must be satisfiable before a worker can be allocated."""
from pathlib import Path
import sys
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import film_jobs
from film import native_ops

def rejected(payload, expected):
    with patch.object(film_jobs,"acquire_runtime") as acquire, patch.object(film_jobs,"_run_native",side_effect=AssertionError("Unexpected worker call")):
        try:
            film_jobs.run_native(payload)
        except ValueError as error:
            assert expected.lower() in str(error).lower(), str(error)
        else:
            raise AssertionError("Invalid native input")
        acquire.assert_not_called()

rejected(dict(operation="physics",object=dict(shape="sphere"),duration=1),"cube")
rejected(dict(operation="human",age=2),"anatomy")
rejected(dict(operation="blend",a=[[0,0,0,0,0,0,1]],b=[],weight=.25),"pose blend")
rejected(dict(operation="contact",object=dict(rig=dict(nodes=[dict(name="head")])),contact=None,duration=1),"feet")
# Native worker shares exactly the same validator.
try:
    native_ops.physics(dict(object=dict(shape="sphere"),duration=1))
except ValueError as error:
    assert "cube" in str(error)
else:
    raise AssertionError("Invalid physics source")
rejected(dict(operation="laiMesh",size=96,lighting="neutral",mesh=dict(points=[[0,0,0],[1,0,0],[0,1,0]],indices=[0,1,4])),"mesh")
print("Invalid native requests blocked before runtime acquisition")
