"""Numerical and visual checks on the actual portrait renderer. No quality score."""
from pathlib import Path
import sys,unittest,tempfile
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import numpy as np
from PIL import Image,ImageDraw
from artistry.loft import MUSCLES,controls,sample,channels,recipe
from artistry.service import source,edit
from artistry.contract import validate
from artistry.portrait import face
from artistry.tissue import deform,visible_rows
import lom

def params(doc):
    return next(l['loft'] for l in doc['surfaces'] if 'loft' in l)

class Tissue(unittest.TestCase):
    def test_controls(self):
        doc=source('loft')
        p=params(doc)
        with tempfile.TemporaryDirectory() as td:
            for name in MUSCLES:
                change=dict(surface='head',field='muscle.'+name,value=None)
                result=lom.act(dict(action='artistryEdit',source=doc,edits=[change]),Path(td)/'assets.sqlite3')['source']
                f=params(result)
                for row in p['keys']:
                    self.assertEqual(controls(sample(p,row[0])),controls(sample(f,row[0])))
                self.assertEqual(params(edit(result,[dict(change,value='auto')]))['keys'],p['keys'])
                with self.assertRaises(ValueError):edit(doc,[dict(change,value=1.1)])
        both=params(edit(doc,[dict(surface='head',field='muscle.'+n,value=.3) for n in ('jawOpen','squint')]))
        self.assertEqual(channels(both)[-2:],('squint','jawOpen'))
        self.assertEqual(params(doc),p)

    def test_legacy(self):
        doc=source('loft')
        p=params(doc)
        del p['identity'],p['pitch']
        p['keys']=[r[:7] for r in p['keys']]
        self.assertEqual(validate(doc),doc)
        self.assertEqual(sample(p,.82)['blink'],1)
        self.assertTrue(face(p,1).getbbox())
        with self.assertRaises(ValueError):edit(doc,[dict(surface='head',field='pitch',value=0)])

    def test_reject_invalid_profile(self):
        doc=source('loft')
        for k,v in [('pitch',20),('identity',{}),('keys',[[0]*7])]:
            with self.assertRaises(ValueError):edit(doc,[dict(surface='head',field=k,value=v)])

    def test_visibility(self):
        # Two front-facing branches cover the same screen pixels.
        X=np.array([[0,3,0,3]],'f')
        Z=np.array([[4,1,1,4]],'f')
        depth,f=visible_rows(X,Z,np.array([.5,2.5]))
        np.testing.assert_allclose(depth,[[3.5,3.5]])
        np.testing.assert_allclose(f(Z),depth)

    def test_smile(self):
        p=recipe()
        X,Y=np.meshgrid(np.arange(-70,71,dtype='f'),np.arange(-60,100,dtype='f'))
        a=deform(dict(p,smile=0),X,Y,1)
        b=deform(dict(p,smile=.85),X,Y,1)
        # Invert the material map to track the SAME rest landmark (38,30).
        # Sampling at fixed screen coordinates instead measures a different point.
        x,y=38.,30.
        for _ in range(12):
            i,j=int(x+70),int(y+60)
            u,v=x+70-i,y+60-j
            def lookup(field):
                return (1-v)*((1-u)*field[j,i]+u*field[j,i+1])+v*((1-u)*field[j+1,i]+u*field[j+1,i+1])
            dx,dy=38-lookup(b[1]),30-lookup(b[2])
            x+=dx
            y+=dy
        self.assertLess(abs(dx)+abs(dy),.001)
        lift=30-y
        lower=3.8*b[0]['squint']
        self.assertTrue(4<=lift<=6)
        self.assertTrue(2<=lower<=3)
        self.assertGreater(b[4][60:72,119:130].max(),a[4][60:72,119:130].max())
        print('Cheek landmark lift %.2f mm, lower lid lift %.2f mm'%(lift,lower))

def sheets(folder):
    folder.mkdir(exist_ok=True,parents=True)
    p=recipe()
    def chart(rows,cols,render,path,scale=2):
        width,height=180*scale,180*scale
        out=Image.new('RGB',(width*len(cols)+138,height*len(rows)+42),'#162733')
        draw=ImageDraw.Draw(out)
        for i,(label,v) in enumerate(rows):
            draw.text((12,42+(i+.5)*height),label,fill='white')
            for j,(title,c) in enumerate(cols):
                if not i:draw.text((145+j*width,14),title,fill='white')
                f=render(v,c).crop((10*scale,39*scale,190*scale,219*scale))
                out.paste(f,(138+j*width,42+i*height),f)
        out.save(folder/path)
    chart([(f'Turn {t} deg',t) for t in (0,14,28)],[(f'Smile {a}',a) for a in (0,.44,.85)],
          lambda t,a:face(dict(p,turn=t,smile=a),2),'Granny-Smile.png')
    chart([('White clay',True),('Skin',False)],[(f'{t} deg',t) for t in (-28,-14,0,14,28)],
          lambda clay,t:face(dict(p,turn=t,smile=0),2,clay=clay),'Granny-Planes.png')
    def isolate(name,pose):
        angle,activation=pose
        drives=dict.fromkeys(MUSCLES,0)
        drives[name]=activation
        return face(dict(p,turn=angle,muscles=drives),1)
    chart([(name,name) for name in MUSCLES],
          [(f'{t} deg  |  {a}',(t,a)) for t in (0,20) for a in (0,.5,1)],
          isolate,'Granny-Muscles.png',1)

if __name__=='__main__':
    if len(sys.argv)==3 and sys.argv[1]=='--sheets':sheets(Path(sys.argv[2]))
    else:unittest.main(verbosity=2)
