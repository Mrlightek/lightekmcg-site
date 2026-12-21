"""Section lofts, surface painting and skeletal binding for Studio's GLB stage.
Coordinates are in the artist's reference camera, positive depth toward camera.
"""
import json,struct,io
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw

class Model:
    def __init__(self,source,scale,focus):
        self.im=source.convert('RGB')
        self.scale=scale
        self.focus=focus
        self.binary=bytearray()
        self.ids={}
        self.rest=[]
        self.tris=0
        self.doc=dict(asset=dict(version="2.0",generator="Lightek Studio / Artistry"),scene=0,
            scenes=[dict(nodes=[])],extensionsUsed=['KHR_materials_unlit'],nodes=[],skins=[],
            meshes=[],accessors=[],bufferViews=[],materials=[],textures=[],images=[],animations=[])
    def world(self,points):
        x,y,z=np.moveaxis(np.asarray(points,float),-1,0)
        s=1-z/self.focus
        return np.stack(((x-self.im.width/2)*s,(self.im.height/2-y)*s,z),-1)*self.scale
    def joint(self,name,parent,pivot):
        idx=len(self.rest)
        self.ids[name]=idx
        v=self.world(pivot)
        self.rest.append(v)
        if parent:
            parent=self.ids[parent]
            self.doc['nodes'][parent].setdefault('children',[]).append(idx)
            v=v-self.rest[parent]
        else:self.doc['scenes'][0]['nodes'].append(idx)
        self.doc['nodes'].append(dict(name=name,translation=v.tolist()))
    def buffer(self,raw):
        self.binary.extend(bytes(-len(self.binary)%4))
        views=self.doc['bufferViews']
        views.append(dict(buffer=0,byteOffset=len(self.binary),byteLength=len(raw)))
        self.binary.extend(raw)
        return len(views)-1
    def data(self,a,kind,integer=False):
        a=np.asarray(a,dtype='<u2' if integer else '<f4')
        acc=self.doc['accessors']
        acc.append(dict(bufferView=self.buffer(a.tobytes()),count=len(a),type=kind,
            componentType=5123 if integer else 5126,min=a.reshape(len(a),-1).min(0).tolist(),
            max=a.reshape(len(a),-1).max(0).tolist()))
        return len(acc)-1
    def material(self,name,tex,metal=False):
        raw=io.BytesIO()
        if tex.mode!='RGBA' and not name.startswith(('Inner','Outer','Iris')):
            gain=1.21 if name=='Portrait' else 1.27 if name.startswith(('Lash','Lip')) else 1.31
            def tone(c):
                a=c*gain
                return int(a if a<212 else 212+43*(1-np.exp((212-a)/43)))
            tex=tex.point(tone)
        if name=='Bodice':
            # The opening exposes the continuous skin mesh from neck to chest.
            py,px=np.indices((tex.height,tex.width))
            x=px+301
            y=py+505
            opening=(y<599-np.abs(x-536)*.62)&(x>405)&(x<613)
            tex.putalpha(Image.fromarray(np.where(opening,0,255).astype('uint8')))
        tex.save(raw,'PNG',compress_level=4)
        i=len(self.doc['images'])
        self.doc['images'].append(dict(bufferView=self.buffer(raw.getvalue()),mimeType='image/png'))
        self.doc['textures'].append(dict(source=i))
        self.doc['materials'].append(dict(name=name,doubleSided=True,extensions={"KHR_materials_unlit":{}} if name.startswith(('Inner','Outer','Iris')) else {},
            pbrMetallicRoughness=dict(baseColorTexture=dict(index=i),metallicFactor=.42 if metal else 0,baseColorFactor=[1,1,1,1],roughnessFactor=.35 if tex.mode=='RGBA' else .24 if metal else .62)))
        if name=='Portrait':self.doc['materials'][-1]['pbrMetallicRoughness']['roughnessFactor']=.75
        if name in ('Portrait','Neck'):
            self.doc['materials'][-1]['extras']={'studioSurface':'complexion'}
        if name.startswith('Ear '):
            self.doc['materials'][-1]['extras']={'studioSurface':'pinna'}
        if name=='Bodice':
            self.doc['materials'][-1].update(alphaMode='MASK',alphaCutoff=.42)
        elif tex.mode=='RGBA':
            self.doc['materials'][-1].update(alphaMode='MASK',alphaCutoff=.42,extras={'studioSurface':'silver'})
        if name.startswith(('Bodice','Skirt','Sleeve','Wrap','Tied')):
            self.doc['materials'][-1]['extras']=dict(weaveRepeat=[v*self.scale/.012 for v in tex.size])
        return i
    def mesh(self,name,xyz,faces,uv,tex,bones,weights=None,targets=None,metal=False):
        points=self.world(xyz)
        tri=np.asarray(faces,int)
        self.tris+=len(tri)
        a,b,c=points[tri].transpose(1,0,2)
        n=np.zeros_like(points)
        for i in tri.T:np.add.at(n,i,np.cross(b-a,c-a))
        n/=np.maximum(1e-10,np.linalg.norm(n,axis=1,keepdims=True))
        zero=np.linalg.norm(n,axis=1)<.5
        n[zero]=[0,0,1]
        joints=np.zeros((len(points),4),int)
        w=np.zeros_like(joints,float)
        w[:,0]=1
        for i,label in enumerate(bones):joints[:,i]=self.ids[label]
        if weights is not None:w[:,:len(bones)]=weights
        attributes=dict(POSITION=self.data(points,'VEC3'),TEXCOORD_0=self.data(uv,'VEC2'),
          NORMAL=self.data(n,'VEC3'),JOINTS_0=self.data(joints,'VEC4',True),WEIGHTS_0=self.data(w,'VEC4'))
        primitive=dict(attributes=attributes,indices=self.data(tri.ravel(),'SCALAR',True),material=self.material(name,tex,metal))
        mesh=dict(name=name,primitives=[primitive])
        if targets:
            mesh['extras']=dict(targetNames=list(targets))
            primitive['targets']=[dict(POSITION=self.data(delta*self.scale,'VEC3')) for delta in targets.values()]
        self.doc['meshes'].append(mesh)
    def clip(self,name,keys):
        clip=dict(name=name,channels=[],samplers=[])
        for bone,axis,times,degrees in keys:
            a=np.radians(degrees)/2
            q=np.zeros((len(a),4))
            q[:,axis]=np.sin(a)
            q[:,3]=np.cos(a)
            clip['channels'].append(dict(sampler=len(clip['samplers']),target=dict(node=self.ids[bone],path='rotation')))
            clip['samplers'].append(dict(input=self.data(times,'SCALAR'),output=self.data(q,'VEC4')))
        self.doc['animations'].append(clip)
    def save(self,path):
        # One repeating normal tile. Sixteen threads across 12 mm, with
        # deterministic thickness variation along the warp and weft.
        rng=np.random.default_rng(221)
        y,x=np.mgrid[0:128,0:128]
        yarn=1+.15*rng.uniform(-1,1,16)
        warp=np.cos(np.pi*x/4)*yarn[x//8]
        weft=np.cos(np.pi*y/4)*yarn[y//8]
        h=np.where((x//8+y//8)%2,warp+.35*weft,weft+.35*warp)
        a,b=np.gradient(h)
        norm=np.stack((-.15*b,-.15*a,np.ones_like(a)),axis=-1)
        norm/=np.linalg.norm(norm,axis=-1,keepdims=True)
        raw=io.BytesIO()
        Image.fromarray(((norm+1)*127.5).astype('uint8')).save(raw,'PNG')
        index=len(self.doc['images'])
        self.doc['images'].append(dict(bufferView=self.buffer(raw.getvalue()),mimeType='image/png'))
        self.doc['textures'].append(dict(source=index))
        for mat in self.doc['materials']:
            if mat['name'].startswith(('Bodice','Skirt','Sleeve','Wrap','Tied')):
                cotton=mat['name'].startswith(('Wrap','Tied'))
                mat['extras']['studioSurface']='cotton' if cotton else 'linen'
                mat['pbrMetallicRoughness']['roughnessFactor']=.61 if cotton else .79
                mat['normalTexture']=dict(index=index)
        # Joint indices must stay stable even when a recipe adds finger
        # chains after the torso. Append mesh nodes only once all bones exist.
        for i,mesh in enumerate(self.doc['meshes']):
            self.doc['scenes'][0]['nodes'].append(len(self.doc['nodes']))
            self.doc['nodes'].append(dict(mesh=i,skin=0,name=mesh['name']))
        matrices=np.tile(np.eye(4),(len(self.rest),1,1))
        matrices[:,3,:3]=-np.array(self.rest)
        self.doc['skins']=[dict(joints=list(range(len(self.rest))),skeleton=0,inverseBindMatrices=self.data(matrices,'MAT4'))]
        self.binary.extend(bytes(-len(self.binary)%4))
        self.doc['buffers']=[dict(byteLength=len(self.binary))]
        header=json.dumps(self.doc,separators=(',',':')).encode()
        header+=b' '*(-len(header)%4)
        path.write_bytes(struct.pack('<4s4I',b'glTF',2,28+len(header)+len(self.binary),len(header),0x4e4f534a)+header+
                         struct.pack('<I4s',len(self.binary),b'BIN\0')+self.binary)
        print(path,self.tris,'triangles',len(self.rest),'joints',len(self.doc['meshes']),'meshes')

def grid(rows,cols):
    a=(np.arange(rows-1)[:,None]*cols+np.arange(cols-1)).ravel()
    return np.stack((a,a+cols,a+1,a+1,a+cols,a+cols+1),1).reshape(-1,3)

def bell(x,s):return np.exp(-.5*(x/s)**2)

def loft(model,label,bone,sections,color,cols=24,step=14,form=None,bind=None,morph=None,paint=None):
    # Each transverse section specifies height, both edges, mid-depth and radius.
    table=np.array(sections,float).T
    y=np.unique(np.r_[table[0],np.arange(table[0,0],table[0,-1],step)])[:,None]
    l,r,z,d=[np.interp(y,table[0],v) for v in table[1:]]
    t=np.linspace(-np.pi/2,3*np.pi/2,cols+1)[None,:]
    x=(l+r)/2+(r-l)/2*np.sin(t)
    Z=z+d*np.cos(t)
    if form:Z+=form(x,y)*np.maximum(0,np.cos(t))**.55
    local_y=y
    if label=='Skirt':
        local_y=y-21*np.clip((y-1120)/163,0,1)*np.sin(t)**2
        Z+=np.minimum(np.cos(t),0)*7*np.sin(27*t+.8*np.sin(.015*y))
    if label=='Bodice':
        local_y=y-12*np.clip((y-791)/93,0,1)*np.sin(t)**2
    if label=='Leather L':
        local_y=y+13*np.clip((y-1352)/69,0,1)
    if label=='Wrap cotton':
        local_y=y+np.clip((y-174)/89,0,1)*(23*np.sin(t)-42*np.cos(t)+11)
        # Project the outer hem past the brow to avoid a coplanar band.
        Z+=np.clip((y-220)/35,0,1)*np.maximum(0,np.cos(t))*29
        # Turn the final band back on itself at a 3.5 mm hem.
        x[-1]=x[-2]-.0035/model.scale*np.sin(t[0])
        Z[-1]=Z[-2]-.0035/model.scale*np.cos(t[0])
        local_y[-1]=local_y[-2]+.8
    if label.startswith('Forearm'):
        x=(l+r)/2+1.14*(x-(l+r)/2)
        Z=z+1.15*(Z-z)
    xyz=np.stack(np.broadcast_arrays(x,local_y,Z),-1).reshape(-1,3)
    # Paint just this component's UV island. Hidden surfaces get a continuous
    # wrap in local angular coordinates instead of a second copy of the face.
    X,Y=int(x.min())-3,int(y.min())-3
    W,H=int(x.max())-X+4,int(local_y.max())-Y+4
    from .cloth3d import surround
    island=model.im.crop((X,Y,X+W,Y+H))
    tex=surround(label,paint(island,X,Y) if paint else island,color,table,X,Y)
    mid=cols//2
    # Split texture seam, preserving matching geometry at the two edges.
    idx=np.arange(len(xyz)).reshape(len(y),-1)
    order=np.r_[idx[:,:mid+1].ravel(),idx[:,mid:].ravel()]
    front=xyz[order[:len(order)//2]].copy()
    if label=='Leather L':
        front[:,1]=np.repeat(y[:,0],mid+1)
    uv=np.vstack(((front[:,:2]-[X,Y])/[2*W,H],np.stack(np.broadcast_arrays(
        np.linspace(.501,.999,mid+1)[None,:],(y-Y)/H),-1).reshape(-1,2)))
    if label=='Portrait':
        from .cloth3d import face_atlas
        tex,uv[:len(front)]=face_atlas(front,len(y),mid+1,tex,X,Y)
    xyz=xyz[order]
    tri=grid(len(y),mid+1)
    faces=np.vstack([tri,tri+len(front)])
    for row in [0,len(y)-1]:
        edge=np.r_[idx[row,:mid+1]-row*mid,idx[row,mid+1:-1]-row*mid-mid+len(front)]
        cap=np.stack((np.full(cols-2,edge[0]),edge[1:-1],edge[2:]),1)
        faces=np.vstack([faces,cap if row==0 else cap[:,::-1]])
    bones,weights=bind(xyz) if bind else ([bone],None)
    model.mesh(label,xyz,faces,uv,tex,bones,weights,morph(xyz) if morph else None)
