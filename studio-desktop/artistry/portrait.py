"""Local lofted facial surface. Coordinates are in millimetres about the eye line."""
import numpy as np
from PIL import Image,ImageDraw
from math import sin,cos,radians

def sat(x):return np.clip(x,0,1)
def g(x,s):return np.exp(-.5*(x/s)**2)
def smooth(x):
    a=sat(x)
    return a*a*(3-2*a)
def curve(y,pairs):
    # Cubic Hermite sections with centered tangents
    t,v=np.array(pairs,dtype='f').T
    m=np.gradient(v,t)
    i=np.clip(np.searchsorted(t,y)-1,0,len(v)-2)
    span=t[i+1]-t[i]
    a=sat((y-t[i])/span)
    return v[i]+smooth(a)*(v[i+1]-v[i])+span*a*(1-a)*((1-a)*m[i]-a*m[i+1])

def face(p,k,top=-100,bottom=112,depth_out=None,clay=False):
    tissue=p.get("identity")
    yaw=radians(p['turn'])
    smile=p['smile']
    age=p['age']
    y=np.arange(round(top*k),round(bottom*k),dtype='f')[:,None]/k
    t=np.linspace(-2.3,2.3,round(400*k),dtype='f')[None,:]
    ct=np.cos(t)
    width=curve(y,[(-115,15),(-94,54),(-60,72),(-25,75),(-4,74),(18,77),(40,74),(63,69),(77,61),(90,45),(101,30),(106,18),(109,0)])
    if tissue:
        width=curve(y,list(zip((-115,-94,-60,-25,-4,18,40,63,77,90,101,106,109),tissue['width'])))
        width+=age*(3.8*g(y-69,14)-1.8*g(y+18,13))
        width*=np.sqrt(sat((109-y)/3))
    width+=p["jaw"]*g(y-72,18)*smooth((109-y)/9)
    x=width*np.sin(t)
    a=abs(x)
    side=np.tanh(x/4)
    front=smooth((ct-.05)*3)
    # Width and depth follow different jaw sections, allowing a forward chin.
    base=curve(y,[(-110,25),(-70,78),(-40,85),(-18,83),(0,79),(22,82),(45,81),(70,78),(82,73),(95,75),(103,71),(109,55)])
    z=base-(1-ct)*(70-36*smooth((y-62)/45))
    if tissue:
        from .tissue import deform,illuminate
        m,U,V,forms,wrinkles,fold,force=deform(p,x,y,k)
        smile=m['zygomaticus']-m['depressor']
    eye=np.sqrt(x*x+9)-p['spacing']
    ey=y+.085*eye+side*1.05+smile*1.5
    arch=ey+19-0.021*(eye-3)**2+p['brow']*(1-eye/26)
    cheek=y-23+smile*6+.15*(a-43)
    d=7*g(arch,7)*g(eye,19)-11*g(ey,13)*g(eye,20)
    if tissue:
        ey=y+.065*eye+side*.57
        arch=V+19-.016*(abs(U)-33)**2+side*.65
        cheek=V-25+.14*(abs(U)-41)
        d=3.8*g(arch,8)*g(eye,19)-8*g(ey,13)*g(eye,19)+forms
        d+=p['cheeks']*g(abs(U)-39,16)*g(cheek,13)
    else:d+=p['cheeks']*g(a-43,17)*g(cheek,14)+6*g(a-55,14)*g(y-54,19)
    d+=6*g(x,28)*g(y-60,17)+7*g(x,20)*g(y-94,10)
    d-=3*g(x,18)*g(y-80,4)
    # Nasal dorsum, bulb, alar cartilage, columella and inset nares.
    n=x/p['nose']
    na=np.sqrt(n*n+5)
    d+=4*g(n,10)*g(y-7,11)
    d+=g(n,9+3*g(y-33,11))*(8*g(y,20)+16*g(y-23,18)+14*g(y-33,7))
    d+=10*g(na-16,5.2)*g(y-37,6)+5*g(n,4)*g(y-42,4)
    naris=((na-12)/5.3)**2+((y-41+.21*(na-12)-.021*(na-12)**2)/1.74)**2
    d-=3*g(naris,1.15)+2*g(na-22,2)*g(y-39,5)
    d+=1.05*g(a-4,1.8)*g(y-51,5)
    if not tissue:
        fold=a-23-(y-41)*.48+.007*(y-54)**2-smile*4
        d-=age*(.95*g(fold,2.6)+1.25*g(fold+3,5))*g(y-56,14)
        d+=age*1.85*g(fold-6,4.5)*g(y-59,14)
    # Vermilion, asymmetrical lip seam and the opening between the lips.
    u=(x+1)/(29*p['lips']+4*smile)
    v=y-63+smile*(8*u*u+1.5*u)+1.1*u+.55*np.cos(u*6)
    if tissue:
        u=(U+.6)/(29*p['lips'])
        v=V-62+smile*(3.45*u*u+.35*u)+.56*u+.45*np.cos(6*u)
    span=sat(1-u*u)
    gap=p['part']*span
    if tissue:gap=11*m['jaw']*span
    high=(7+2.3*g(abs(u)-.3,.15))*span**.74
    low=9*span**.75
    if tissue:
        high*=1-.23*age
        low*=1-.19*age
    lip=smooth((v+high+1.5)*.6)*smooth((low+gap-v+1.5)*.6)*smooth((1-abs(u))*12)
    d+=span*(4.3*g(v+3,3.4)+5.2*g(v-4.2-gap,3.3)-2*g(v,.92))
    d-=2*g(abs(u)-1,.09)*g(v,3)
    # The two eyelid margins, canthi, tarsal fold and infraorbital fat pad.
    h=eye/(17*p['eyes'])
    w=sat(1-h*h)
    opening=(1-p['blink'])*w**.74
    upper=ey+opening*(5.25-.8*h-1.7*smile)-2*p['blink']*w
    lower=ey-opening*(3.8+.5*h-smile)-2*p['blink']*w
    if tissue:
        pitch=12*sin(radians(p.get('pitch',0)))
        topEdge=-(4.3-.7*h+1.45*m['openEye']+.65*pitch)*w**.74
        bottomEdge=(4.1+.42*h-3.8*m['squint']-.18*pitch)*w**.74
        travel=m['blink']*(bottomEdge-topEdge)
        upper=ey-topEdge-.85*travel
        lower=ey-bottomEdge+.15*travel
    lid=g(h,1.05)
    d+=6*g(eye,11)*g(ey,8)+lid*(1.9*g(upper+2,2)-1.8*g(upper+6,1.8)+1.5*g(lower-2,2))
    bag=ey-14+(3*m["squint"] if tissue else 0)+.019*(eye+1)**2
    d+=age*lid*(1.7*g(bag+3,3.1)-1.6*g(bag,1.4)-.55*g(bag-3,1))
    if not tissue:
        wrinkles=np.zeros_like(x)
        for idx in range(3):
            line=y+34+idx*8+1.1*np.cos(x*.12+idx)+.48*np.sin(x*.29+idx)+.0019*x*x
            wrinkles+=g(line,.78)*g(x-6*idx,32)
            wrinkles+=g(ey-1-(eye-17)*(.34*idx-.14)-2*idx,.72)*g(eye-24,6)
        wrinkles+=g(a-5+.2*(y+20),1.1)*g(y+22,6)
        d-=age*.53*wrinkles
    if tissue:
        d-=age*lid*(.48*g(bag,1.3)+.51*g(bag-4.3,1.2))
        d-=age*.65*g(abs(U)-33,2.4)*g(V-71,7)
    z+=d*front
    # Rotate real section samples. Back-facing portions are eliminated before interpolation.
    X=cos(yaw)*x+sin(yaw)*(z-30)
    Z=cos(yaw)*(z-30)-sin(yaw)*x
    zx,zy=np.gradient(Z,axis=1),np.gradient(Z,axis=0)*k
    xx,xy=np.gradient(X,axis=1),np.gradient(X,axis=0)*k
    nx,ny,nz=-zx,zx*xy-zy*xx,xx
    inv=1/np.sqrt(nx*nx+ny*ny+nz*nz+1e-8)
    nx*=inv;ny*=inv;nz*=inv
    # Warm window light, cool skylight and a narrow rim from the sea.
    key=sat((-.67*nx-.59*ny+.45*nz+.26)/1.26)
    rim=sat(.9*nx-.23*ny-.47*nz)**2
    spec=sat(-.4*nx-.35*ny+.846*nz)**29
    if tissue:
        diffuse,rim,spec=illuminate(nx,ny,nz,k,z)
        key=diffuse[0]
    occlusion=1-.20*lid*g(ey,12)-.38*g(y-44,4)*g(n,15)-.09*g(fold,2)*g(y-52,15)-.23*g(v-13-gap,3)*span
    occlusion*=1-.75*smooth((-y-48+.0019*x*x)/17)
    occlusion*=1-.12*age*wrinkles
    if tissue:
        occlusion*=1+.045*g(fold,2)*g(y-52,15)*(1-force)
        x,y=U,V
        a=abs(x)
    # Melanin variation, pigmented macules and warmer cheek capillaries.
    rng=np.random.default_rng(88)
    marks=np.zeros_like(x)
    for j in range(26):
        cx=rng.uniform(30,61);cy=rng.uniform(13,38);r=rng.uniform(.24,1.18)
        marks+=g(a-cx,r)*g(y-cy-3*side,r*.83)*rng.uniform(.07,.28)
    if tissue:occlusion*=1-.15*age*wrinkles-.085*age*lid*g(bag,1.25)
    tone=occlusion*(1-marks)*(1+.012*np.sin(2*x+y+np.sin(x*3.3))*np.sin(4*y-x+np.cos(1.73*y)))
    iris=np.hypot(eye-side*p['gaze'],ey+.35)
    if tissue:
        # Sphere intersections in the eye-local front hemisphere.
        ex=eye*side
        ez=np.sqrt(np.maximum(0,144-ex*ex-ey*ey))
        gaze=p['gaze']/12
        sy=-pitch/12
        dot=(ex*gaze+ey*sy+ez*np.sqrt(1-gaze*gaze-sy*sy))
        iris=np.sqrt(np.maximum(0,144-dot*dot))
    window=smooth(upper*2)*smooth(-lower*2)*smooth(w*16)
    catch=g(eye-side*(p['gaze']-2.3),.84)*g(ey+2,.87)
    if tissue:
        catch=g(ex-p['gaze']*.85+2.2,.76)*g(ey+.82*pitch+2,.8)
    lash=g(upper,.99)*smooth((1.06-abs(h))*9)
    brow=g(arch,2.6)*g(eye-1,15)
    root=1-.50*brow*(.84+.1*np.sin(4*x+1.2*arch+np.cos(3*x)))-.7*lash-.24*g(upper+6,1)*lid
    mouth=smooth((v+.7)*2)*smooth((gap-v+.7)*2)*smooth((1-abs(u))*9)
    # Project rows using nearest visible branch around the nose.
    grid=np.arange(-100*k,100*k,dtype='f')/k
    out=np.zeros((len(y),len(grid),4),np.uint8)
    if tissue:
        from .tissue import visible_rows
        depth,project=visible_rows(X,Z,grid)
        depth[width[:,0]<=0]=-np.inf
        out[:,:,3]=np.isfinite(depth)*255
        if depth_out is not None:depth_out[:]=depth
        if clay:
            out[:,:,:3]=np.clip(35+210*project(-.5*nx-.5*ny+.707*nz),25,245)[:,:,None]
            return Image.fromarray(out)
    rows=[]
    for j,row in enumerate(() if tissue else X):
        lo,hi=row.argmin(),row.argmax()
        if hi<=lo:
            rows.append((slice(0,1),row[:1]))
            continue
        coords=np.maximum.accumulate(row[lo:hi+1])
        rows.append((slice(lo,hi+1),coords))
        out[j,:,3]=255*((grid>=row[lo])&(grid<=row[hi])&(width[j]>0))
    # Broken grey brow hairs growing along the orbital ridge.
    fibers=np.zeros_like(x)
    for i in range(45):
        start=-17+i*.81+rng.uniform(-.39,.39)
        lean=1.3+3.8*i/45
        height=rng.uniform(2,5.1)
        dy=arch+rng.uniform(-1.85,1.85)
        strand=eye-start+lean*(dy/height)+.032*dy*dy
        fibers+=g(strand,.21)*g(dy,height*.55)*rng.uniform(-.5,1)*g(eye,12)
    # Fine lash fans, wet lower lid and radial iris striae.
    fringe=g(upper+1.2,1.5)*smooth(w*6)*sat(np.cos(eye*3.2+upper*(.5+h)*1.9))**4
    striae=np.sin(47*np.arctan2(ey,eye-side*p['gaze'])+iris*.39)
    stipple=np.sin(4*x+np.sin(3.7*y))*np.sin(4*y+np.sin(5.1*x))
    tone*=1-.26*fringe+.023*stipple+.015*np.sin(.8*x+.19*y)*np.sin(1.4*y+.24*x)
    # Diffuse light scattered through eyelids, lips and the thin alar rim.
    warmth=g(upper+1,1.9)*w+.33*g(naris-1.7,.65)+.8*g(lower-1.2,1.1)*w
    for c in range(3):
        albedo=p['skin'][c]+(14,-4,-3)[c]*g(cheek,15)*g(a-39,16)
        albedo+=lip*((132,57,62)[c]-albedo+12*np.tanh(v/2))
        val=(albedo*(.28+key*(1.05,.99,.91)[c])+(4,5,14)[c]) *tone*root
        val+=spec*(47,40,32)[c]*occlusion+rim*(89,123,149)[c]*smooth((a-34)/28)
        if tissue:
            blood=g(cheek,15)*g(a-39,16)+.48*g(n,13)*g(y-34,11)
            skin=p['skin'][c]*np.exp((.08,-.08,-.09)[c]*blood)
            skin+=lip*((125,56,52)[c]-skin+9*np.tanh(v/2))
            val=(skin*diffuse[c]+(5,4,8)[c])*tone*root
            oil=.36+.35*g(n,15)+.28*g(cheek,12)
            val+=spec*oil*(105,89,72)[c]*occlusion+rim*(92,118,132)[c]*smooth((a-40)/21)
        val*=1-.58*smooth((1.38-naris)*1.13)
        val+=fibers*(72,68,58)[c]*occlusion+warmth*(24,8,3)[c]
        val+=lip*g(v-3.7-gap,.7)*g(x+6,8)*(19+9*np.cos(x*2))
        val=val*(1-mouth)+mouth*((26,11,18)[c]+(168,151,126)[c]*smooth((gap-3)/3)*smooth((3-v)*1.6)*span)
        sclera=(208,177,148)[c]*(.44+.46*sat(upper/6))*g(eye,19)
        iriscolor=(95,54,27)[c]*(.45+.32*np.tanh(ey))*smooth((iris-2.85)*2)*smooth((6-iris)*1.4)*(1+.17*striae)+12
        if tissue:
            sclera=(232,220,200)[c]*(.39+.55*ez/12)*(.51+.49*smooth(upper/3))
            iriscolor+=age*g(iris-5.5,.35)*(31,35,39)[c]
        eyeball=sclera+(iriscolor-sclera)*smooth((6.3-iris)*2)+catch*235+g(iris-5,.5)*g(ey-3,1.7)*27
        val+=window*(eyeball-val)+g(lower-.35,.36)*w*(26,20,13)[c]
        if tissue:out[:,:,c]=np.clip(project(val),0,255)
        for j,(sl,coords) in enumerate(rows):
            out[j,:,c]=np.interp(grid,coords,np.clip(val[j,sl],0,255))
    return Image.fromarray(out)

def textile(x,y,p,wrap=True):
    """Woven checks run along the bias and follow creases in the cloth."""
    if wrap:
        v=y+74-.0062*x*x-.106*x
        u=x+.19*y
        edge=v+2*np.sin(x*.049)
        polar=np.hypot((x+4)/94,(y+91)/70)+.018*np.sin(x*.09+y*.042)+.014*np.cos(y*.21+x*.074)
        alpha=smooth((1-polar)*44)*smooth((1-edge)*2)
        phase=v+.09*x*np.sin(v*.079)+1.4*np.sin(.08*x+.06*y)
        folds=np.sin(phase*.31)+.38*np.sin(phase*.64+.7)+.14*np.sin(phase*1.17)
        drape=1.5*np.sin(phase*.31-.9)+.28*folds
        u+=drape
        v+=2.7*folds
        light=.78-.0039*x-.0016*(y+100)+.23*folds+.11*np.sin(phase*.13)
        light*=1-.66*polar**7
        light+=.33*g(polar-.96,.021)*(x>25)+.38*g(edge+2,.86)
    else:
        u,v=x,y
        alpha=1
        light=1
    def stripe(a,t,s):return g((a-t+18)%36-18,s)
    plaid=.58*(stripe(u,0,4)+stripe(v,0,4))
    thread=sat(.87*(stripe(u,7,.54)+stripe(v,7,.54))+.5*(stripe(u,9,.29)+stripe(v,9,.29))+.31*(stripe(u,19,1.2)+stripe(v,19,1.2)))
    dye=np.stack([p['cloth'][i]+plaid*(16,56,54)[i] for i in range(3)],-1)
    dye+=(np.array([255,181,82])-dye)*thread[...,None]
    weave=1+.048*np.sin(u*6.7)*np.sin(v*7.2)
    return np.clip(dye*(light*weave)[...,None]+[4,5,12],0,255),alpha

def head(p,k):
    """Facial loft, pinnae, jewelry, coiled hair and folded cloth in one local frame."""
    k=int(k)
    canvas=Image.new('RGBA',(220*k,286*k))
    def plate(x,y,rgb,alpha):
        im=Image.fromarray(np.dstack((rgb,255*sat(alpha))).astype('uint8'))
        canvas.alpha_composite(im,(round((110+x)*k),round((170+y)*k)))
    turn=sin(radians(p['turn']))
    cosine=cos(radians(p['turn']))
    tissue='identity' in p
    if tissue:
        depth=np.full((286*k,220*k),-np.inf,dtype='f')
        faceDepth=depth[70*k:282*k,10*k:210*k]
        skin=face(p,k,depth_out=faceDepth)
        def composite(layer,z):
            a=np.array(layer)
            a[:,:,3]*=(z>=depth)
            np.maximum(depth,z,out=depth,where=a[:,:,3]>127)
            canvas.alpha_composite(Image.fromarray(a))
    earX=p["identity"]["width"][4]+1 if "identity" in p else 72
    if tissue:canvas.alpha_composite(skin,(10*k,70*k))
    for side in [-1,1]:
        if tissue:
            saved=canvas
            canvas=Image.new('RGBA',canvas.size)
        offset=side*earX*(cosine if tissue else 1)-20*turn
        u,v=np.meshgrid(np.arange(-17*k,17*k,dtype='f')/k,np.arange(-34*k,39*k,dtype='f')/k)
        u*=side
        r=np.hypot((u+.07*v)/(12-4*side*turn),v/30)
        reflect=.65+.36*g(r-.83,.1)-.33*g(r-.36,.21)+.2*g(u+v*.26,2)-side*.13
        plate(offset-17,-19,reflect[...,None]*p['skin'],smooth((1-r)*10))
        # Place the hoops on the ear plane. Jaw geometry occludes the far hoop.
        pen=ImageDraw.Draw(canvas)
        cx=offset-side*3-turn
        for j in range(360):
            a=radians(j)
            x=cx+(9-4*side*turn)*sin(a);y=55-18*cos(a)
            glint=.66+.24*cos(3*a)+.19*sin(7*a)
            pen.ellipse(((109+x)*k,(169+y)*k,(111+x)*k,(171+y)*k),tuple(min(255,int(glint*c)) for c in (255,179,68)))
        for r,c in [(3.6,'#61351a'),(3,'#e19131'),(2,'#ffcc64'),(.9,'#fff3cd')]:
            pen.ellipse(((110+cx-r)*k,(208-r)*k,(110+cx+r)*k,(208+r)*k),c)
        if tissue:
            layer,canvas=canvas,saved
            composite(layer,-20*cosine-side*earX*turn+3)
    if not tissue:canvas.alpha_composite(face(p,k),(10*k,70*k))
    # Fine irregular interlocking silver coils, extending down to the temples.
    rng=np.random.default_rng(714)
    overlay=Image.new('RGBA',canvas.size)
    if tissue:
        # Project the temple hair along both sides of the skull.
        for side in (-1,1):
            layer=Image.new('RGBA',canvas.size)
            brush=ImageDraw.Draw(layer)
            for i in range(1580):
                f=rng.uniform(0,1)
                angle=side*(1.27-.46*(1-f)**3+rng.normal(0,.105))
                xx=(earX+2)*sin(angle)
                zz=67*cos(angle)-9
                cx=110+xx*cosine+zz*turn
                cy=96+75*f+rng.normal(0,2.3)
                tint=rng.uniform(.23,.86)*(1-.26*f)
                r=rng.uniform(.65,2.8)
                phase=rng.uniform(0,6.28)
                pts=[((cx+r*cos(phase+i*.27))*k,(cy+r*sin(phase+i*.27)+i*.27)*k) for i in range(15)]
                brush.line(pts,tuple(int(tint*c) for c in (222,208,188))+(214,),width=max(1,round(k*rng.uniform(.25,.92))))
            col=np.arange(220*k,dtype='f')/k-110
            composite(layer,np.sqrt(np.maximum(0,(earX+6)**2-(col+9*turn)**2))-8*cosine)
        # Cylindrical bias wrap. Sample the weave in rotating local coordinates.
        x,y=np.meshgrid(np.arange(-110*k,110*k,dtype='f')/k,np.arange(-170*k,116*k,dtype='f')/k)
        radius=earX+16
        z=np.sqrt(np.maximum(0,radius**2-x*x))
        local=radius*(np.arcsin(np.clip(x/radius,-1,1))-radians(p['turn']))
        edge=y+66-.0035*x*x+6*np.sin(local*.025)
        # Crossing folds follow the brow. Reduce bulk over the far temple.
        radial=np.hypot((x+5)/radius,(y+88)/63)+.027*np.sin(x*.11+y*.07)
        mask=smooth((1-radial)*34)*smooth((.5-edge)*1.6)
        v=edge+np.maximum(0,9-.4*abs(edge+26))*np.sin(.042*local)
        rgb,_=textile(local,v,p,False)
        phase=v*.33+1.05*np.sin(.073*local+.05*v)
        folds=.20*np.sin(phase)+.10*np.sin(phase*2.1)+.06*np.sin(phase*3.2)
        light=.55+.48*z/radius-.005*x+folds-.28*radial**7+.31*g(edge+1.8,.78)
        layer=Image.fromarray(np.dstack((np.clip(rgb*light[...,None],0,255),255*mask)).astype('uint8'))
        composite(layer,z+5+9*folds)
        return canvas
    # A dark underlayer prevents gaps between curls and the ear.
    for side in [-1,1]:
        x=side*(earX-4)-turn*12
        ImageDraw.Draw(canvas).ellipse(((x+103)*k,108*k,(x+117)*k,175*k),fill=(62,54,53,255))
    pen=ImageDraw.Draw(overlay)
    for side in [-1,1]:
        for j in range(1050):
            t=rng.uniform(0,1)
            x=side*(earX-1-24*(1-t)**3+rng.normal(0,3.9)*(1-.5*t))-turn*17*t
            y=-72+73*t+rng.normal(0,1.9)
            tone=rng.uniform(.24,.89)*(.98-.32*t)
            phase=rng.uniform(0,6.28)
            radius=rng.uniform(.8,2.7)
            pts=[((110+x+radius*cos(phase+i*.32))*k,(170+y+radius*sin(phase+i*.32)+i*.31)*k) for i in range(13)]
            pen.line(pts,fill=tuple(int(tone*c) for c in (206,197,173))+(179,),width=max(1,round(k*rng.uniform(.24,.78))))
    canvas.alpha_composite(overlay)
    x,y=np.meshgrid(np.arange(-103*k,97*k,dtype='f')/k,np.arange(-170*k,-2*k,dtype='f')/k)
    plate(-103,-170,*textile(x-19*turn*(1-(x/105)**2),y+turn*x*.11,p))
    return canvas

def projected(layer,world,p,k=2,overlay=None):
    """Tight portrait raster in the same affine frame used by the body rig."""
    px,py=layer['pivot']
    origin=world@np.array([[1,0,px-110],[0,1,py-267],[0,0,1]])
    corners=origin@np.array([[0,220,220,0],[0,0,286,286],[1,1,1,1]])
    x,y=np.floor(corners[:2].min(axis=1)).astype(int)
    w,h=np.ceil(corners[:2].max(axis=1)).astype(int)-[x,y]
    if min(w,h)<1 or max(w,h)>2000 or w*h>900000:
        raise ValueError('Resize the head before baking its performance.')
    m=np.linalg.inv(origin)@np.array([[1,0,x],[0,1,y],[0,0,1]])
    m[:2]*=k
    art=head(p,k)
    if overlay is not None:art.alpha_composite(overlay)
    return int(x),int(y),art.transform((int(w),int(h)),Image.Transform.AFFINE,tuple(m[:2].flatten()),Image.Resampling.BICUBIC)
