#!/usr/bin/env python3
from PIL import Image
import argparse
from pathlib import Path
root=Path(__file__).resolve().parents[2]
parser=argparse.ArgumentParser(description="Generate the terminal's static Gatekeeper color panels (Pillow required only for generation).")
parser.add_argument("--source", type=Path, default=root/"public/lightek/brand/gatekeeper-master.png")
parser.add_argument("--out", type=Path, default=root/"lib/lightek/brand")
args=parser.parse_args()
out=args.out
out.mkdir(parents=True,exist_ok=True)
im=Image.open(args.source).convert("RGBA")
if im.size != (1199,1312):
    raise ValueError("Use the canonical 1199x1312 Gatekeeper master")
# For the compact terminal, compose a deliberate close-up to preserve eyes and staff.
def sprite(size, crop):
    w,h=size
    source=im.crop(crop)
    # brighten the midtones while preserving the faceless black hood
    rgb=source.convert('RGB').point(lambda x:round(255*((x/255)**.73)))
    rgb.putalpha(source.getchannel('A'))
    rgb.thumbnail((w,h*2), Image.Resampling.LANCZOS)
    canvas=Image.new('RGB',(w,h*2),(8,14,28))
    canvas.paste(rgb,((w-rgb.width)//2,(h*2-rgb.height)//2),rgb)
    # At terminal resolution, retain the two signature eye glints that normal
    # downsampling would average into black. Coordinates refer to the original.
    for px,py in [(575,238),(635,238)]:
        x=(w-rgb.width)//2+round((px-crop[0])*rgb.width/(crop[2]-crop[0]))
        y=(h*2-rgb.height)//2+round((py-crop[1])*rgb.height/(crop[3]-crop[1]))
        if 0<=x<w and 0<=y<h*2: canvas.putpixel((x,y),(199,232,255))
    return canvas
palette=[(16+36*r+6*g+b,(R,G,B)) for r,R in enumerate([0,95,135,175,215,255]) for g,G in enumerate([0,95,135,175,215,255]) for b,B in enumerate([0,95,135,175,215,255])]+[(232+i,(8+i*10,)*3) for i in range(24)]
def nearest(c):
    # Keep the sapphire robe recognizably blue instead of cyan after quantization.
    if max(c)>55 and c[2]>c[0]*1.35+12 and c[2]>c[1]*1.22+8:
        allowed={17,18,19,20,21,25,26,27,61,62,63,69,75,105,111,117,153,195,231}
        return min((p for p in palette if p[0] in allowed),key=lambda item:sum((a-b)**2 for a,b in zip(c,item[1])))
    return min(palette,key=lambda item:sum((a-b)**2 for a,b in zip(c,item[1])))
def render(img,mode):
    rows=[]
    for y in range(0,img.height,2):
        line='';prev=None
        for x in range(img.width):
            a,b=img.getpixel((x,y)),img.getpixel((x,y+1))
            if mode==256:
                pair=(nearest(a)[0],nearest(b)[0])
                sgr=f'\x1b[38;5;{pair[0]};48;5;{pair[1]}m'
            else:
                pair=(a,b)
                sgr=f'\x1b[38;2;{a[0]};{a[1]};{a[2]};48;2;{b[0]};{b[1]};{b[2]}m'
            if pair!=prev:line+=sgr;prev=pair
            line+='▀'
        rows.append(line+'\x1b[0m')
    return rows
variants={'compact':sprite((29,16),(300,0,1000,790)),'full':sprite((40,22),(0,0,1199,1312))}
for name,img in variants.items():
    for mode in [256,24]:
        (out/f'guardian-panel-{name}-{mode}.ansi').write_text('\n'.join(render(img,mode))+'\n')
