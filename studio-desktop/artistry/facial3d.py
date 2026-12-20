"""Articulated surfaces in the same coordinates as the head loft."""
import numpy as np
from PIL import Image
from .volume import grid,bell

def sculpt(model,rows,form,express):
    table=np.array(rows).T
    def surface(x,y):
        l,r,z,d=[np.interp(y,table[0],a) for a in table[1:]]
        k=np.sqrt(np.maximum(0,1-((2*x-l-r)/(r-l))**2))
        return z+d*k+form(x,y)*k**.55

    def strip(label,x,y,offset,joint,states,tint=None):
        x,y=np.broadcast_arrays(x,y)
        def cloud(x,y,offset):
            return np.stack((x,y,surface(x,y)+offset),-1).reshape(-1,3)
        p=cloud(x,y,offset)
        changes={key:(model.world(cloud(*value))-model.world(p))/model.scale for key,value in states.items()}
        if label.startswith('Lip'):
            changes.update({key:delta for key,delta in express(p).items() if 'smile' in key.lower()})
        lo=p[:,:2].min(0).astype(int)-2
        hi=p[:,:2].max(0).astype(int)+3
        tex=model.im.crop((*lo,*hi))
        if tint:tex=Image.new('RGB',tex.size,tint)
        uv=(p[:,:2]-lo)/(hi-lo)
        if label.startswith('Lash'):
            # Only the last row carries the lashes. Keep its width constant.
            u,v=np.meshgrid(np.linspace(0,1,x.shape[1]),np.linspace(0,1,x.shape[0]))
            uv=np.stack([u,v],-1).reshape(-1,2)
            t,h=np.meshgrid(np.linspace(-1,1,152),np.linspace(0,1,42))
            tone=[183,89,51] if label.endswith('R') else [139,64,37]
            skin=tone*(1-.22*h+.17*np.cos(t*3))[...,None]
            ink=np.clip(58*(h-.826+.097*np.cos(t*3)),0,1)
            tex=Image.fromarray((skin*(1-ink[...,None])+[34,10,10]*ink[...,None]).astype('uint8'))
        model.mesh(label,p,grid(*x.shape),uv,tex,[joint],targets=changes)
    # Shared border vertices keep the iris and sclera together at every gaze.
    for side,left,right,cy,slope,ix in [('R',445,535,328,.245,487),('L',580,656,344,.04,614)]:
        joint='Eye.'+side
        model.joint(joint,'Head',(ix,cy,float(surface(ix,cy))-20))
        def eye(a,b,blink=0,gaze=0,up=0,cheek=0):
            t=np.linspace(0.,1.,10)[None,:]
            v=np.linspace(0.,1.,9)[:,None]
            x=a+(b-a)*t
            edge=np.minimum(1,np.minimum(x-left,right-x)/17)
            x=x+gaze*edge
            u=2*(x-left)/(right-left)-1
            arc=np.maximum(0,1-u*u)**.77
            top=cy+slope*(x-ix)-16*arc
            low=cy+slope*(x-ix)+(13-2.7*cheek)*arc
            y=top+(low-top)*(v+blink*(.84-v)*.996)-up*4*v*(1-v)*arc
            offset=2.2+5*arc*(1-u*u)*(1-blink)
            return np.broadcast_arrays(x,y,offset)
        for label,a,b in [('Inner',left,ix-19),('Iris',ix-19,ix+19),('Outer',ix+19,right)]:
            states={'Cheek lift':eye(a,b,cheek=1),'Lid '+side:eye(a,b,1),'Look out '+side:eye(a,b,gaze=6 if side=='L' else -6),
                    'Look in '+side:eye(a,b,gaze=-6 if side=='L' else 6),'Look up '+side:eye(a,b,up=4)}
            strip(label+' '+side,*eye(a,b),joint,states)
        x=np.linspace(left,right,25)[None,:]
        u=2*(x-left)/(right-left)-1
        arc=np.maximum(0,1-u*u)**.77
        top=cy+slope*(x-ix)-16*arc
        v=np.linspace(0,1,6)[:,None]
        def lid(b):
            return np.broadcast_arrays(x,top-8*(1-v)+b*np.minimum(1,1.25*v)*24.4*arc,3+4.8*arc+v)
        strip('Lash '+side,*lid(0),'Head',{'Lid '+side:lid(1)})
    # The inner surface remains recessed between two independently moving lips.
    x=np.linspace(474,607,31)[None,:]
    u=(x-540)/67
    w=np.maximum(0,1-u*u)
    seam=442+.125*(x-540)-20*u*u
    v=np.linspace(0,1,7)[:,None]
    def lip(which,opened):
        if which=='upper':
            y=seam-(1-v)*(17+3*np.cos(u*10))*w-2*opened*w
        elif which=='lower':
            y=seam+21*v*w+opened*14*w
        else:
            y=seam+(v-.5)*w+opened*(16*v-2)*w
        z=1.8 if which=='inside' else 3.7+3*np.sin(v*np.pi)*w
        return np.broadcast_arrays(x,y,z)
    for name in ['inside','upper','lower']:
        strip('Lip '+name,*lip(name,0),'Head',{'Jaw open':lip(name,1)},(75,19,25) if name=='inside' else None)

def piercing(side):
    return np.array([359 if side=='R' else 688,379 if side=='R' else 394,54.])

def pinna(m,side):
    # Local forward, down and outward axes. The bore is the origin so a
    # swinging hoop and its lobe always share a pivot.
    sign=-1 if side=='R' else 1
    axis=np.array([sign*.82,0,np.sqrt(1-.82**2)])
    across=np.array([-sign*axis[2],0,.82])
    down=np.array([0,1,0])
    center=piercing(side)
    t=np.linspace(0,2*np.pi,29)[None,:]
    rows=[]; coords=[]
    def anatomy(u,y):
        # A gently branching antihelix, a shallow shell and a forward tragus.
        curve=-8-.23*(y+28)+.011*(y+29)**2
        ridge=bell(u-curve,3.6)*bell(y+34,13)
        fork=bell(u+3+.76*(y+37),3.2)*bell(y+44,6)
        hollow=bell(u-3,7)*bell(y+22,9)
        tragus=bell(u-11,4)*bell(y+18,5)
        return ridge,fork,hollow,tragus

    # Walk from the inside of the piercing, around the soft folded rim and
    # into the broad root behind the jaw. The lobe narrows below the notch.
    profile=[(0,-5),(0,5),(.07,7),(.16,8),(.25,8),(.34,8),(.43,8),
             (.52,8),(.60,8),(.68,8),(.76,8),(.83,8),(.90,8),(.96,8),
             (1,6),(1,3),(.94,-4),(.77,-18),(.48,-24),(.14,-12),(0,-5)]
    for f,depth in profile:
        h=np.sin(t)
        y=(1-f)*2.1*h+f*(39*h-28)
        u=(1-f)*2.1*np.cos(t)+f*(24-5*h-3*h*h)*np.cos(t)
        # The notch above the lobe faces the cheek.
        z=u+.29*y-5*bell(y+9,5)*np.clip(u/10,0,1)
        z+=2*bell(y+38,12)*np.clip(u/14,0,1)
        ridge,fork,hollow,tragus=anatomy(u,y)
        upper=np.clip(-y/17,0,1)
        radial=np.hypot(u/(24-5*(y+28)/39-3*((y+28)/39)**2),(y+28)/39)
        curl=bell(radial-.89,.085)*upper
        relief=depth+np.clip(depth/6,0,1)*(6*ridge+3*fork-5*hollow+7*tragus+4*curl)
        # Inner edge sinks into the temple, outer edge rolls back.
        relief-=np.clip((u-8)/14,0,1)*10*upper
        relief-=2.6*bell(y+31,24)*f
        relief*=1-.45*np.clip(y/10,0,1)**2
        # Round the medial lobe where the ear joins the jaw.
        relief+=max(0,-depth-5)*bell(y,12)*.49
        # Keep the inner channel circular through the full depth of the lobe.
        if f==0:
            z=u
            relief=np.full_like(u,depth)
        rows.append(center+z.T*across+y.T*down+relief.T*axis)
        coords.append(np.stack(((u[0]+32)/64,(y[0]+72)/88),-1))
    v,u=np.mgrid[-72:16:.375,-32:32:.375]
    ridge,fork,hollow,tragus=anatomy(u,v)
    ao=(1-.28*hollow-.29*bell(u-3,4)*bell(v+22,6)
        -.37*bell(np.hypot(v,u),3)+.17*ridge+.11*tragus+.09*fork-.16*bell(u+14,2.8)*bell(v+37,14))
    color=ao[...,None]*[154,73,44]
    p=np.vstack(rows)
    faces=grid(len(rows),t.size)
    if sign<0:faces=faces[:,::-1]
    m.mesh('Ear '+side,p,faces,np.vstack(coords),
        Image.fromarray(color.astype('uint8')),['Head'])
    # Centerline crosses the bore at t=0. Constant 2.5 mm wire section.
    t=np.linspace(0,2*np.pi,49)[:,None]
    a=np.linspace(0,2*np.pi,9)[None,:]
    # Small outward cant clears the jaw while preserving the bore tangent.
    drop=43*down+np.array([sign*7,0,-5])
    spine=center+26*np.sin(t)*axis+(1-np.cos(t))*drop
    tangent=26*np.cos(t)*axis+np.sin(t)*drop
    normal=np.cross(axis,drop)
    normal/=np.linalg.norm(normal)
    lateral=np.cross(tangent,normal)
    lateral/=np.linalg.norm(lateral,axis=1,keepdims=True)
    ring=spine[:,None,:]+(.00125/m.scale)*(lateral[:,None,:]*np.cos(a)[...,None]+normal*np.sin(a)[...,None])
    uv=np.stack(np.broadcast_arrays(a/(2*np.pi),t/(2*np.pi)),-1).reshape(-1,2)
    y,x=np.mgrid[0:1:128j,0:1:32j]
    shine=.85+.15*np.cos(6.28*x)
    shade=1-.55*np.exp(-(np.minimum(y,1-y)/.036)**2)
    tex=Image.fromarray(((shine*shade)[...,None]*[248,175,55]).astype('uint8'))
    m.mesh('Hoop '+side,ring.reshape(-1,3),grid(len(t),a.size),uv,tex,['Hoop.'+side],metal=True)

def beading(m,rows,form,bind):
    table=np.array(rows).T
    centers=[]
    for i in range(11):
        centers.extend([(389+12.3*i,571+6.38*i,6.1),(390+12.3*i,587+6.36*i,6.1),
                        (653-8.1*i,567+6.8*i,5.1),(658-8.2*i,582+6.85*i,5.1)])
    centers.extend([(551,658,8),(549,707,8),(549,764,8)])
    points=[]
    faces=[]
    for i,(x,y,r) in enumerate(centers):
        l,h,z,d=[np.interp(y,table[0],k) for k in table[1:]]
        c=np.sqrt(1-((2*x-h-l)/(h-l))**2)
        z+=d*c+form(x,y)*c**.55+2
        t=np.linspace(0,2*np.pi,7)[None,:]
        a=np.linspace(.002,np.pi-.002,5)[:,None]
        ring=np.stack(np.broadcast_arrays(x+r*np.cos(t)*np.sin(a),y+r*np.sin(t)*np.sin(a),z+r*np.cos(a)),-1)
        points.extend(ring.reshape(-1,3))
        faces.extend(grid(len(a),t.size)[:,::-1]+i*ring.size//3)
    points=np.array(points)
    bones,weights=bind(points)
    m.mesh('Gold beadwork',points,faces,(points[:,:2]-[373,550])/[300,231],
           m.im.crop((373,550,673,781)),bones,weights,metal=True)
