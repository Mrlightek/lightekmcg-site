"""Continuous garment, curl and skin paint for both sides of a section loft."""
import numpy as np
from PIL import Image

def stripe(v,width):
    return np.clip((width-abs((v+.5)%1-.5))*60+.5,0,1)

def surround(label,front,color,table,X,Y):
    H,W=front.height,front.width
    y,x=np.indices((H,W*2))
    v=y+Y
    l,r=[np.interp(v,table[0],row) for row in table[1:3]]
    theta=np.where(x<W,np.arcsin(np.clip(2*(x+X-l)/np.maximum(1,r-l)-1,-1,1)),np.pi*(.5+(x-W)/W))
    k=np.cos(theta)
    u=(theta+np.pi*.5)/(2*np.pi)
    light=.82+.14*np.cos(theta+.6)+.06*np.sin(v*.026)
    gold=np.array([245,164,52])
    field=np.array(color)*light[...,None]
    def overlay(rgb,w):
        a=np.clip(w,0,1)[...,None]
        field[:]=field*(1-a)+rgb*a
    if label.startswith(('Wrap','Tied')):
        s=v/42+.41*np.sin(theta)+.035*np.sin(3*theta+v*.026)
        t=26*u+.048*np.sin(3*s+theta)
        fold=.91+.15*np.sin(6*s)+.065*np.cos(12*s)
        field[:]=[10,82,97]*fold[...,None]
        overlay([70,153,150],.48*np.maximum(stripe(s,.12),stripe(t,.09)))
        overlay(gold*fold[...,None],.89*np.maximum(stripe(s+.13,.026),stripe(t+.11,.021)))
        overlay([146,195,178],.6*np.maximum(stripe(s-.16,.018),stripe(t-.13,.02)))
    elif label.startswith(('Skirt','Bodice','Sleeve')):
        skirt=label=='Skirt'
        hem=table[0,-1]-v
        if skirt:hem=1283-21*(1-k**2)*(k>=0)-v
        w=theta*(10 if skirt else 6)+1.31*np.sin(theta*3+.004*v)+.41*np.cos(theta*7-.013*v)
        field[:]=[12,93,96]*((.84+.092*np.cos(w)-.135*stripe(w/6.283,.062)+.027*np.sin(2.4*v)*np.sin(955*theta))*(.87 if skirt else 1))[...,None]
        a=theta*(58 if skirt else 22)
        line=np.maximum(np.exp(-((hem-9)/2)**2),np.exp(-((hem-15)/1.2)**2))
        motif=np.exp(-((hem-27-8*np.sin(a))/1.45)**2)
        petals=np.exp(-((hem-37-7*np.cos(a))/4)**2-4*np.sin(a)**2)
        overlay(gold*(.84+.16*np.sin(3*a))[...,None],line+.83*motif+petals)
        if label=='Bodice':
            collar=v-543-18*np.cos(2*theta)
            overlay(gold,(abs(collar)<5)+np.exp(-((collar-13)/3)**2))
            overlay(gold,.48*np.exp(-((v%86-42)/9)**2-5*np.sin(a*.5)**2))
    elif label.startswith('Leather'):
        field[:]=[69,35,26]*(light+.21*np.sin(theta*4))[...,None]
        overlay([26,13,14],(v>table[0,-1]-10).astype(float))
    elif label=='Portrait':
        # Hairline at the back follows the occiput.
        overlay([121,101,96],np.clip((300+48*np.cos(theta*2)-v)/48,0,1)*np.clip(-k*3,0,1))
    paint=np.asarray(front).astype(float)
    red,green,blue=paint.transpose(2,0,1)
    vis=np.clip((k[:,:W]-.04)/.52,0,1)
    if label.startswith('Heel'):vis*=0
    if label.startswith('Leather'):
        vis*=np.clip((v[:,:W]-1340)/25,0,1)
    if label.startswith('Leg'):vis*=(v[:,:W]>1271)&(v[:,:W]<1355)
    if label.startswith('Leather'):vis*=1.-.9*((green<55)&(blue>green))
    if label=='Neck':
        vis*=np.clip((v[:,:W]-480)/30,0,1)
    if label.startswith('Forearm'):
        vis*=np.clip((red-green)/38,0,1)
    if label.startswith(('Wrap','Bodice','Sleeve','Skirt')):vis*=np.clip((green-blue+35)/15,0,1)
    if label=='Portrait':
        # Continuous warm bounce at the temples. Blend down the painted rim.
        paint*=1-.38*np.clip((437-x[:,:W]-X)/62,0,1)[...,None]
        px=x[:,:W]+X
        py=v[:,:W]
        for a,b,center,tilt,ix in [(445,535,328,.245,487),(580,656,344,.04,614)]:
            arc=np.maximum(0,1-(2*(px-a)/(b-a)-1)**2)**.77
            dy=py-center-tilt*(px-ix)
            mask=(dy>=-16*arc)&(dy<13*arc)&(arc>0)
            paint[mask]=[163,79,44]
        side=np.clip((np.abs(px-535)-100)/26,0,1)
        vis*=1-side*np.clip((50-red+green)/30,0,1)
        vis*=np.clip((py-201-.086*(px-500))/36,0,1)
        shadow=np.exp(-((py-231-.09*(px-500))/21)**2)
        shadow=np.maximum(shadow,side*np.exp(-((py-295)/54)**2))
        paint*=1-shadow[...,None]*np.array([.19,.29,.34])
        # Suppress the previous view's specular hotspot before relighting.
        tip=np.exp(-((px-547)/31)**2-((py-387)/15)**2)
        paint*=1-tip[...,None]*np.array([.13,.24,.28])
        # Remove an old silver curl and the exposed front edge of the wrap.
        vis*=1-side*np.clip((blue-63)/38,0,1)*(py<341)
        vis*=np.clip((red-blue+18)/32,0,1)
        vis*=1-.82*side*np.exp(-((py-360)/42)**2)
        fade=np.clip((446-px)/24,0,1)*np.clip((365-py)/25,0,1)
        vis*=1-fade
    if label=='Skirt':
        vis*=np.clip((k[:,:W]-.24)/.44,0,1)
        vis*=np.clip((1287-v[:,:W]-52*(1-k[:,:W]**2))/10,0,1)
        vis*=np.clip((v[:,:W]-835)/38,0,1)
    if label=='Bodice':
        vis*=np.clip((884-v[:,:W])/15,0,1)
    if label=='Wrap cotton':
        vis*=np.clip((k[:,:W]-.12)/.56,0,1)
        # Replace the source forehead in the hem with the actual plaid.
        # Keep the change smooth through the last fold.
        ledge=207+.091*(x[:,:W]+X-491)
        vis*=1-np.clip((v[:,:W]-ledge+6)/16,0,1)*np.clip((red-blue)/50,0,1)
        # Suppress directional glare in the original cotton island.
        warm=np.clip((red-blue)/70,0,1)
        paint*=1-.46*warm[...,None]*np.clip((210-(x[:,:W]+X-310))/170,0,1)[...,None]
    a=vis[...,None]
    field[:,:W]=paint*a+field[:,:W]*(1-a)
    return Image.fromarray(field.clip(0,255).astype('uint8'))

def face_atlas(front,rows,cols,tex,X,Y):
    """Flatten the front chart with local rotations and a global sparse solve."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import factorized
    from scipy.ndimage import distance_transform_edt,map_coordinates
    from .volume import grid
    faces=grid(rows,cols)
    n=len(front)
    p,a,b=front[faces].transpose(1,0,2)
    d,e=a-p,b-p
    # Local reference triangle, oriented like the projected mesh.
    length=np.linalg.norm(d,axis=1)
    dot=np.sum(d*e,axis=1)/length
    area=np.linalg.norm(np.cross(d,e),axis=1)
    reference=np.zeros((len(faces),3,2))
    reference[:,1,1]=length
    reference[:,2,0]=area/length
    reference[:,2,1]=dot
    edges=reference-np.roll(reference,1,axis=1)
    # Weight the three edges by area, capping the contribution of slivers.
    weight=np.sqrt(area/np.maximum(.5,np.sum(edges**2,axis=(1,2))))
    index=np.stack((faces,np.roll(faces,1,axis=1)),axis=2)
    data=weight[:,None,None]*np.ones((1,3,1))*[1,-1]
    A=coo_matrix((data.ravel(),(np.repeat(np.arange(faces.size),2),index.ravel())),shape=(faces.size,n)).tocsr()
    free=A[:,1:]
    solve=factorized((free.T@free).tocsc())
    # Start from transverse arc length, avoiding grazing-angle compression.
    pts=front.reshape(rows,cols,3)
    arc=np.cumsum(np.linalg.norm(np.diff(pts,axis=1),axis=2),axis=1)
    arc=np.column_stack([np.zeros(rows),arc])
    uv=np.column_stack([(arc-arc[:,cols//2,None]).ravel(),front[:,1]])
    uv-=uv[0].copy()
    for _ in range(35):
        q=uv[faces]
        current=q-np.roll(q,1,axis=1)
        real=np.sum(current*edges,axis=(1,2))
        imag=np.sum(edges[:,:,0]*current[:,:,1]-edges[:,:,1]*current[:,:,0],axis=1)
        mag=np.maximum(1.e-9,np.hypot(real,imag))
        desired=(edges*real[:,None,None]+edges[:,:,::-1]*[-1,1]*imag[:,None,None])*(weight/mag)[:,None,None]
        uv[1:]=solve(free.T@desired.reshape(-1,2))
    uv-=uv.min(axis=0)
    uv+=5
    width,height=np.ceil(uv.max(axis=0)+5).astype(int)
    # Rasterize inverse UVs with the same diagonal and interpolation as Studio.
    chart=np.full((height,width,2),-1.,dtype=float)
    for face in faces:
        a,b,c=uv[face]
        x,y=np.floor(np.minimum.reduce([a,b,c])).astype(int)
        r,t=np.ceil(np.maximum.reduce([a,b,c])).astype(int)
        yy,xx=np.mgrid[y:t,x:r]+.5
        U,V=b-a,c-a
        det=U[0]*V[1]-U[1]*V[0]
        if abs(det)<1e-9:continue
        g=((xx-a[0])*V[1]-(yy-a[1])*V[0])/det
        h=((yy-a[1])*U[0]-(xx-a[0])*U[1])/det
        mask=(g>=0)&(h>=0)&(g+h<=1)
        chart[y:t,x:r][mask]=np.column_stack([1-g[mask]-h[mask],g[mask],h[mask]])@front[face,:2]
    nearest=distance_transform_edt(chart[:,:,0]<0,return_distances=False,return_indices=True)
    xy=chart[tuple(nearest)]-[X+.5,Y+.5]
    sample=xy.transpose(2,0,1)[::-1]
    rgb=np.stack([map_coordinates(c,sample,order=1,mode='nearest') for c in np.asarray(tex).transpose(2,0,1)],-1)
    atlas=Image.new('RGB',(2*width,height))
    atlas.paste(Image.fromarray(rgb))
    atlas.paste(tex.crop((tex.width//2,0,tex.width,tex.height)).resize((width,height)),(width,0))
    return atlas,uv/[2*width,height]
