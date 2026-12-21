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

def face(p,k,top=-100,bottom=112,depth_out=None,clay=False,target=None):
    tissue=p.get("identity")
    painted=tissue and "ramp" in tissue
    yaw=radians(p['turn'])
    smile=p['smile']
    age=p['age']
    y=np.arange(round(top*k),round(bottom*k),dtype='f')[:,None]/k
    t=np.linspace(-2.3,2.3,round(400*k),dtype='f')[None,:]
    ct=np.cos(t)
    width=curve(y,[(-115,15),(-94,54),(-60,72),(-25,75),(-4,74),(18,77),(40,74),(63,69),(77,61),(90,45),(101,30),(106,18),(109,0)])
    if tissue:
        width=curve(y,list(zip((-115,-94,-60,-25,-4,18,40,63,77,90,101,106,109),tissue['width'])))
        width+=age*(2.5*g(y-69,14)-1.8*g(y+18,13))
        width=np.where(y>106,tissue['width'][-2]*np.sqrt(sat((109-y)/3)),width)
    width+=p["jaw"]*g(y-72,18)*smooth((109-y)/9)
    if painted:
        width=curve(y,list(zip((-115,-94,-60,-25,-4,18,36,50,60,69,77,81,83),tissue['width'])))
        width+=age*1.9*g(y-51,8)+p['jaw']*g(y-60,12)
        width=np.where(y>81,tissue['width'][-2]*np.sqrt(sat((83-y)/2)),width)
    x=width*np.sin(t)
    a=abs(x)
    side=np.tanh(x/4)
    front=smooth((ct-.05)*3)
    # Width and depth follow different jaw sections, allowing a forward chin.
    base=curve(y,[(-110,25),(-70,78),(-40,85),(-18,83),(0,79),(22,82),(45,81),(70,78),(82,73),(95,75),(103,71),(109,55)])
    z=base-(1-ct)*(70-36*smooth((y-62)/45))
    if tissue:
        from .tissue import deform
        m,U,V,forms,wrinkles,fold,force=deform(p,x,y,k)
        smile=m['zygomaticus']-m['depressor']
    eye=np.sqrt(x*x+9)-p['spacing']
    ey=y+.085*eye+side*1.05+smile*1.5
    arch=ey+19-0.021*(eye-3)**2+p['brow']*(1-eye/26)
    cheek=y-23+smile*6+.15*(a-43)
    d=7*g(arch,7)*g(eye,19)-11*g(ey,13)*g(eye,20)
    if tissue:
        ey=y+.065*eye+side*.57
        arch=V+22-.022*(abs(U)-34)**2+side*.32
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
        u=U/(29*p['lips'])
        v=V-62+smile*(3.25*u*u)+.45*np.cos(6*u)
    if painted:
        ey=y+.11*eye
        arch=V+22-.022*(abs(U)-34)**2
        n=x/(p['nose']*.82)
        na=np.sqrt(n*n+2)
        naris=((na-12)/5.6)**2+((y-32+.17*(na-12))/1.36)**2
        u=U/(29*p['lips'])
        v=V-51+smile*6*u*u+.72*np.cos(5*u)
    span=sat(1-u*u)
    gap=p['part']*span
    if tissue:gap=11*m['jaw']*span
    high=(7+2.3*g(abs(u)-.3,.15))*span**.74
    low=9*span**.75
    if tissue:
        high*=1-.32*age
        low*=1-.04*age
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
        topEdge+=2*g(h-.7,.23)*w**.42
        if painted:
            topEdge=-(7.9+1.7*m['openEye']+.65*pitch)*w**.75+1.25*g(h-.7,.23)*w
            bottomEdge=(7.4-3.4*m['squint']-.2*pitch)*w**.76
        if tissue.get('lightRig'):
            topEdge+=(.49+.51*m['squint']+.31*side)*w
            bottomEdge-=(.85+.19*side)*m['squint']*w
        travel=m['blink']*(bottomEdge-topEdge)
        upper=ey-topEdge-.85*travel
        lower=ey-bottomEdge+.15*travel
    lid=g(h,1.05)
    d+=6*g(eye,11)*g(ey,8)+lid*(1.9*g(upper+2,2)-1.8*g(upper+6,1.8)+1.5*g(lower-2,2))
    if tissue:
        d+=lid*(1.8*g(upper+6,1.8)-1.3*g(upper+8,1.4)+.8*g(upper+5,2))
        d-=.073*lip*g(v+3,2)*np.cos(U*2.5+np.sin(U*.7))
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
    if tissue:
        d-=2.8*g(x,20)*g(y-94,11)
        d+=1.6*g(x,22)*g(y-80,5)
        if painted:
            base=curve(y,[(-100,45),(-65,79),(-22,84),(0,82),(22,84),(44,82),(60,79),(72,76),(80,69),(83,54)])
            z=base-(1-ct)*(69-37*smooth((y-35)/47))
            d=.21*forms+2.5*g(arch,9)*g(eye,20)-5*g(ey,14)*g(eye,20)
            d+=p['cheeks']*g(abs(U)-40,18)*g(V-25,15)+3*g(x,26)*g(y-52,12)
            d+=g(n,10)*(9*g(y-17,17)+10*g(y-27,5.6))+6*g(na-15,5)*g(y-29,4)
            d-=1.4*g(naris,1.2)
            d+=span*(2*g(v+3,3.5)+3*g(v-4-gap,3.7)-.7*g(v,1))
            d-=1.35*g(abs(u)-1,.085)*g(v,2.8)
            d+=lid*(2.7*g(ey,8)+1.45*g(upper+2,2)-.9*g(upper+6,1.9)+1.3*g(bag+2,3))
            if tissue.get('lightRig'):
                d-=.95*m['zygomaticus']*g(abs(u)-1,.075)*g(v,2.3)
                d+=(m['mentalis']+.7*m['zygomaticus'])*g(x,13)*g(y-66,5)
            d+=1.5*g(x,18)*g(y-71,9)-.7*g(x,17)*g(y-63,4)
        if target is not None and not tissue.get("lightRig"):
            # Continue the same angular lattice behind the overhanging chin.
            ny0=np.arange(67*k,154*k,dtype='f')[:,None]/k
            nr=.65*(tissue['width'][8]+p['jaw']+5)+.006*(ny0-111)**2
            if painted:nr=18+.002*(ny0-91)**2
            nu=nr*np.sin(t)
            angle=yaw*sat((155-ny0)/77)
            strap=abs(nu)-24+.29*(ny0-86)
            nz0=nr*ct-7-12*g(ny0-103,9)
            nz0+=front*(2.3*g(strap,3.4)+abs(yaw)*1.7*g(abs(nu)-10,2)
                        -.45*g(ny0-132+.005*nu**2,1.2))
            from .tissue import visible_rows
            nd,_=visible_rows(nu*np.cos(angle)+nz0*np.sin(angle),
                nz0*np.cos(angle)-nu*np.sin(angle),target.x[0])
            target.put(np.isfinite(nd),np.maximum(nd,-60),p['skin'],.52,5,1,
                       region=np.s_[237*k:,:])
    z+=d*front
    # Rotate real section samples. Back-facing portions are eliminated before interpolation.
    X=cos(yaw)*x+sin(yaw)*(z-30)
    Z=cos(yaw)*(z-30)-sin(yaw)*x
    zx,zy=np.gradient(Z,axis=1),np.gradient(Z,axis=0)*k
    xx,xy=np.gradient(X,axis=1),np.gradient(X,axis=0)*k
    nx,ny,nz=-zx,zx*xy-zy*xx,xx
    inv=1/np.sqrt(nx*nx+ny*ny+nz*nz+1e-8)
    nx*=inv;ny*=inv;nz*=inv
    if painted:
        from .paint import raster
        return raster(p,k,target,top,bottom,depth_out,clay,X,Z,width,nx,ny,nz,
                      x,y,U,V,eye,ey,h,upper,lower,arch,bag,naris,n,u,v,lip,gap,m)
    if not tissue:
        key=sat((-.67*nx-.59*ny+.45*nz+.26)/1.26)
        rim=sat(.9*nx-.23*ny-.47*nz)**2
        spec=sat(-.4*nx-.35*ny+.846*nz)**29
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
        if tissue:
            r*=.61
            cx*=rng.choice([-1,1])
        marks+=g((x if tissue else a)-cx,r)*g(y-cy-3*side,r*.83)*rng.uniform(.07,.28)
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
    if tissue:
        root=1-.38*g(arch,1.72)*g(eye-1,14)-.62*lash-.22*g(upper+8,1)*lid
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
        if clay and target is None:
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
    if tissue:fibers*=.53
    # Fine lash fans, wet lower lid and radial iris striae.
    fringe=g(upper+1.2,1.5)*smooth(w*6)*sat(np.cos(eye*3.2+upper*(.5+h)*1.9))**4
    striae=np.sin(47*np.arctan2(ey,eye-side*p['gaze'])+iris*.39)
    stipple=np.sin(4*x+np.sin(3.7*y))*np.sin(4*y+np.sin(5.1*x))
    tone*=1-.26*fringe+.023*stipple+.015*np.sin(.8*x+.19*y)*np.sin(1.4*y+.24*x)
    # Diffuse light scattered through eyelids, lips and the thin alar rim.
    warmth=g(upper+1,1.9)*w+.33*g(naris-1.7,.65)+.8*g(lower-1.2,1.1)*w
    for c in range(3):
        if not tissue:
            albedo=p['skin'][c]+(14,-4,-3)[c]*g(cheek,15)*g(a-39,16)
            albedo+=lip*((132,57,62)[c]-albedo+12*np.tanh(v/2))
            val=(albedo*(.28+key*(1.05,.99,.91)[c])+(4,5,14)[c]) *tone*root
            val+=spec*(47,40,32)[c]*occlusion+rim*(89,123,149)[c]*smooth((a-34)/28)
        if tissue:
            blood=g(cheek,15)*g(a-39,16)+.48*g(n,13)*g(y-34,11)
            blood+=.52*g(fold,3)*g(y-50,14)+.75*g(naris,1.75)
            skin=p['skin'][c]*np.exp((.08,-.08,-.09)[c]*blood)
            skin*=1-.13*lid*g(ey-4,12)
            skin+=lip*((115,47,48)[c]-skin+9*np.tanh(v/2))
            val=skin*tone*root
            val*=1-.085*lip*g(v+3,2)*sat(np.cos(U*2.5+np.sin(U*.7)))
            val*=1-.36*g(abs(u)-.96,.09)*g(v,1.5)

        val*=1-.58*smooth((1.38-naris)*1.13)
        val+=fibers*(72,68,58)[c]*occlusion+warmth*(24,8,3)[c]
        val+=lip*g(v-3.7-gap,.7)*g(x+6,8)*(19+9*np.cos(x*2))
        if not tissue or p["part"]>2:val=val*(1-mouth)+mouth*((26,11,18)[c]+(168,151,126)[c]*smooth((gap-3)/3)*smooth((3-v)*1.6)*span)
        if tissue:
            inner=(49,21,26)[c]*(.65+.35*g(u,.66)+.21*np.tanh(v))
            contact=g(v-.5*gap,.58+.4*gap)*smooth((1.05-abs(u))*10)
            val+=contact*(inner-val)
        sclera=(208,177,148)[c]*(.44+.46*sat(upper/6))*g(eye,19)
        iriscolor=(95,54,27)[c]*(.45+.32*np.tanh(ey))*smooth((iris-2.85)*2)*smooth((6-iris)*1.4)*(1+.17*striae)+12
        if tissue:
            sclera=(232,220,200)[c]*(.56+.40*ez/12)*(.46+.47*smooth(upper/5))
            iriscolor+=age*g(iris-5.5,.35)*(31,35,39)[c]
        eyeball=sclera+(iriscolor-sclera)*smooth((6.3-iris)*2)+catch*235+g(iris-5,.5)*g(ey-3,1.7)*27
        val+=window*(eyeball-val)+g(lower-.35,.36)*w*(26,20,13)[c]
        if tissue:out[:,:,c]=np.clip(project(val),0,255)
        for j,(sl,coords) in enumerate(rows):
            out[j,:,c]=np.interp(grid,coords,np.clip(val[j,sl],0,255))
    if tissue:
        from .deferred import Buffer,SKIN,EYE
        b=target or Buffer(k)
        region=np.s_[round((170+top)*k):round((170+bottom)*k),10*k:210*k]
        eye_mask=project(window)>.5
        normal=np.stack([project(q) for q in (nx,ny,nz)],-1)
        # Pore-scale variation follows tissue. Attenuate below sampling resolution.
        if not clay:
            for axis,(u0,v0) in enumerate(((U,V),(V,U))):
                micro=np.sin(2*np.pi*u0/.4+np.sin(3*v0))*np.cos(6*v0+u0)
                normal[...,axis]+=.044*min(1,k/5)*project(micro*(1-window))
        b.put(np.isfinite(depth),depth,out[:,:,:3],np.where(eye_mask,.16,.42),
              np.where(eye_mask,0,5),np.where(eye_mask,EYE,SKIN),normal,region)
        if target is None:return b.light().crop((10*k,region[0].start,210*k,region[0].stop))
        return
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
        from .deferred import scene
        art=scene(p,k).light()
        alpha=np.array(art.getchannel('A'))
        end=(118 if "ramp" in p["identity"] else 154)+170
        fade=(20 if end==288 else 30)*k
        alpha[end*k:]=0
        alpha[end*k-fade:end*k]=(alpha[end*k-fade:end*k]*np.linspace(1,0,fade)[:,None]).astype("uint8")
        art.putalpha(Image.fromarray(alpha))
        return art
    earX=p["identity"]["width"][4]+1 if "identity" in p else 72

    for side in [-1,1]:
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
    canvas.alpha_composite(face(p,k),(10*k,70*k))
    # Fine irregular interlocking silver coils, extending down to the temples.
    rng=np.random.default_rng(714)
    overlay=Image.new('RGBA',canvas.size)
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
    corners=origin@np.array([[0,220,220,0],[0,0,324,324],[1,1,1,1]])
    x,y=np.floor(corners[:2].min(axis=1)).astype(int)
    w,h=np.ceil(corners[:2].max(axis=1)).astype(int)-[x,y]
    if min(w,h)<1 or max(w,h)>2000 or w*h>900000:
        raise ValueError('Resize the head before baking its performance.')
    m=np.linalg.inv(origin)@np.array([[1,0,x],[0,1,y],[0,0,1]])
    m[:2]*=k
    art=head(p,k)
    if overlay is not None:art.alpha_composite(overlay)
    return int(x),int(y),art.transform((int(w),int(h)),Image.Transform.AFFINE,tuple(m[:2].flatten()),Image.Resampling.BICUBIC)
