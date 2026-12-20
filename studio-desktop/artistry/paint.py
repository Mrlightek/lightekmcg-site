"""Graphic portrait pigments in material coordinates and shared screen-space light."""
import colorsys
import numpy as np
from PIL import Image
from .portrait import g,sat,smooth
from .tissue import visible_rows,blur
from .deferred import Buffer,SKIN,EYE,COTTON,HAIR,GOLD

def raster(p,k,target,top,bottom,depth_out,clay,X,Z,width,nx,ny,nz,
           x,y,U,V,eye,ey,h,upper,lower,arch,bag,naris,n,u,v,lip,gap,m):
    b=target or Buffer(k)
    b.paint=p
    reg=np.s_[round((170+top)*k):round((170+bottom)*k),10*k:210*k]
    depth,project=visible_rows(X,Z,b.x[0,10*k:210*k])
    depth[width[:,0]<=0]=-np.inf
    if depth_out is not None:depth_out[:]=depth
    window=smooth(upper*2)*smooth(-lower*2)*smooth((1-abs(h))*18)
    eyes=project(window)>.5
    normal=np.stack([project(a) for a in (nx,ny,nz)],-1)
    b.put(np.isfinite(depth),depth,p['skin'],np.where(eyes,.15,.47),
          np.where(eyes,0,5),np.where(eyes,EYE,SKIN),normal,reg)
    # INK
    # Store painted accents separately so they don't get scattered into skin.
    b.ink=np.zeros_like(b.A)
    b.cover=np.zeros_like(b.z)
    b.blush=np.zeros_like(b.z)
    b.blush[reg]=project(g(abs(U)-41,16)*g(V-23,11)+.76*g(n,13)*g(y-27,6))
    def paint(mask,color):
        alpha=project(sat(mask))
        for i,val in enumerate(color):
            src=project(val) if np.ndim(val) else val
            b.ink[reg][...,i]+=alpha*(src-b.ink[reg][...,i])
        b.cover[reg]+=alpha*(1-b.cover[reg])
    def line(mask):paint(mask,(59,21,21))
    # Swept arches with a tapered tail, restrained age curves and lid folds.
    bw=2.25*sat(1-((eye+4)/24)**2)**.62
    paint(.78*smooth((bw-abs(arch)+.85)/1.65)*smooth((eye+19)*.22),(61,35,30))
    for j in range(2):
        line(.26*p['age']*g(V+36+j*6+.0027*U**2+.65*np.cos(U*.12+j),.8)*g(U,23))
    line(.29*g(upper+6,1.05)*g(h,.8))
    line(.47*p["age"]*g(bag-.7,1.03)*g(eye,11))
    for slope in (-.31,.12,.51):
        line((.46+.42*m['squint'])*p['age']*g(ey-1-(eye-18)*slope,.64)*g(eye-24,3.9))
    fold=abs(U)-30+.026*(V-47)**2
    line(p['age']*(.4+.41*m['zygomaticus'])*g(fold,1.1)*g(V-46,9))
    line(.87*g(naris,.94))
    # Filled lips with a fine contact line and curved reflection.
    shine=g(v-gap-4.3,1.1)*g(U+5,9)
    f=smooth((v-gap+1)/2)
    paint(lip,(126+48*f+49*shine,48+21*f+57*shine,47+21*f+49*shine))
    line(smooth((1.02-abs(u))*13)*smooth(1.05+gap*.36-abs(v-gap*.5)))
    line(.59*g(abs(u)-1,.065)*g(v,1.7))
    # Iris and paired window glints are attached to the gaze, including pitch.
    sx=eye*np.sign(x)-p['gaze']
    sy=ey+12*np.sin(np.radians(p['pitch']))+.8
    r=np.hypot(sx,sy)
    iris=smooth((9.1-r)*1.4)
    amber=smooth((r-3.9)*.7)*smooth((8.4-r)*.7)*smooth((sy+5)/10)
    shadow=.49+.51*smooth(upper/5)
    window_glint=smooth((1.9-((abs(sx+2.6))**4+(abs(sy+2.15)*1.18)**4)**.25)*1.55)
    pin=g(sx-2.1,.71)*g(sy+1.2,.71)
    paint(window,[(base+(dark+warm*amber-base)*iris)*shadow+248*(window_glint+pin)
                  for base,dark,warm in zip((248,227,201),(29,16,18),(136,71,26))])
    lash=smooth((1.08-abs(h))*12)*smooth(1.9+.65*h-abs(upper+.63))
    for i in range(4):
        along=eye-9-2*i
        taper=sat(1-along/6)
        lash=np.maximum(lash,smooth(along)*taper*smooth(1.8-abs(upper+1+along*(1.1-.14*i))))
    paint(lash,(35,15,16))
    line(.74*g(lower,.62)*smooth((1-abs(h))*9))
    if target is None:return b.light(clay).crop((10*k,reg[0].start,210*k,reg[0].stop))

def shade(b,clay):
    p=b.paint
    n=b.n/np.maximum(1e-6,np.linalg.norm(b.n,axis=2,keepdims=True))
    x,y,z=n.transpose(2,0,1)
    L=np.array([-.49,-.47,.735],'f')
    dot=n@L
    alpha=255*(b.id>0)
    if clay:
        grey=49+187*sat(dot)
        return Image.fromarray(np.dstack((grey,grey,grey,alpha)).astype('uint8'))
    t=sat((dot+.45)/1.45)*(.69+.31*b.visibility(L))
    t+=.53*g(t-.42,.17)*(blur(t,2*b.k)-t)
    # Filter the incidence over each skin island to keep the planes broad.
    weight=(b.id==SKIN).astype('f')
    t+=.6*weight*(blur(t*weight,b.k*2.5)/np.maximum(.01,blur(weight,b.k*2.5))-t)
    # Four HSV keys. Skin pigment re-centres the hue and value for each actor.
    hue,sat0,value=colorsys.rgb_to_hsv(*p['skin'])
    stops=[]
    for h,s,v in p['identity']['ramp']:
        stops.append(colorsys.hsv_to_rgb((h/360+hue-.0506)%1,
                         min(1,s*.01*sat0/.64),min(255,v*2.13*value/139)))
    col=np.stack([np.interp(t,[0,.51,.88,1],channel) for channel in zip(*stops)],-1).astype('f')
    rim=sat(1-z)**2.5*smooth(.89*x-.43*y-.16*z)
    half=sat(-.265*x-.255*y+.93*z)
    bounce=(1-t)[...,None]*np.array([32,67,65],'f')*.18
    rgb=col+bounce+rim[...,None]*[156,81,30]+(half**60)[...,None]*[15,10,7]
    skin=b.id==SKIN
    ear=skin&(b.th==2)
    blush=np.where(ear,.84,b.blush)
    rgb+=blush[...,None]*[9,-7,-5]
    neck=skin&(b.y>=83)
    rgb[neck]=(.52*rgb[neck]+.48*np.array([126,65,43]))
    for ypos in (97,104):
        rgb*=1-(.19*p["age"]*neck*g(b.y-ypos+.006*b.x**2,.81))[...,None]
    rgb=rgb*(1-b.cover[...,None])+b.ink
    # Keep pigment contrast stable as the face turns into shade.
    rgb*=1-(.14*(1-t)*b.cover)[...,None]
    for mat in (COTTON,HAIR,GOLD):
        mask=b.id==mat
        if not mask.any():continue
        if mat==COTTON:
            shine=.62*g(y+.34,.18)*(.32+.68*sat(z))
            color=[90,142,147]
        elif mat==HAIR:
            shine=.55*g(x+.25,.32)*(.32+.68*sat(z))
            color=[114,100,86]
        else:
            shine=half**18+.78*g(y+.65,.13)
            color=[240,222,167]
        rgb[mask]=b.A[mask]*(.4+.78*t[mask,None])+shine[mask,None]*color+rim[mask,None]*[100,60,25]
    return Image.fromarray(np.dstack((np.clip(rgb,0,255),alpha)).astype('uint8'))

def ribbons(b,R,s,c):
    # Layered silver locks, each swept along a different curved parting.
    # Anchor every lock below the wound band. Depth alone is ambiguous at
    # grazing angles because we only store the visible sheet of the cloth.
    from .deferred import band_coordinates
    _,hem=band_coordinates(b,R+14,np.arctan2(s,c))
    for side in (-1,1):
        for j in range(10):
            angle=side*(1.03+.079*j)
            X=(R+1)*np.sin(angle)
            Z=70*np.cos(angle)-8
            start=-78+2*j
            f=(b.y-start)/(70+8*np.sin(2*j))
            wave=5*np.sin(9*f+.67*j)+4*np.sin(f*4)
            cx=(X+side*wave)*c+Z*s
            w=(7+2*np.cos(j))*np.sqrt(sat(1-f**6))
            u=(b.x-cx)/np.maximum(.1,w)
            depth=Z*c-X*s+6+4*np.sqrt(sat(1-u*u))+3*np.cos(6*f+j)
            strand=.84+.075*np.cos(10*u+f)+.04*np.cos(23*u)
            band=.54+.32*g(f-.57+.07*np.sin(j)+u*.08,.12)
            b.put((abs(u)<1)&(f>0)&(f<1)&(hem>0),depth,(strand*band)[...,None]*[181,174,171],.38,0,HAIR)
