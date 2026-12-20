"""Portrait camera for LOM character sources. Run from Studio with python -m artistry.camera."""
import argparse,json,math,subprocess,shutil
from pathlib import Path
from PIL import Image,ImageDraw,ImageFilter
import numpy as np
from .render import render_review,affine,face_overlay,validate
from .portrait import head,g,sat
from .loft import sample

from .light import VERANDA

def veranda(size):
    # Dawn through the veranda, shallow-focus foliage and distant hillside homes.
    w,h=size
    rng=np.random.default_rng(282)
    u,v=np.meshgrid(np.linspace(0,1,w,dtype='f'),np.linspace(0,1,h,dtype='f'))
    light=g(u-.14,.39)*g(v-.37,.49)
    sky=np.empty((h,w,3),np.uint8)
    for c in range(3):
        sky[:,:,c]=np.clip((33,66,86)[c]+light*(232,157,73)[c],0,255)
    bg=Image.fromarray(sky)
    d=ImageDraw.Draw(bg,'RGBA')
    for i in range(4):
        top=.34+i*.095
        pts=[(x,int(h*(top+.048*math.sin(7*x/w+i*5)+.027*math.sin(x/w*16+i)))) for x in range(w)]
        d.polygon([(0,h),*pts,(w,h)],[(100,118,120),(60,99,104),(40,81,84),VERANDA.sea][i])
        for _ in range(80):
            x=int(rng.uniform(0,w));y=pts[x][1]+rng.uniform(0,.11)*h
            d.rectangle((x,y,x+w*.019,y+.016*h),rng.choice(['#96988c','#c4a578','#5d7975']))
            d.polygon([(x-w*.004,y),(x+w*.01,y-.01*h),(x+w*.025,y)],'#854936')
    for i in range(4):
        x=w*(.78+.1*i)
        d.polygon([(x,0),(x+w*.06,0),(x+w*.03,h),(x-w*.03,h)],'#213139')
    d.rectangle((0,h*.74,w,h),'#163338')
    for x in [-.07,.94]:
        for _ in range(250):
            a=rng.normal(x,.134)*w;b=rng.normal(.1,.21)*h
            r=rng.uniform(.006,.05)*w
            d.ellipse((a-r,b-r*.52,a+r,b+r*.52),rng.choice(['#123637','#20504c','#477357','#779451','#2c5641']))
    bg=bg.filter(ImageFilter.GaussianBlur(w*.017))
    d=ImageDraw.Draw(bg,'RGBA')
    for i in range(108):
        x=rng.choice([-.02,.91])+rng.normal(0,.14);y=rng.uniform(.04,.88)
        r=rng.uniform(.002,.026)
        d.ellipse(((x-r)*w,y*h-r*w,(x+r)*w,y*h+r*w),(255,210,127,int(rng.uniform(10,103))))
    return bg.filter(ImageFilter.GaussianBlur(w*.004)).convert('RGBA')

class Camera:
    def __init__(self,doc):
        validate(doc)
        self.layers={l['id']:l for l in doc['surfaces']}
        self.layer=self.layers['head']
        self.p=self.layer['loft']
        self.world=np.eye(3)
        l=self.layer
        while l:
            self.world=affine(l)@self.world
            l=self.layers.get(l['parent'])
        self.anchor=self.world@[*self.layer['pivot'],1]
        w,h=doc['canvas']
        self.body=render_review(doc,[0,0,w,h],True,('head',))
        self.body=self.body.filter(ImageFilter.GaussianBlur(.72))
        self.overlay=face_overlay(self.layer,doc['canvas'])
        self.background={}

    def frame(self,size,t=None,pose=None,full=False,quality=3):
        w,h=size
        if size not in self.background:self.background[size]=veranda(size)
        out=self.background[size].copy()
        p=pose or (sample(self.p,t) if t is not None else self.p)
        q=0 if t is None else t/max(.01,self.p['keys'][-1][0]) if self.p['keys'] else 0
        z=h/1480 if full else w/(326-36*q)
        painted='ramp' in p.get('identity',{})
        if painted:z=h/1540 if full else z/1.78
        cx,cy=self.anchor[:2]
        breath=0 if t is None else -2*math.sin(t*math.pi/2)
        x0=cx-w/(2*z)
        y0=-41 if full else cy-309+q*17
        if painted:y0=5 if full else cy-1.78*(296-q*17)
        if full:
            # Sunlit floorboards and contact shadows under both soles.
            yy,xx=np.mgrid[0:int(.112*h),0:w].astype('f')
            xx/=w
            yy=yy/h+.888
            wood=.6+.34*g(xx-.18,.3)+.035*np.sin(540*yy+np.sin(42*xx))
            wood-=.13*g((yy-.89)%.023,.0011)
            wood*=1-.43*g(xx-.54,.32)*g(yy-.963,.017)
            for foot in (.44,.64):
                wood*=1-.78*g(xx-foot,.082)*g(yy-.967,.0048)
            floor=np.clip(wood[...,None]*[144,88,58]+[5,9,17],0,255)
            out.paste(Image.fromarray(floor.astype('uint8')),(0,h-len(yy)))
        body=self.body.transform(size,Image.Transform.AFFINE,(2/z,0,2*x0,0,2/z,2*(y0-breath)),Image.Resampling.BICUBIC)
        out.alpha_composite(body)
        art=head(p,quality)
        if self.overlay is not None:art.alpha_composite(self.overlay.resize((220*quality,286*quality)))
        tilt=0 if t is None else np.interp(q,[0,.35,.7,1],[0,-2,1.6,0])
        a=math.radians(tilt)
        rel=np.array([[math.cos(a),-math.sin(a)],[math.sin(a),math.cos(a)]])@self.world[:2,:2]
        mat=np.linalg.inv(rel)*quality/z
        off=np.array([110,267])*quality-mat@np.array([(cx-x0)*z,(cy+breath-y0)*z])
        out.alpha_composite(art.transform(size,Image.Transform.AFFINE,tuple(np.column_stack((mat,off)).flatten()),Image.Resampling.BICUBIC))
        return out.convert('RGB')

def encode(camera,output,progress=None):
    if not camera.p['keys'] or camera.p['keys'][-1][0]<=0:
        raise ValueError('Set a face key after zero seconds to export a performance.')
    binary=shutil.which('ffmpeg') or next((str(b) for b in (Path('/opt/homebrew/bin/ffmpeg'),Path('/usr/local/bin/ffmpeg')) if b.is_file()),None)
    if not binary:raise ValueError('Install FFmpeg with libx264 to export a performance.')
    duration=camera.p['keys'][-1][0]
    size=(1080,1350)
    cmd=[binary,'-hide_banner','-loglevel','error','-n','-f','rawvideo','-pixel_format','rgb24','-video_size','1080x1350','-framerate','24','-i','-','-an','-c:v','libx264','-threads','3','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',str(output)]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as pipe:
        for i in range(math.ceil(duration*24)):
            pipe.stdin.write(camera.frame(size,i/24).tobytes())
            if progress and not i%12:progress(i)
    if pipe.returncode:raise RuntimeError('Could not encode performance.')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--actor',default='granny')
    parser.add_argument('--mode',choices=['portrait','body','views','clip'],default='portrait')
    args=parser.parse_args()
    src=json.loads(args.project.read_text())
    if src.get('format')=='lightek.studio':
        actor=next(a for a in src['actors'] if a['id']==args.actor)
        src=actor['chibiRig']['meta']['artistry']
    camera=Camera(src)
    if args.mode=='clip':encode(camera,args.output,lambda i:print(i,flush=True))
    elif args.mode=='views':
        sheet=Image.new('RGB',(2160,900))
        for i,t in enumerate([.2,1.6,3.32]):sheet.paste(camera.frame((720,900),t),(720*i,0))
        sheet.save(args.output)
    elif args.mode=='body':camera.frame((1440,2560),full=True,quality=2).save(args.output)
    else:camera.frame((1620,2025),quality=6).save(args.output)

if __name__=='__main__':main()
