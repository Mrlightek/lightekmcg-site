"""Run with local image tools installed; pass an optional transparent full-body image."""
import base64
import json
from pathlib import Path
import sys
import tempfile
from PIL import Image, ImageDraw
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import chibirig_bridge
with tempfile.TemporaryDirectory() as d:
    p=Path(sys.argv[1]) if len(sys.argv)>1 else Path(d)/'fixture.png'
    if len(sys.argv)==1:
        im=Image.new('RGBA',(360,650))
        c=ImageDraw.Draw(im)
        c.ellipse((95,35,265,235),fill='#a96a49')
        c.ellipse((88,30,272,120),fill='#302018')
        c.ellipse((133,134,165,158),fill='#1f1515')
        c.ellipse((195,134,227,158),fill='#1f1515')
        c.ellipse((162,190,198,204),fill='#6c322e')
        c.rounded_rectangle((100,222,260,482),30,fill='#42648a')
        c.rounded_rectangle((65,270,120,485),20,fill='#a96a49')
        c.rounded_rectangle((240,235,295,430),20,fill='#a96a49')
        c.rounded_rectangle((115,450,175,620),15,fill='#262d36')
        c.rounded_rectangle((185,450,245,620),15,fill='#262d36')
        im.save(p)
    r=chibirig_bridge.build({'art':'data:image/png;base64,'+base64.b64encode(p.read_bytes()).decode(),'matte':'none'})
    assert r['report']['ok']
    assert len(r['rig']['parts'])>=5
    assert r['rig']['depthArt'].startswith('data:image/png;base64,')
    assert all(x['art'].startswith('data:image/png;base64,') for x in r['rig']['parts'])
    assert all('file' not in x for x in r['rig']['parts'])
    print(json.dumps(r['report']))
