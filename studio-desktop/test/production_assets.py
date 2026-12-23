"""Check project persistence, dependencies, and decoded layer movement."""
import base64
import sqlite3
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from film import production_assets as lib, lightek_runtime as rt


def blocked(fn):
    try:
        fn()
    except ValueError:
        return
    raise AssertionError("Expected preflight failure")


def test():
    db = sqlite3.connect(":memory:")
    rows = lib.read(db,"p",rt.catalog())
    body = dict(name="Crossing", category="Motion", notes="Test", keywords=["crossing"],
                revision=0, parent="nia", links=[dict(type="requires",target="shelly")],
                layers=[dict(source="nia", x=0,y=0,endX=100,endY=0,size=25),
                        dict(source="carter",x=50,y=100,endX=50,endY=100,size=25)])
    key = lib.save(db,"p",rows,{},body)["id"]
    assert key not in lib.read(db,"other",rt.catalog())
    rows = lib.read(db,"p",rt.catalog())
    assert rows[key]["family"] == "nia"
    blocked(lambda: lib.save(db,"p",rows,{},dict(body,asset=key)))
    blocked(lambda: lib.save(db,"p",rows,{},dict(body,asset="shelly",layers=[],
            links=[dict(type="requires",target=key)])))
    blocked(lambda: lib.save(db,"p",rows,{},dict(body,layers=[])))
    plan = rt.plan("crossing 1 second",list(rows.values()),{})
    assert lib.prepare(plan,{k:v for k,v in rows.items() if k!="nia"})["questions"]
    plan = lib.prepare(rt.plan("crossing 1 second",list(rows.values()),{}),rows)
    assert not plan["questions"]
    shot = plan["shots"][0]
    assert set(shot["dependencies"]) == {key,"nia","carter","shelly"}
    def square(rgb):
        return b"P6\n32 32\n255\n" + bytes(rgb)*1024
    result = rt.render([shot],{"nia":square([255,0,0]),"carter":square([0,255,0])},
                       stacks={key:shot["layers"]})
    data = subprocess.check_output([rt.binary("ffmpeg"),"-v","error","-i","pipe:0",
        "-vf","scale=128:72","-pix_fmt","rgb24","-f","rawvideo","-"],
        input=base64.b64decode(result["media"].split(",")[1]))
    assert len(data)==24*128*72*3
    def pixel(frame,x,y):
        i = (frame*128*72+y*128+x)*3
        return data[i:i+3]
    assert pixel(0,9,9)[0]>200 and pixel(23,9,9)[0]<60
    assert pixel(23,119,9)[0]>200 and pixel(12,64,9)[0]>200
    assert all(pixel(i,64,63)[1]>200 for i in range(24))


if __name__ == "__main__":
    test()
    print("Production assets and decoded motion passed")
