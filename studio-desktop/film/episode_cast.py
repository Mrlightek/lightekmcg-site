"""Deterministic cast variation and OpenSubdiv jewellery geometry."""
import hashlib
import numpy as np
from film.native_ops import mesh
from film_scene import decode_asset, req


def seed(name):
    return int.from_bytes(hashlib.sha256(name.encode()).digest()[:4], 'big')


def surface(*,procedural=False):
    # A closed quad cage. Preserve the refined connectivity when sculpting each part.
    vertices=[(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),
              (-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]
    faces=[(1,4,3,2),(5,6,7,8),(1,2,6,5),(4,8,7,3),(2,3,7,6),(1,5,8,4)]
    if procedural:
        from film.native_ops import native
        body='8 6 2\n'+''.join('%d %d %d\n'%p for p in vertices)
        body+=''.join('4 %d %d %d %d\n'%tuple(i-1 for i in f) for f in faces)
        obj=native('subdivide',body)
        stats=dict(refinedFaces=96,refinedVertices=98,subdivisionEngine='OpenSubdiv CPU')
    else:
        obj=''.join('v %d %d %d\n'%p for p in vertices)+''.join('f %d %d %d %d\n'%f for f in faces)
        for level in range(2):
            stats=mesh(obj.encode(),1)
            obj=decode_asset(stats.pop('derived'))[1].decode()
    points=[]; indices=[]
    for line in obj.splitlines():
        if line.startswith('v '):
            p=np.array(list(map(float,line.split()[1:])))
            points.append(p/np.linalg.norm(p))
        if line.startswith('f '):
            a,b,c,d=[int(i)-1 for i in line.split()[1:]]
            indices.extend([a,b,c,a,c,d])
    req(len(indices)==6*stats['refinedFaces'] and len(points)==stats['refinedVertices'],'Invalid subdivision.')
    return np.array(points),indices,stats


def brows(rig,age):
    """Bind tapered brow ribbons to the face, including its expression targets."""
    parts=rig['parts']
    face=next(p for p in parts if p.get('name')=='Face, ears and neck')
    vertices=np.asarray(face['points'])
    triangles=np.asarray(face['indices']).reshape(-1,3)
    points=[];indices=[];joints=[];weights=[]
    deltas={m['name']:[] for m in face['morphs'] if m['name'].startswith('eyebrows-')}
    morphs={m['name']:np.asarray(m['deltas']) for m in face['morphs'] if m['name'] in deltas}
    for side,name in [(1,'L'),(-1,'R')]:
        eye=np.asarray(next(p for p in parts if p.get('name','').startswith('Eye '+name))['points'])
        origin=(eye.max(0)+eye.min(0))/2
        # Only front-facing forehead triangles can anchor a hair strip.
        valid=triangles[(vertices[triangles].mean(axis=1)[:,2]>.07)&
                        (abs(vertices[triangles].mean(axis=1)[:,1]-origin[1]-.021)<.03)]
        a,b,c=vertices[valid].transpose(1,0,2)
        basis=np.stack([(b-a)[:,:2],(c-a)[:,:2]],axis=2)
        inv=np.linalg.pinv(basis)
        for i in range(22):
            t=i/21
            x=origin[0]+side*(.045*t-.020)
            y=origin[1]+.017+.004*np.sin(t*3.4)-.003*t*t
            half=.0029*(1-t**2)+.0003
            for height in (y-half,y+half):
                uv=np.einsum('nij,nj->ni',inv,[x,height]-a[:,:2])
                w=np.column_stack((1-uv.sum(axis=1),uv))
                depth=np.sum(w*vertices[valid,2],axis=1)
                idx=np.argmax(np.where(w.min(axis=1)>=-1e-5,depth,-1))
                if w[idx].min() < -1e-5:
                    return
                pts=valid[idx]
                points.append([float(x),float(height),float(depth[idx]+.0011)])
                k=pts[w[idx].argmax()]
                joints.append(face['joints'][k]);weights.append(face['weights'][k])
                for key,delta in morphs.items():
                    deltas[key].append((w[idx]@delta[pts]).tolist())
            if i:
                j=len(points)-4
                strip=[j,j+2,j+1,j+1,j+2,j+3]
                indices.extend(strip if side==1 else strip[::-1])
    slot=len(rig['materials'])
    rig['materials'].append(dict(name='Brows',base=[.024+age*.025,.017+age*.02,.013+age*.018,1],metallic=0,roughness=.89))
    parts.append(dict(name='Expressive brows',node=0,skin=0,points=points,indices=indices,
                      joints=joints,weights=weights,material=slot,
                      morphs=[dict(name=k,deltas=d) for k,d in deltas.items()]))
