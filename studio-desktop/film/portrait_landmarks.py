"""Transfer frontal ratios from the Artistry vector model to the adult rig."""
import hashlib
import json
import re


def world_layers(raw):
    """Use the Workshop's pivot, scale, rotation, offset and parent order."""
    import math
    layers = {s["id"]: s for s in json.loads(raw)["surfaces"]}
    matrices = {"root": (1, 0, 0, 1, 0, 0)}

    def matrix(key, seen):
        if key in matrices:
            return matrices[key]
        if key in seen or key not in layers or len(seen) >= 128:
            raise ValueError("Invalid Artistry surface hierarchy")
        layer = layers[key]
        a,b,c,d,e,f = matrix(layer.get("parent","root"), seen | {key})
        x,y = layer["pivot"]
        sx,sy = layer.get("scale",[1,1])
        tx,ty = layer.get("offset",[0,0])
        angle = math.radians(layer.get("rotation",0))
        u,v = math.cos(angle), math.sin(angle)
        A,B,C,D = (a*u+c*v)*sx,(b*u+d*v)*sx,(c*u-a*v)*sy,(d*u-b*v)*sy
        E,F = a*(x+tx)+c*(y+ty)+e-A*x-C*y, b*(x+tx)+d*(y+ty)+f-B*x-D*y
        matrices[key] = A,B,C,D,E,F
        return matrices[key]

    for key in layers:
        matrix(key,set())
    for key,layer in layers.items():
        a,b,c,d,e,f = matrices[key]
        if (a,b,c,d,e,f) == matrices["root"]:
            continue
        def point(x,y):
            return [a*x+c*y+e,b*x+d*y+f]
        layer["pivot"] = point(*layer["pivot"])
        for shape in layer["shapes"]:
            def transform(match):
                return " ".join("%.9f" % z for z in point(*map(float, match.groups())))
            shape["d"] = re.sub(r"([-+]?[0-9]*\.?[0-9]+)[,\s]+([-+]?[0-9]*\.?[0-9]+)", transform, shape["d"])
    return layers


def measure(path):
    return from_bytes(path.read_bytes())


def from_bytes(raw):
    if len(raw)>4000000 or json.loads(raw).get('format')!='lightek.character-artistry':
        raise ValueError('Choose a Studio Artistry character under 4 MB.')
    parts=world_layers(raw)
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
    if span <= 0: raise ValueError("Expected ordered eye pivots")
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


def constrain(rig, art):
    """Fit frontal features on registered adult topology without changing the eye joints."""
    from pathlib import Path
    import numpy as np

    validate(art)
    table=Path(__file__).resolve().parents[1]/'schemas/portrait-correspondences.json'
    parts={p.get('name'):p for p in rig['parts']}
    for binding in json.loads(table.read_text())['meshes']:
        face=parts.get(binding['surface'])
        if not face or hashlib.sha256(json.dumps(face['indices'],separators=(',',':')).encode()).hexdigest()!=binding['topology']:
            continue
        eyes=np.array([np.mean(parts[k]['points'],axis=0) for k in binding['eyes']])
        span=abs(eyes[0,0]-eyes[1,0])
        mid=eyes[:,1].mean()
        anchors=binding['anchors']
        rest=np.array(face['points'])
        ratios=art['ratios']
        features=['chin','mouth','nose']
        base=np.array([rest[anchors[k],1].mean() for k in features])
        target=mid-span*np.array([ratios[k] for k in features])
        # Keep room for mouth motion and the lower eyelids on highly stylized source views.
        if span<=0 or np.min(np.diff(target))<.14*span or mid-target[-1]<.31*span:
            raise ValueError('Landmarks need an artist fit before this adult rig can perform.')
        target=base+np.clip(target-base,-span*.32,span*.32)
        source=np.r_[base[0]-span,base,mid-.16*span,mid]
        dest=np.r_[source[0],target,source[-2:]]
        if np.any(np.diff(dest)<.34*np.diff(source)):
            raise ValueError('Projected landmarks would collapse a facial region.')
        widths=[]
        for k in ('lipWidth','noseWidth'):
            pair=rest[anchors[k]]
            widths.append((pair[:,1].mean(),np.clip(span*ratios[k]/np.ptp(pair[:,0]),.72,1.22)))
        def warp(p):
            x,y,z=p.T
            # Ease back to the neck, the jaw hinges and unmodified upper lip perimeter.
            def smooth(t):
                t=np.clip(t,0,1)
                return t*t*(3-2*t)
            front=smooth((z-eyes[:,2].mean()+.06)/.06)
            weight=front*smooth((1.15*span-np.abs(x))/(.63*span))
            dy=np.interp(y,source,dest-source,left=0,right=0)
            scale=np.interp(y,[base[0],widths[0][0],widths[1][0],source[-2]],[1,widths[0][1],widths[1][1],1])
            return np.column_stack([x*(1+weight*(scale-1)),y+weight*dy,z])
        for name in (binding['surface'],'Upper dentition','Lower dentition','Tongue'):
            if name not in parts:continue
            part=parts[name]
            points=np.array(part['points'])
            fitted=warp(points)
            for morph in part.get('morphs',[]):
                morph['deltas']=(warp(points+np.array(morph['deltas']))-fitted).round(6).tolist()
            part['points']=fitted.round(6).tolist()
        brow=parts[binding['brows']]
        points=np.array(brow['points'])
        points[:,1]+=np.clip(mid+ratios['brow']*span-points[:,1].mean(),-.09*span,.09*span)
        brow['points']=points.round(6).tolist()
        return
    raise ValueError('An artist must bind the face topology before constrained fitting.')
