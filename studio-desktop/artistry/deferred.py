"""CPU deferred portrait. Positive z faces the viewer, distances in mm."""
import numpy as np
from PIL import Image
from .portrait import g,sat,textile,face
SKIN,EYE,COTTON,HAIR,GOLD=range(1,6)

def shift(a,dx,dy):
    # Pair of intersecting slices. No wraparound at the canvas boundary.
    h,w=a.shape[:2]
    return (slice(max(0,-dy),h-max(0,dy)),slice(max(0,-dx),w-max(0,dx)))

class Buffer:
    def __init__(self,k):
        self.k=k
        self.y,self.x=np.ogrid[-170*k:154*k,-110*k:110*k]
        self.y=self.y.astype('f')/k
        self.x=self.x.astype('f')/k
        self.z=np.full((324*k,220*k),-1000,'f')
        self.n=np.zeros(self.z.shape+(3,),'f')
        self.A=np.zeros_like(self.n)
        self.r=np.ones_like(self.z)
        self.th=np.zeros_like(self.z)
        self.id=np.zeros_like(self.z,dtype='uint8')

    def put(self,mask,z,A,r,th,mat,n=None,region=np.s_[:,:]):
        z=np.broadcast_to(z,self.z[region].shape)
        take=mask & (z>self.z[region])
        if n is None:
            dy,dx=np.gradient(z,1/self.k)
            n=np.stack((-dx,-dy,np.ones_like(z)),-1)
        for dest,src in zip((self.z,self.n,self.A,self.r,self.th,self.id),(z,n,A,r,th,mat)):
            dest[region][take]=np.broadcast_to(src,dest[region].shape)[take]

    def visibility(self,L):
        x,y,z=L
        occ=np.zeros_like(self.z)
        seen=set()
        for d in np.linspace(14/24,14,24):
            u,v=round(x*d*self.k),round(y*d*self.k)
            if (u,v) in seen:continue
            seen.add((u,v))
            a,b=shift(self.z,u,v),shift(self.z,-u,-v)
            delta=self.z[b]-self.z[a]-z*d-.85
            np.maximum(occ[a],delta,out=occ[a])
        from .tissue import blur
        return 1-.79*sat(blur(sat(occ/3)*(self.id!=0),1.55*self.k))

    def bilateral(self,E,sigma):
        # Sparse Gaussian quadrature, testing every tap against the centre.
        out=E.copy()
        norm=np.ones_like(self.z)
        step=max(1,round(sigma*self.k))
        for i in range(-2,3):
            for j in range(-2,3):
                if i==j==0:continue
                u,v=i*step,j*step
                a,b=shift(E,u,v),shift(E,-u,-v)
                ok=(self.id[a]==self.id[b]) & (abs(self.z[a]-self.z[b])<3)
                weight=ok*np.float32(np.exp(-.5*(u*u+v*v)/(sigma*self.k)**2))
                norm[a]+=weight
                out[a]+=E[b]*weight[...,None]
        return out/norm[...,None]

    def light(self,clay=False):
        if hasattr(self,"paint"):
            from .paint import shade
            return shade(self,clay)
        n=self.n/np.maximum(1e-6,np.linalg.norm(self.n,axis=2,keepdims=True))
        E=np.full_like(n,.24)
        spec=np.zeros_like(n)
        lights=[((-.55,-.50,.67),(1,.94,.86)),((.79,-.12,.60),(.26,.32,.40)),
                ((.90,-.34,-.27),(.32,.43,.55))]
        for i,(L,color) in enumerate(lights):
            L=np.asarray(L,'f')
            S=self.visibility(L)
            nd=n@L
            diffuse=sat((nd+.3)/1.3) if i<2 else sat(nd)**3
            power=S[...,None]*np.asarray(color,'f')
            E+=power*diffuse[...,None]
            if clay:continue
            h=L+[0,0,1]
            h=(h/np.linalg.norm(h)).astype('f')
            lobe=sat(n@h)**(2/self.r**2)
            lobe*=np.where(self.id==COTTON,sat(1-.65*(n[...,1]-h[1])**2),1)
            strength=np.choose(self.id,[0,14,90,6,18,135]).astype('f')
            spec+=power*(strength*lobe*sat(nd*4))[...,None]
        if clay:
            rgb=155*E.mean(axis=2,keepdims=True)*np.ones_like(E)
        else:
            scatter=np.zeros_like(E)
            for s,w in [(.7,(.35,.60,.70)),(1.8,(.35,.32,.26)),(4.5,(.30,.08,.04))]:
                scatter+=self.bilateral(E,s)*np.array(w,'f')
            rgb=self.A*(E+(scatter-E)*sat(self.th/4)[...,None])+spec
        return Image.fromarray(np.dstack((np.clip(rgb,0,255),255*(self.id>0))).astype('uint8'))

def scene(p,k):
    b=Buffer(k)
    face(p,k,target=b)
    yaw=np.radians(p['turn'])
    s,c=np.sin(yaw),np.cos(yaw)
    radius=p['identity']['width'][4]+1
    x,y=b.x,b.y
    for side in (-1,1):
        cx=side*radius*c-20*s
        base=-20*c-side*radius*s
        u=(x-cx)*side
        v=y-15
        r=np.hypot((u+.07*v)/(12-4*side*s),v/30)
        z=base+5*(1-r*r)+3*g(r-.79,.13)-3*g(r-.36,.21)+2*g(u+.26*v,2)
        if p["identity"].get("lightRig"):
            # Extend the lobe back beneath the mandibular hinge.
            q=u+.21*v
            r=np.hypot(q/(12-3*side*s),v/27)
            z=base+3+4*(1-r*r)+2.6*g(r-.8,.13)-4*g(r-.4,.25)+1.8*g(q+.23*v,2)
        b.put(r<1,z,p['skin'],.42,2,SKIN)
        if p["identity"].get("lightRig"):u+=2
        hoop=np.hypot((u+3)/(9-4*side*s),(y-55)/18)
        dist=np.minimum(abs(hoop-1)*13,np.hypot(u+3,y-38)-2.2)
        b.put(dist<1.18,base+8+np.sqrt(np.maximum(0,1.4-dist**2)),[241,169,59],.22,0,GOLD)
    if p["identity"].get("lightRig"):
        from .paint import coils,turban
        coils(b,radius,s,c)
        turban(b,p,radius,yaw)
        return b
    if hasattr(b,"paint"):
        from .paint import ribbons
        ribbons(b,radius,s,c)
    else:curls(b,radius,s,c)
    band(b,p,radius,yaw)
    return b

def curls(b,R,s,c):
    rng=np.random.default_rng(348)
    k=b.k
    for side in (-1,1):
        x0=side*R*c-6*s
        patch=np.hypot((b.x-x0)/7.5,(b.y+39)/33)
        b.put(patch<1,-side*R*s+12-6*patch,[72,65,59],.7,0,HAIR)
        for j in range(105):
            f=rng.uniform()
            angle=side*(1.39-.78*(1-f)**4+rng.normal(0,.135))
            x=(R+2)*np.sin(angle)
            z=68*np.cos(angle)-7
            cx=x*c+z*s
            cy=-75+71*f+rng.normal(0,2)
            depth=z*c-x*s+5
            radius=rng.uniform(2,5)
            fly=j%18==0
            if fly:radius*=1.55
            m=int((radius+4)*k)
            i,l=round((cy+170)*k),round((cx+110)*k)
            reg=np.s_[i-m:i+m,l-m:l+m]
            u=b.x[:,reg[1]]-cx
            v=b.y[reg[0]]-cy
            rho=np.hypot(u,v)
            angle=np.arctan2(v,u)+j
            d=(rho+.31*angle+1)%1.948-1
            thick=.33 if fly else .95
            fiber=np.sqrt(np.maximum(0,thick**2-d*d))
            tint=rng.uniform(.44,.91)*(.46+.54*sat(rho/radius))
            albedo=tint[...,None]*np.array([198,191,180],'f')
            b.put((rho<radius)&(abs(d)<thick),depth+fiber*.8-.14*rho**2,
                  albedo,.56,0,HAIR,region=reg)

def band_coordinates(b,R,yaw):
    u=R*(np.arcsin(np.clip(b.x/R,-1,1))-yaw)
    return u,b.y+62-.0025*b.x*b.x+.087*u+3*np.sin(u*.044)

def band(b,p,R,yaw):
    x,y=b.x,b.y
    R+=14
    z=np.sqrt(np.maximum(0,R*R-x*x))
    u,hem=band_coordinates(b,R,yaw)
    a=u+48
    v=hem+24
    top=-63+9*np.sin(.033*u+.6)+.0016*u*u
    extent=np.hypot(x/R,(y+84)/62)
    mask=(hem<=0)&(hem>top)&(extent<1.03)
    fold=0
    for i in range(4):
        t=v-(i-1.5)*(6+.115*abs(a))+6*np.sin(.032*a+.37*i)
        fold+=4*g(t,5)-2.3*g(t+5,2)
    depth=z+1+fold-15*extent**4+3.5*g(hem+1.8,1.4)
    rgb,_=textile(u+.3*hem+fold,hem+fold*.9+4*np.sin(a*.05),p,False)
    b.put(mask,depth,rgb*np.where(hem[...,None]>-3.5,.75,1),.79,0,COTTON)
    # Twisted loops gather at the front-left temple.
    for dx,dy,rx,ry,tilt in [(-11,-10,20,11,.85),(9,-9,16,10,-.92),(0,2,11,14,.33)]:
        X=a-dx
        Y=v-dy
        U=X*np.cos(tilt)+Y*np.sin(tilt)
        V=Y*np.cos(tilt)-X*np.sin(tilt)
        q=(U/rx)**2+(V/ry)**2
        z0=z+6+14*np.sqrt(sat(1-q))+2*np.cos(V*.67)
        rgb,_=textile(U,V+.03*U**2,p,False)
        b.put(q<1,z0,rgb,.79,0,COTTON)
