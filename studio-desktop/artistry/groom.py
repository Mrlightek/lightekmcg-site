"""Closed, tapered ribbon sections on the scalp. Angles run from nose to nape."""
import numpy as np
from PIL import Image
from .volume import grid

def groom(m):
    # Density is achromatic. Light and the material response provide the tint.
    rng=np.random.default_rng(1971)
    v,u=np.mgrid[0:1:160j,0:1:256j]
    fibre=u+.006*np.sin(7*v+3*u)+.002*np.sin(14*v+19*u)
    density=.93+.032*np.sin(91*fibre)+.025*np.cos(162*fibre)+.018*np.sin(232*fibre)
    alpha=np.clip(density*255,0,255).astype('uint8')
    tex=Image.new('RGBA',(256,160),(249,249,249,255))
    tex.putalpha(Image.fromarray(alpha))
    def ribbons(name,bone,spec):
        pts=[];uv=[];faces=[]
        for angle,start,end,radius,width,phase in spec:
            s=np.linspace(0,1,19)[:,None]
            t=np.linspace(0,2*np.pi,9)[None,:]
            sway=12*np.sin(6.7*s+phase)+5*np.sin(11*s+phase*.67)
            hook=np.clip((s-.58)/.42,0,1)*np.pi*1.43
            sway+=8*np.sin(hook)
            a=angle+sway/radius
            y=start+(end-start)*s-17*s**7
            a+=5*(1-np.cos(hook))/radius
            r=radius+10*np.sin(s*6+phase)+8*np.sin(np.pi*s)-22*s**7+8*np.sin(hook)
            if 'Temple' in name:
                r+=10*s**2
                a-=np.sign(angle)*.02*s
            w=width*(.68+.32*np.sin(3*s))*np.sqrt(np.maximum(.0006,1-s**5))
            twist=.48*np.sin(s*7+phase)
            along=w*(np.cos(t)*np.cos(twist)-.59*np.sin(t)*np.sin(twist))
            out=w*(np.cos(t)*np.sin(twist)+.59*np.sin(t)*np.cos(twist))
            x=525+(r+out)*np.sin(a)+along*np.cos(a)
            z=(r+out)*np.cos(a)-along*np.sin(a)
            faces.extend(grid(len(s),t.size)+len(pts))
            pts.extend(np.stack(np.broadcast_arrays(x,y,z),-1).reshape(-1,3))
            uv.extend(np.stack(np.broadcast_arrays(t/(2*np.pi),s),-1).reshape(-1,2))
        m.mesh(name,np.array(pts),faces,np.array(uv),tex,[bone])
    for side,sign in [('R',-1),('L',1)]:
        ribbons('Temple '+side,'Temple.'+side,[(sign*a+(0.08 if sign>0 else 0),182+18*sign,tip+14*sign,rad,w,p)
          for a,tip,rad,w,p in [(.81,321,201,29,.2),(1.03,344,192,31,.7),(1.22,316,183,33,1.2),(1.39,292,176,24,2)]])
    for j,angles in enumerate(np.array_split(np.linspace(1.65,4.63,16),4)):
        ribbons('Nape '+str(j),'Head',[(a,188,429-55*(1+np.cos(a))+rng.uniform(-17,22),
            187-12*np.sin(a)**2,rng.uniform(31,38),rng.uniform(-1.4,1.4)) for a in angles])
    # Skull-following dark undercoat, leaving the face and ear lobes exposed.
    t=np.linspace(.78,2*np.pi-.78,45)[None,:]
    h=np.linspace(0,1,9)[:,None]
    y=172+h*(205-27*np.cos(t))
    r=184+6*np.sin(np.pi*h)-47*h**4-12*np.sin(t)**2
    P=np.stack((525+r*np.sin(t),y,r*np.cos(t)),-1).reshape(-1,3)
    m.mesh('Scalp',P,grid(len(h),t.size),np.zeros((len(P),2)),Image.new('RGB',(4,4),(68,56,55)),['Head'])
