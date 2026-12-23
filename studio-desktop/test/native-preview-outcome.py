"""Exercise the managed runtime's actual thumbnail and facial curve artifacts."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
# Real facial curve evaluation and thumbnail output in the available environment.
import base64
import io
from PIL import Image
from film.lai_v1 import preview
curve=dict(operation="laiCurves",args=dict(rate=dict(num=24,den=1),frames=25,seed=42),
           payload=dict(curves=[dict(control="smile",keys=[[0,0],[1,1]])]))
result=preview.run(curve)
assert result["frames"]==25 and result["controls"]["smile"]==[i/24 for i in range(25)]
r=dict(operation="laiMesh",size=96,lighting="neutral",mesh=dict(points=[[0,0,0],[1,0,0],[0,1,0]],indices=[0,1,2]))
image=Image.open(io.BytesIO(base64.b64decode(preview.run(r)["data"])))
assert image.size==(96,96) and len(image.getcolors())>1
print("Sampled facial curves and decoded asset preview passed")
