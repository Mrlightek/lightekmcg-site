"""Anatomical casting and retargeted performance for Nevaeh's 3D director."""
from copy import deepcopy
from functools import lru_cache
import re
import numpy as np

import lom_realism
from film.episode_cast import seed,brows
from film.human_author import build
from film.rig_runtime import axq


def shape_coils(rig):
    """Grow the scalp and its attached strands together, tapering at the hairline."""
    for part in rig['parts']:
        name=part.get('name','')
        if name!='Fitted cropped hair roots' and not name.endswith('curls'):
            continue
        mat=rig['materials'][part['material']]
        points=np.asarray(part['points'])
        roots=points if name=='Fitted cropped hair roots' else points.reshape(-1,21,3)[:,0]
        d=roots-[0,.748,.083]
        d/=np.maximum(np.linalg.norm(d,axis=1,keepdims=True),1e-6)
        x,y,z=roots.T
        # Keep a clean temple edge while building an irregular, fuller crown.
        hairline=.689+.085*np.clip((z-.04)/.112,0,1)-.018*np.clip(np.abs(x)/.075,0,1)
        taper=np.clip((y-hairline)/.043,0,1)
        grain=.003*np.sin(277*x+103*y)*np.cos(229*z)+.002*np.cos(421*y-350*z)
        delta=(.002+taper*(.038+.008*np.sin(90*x)*np.sin(70*z)+grain))[:,None]*d
        # Clear the brow arch under the front of the coiffure.
        fringe=np.clip((z-.094)/.048,0,1)*np.clip((.807-y)/.039,0,1)
        delta[:,1]+=.018*fringe
        delta[:,2]-=.006*fringe
        if name=='Fitted cropped hair roots':
            from film.character_surface import png_map
            h=np.random.default_rng(37).normal(0,.48,(384,384,2))
            vectors=np.dstack([h,np.ones((384,384))])
            vectors/=np.linalg.norm(vectors,axis=2,keepdims=True)
            mat['normalMap']=png_map(np.uint8(127.5*(vectors+1)))
            mat['roughness']=.94
            mat['base']=[.29,.24,.21,1]
            points+=delta
        else:
            groups=points.reshape(-1,21,3)
            groups[:]=roots[:,None,:]+delta[:,None,:]+(groups-roots[:,None,:])*1.48
        part['points']=points.round(6).tolist()


@lru_cache(maxsize=4)
def anatomical(role, index, settings):
    profile=dict(settings)
    key=seed(role)
    age=profile.pop('age',.25+.06*(key%9))
    design=dict(hair='coils' if index%2==0 else 'wrap',face=('rounded','angular','balanced')[key%3],
                complexion='warm' if index%2 else 'deep',wardrobe='terracotta' if index%2 else 'indigo')
    design.update(profile)
    body,_=build(age,design)
    body.update(id='performer-'+str(index),name=role)
    brows(body['rig'],age)
    for i,m in enumerate(body['rig']['materials']):
        if any(k in m['name'].lower() for k in ('blouse','skirt','woven')):
            body['materialStyles'][str(i)]='cotton'
    styled,_=lom_realism.apply_style({'stage3d':{'objects':[body]}},
                                    dict(bind=body['id'],characterType='realistic',
                                         overrides={'HairMaterial':{'roughness':.74},'SkinMaterial':{'roughness':.58}}))
    if design['hair']=='coils':
        shape_coils(styled['stage3d']['objects'][0]['rig'])
    lom_realism.check_cast(styled)
    return styled['stage3d']['objects'][0]


def perform(role,index,x,duration,cues,actions,profile):
    obj=deepcopy(anatomical(role,index,tuple(sorted(profile.items()))))
    sign=1 if x<=0 else -1
    obj.update(x=x,rotation=sign*(33 if x else 7))
    rig=obj['rig']
    joints={node['name']:i for i,node in enumerate(rig['nodes'])}
    action=' '.join(a.lower() for a in actions if a.upper().startswith(role.upper()+' '))
    def keys(vals):
        return [dict(time=duration*(i/(len(vals)-1)),value=v) for i,v in enumerate(vals)]
    blink=keys([0,0,0,0,0])
    for k,t,v in zip(blink,[0,.22,.28,.36,1],[0,0,.97,0,0]):
        k.update(time=t*duration,value=v)
    expressions={'eye-'+s+'-closure':blink for s in ('left','right')}
    expressions['mouth-corner-puller']=keys([0,.12,.48 if 'smil' in action else .06])
    for side in ('left','right'):
        expressions['eyebrows-'+side+'-inner-up']=keys([.06,.32 if cues else .18,.1])
    if cues:
        voice=[dict(time=0,value=0)]
        for cue in cues[::1 if len(cues)<250 else 2]:
            voice.append(dict(time=.12+cue['start'],value={'D':.29,'B':.13,'X':.015}[cue['value']]))
        voice.append(dict(time=duration,value=0))
        expressions['mouth-open']=voice
    obj['filmExpressions']=expressions
    def rotation(name,axis,values):
        return dict(node=joints[name],path='rotation',mode='LINEAR',
                    times=[duration*(i/(len(values)-1)) for i in range(len(values))],
                    values=[axq(axis,v) for v in values])
    def motion(emphasis):
        nod=11 if 'nod' in action else 4 if cues else 1
        channels=[rotation('head',[0,1,0],[sign*v for v in (-6,3,6+emphasis,5)]),
                  rotation('neck03',[1,0,0],[4,-1,nod,0,-2]),
                  rotation('spine01',[0,0,1],[0,sign*2,0])]
        for side,d in [('L',1),('R',-1)]:
            lift=84 if 'wave' in action else 57 if 'reach' in action else 12 if cues else 3
            channels.append(rotation('upperarm01.'+side,[0,0,-d],[32,32-(lift if d==sign else 2),30,32]))
            channels.append(rotation('lowerarm01.'+side,[1,0,0],[-4,-lift if d==sign else -6,-5]))
        if cues:
            channels.append(dict(node=joints['jaw'],path='rotation',mode='LINEAR',
                times=[k['time'] for k in voice],values=[axq([1,0,0],10*k['value']) for k in voice]))
        return channels
    rig['clips']=[dict(name='Listen',channels=motion(0)),dict(name='Answer',channels=motion(6))]
    obj['filmBlend']=dict(id='performance',clip=1,keys=keys([.08,.76,.28]))
    if re.search(r'walk|cross|step|enter',action):
        obj['blocking']=[dict(time=0,location=[x-sign*.28,0,-.14]),dict(time=duration,location=[x,0,0])]
    return obj
