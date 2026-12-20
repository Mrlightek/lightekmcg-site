"""The veranda lighting preset shared by all authored character surfaces."""
from dataclasses import dataclass
import numpy as np
from PIL import Image

@dataclass(frozen=True)
class LightRig:
    key: tuple=(-.49,-.47,.735)
    warm: tuple=(1.,.96,.90)
    fill: tuple=(.82,-.1,.56)
    cool: tuple=(.16,.2,.27)
    edge: tuple=(-.93,-.32,-.16)
    gold: tuple=(194,102,43)
    # Midpoint of the teal canopy and deep sea in the veranda background.
    sea: tuple=(17,51,55)
    canopy: tuple=(47,83,75)

    def fields(self,x,y,z):
        def dot(light):
            return np.clip(x*light[0]+y*light[1]+z*light[2],0,1)
        key=dot(self.key)
        fill=dot(self.fill)
        rim=dot(self.edge)**2*np.clip(1-z,0,1)**.65
        bounce=(np.array(self.sea,'f')+self.canopy)*.09
        ambient=(1-key[...,None])*(bounce+fill[...,None]*np.array(self.cool,'f')*39)
        return key,rim,ambient

    def surface(self,image,box,layer,scale,nx,ny,nz):
        x,y,r,b=box
        U=np.arange(x,r,dtype='f')[None,:]/scale
        V=np.arange(y,b,dtype='f')[:,None]/scale
        a=np.array(image.crop(box))
        name=layer['id']
        if name=='body':
            # Sloping deltoids and two shallow folds across the bodice.
            D=abs(U-424)
            plane=V-554-.37*(D-90)
            nx=nx+.32*np.sign(U-424)*np.exp(-((D-135)/53)**2)
            ny=ny-.64*np.exp(-(plane/34)**2)
            for level in (662,708):
                d=(V-level+.003*(D-85)**2)/10
                ny+=.42*d*np.exp(-d*d)*np.exp(-((D-112)/54)**2)
            norm=np.sqrt(nx*nx+ny*ny+nz*nz)
            nx,ny,nz=nx/norm,ny/norm,nz/norm
        if name in ('arm_l','arm_r','skirt'):
            if name=='skirt':
                # Long pleats fan out from the waistband.
                u=(U-420)/(1+.00095*(V-855))
                nx=nx+.31*np.sin(.107*u)+.16*np.sin(.19*u+.006*V)
                ny=ny+.39*np.exp(-((V-875)/22)**2)
            else:
                side=-1 if name=='arm_l' else 1
                u=side*(U-424)-155-.21*(V-628)
                sleeve=np.clip((776-V)/25,0,1)
                nx=nx+.56*side*np.tanh(u/43)*sleeve
                ny=ny-.65*np.exp(-((V-603-.28*u)/38)**2)
                for level in (635,698,730):
                    d=(V-level+.31*u+.004*u*u)/10
                    ny+=.71*d*np.exp(-d*d)*sleeve
            norm=np.sqrt(nx*nx+ny*ny+nz*nz)
            nx,ny,nz=nx/norm,ny/norm,nz/norm
        key,rim,ambient=self.fields(nx,ny,nz)
        rgb=a[:,:,:3].astype('f')
        power=.52+.66*key[...,None]*np.array(self.warm,'f')
        lit=rgb*power+ambient+rim[...,None]*self.gold
        if name in ('arm_l','arm_r','body','skirt'):
            cloth=(rgb[...,1]>rgb[...,0]*1.02)
            lit[cloth]+=((key[cloth]-.6)*.53)[:,None]*rgb[cloth]
            lit[cloth]+=np.clip(-.26*nx-.25*ny+.93*nz,0,1)[cloth,None]**20*[11,17,14]
        if name=='neck':
            # One pigment field spans the throat and exposed chest.
            dist=V-546+.007*(U-427)**2
            falloff=np.clip(1-dist/18,0,1)
            lit=lit*(1-.29*falloff[...,None])+falloff[...,None]*[12,4,1]
            lit*=1-.09*np.exp(-((dist-17)/1.6)**2)[...,None]
        if name=='body':
            for s in layer['shapes']:
                if not s['id'].startswith('sprig') or not isinstance(s.get('fill'),dict):continue
                cx,cy,rx,ry=s['fill']['coords']
                sl=np.s_[max(0,int((cy-ry)*scale)-y):int((cy+ry)*scale)-y+1,
                         max(0,int((cx-rx)*scale)-x):int((cx+rx)*scale)-x+1]
                u=(U[:,sl[1]]-cx)/rx
                v=(V[sl[0]]-cy)/ry
                q=u*u+v*v
                w=np.sqrt(np.clip(1-q,0,1))
                diffuse,edge,sky=self.fields(u,v,w)
                glint=np.clip(-.265*u-.255*v+.93*w,0,1)**31
                gold=rgb[sl]*(.48+.54*diffuse[...,None])+sky+glint[...,None]*[124,124,117]
                lit[sl]=np.where((q<=1)[...,None],gold,lit[sl])
        a[:,:,:3]=np.clip(lit,0,255)
        image.paste(Image.fromarray(a),(x,y))
        return image

VERANDA=LightRig()

def for_document(doc):
    if any(l.get('loft',{}).get('identity',{}).get('lightRig')=='veranda' for l in doc['surfaces']):
        return VERANDA
