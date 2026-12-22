"""Compile the artist's LOM tissue, eye, groom and performance controls."""
import numpy as np
import lom_realism
from film.character_surface import anatomical_uv, png_map
from film.rig_runtime import axq


def configure(obj,duration,take,overrides):
    actor=obj['characterDesign']
    age=actor['age']
    rows=obj['realism']['components']
    groups={c['component']:c for c in rows}
    for kind in ('Eye','HairGroom','BlinkModel','ExpressionModel'):
        if kind not in groups:
            groups[kind]=lom_realism.component(kind,{},[])
            rows.append(groups[kind])
    groups['SkinMaterial'].update(melanin=.74 if actor['complexion']=='warm' else .86,
        hemoglobin=.52,age_spots=.43*age,roughness=.52,sss_weight=.26,
        periorbital_darkening=.24,coat_weight=.055,micro_normal_strength=.44)
    groups['HairMaterial'].update(grey_fraction=age**2,roughness=.56,strand_radius=48)
    groups['HairGroom'].update(children_per_guide=10,coil_radius=2.3,frizz=.23)
    groups['Eye'].update(iris_color=[.068,.031,.012],arcus_senilis=.32*age,
                         pupil_diameter=4.1,wetness=.94)
    groups['ExpressionModel'].update(smile_au12=.87,smile_au6_coupling=.55)
    for group,values in overrides.items():
        groups[group].update(values)
    lom_realism.validate(obj['realism'],'realistic')
    rig=obj['rig']
    skin=groups['SkinMaterial']
    rig['materials'][0].update(subsurface=skin['sss_weight'],roughness=skin['roughness'])
    eye=groups['Eye']
    rig['materials'][8].update(baseMap=iris(eye),roughness=.14-.09*eye['wetness'])
    rig['materials'][12]['base']=[.042+.24*age**3,.026+.214*age**3,.018+.19*age**3,1]
    direct(obj,duration,take,groups)


def iris(eye):
    y,x=np.mgrid[-1:1:512j,-1:1:512j]
    r=np.hypot(x,y)*15
    theta=np.arctan2(y,x)
    radius=eye['iris_radius']
    rng=np.random.default_rng(88)
    sclera=np.array(eye['sclera_color'])**.4545*192
    veins=np.exp(-np.square(np.sin(theta*19+np.sin(r*1.6)*.26)*16))
    color=sclera*(1-.22*np.clip((r-radius)/7,0,1))[...,None]
    color-=veins[...,None]*eye['sclera_vein']*[12,120,135]
    rays=sum(np.sin(theta*n+np.sin(2*r)*.8+phase) for n,phase in [(43,1),(99,2),(133,4),(167,1)])
    pigment=np.array(eye['iris_color'])**.4545*230
    stroma=pigment*(.85+eye['iris_detail']*.14*rays+.07*rng.normal(size=x.shape))[...,None]
    stroma*=1-eye['limbal_ring_strength']*np.exp(-((r-radius)/eye['limbal_ring_width'])**2)[...,None]
    color=np.where((r<radius)[...,None],stroma,color)
    color+=eye['arcus_senilis']*np.exp(-((r-radius+.4)/.55)**2)[...,None]*[57,80,100]
    color[r<eye['pupil_diameter']/2]=[9,7,6]
    return png_map(np.uint8(np.clip(color,0,255)))


def regional_color(obj,image):
    """Project pigment changes into anatomical regions before baking the UV atlas."""
    face=next(p for p in obj['rig']['parts'] if p.get('name')=='Face, ears and neck')
    spec=next(c for c in obj['realism']['components'] if c['component']=='SkinMaterial')
    triangles=np.asarray(face['indices']).reshape(-1,3)
    pos,mask=anatomical_uv(face['points'],[[(i,i) for i in tri] for tri in triangles],face['uv'],1024)
    x,y,z=np.moveaxis(pos,-1,0)
    x=abs(x)
    def zone(a,b,w,h):
        return np.exp(-((x-a)/w)**2-((y-b)/h)**2)*mask*np.clip((z-.105)/.034,0,1)
    blush=zone(.046,.694,.023,.021)*spec['blush']*spec['hemoglobin']
    orbit=zone(.031,.712,.023,.011)*spec['periorbital_darkening']
    lips=zone(0,.658,.024,.008)
    tint=np.ones_like(pos)*[.93,.97,1.03]
    tint*=np.exp(-.85*(spec['melanin']-.65))
    tint+=blush[...,None]*[.55,-.28,-.19]
    tint-=orbit[...,None]*[.46,.81,.75]
    tint+=lips[...,None]*np.asarray(spec['lip_pigment'])*[.55,-.85,.65]
    h,w=image.shape[:2]
    image*=tint[np.arange(h)[:,None]*1024//h,np.arange(w)*1024//w]
    return spec


def direct(obj,duration,take,groups):
    exp=obj['filmExpressions']
    mood=groups['ExpressionModel']
    blink=groups['BlinkModel']
    def keys(values):
        return [dict(time=t,value=v) for t,v in values]
    length=blink['duration']/1000
    pauses=[.12+tick/take['rate'] for ph,tick in take['phones'] if ph=='pau' and .22*duration<tick/take['rate']<.74*duration]
    at=pauses[0] if pauses else .42*duration
    smile=mood['smile_au12']
    onset=min(duration*.35,mood['smile_onset']/1000)
    exp['mouth-corner-puller']=keys([(0,smile),(onset,.28),(.64*duration,.37),(.91*duration,smile),(duration,min(1,smile+.08) if smile else 0)])
    for side,sign in [('left',1),('right',-1)]:
        exp['eye-'+side+'-closure']=keys([(0,0),(at-length*blink['close_fraction'],0),
            (at,blink['amplitude']),(at+length*(1-blink['close_fraction']),0),(duration,0)])
        exp['eye-'+side+'-slit']=keys([(0,.24),(onset,.03),(.7*duration,.05),
            (duration,smile*mood['smile_au6_coupling']*.65)])
        exp['eyebrows-'+side+'-inner-up']=keys([(0,.08),(.17*duration,.4+.09*sign),
                                                  (.45*duration,.07),(.75*duration,.23),(duration,.04)])
    for k in exp['mouth-open']:k['value']*=.74
    rig=obj['rig']
    for clip in rig['clips']:
        for channel in clip['channels']:
            name=rig['nodes'][channel['node']]['name']
            if name=='head':channel['values']=[axq([0,1,0],a) for a in (-4,-1,3,0)]
            if name=='neck03':channel['values']=[axq([1,0,0],a) for a in (0,-3,2,0,-1)]
        for side in ('L','R'):
            joint=next(i for i,n in enumerate(rig['nodes']) if n['name']=='eye.'+side)
            clip['channels'].append(dict(node=joint,path='rotation',mode='LINEAR',
                times=[0,at-.06,at,at+.17,duration],
                values=[axq([0,1,0],v) for v in (2,0,-4,-3,-2)]))


def fibers(poses,groom,material):
    """Use rigged guide rings as control points for tapered child hairs."""
    count=min(16,groom['children_per_guide'])
    rng=np.random.default_rng(42)
    # 11 four-vertex rings per guide including the duplicate seam vertex.
    guides=poses.reshape(len(poses),-1,11,4,3)[:,:,:,:3].mean(axis=3)
    steps=25
    t=np.linspace(0,1,steps)
    knots=np.minimum((10*t).astype(int),9)
    a=(10*t-knots)[None,None,:,None]
    center=(1-a)*guides[:,:,knots]+a*guides[:,:,knots+1]
    phase=rng.uniform(0,2*np.pi,(1,guides.shape[1],count,1))
    phi=phase+t*rng.uniform(7,19,phase.shape)
    radius=.0016*rng.random(phase.shape)
    offset=radius[...,None]*np.stack([np.cos(phi),.42*np.sin(phi),np.sin(phi)],axis=-1)
    offset+=rng.normal(0,groom['frizz']*.00065,offset.shape)
    path=center[:,:,None]+offset
    w=material['strand_radius']*1e-6*(1-groom['tip_thinning']*t)
    width=w[:,None]*np.array([1,0,.45])
    v=np.stack((path-width,path+width),axis=-2).reshape(len(poses),-1,3)
    base=np.arange(0,v.shape[1],2*steps)[:,None]+np.arange(steps-1)*2
    indices=(base[...,None]+[0,1,2,1,3,2]).flatten().tolist()
    return v.astype(np.float32),indices
