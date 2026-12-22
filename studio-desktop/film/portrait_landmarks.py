"""Transfer frontal ratios from the Artistry vector model to the adult rig."""
import hashlib
import json
import re


def measure(path):
    raw=path.read_bytes()
    parts={s['id']:s for s in json.loads(raw)['surfaces']}
    def contour(part,*ids):
        points=[]
        for shape in parts[part]['shapes']:
            if shape['id'] in ids:
                data=shape['d']
                if re.search('[a-zA-BD-LN-PR-Y]',data):
                    raise ValueError('Expected absolute M/Q/C vector contours')
                values=list(map(float,re.findall(r'-?\d+(?:\.\d+)?',data)))
                points.extend(zip(values[::2],values[1::2]))
        return list(zip(*points))
    left,right=[parts['eye_'+side]['pivot'] for side in 'lr']
    span=right[0]-left[0]
    eye=(left[1]+right[1])/2
    nose,ala=contour('nose','near-ala','far-ala')
    lips,seam=contour('mouth','seam')
    _,head=contour('head','silhouette')
    brow=sum(parts['brow_'+side]['pivot'][1] for side in 'lr')/2
    ratios=dict(brow=eye-brow,nose=max(ala)-eye,mouth=sum(seam)/len(seam)-eye,
                chin=max(head)-eye,noseWidth=max(nose)-min(nose),lipWidth=max(lips)-min(lips))
    return dict(source=hashlib.sha256(raw).hexdigest(),ratios={k:round(v/span,5) for k,v in ratios.items()})


def validate(art):
    if not isinstance(art,dict) or set(art)!={'source','ratios'} or not isinstance(art['source'],str) or not re.fullmatch('[a-f0-9]{64}',art['source']):
        raise ValueError('Missing Artistry source digest')
    r=art['ratios']
    if not isinstance(r,dict) or set(r)!={'brow','nose','mouth','chin','noseWidth','lipWidth'} or not all(
            type(v) in (int,float) and .04<v<2.5 for v in r.values()) or not r['nose']<r['mouth']<r['chin']:
        raise ValueError('Invalid facial landmark ratios')


def fit(rig,art):
    import numpy as np
    validate(art)
    r=art['ratios']
    # Keep the eyes and jaw joint registered. Blend projected distances with
    # the rest anatomy, limiting foreshortening from three-quarter artwork.
    def shift(key,rest,limit):
        return np.clip(.58*(rest-.060*r[key]),-limit,limit)
    def scale(key,width):
        return np.clip(1-shift(key,width,.009)/width,.84,1.15)
    for part in rig['parts']:
        if part['name'] not in ('Face, ears and neck','Upper dentition','Lower dentition','Tongue','Expressive brows'):
            continue
        p=np.asarray(part['points'],dtype=float)
        x,y,z=p.T.copy()
        front=np.clip((z-.063)/.061,0,1)
        front=front*front*(3-2*front)
        rise=np.interp(y,[.567,.616,.658,.689,.709,.728,.737,.759],
           [0,shift('chin',.102,.007),shift('mouth',.060,.006),shift('nose',.036,.004),
            0,0,-shift('brow',.019,.004),0])
        lip=np.exp(-((y-.658)/.017)**2-(x/.041)**4)
        nose=np.exp(-((y-.689)/.012)**2-(x/.028)**4)
        cheek=np.exp(-((y-.685)/.025)**2-((abs(x)-.046)/.019)**2)
        p[:,0]+=front*x*((scale('lipWidth',.058)-1)*lip+(scale('noseWidth',.044)-1)*nose+.023*cheek)
        jaw=np.exp(-((y-.624)/.026)**2)
        p[:,0]*=1-.115*jaw*np.clip((z-.02)/.09,0,1)
        p[:,1]+=front*(rise+.15*(y-.658)*lip+.005*jaw*np.minimum((x/.04)**2,1))
        p[:,2]+=front*(.001*cheek+.0012*lip+.006*np.exp(-((y-.685)/.013)**2-(x/.015)**2))
        part['points']=p.round(6).tolist()


if __name__=='__main__':
    import sys
    from pathlib import Path
    print(json.dumps(measure(Path(sys.argv[1])),indent=2))
