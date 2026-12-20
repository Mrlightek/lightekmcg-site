"""Anatomical controls in millimetres. Rest coordinates are independent of pose."""
import numpy as np
from PIL import Image

def gauss(x,s):
    return np.exp(-.5*(x/s)**2)

def blur(a,r):
    # Low-pass in float to avoid introducing steps into the surface normals.
    im=Image.fromarray(a.astype('f',copy=False))
    grid=tuple(max(2,round(n/max(1,r/2))) for n in im.size)
    a=np.asarray(im.resize(grid,Image.Resampling.BILINEAR))
    for dim in (0,1):
        sigma=r*grid[1-dim]/im.size[1-dim]
        n=int(np.ceil(3*sigma))
        weights=gauss(np.arange(-n,n+1,dtype='f'),sigma)
        weights/=weights.sum()
        b=np.pad(a,[(n,n) if i==dim else (0,0) for i in (0,1)],mode='edge')
        a=sum(w*b.take(range(i,i+a.shape[dim]),axis=dim) for i,w in enumerate(weights))
    return np.asarray(Image.fromarray(a).resize(im.size,Image.Resampling.BICUBIC))

from .loft import controls

def deform(p,x,y,k):
    g=gauss
    m=controls(p)
    age=p['age']
    habit=p['identity']['habit']
    fat=p['identity']['fat']
    a=abs(x)
    side=np.tanh(x/6)
    eye=a-p['spacing']
    def pad(cx,cy,sx,sy):
        return g(a-cx,sx)*g(y-cy,sy)
    temple=pad(60,-20,11,20)
    cheek=pad(38,26+age*4,16,16)
    jowl=pad(47,58+age*7,14,16)
    thickness=(4+temple*(fat[0]-3*age-4)+cheek*(fat[1]-5*age-4)
               +jowl*(fat[2]+4*age-4)+5*pad(0,76,24,20))
    slip=np.clip(.75+thickness*.027,.65,1.16)
    # Tangential motion of superficial pads. Inverse mapping preserves scanline
    # sampling while all pigments remain registered to the rest coordinates.
    zyg=m['zygomaticus']*slip*pad(34,43,19,26)
    lip=pad(24,61,13,9)
    sphincter=m['squint']*pad(30,10,17,10)
    dx=side*(4.4*zyg-2*sphincter-3*m['purse']*lip-2*m['corrugator']*pad(12,-16,9,8))
    dy=(-7.85*zyg-2.5*sphincter-3*m['levator']*pad(19,51,10,10)
        +6*m['depressor']*lip-3*m['mentalis']*pad(0,81,15,10)
        +4*m['jaw']*pad(0,89,34,16)-8*m['frontalis']*pad(28,-21,18,16)
        +3*m['corrugator']*pad(13,-17,10,8))
    # Divergence on the anterior chart, away from the tangency at the temples.
    step=np.maximum(.2/k,np.gradient(x,axis=1))
    div=np.gradient(dx,axis=1)/step+np.gradient(dy,axis=0)*k
    strain=np.clip(-div,0,.7)
    bulge=blur(np.clip(-.5*thickness*div,-1.4,2.5),1.5*k)
    u,v=x-dx,y-dy
    crease=np.maximum(0,strain-.10*(1-.6*age))
    wrinkles=np.zeros_like(x)
    for j in range(3):
        line=v+32+j*7+np.cos(u*.13+j)+.38*np.sin(u*.27+j)+.002*u*u
        wrinkles+=g(line,.84)*g(u-4*j,29)*(age*habit[0]+m['frontalis']*.9+crease)
        ray=v-1-(abs(u)-46)*(.28*j-.18)-j*2.2
        wrinkles+=g(ray,.66)*g(abs(u)-52,6.8)*(age*habit[1]+m['squint']+crease)
    wrinkles+=g(abs(u)-5+.16*(v+20),1.2)*g(v+22,6)*(habit[2]*age+m['corrugator'])
    fold=abs(u)-21-12*np.tanh((v-39)/16)
    force=age*habit[3]+.77*m['zygomaticus']+.4*m['levator']+crease
    forms=(thickness-4)*.49+bulge+4.3*pad(49,15,13,9)-3.0*pad(50,40,14,9)+2.4*age*pad(42,68,12,14)
    forms+=force*(1.93*g(fold-5,4)-1.56*g(fold,1.85))*g(v-54,15)
    forms-=1.13*age*wrinkles
    return m,u,v,forms,wrinkles,fold,force

def illuminate(nx,ny,nz,k,z):
    key=np.clip((-.61*nx-.53*ny+.588*nz+.3)/1.3,0,1)
    fill=np.clip(.76*nx-.18*ny+.5*nz,0,1)
    rim=np.clip(.88*nx-.37*ny-.32*nz,0,1)**3
    ao=1-.45*np.clip((blur(z,3*k)-z)/4,0,1)
    bands=[blur(key,k*r) for r in (.7,1.8,4.5)]
    diffuse=[]
    for i,weights in enumerate(((.35,.35,.30),(.60,.32,.08),(.70,.26,.04))):
        diffuse.append(ao*(.135+sum(a*w for a,w in zip(bands,weights))*(1,.96,.89)[i]+fill*(.18,.24,.31)[i]))
    h=np.clip(-.342*nx-.297*ny+.891*nz,0,1)
    def lobe(alpha):
        return alpha**2/(np.pi*(1+(alpha**2-1)*h*h)**2)
    return diffuse,rim,np.clip((.05*lobe(.30)+.025*lobe(.12))*key,0,.48)

def visible_rows(X,Z,grid):
    """Choose the closest front-facing intersection for every pixel, even at a fold."""
    depth=np.full((len(X),len(grid)),-np.inf,dtype='f')
    indices=np.zeros_like(depth,dtype=np.int32)
    ratio=np.zeros_like(depth)
    for j,row in enumerate(X):
        edges=np.flatnonzero(np.diff(np.r_[False,np.diff(row)>0,False]))
        for start,end in edges.reshape(-1,2):
            if row[end]-row[start]<.01:continue
            a,b=np.searchsorted(grid,[row[start],row[end]])
            if a==b:continue
            col=np.arange(a,b)
            i=start+np.searchsorted(row[start:end+1],grid[a:b],side='right')-1
            r=(grid[col]-row[i])/(row[i+1]-row[i])
            z=Z[j,i]*(1-r)+Z[j,i+1]*r
            keep=z>depth[j,col]
            c=col[keep]
            depth[j,c]=z[keep]
            indices[j,c]=i[keep]
            ratio[j,c]=r[keep]
    def project(value):
        lo=np.take_along_axis(value,indices,axis=1)
        hi=np.take_along_axis(value,indices+1,axis=1)
        return lo+ratio*(hi-lo)
    return depth,project
