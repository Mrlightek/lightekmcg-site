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
    lit=p['identity'].get('lightRig')
    if lit:
        b.polish=np.zeros_like(b.z)
        b.polish[reg]=project(.7*g(n+3,6)*g(y-26,3.1)+.42*g(U+16,14)*g(V+29,6)+.53*g(abs(U)-42,9)*g(V-20,4))
        b.cool=np.zeros_like(b.z)
        b.cool[reg]=project(g(ey-10,4)*g(eye,13))
    def paint(mask,color):
        alpha=project(sat(mask))
        if lit:alpha*=np.isfinite(depth)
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
    if lit:line(.21*p['age']*g(V+47+.004*U**2,.84)*g(U+8,11))
    line(.29*g(upper+6,1.05)*g(h,.8))
    line(.47*p["age"]*g(bag-.7,1.03)*g(eye,11))
    for slope in (-.31,.12,.51):
        line((.46+.42*m['squint'])*p['age']*g(ey-1-(eye-18)*slope,.64)*g(eye-24,3.9))
    warm=p['identity'].get('lightRig')
    fold=abs(U)-30+.026*(V-47)**2
    if warm:
        line(p['age']*(.22+.22*m['zygomaticus'])*g(fold,1.85)*g(V-46,10))
    else:line(p['age']*(.4+.41*m['zygomaticus'])*g(fold,1.1)*g(V-46,9))
    line(.87*g(naris,.94))
    # Filled lips with a fine contact line and curved reflection.
    shine=g(v-gap-4.3,1.1)*g(U+5,9)
    if warm:shine+=.49*g(v-gap-4,1.4)*g(U+3,11)
    f=smooth((v-gap+1)/2)
    paint(lip,(126+48*f+49*shine,48+21*f+57*shine,47+21*f+49*shine))
    if warm:
        paint(.74*smooth((1.02-abs(u))*13)*smooth(.86+gap*.3-abs(v-gap*.5)),(47,17,18))
    else:line(smooth((1.02-abs(u))*13)*smooth(1.05+gap*.36-abs(v-gap*.5)))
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
    from .light import VERANDA
    rig=VERANDA if p["identity"].get("lightRig") else None
    L=np.array([-.49,-.47,.735],'f')
    if rig:L=np.asarray(rig.key,"f")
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
    if rig:
        key,rim,bounce=rig.fields(x,y,z)
        rgb=col*(.92+.08*np.asarray(rig.warm))+bounce+rim[...,None]*rig.gold+(half**60)[...,None]*[15,10,7]
    skin=b.id==SKIN
    ear=skin&(b.th==2)
    blush=np.where(ear,.84,b.blush)
    rgb+=blush[...,None]*[9,-7,-5]
    neck=skin&(b.y>=83)
    rgb[neck]=(.52*rgb[neck]+.48*np.array([126,65,43]))
    for ypos in (97,104):
        rgb*=1-(.19*p["age"]*neck*g(b.y-ypos+.006*b.x**2,.81))[...,None]
    if rig:
        # Occlusion masks projected paint at the ear and the cloth boundary.
        bcover=np.where(ear,0,b.cover)
        rgb+=b.polish[...,None]*[29,19,12]+b.cool[...,None]*[-8,-3,6]
        rgb+=blush[...,None]*[4,-1,-2]
        # Retain the warm core hue under cool skylight.
        rgb[...,1]+=3*skin*sat((.73-t)/.26)
        from .deferred import band_coordinates
        _,hem=band_coordinates(b,p['identity']['width'][4]+15,np.radians(p['turn']))
        shadow=g(hem-1,5.2)*skin*(hem>=0)
        rgb*=1-shadow[...,None]*[.15,.21,.24]
        rgb=rgb*(1-bcover[...,None])+b.ink*(~ear)[...,None]
    else:rgb=rgb*(1-b.cover[...,None])+b.ink
    # Keep pigment contrast stable as the face turns into shade.
    rgb*=1-(.14*(1-t)*(bcover if rig else b.cover))[...,None]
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
        if rig and mat==HAIR:
            light=sat(t[mask,None]+.12*shine[mask,None])
            silver=[110,105,125]+light*[128,127,100]
            dark=g(hem[mask],7)
            rgb[mask]=silver*(b.A[mask,0:1]/218)*(1-.45*dark[:,None])+rim[mask,None]*[42,26,14]+[6,2,0]
        if rig and mat==COTTON:
            rgb[mask]=b.A[mask]*(.44+.65*t[mask,None])+shine[mask,None]*[32,45,52]+rim[mask,None]*[67,34,12]
        if rig:rgb[mask]+=bounce[mask]*.65
    return Image.fromarray(np.dstack((np.clip(rgb,0,255),alpha)).astype('uint8'))

def ribbons(b,R,s,c):
    # Layered silver locks, each swept along a different curved parting.
    # Anchor every lock below the wound band. Depth alone is ambiguous at
    # grazing angles because we only store the visible sheet of the cloth.
    from .deferred import band_coordinates
    _,hem=band_coordinates(b,R+14,np.arctan2(s,c))
    for side in (-1,1):
        for j in range(10):
            angle=side*(1.20+.065*j) if b.paint["identity"].get("lightRig") else side*(1.03+.079*j)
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

def coils(b,R,s,c):
    """Temple hair follows the skull, ending in curved rolls clear of the eyes."""
    from .deferred import band_coordinates
    _,hem=band_coordinates(b,R+14,np.arctan2(s,c))
    y=b.y
    for side in (-1,1):
        # Shadowed roots at the hairline.
        a=side*b.x-R*c
        root=np.hypot((a+4)/13,(y+39)/40)
        b.put((root<1)&(hem>0),-side*R*s+19-8*root,[89,81,91],.64,0,HAIR)
        for j in range(6):
            phase=.86*j
            theta=side*(1.24+j*.078)
            X=R*np.sin(theta)
            Z=R*np.cos(theta)-4
            end=-6+6*np.sin(phase)-j
            f=sat((y+74)/(end+74))
            bend=6*np.sin(9*f+phase)+2.2*np.sin(16*f+.48*j)
            cx=X*c+Z*s+side*(bend+2)
            width=6.1+1.8*np.cos(phase)
            u=(b.x-cx)/width
            v=np.maximum(0,y-end)/width
            q=u*u+v*v
            z=Z*c-X*s+9+width*np.sqrt(sat(1-q))
            strand=.87+.07*np.cos(11*u+f)+.035*np.sin(23*u)
            b.put((q<1)&(hem>0)&(y>-76),z,(strand*(1-.4*g(hem,5)))[...,None]*[221,221,232],.53,0,HAIR)
            if j%2==0:
                # Rolled ends with an offset centre and recessed inner turn.
                du=u+.53
                dv=(y-end)/width+.3
                rho=np.hypot(du,dv)
                arc=rho-.64-.12*np.sin(np.arctan2(dv,du))
                b.put((abs(arc)<.45)&(hem>0),Z*c-X*s+14+2*g(arc,.28),
                      [191,188,209],.53,0,HAIR)
            if j not in (1,4):continue
            fly=u+1.12+.37*np.sin(f*11+j)
            b.put((abs(fly)<.14)&(hem>0)&(y<end)&(y>-70),z+.4,[213,202,192],.6,0,HAIR)

def turban(b,p,R,yaw):
    from .portrait import textile
    from .deferred import band_coordinates
    x,y=b.x,b.y
    R+=14
    u,hem=band_coordinates(b,R,yaw)
    a=u+45
    v=hem+24
    # The outer turn rolls around the upper cranium.
    q=(x/R)**2+((y+80+.06*x+2.8*np.sin(u*.052))/56)**2
    z=R*np.sqrt(sat(1-q))
    fold=np.zeros_like(q)
    for j in range(4):
        d=v-(j-1.45)*(5+.14*abs(a))+7*np.sin(a*.028+j*.43)
        fold+=4.7*g(d,5.6)-2.9*g(d+5,2)
    def cotton(U,V):
        rgb,_=textile(U/.60,V/.60,p,False)
        return rgb*.82+np.array(p['cloth'])*.18
    cloth=cotton(u+.23*hem+.67*fold,hem+1.18*fold+4*np.sin(.049*a))
    b.put((q<1)&(hem<=0),z+5+fold+3.6*g(hem+1.8,1.15),
          cloth*np.where(hem[...,None]>-3.6,.74,1),.88,0,COTTON)
    # Folded tail at the tie and a loop with a visible hollow.
    shade=g(a-1,18)*g(v+2,12)
    b.A[b.id==COTTON]*=(1-.46*shade[b.id==COTTON,None])
    for side in (-1,1):
        U=(side*a*.85+.52*v)
        V=(.85*v-.52*side*a)
        if side<0:
            width=7+.19*U
            d=V-3*np.sin(U*.23)
            mask=(U>0)&(U<34-.47*abs(d))&(abs(d)<width)
            b.put(mask,z+15+3*np.cos(d*.38)-.14*U,cotton(U,d+np.sin(d*.38))*(.87+.66*g(d+3,3))[...,None],.85,0,COTTON)
        else:
            U=a-13
            V=v+12+.45*U
            radius=np.hypot(U/20,V/13)
            angle=np.arctan2(V/10,U/17)
            depth=z+14+5*np.cos(angle)+5*g(radius-.72,.24)
            b.put((radius<1.16)&(radius>.36),depth,cotton(angle*13,radius*18)*(.64+1.03*g(radius-.84,.19))[...,None],.86,0,COTTON)
    U=a+.35*v
    V=v-.35*a
    q=(U/8)**2+(V/12)**2
    b.put(q<1,z+22+7*np.sqrt(sat(1-q))+2*np.cos(.55*V+.25*U),
          cotton(U+.35*V,V+2*np.sin(U*.27))*(.83+.84*g(U+2,3))[...,None],.87,0,COTTON)
