"""Original articulated 3D figures in Studio's editable rig format, in metres."""
import hashlib
import math
import numpy as np
from film.native_ops import mesh
from film.rig_runtime import axq
from film_scene import decode_asset, req


def seed(name):
    return int.from_bytes(hashlib.sha256(name.encode()).digest()[:4], 'big')


def surface():
    # A closed quad cage. Preserve the refined connectivity when sculpting each part.
    vertices=[(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),
              (-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]
    faces=[(1,4,3,2),(5,6,7,8),(1,2,6,5),(4,8,7,3),(2,3,7,6),(1,5,8,4)]
    obj=''.join('v %d %d %d\n'%p for p in vertices)+''.join('f %d %d %d %d\n'%f for f in faces)
    for level in range(2):
        stats=mesh(obj.encode(),1)
        obj=decode_asset(stats.pop('derived'))[1].decode()
    points=[]; indices=[]
    for line in obj.splitlines():
        if line.startswith('v '):
            p=np.array(list(map(float,line.split()[1:])))
            points.append(p/np.linalg.norm(p))
        if line.startswith('f '):
            a,b,c,d=[int(i)-1 for i in line.split()[1:]]
            indices.extend([a,b,c,a,c,d])
    req(len(indices)==6*stats['refinedFaces'] and len(points)==stats['refinedVertices'],'Invalid subdivision.')
    return np.array(points),indices,stats


def performer(role,index,x,duration,cues,actions,shape):
    points,faces,_=shape
    key=seed(role)
    nodes=[]; groups={}; channels=[]; accents=[]
    def joint(name,parent=-1,position=(0,0,0)):
        nodes.append(dict(name=name,parent=parent,translation=list(position)))
        return len(nodes)-1
    def form(bone,material,center,radii,tilt=0):
        part=groups.setdefault((bone,material),dict(node=bone,material=material,points=[],indices=[]))
        v=points*radii
        if tilt:
            c,s=math.cos(tilt),math.sin(tilt)
            v[:,:2]=v[:,:2]@np.array([[c,s],[-s,c]])
        offset=len(part['points'])
        part['points'].extend(np.round(v+center,5).tolist())
        part['indices'].extend(i+offset for i in faces)
    def track(target,node,path,times,values):
        target.append(dict(node=node,path=path,mode='LINEAR',times=times,values=values))
    def turn(target,node,axis,angles):
        track(target,node,'rotation',[duration*i/(len(angles)-1) for i in range(len(angles))],
              [axq(axis,a) for a in angles])

    skin=[[.32,.115,.062],[.47,.20,.106],[.19,.064,.035],[.38,.139,.074]][key%4]
    coat=[[.025,.34,.32],[.73,.14,.055],[.11,.19,.55],[.5,.08,.27]][index%4]
    colors=[skin,coat,[.014,.009,.017],[.96,.84,.66],[.026,.04,.08],[.91,.47,.09],[.08,.009,.014]]
    materials=[dict(name=name,base=rgb+[1],roughness=.3 if i in (5,6) else .54,metallic=.65 if i==5 else 0)
               for i,(name,rgb) in enumerate(zip(('Complexion','Tunic','Curls','Ivory','Denim','Brass','Lips'),colors))]
    root=joint('Pelvis')
    chest=joint('Spine',root,(0,.73,0))
    form(chest,1,[0,.18,0],[.26,.37,.18])
    form(chest,0,[0,.48,0],[.113,.15,.11])
    form(chest,5,[0,.385,.07],[.17,.036,.096])
    for h in (.06,.16,.26):form(chest,5,[0,h,.18],[.018]*3)
    head=joint('Head',chest,(0,.69,0))
    width=.29+(key%9)*.004
    form(head,0,[0,.035,0],[width,.346,.29])
    form(head,0,[0,-.075,.273],[.048,.043,.048])
    eyes=joint('Eyelids',head,(0,.012,.269))
    for side in (-1,1):
        form(head,0,[side*width,0,0],[.068,.085,.048])
        form(head,5,[side*width,-.076,.037],[.025,.038,.024])
        form(eyes,3,[side*.116,0,0],[.068,.067,.028])
        form(eyes,2,[side*.112,0,.021],[.046,.059,.024])
        form(eyes,3,[side*.112-.012,.02,.044],[.011]*3)
        form(head,2,[side*.117,.11,.253],[.078,.016,.016],side*.13)
    track(channels,eyes,'scale',[0,.36,.43,.49,duration],
          [[1,1,1],[1,1,1],[1,.06,1],[1,1,1],[1,1,1]])
    mouth=joint('Jaw',head,(0,-.147,.248))
    form(mouth,6,[0,0,0],[.088,.019,.023])
    form(mouth,3,[0,.004,.021],[.061,.006,.006])
    if cues:
        track(channels,mouth,'scale',[0]+[k['start']+.12 for k in cues]+[duration],
              [[1,1,1]]+[[1,{'X':.65,'B':1.45,'D':2.55}[k['value']],1] for k in cues]+[[1,1,1]])
    hair=.08 if index%2 else .118
    form(head,2,[0,.218,-.06],[width+.029,.21,.307])
    for i in range(13):
        a=2*math.pi*i/13
        form(head,2,[width*.86*math.sin(a),.245+.026*math.sin(3*a),.232*math.cos(a)-.02],[hair]*3)
    if index%2==0:
        form(head,5,[.035,.381,-.075],[.154,.055,.145])
        form(head,2,[.04,.481,-.101],[.19,.176,.185])
    action=' '.join(a.lower() for a in actions if a.upper().startswith(role+' '))
    moving=any(w in action for w in ('walk','cross','enter','run','dance','step'))
    for side in (-1,1):
        arm=joint('Shoulder '+str(side),chest,(side*.246,.34,0))
        form(arm,1,[0,-.134,0],[.089,.193,.094])
        forearm=joint('Elbow '+str(side),arm,(0,-.27,0))
        form(forearm,0,[0,-.113,0],[.067,.16,.066])
        form(forearm,5,[0,-.203,0],[.078,.028,.078])
        form(forearm,0,[0,-.267,0],[.069,.094,.069])
        active=side==(1 if x<=0 else -1)
        lift=125 if 'wave' in action else 76 if 'point' in action else 40 if cues else 12
        turn(channels,arm,[0,0,1],[side*v for v in [12, lift if active else 17,24,12]])
        turn(channels,forearm,[1,0,0],[-14,-49 if active else -25,-20])
        thigh=joint('Hip '+str(side),root,(side*.122,.695,0))
        form(thigh,4,[0,-.145,0],[.108,.233,.113])
        knee=joint('Knee '+str(side),thigh,(0,-.31,0))
        form(knee,4,[0,-.142,0],[.09,.19,.092])
        form(knee,2,[0,-.31,.043],[.102,.075,.172])
        if moving:
            turn(channels,thigh,[1,0,0],[0,side*24,-side*24,side*24,-side*24,0])
            turn(channels,knee,[1,0,0],[0,30 if side==1 else 0,15,0 if side==1 else 30,0])
    turn(channels,head,[1,0,0],[-2,13 if 'nod' in action else 5,-3,3])
    turn(accents,head,[0,1,0],[0,-10 if x>0 else 10,0])
    turn(accents,chest,[0,0,1],[0,6 if 'dance' in action else 2,-3,0])
    # Matching channels preserve authored speech and locomotion in both blend poses.
    base=[c for c in channels if c['node'] not in (head,chest)]
    rig=dict(nodes=nodes,skins=[],parts=list(groups.values()),materials=materials,
             clips=[dict(name='Act',channels=channels),dict(name='React',channels=base+accents)],
             fit=dict(center=[0,0,0],size=1,bottom=0))
    size=.94+.02*(key%6)
    obj=dict(id='performer-'+str(index),name=role,kind='character',x=x,y=0,z=0,rotation=-16 if x>0 else 16,
             color='#694130',roughness=.54,metallic=0,width=size,height=size,depth=size,rig=rig,clip=0,
             filmBlend=dict(id='performance',clip=1,keys=[dict(time=0,value=.2),dict(time=duration*.6,value=.65),dict(time=duration,value=.25)]))
    if moving:
        obj['blocking']=[dict(time=0,location=[x+(-.48 if x<=0 else .48),0,-.25]),
                         dict(time=duration,location=[x,0,0])]
    return obj
