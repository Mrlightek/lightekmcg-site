"""Build coastal establishing and detail shots in Studio's native film scene."""
from copy import deepcopy
import json
from pathlib import Path
import numpy as np
from film_scene import embedded
from film.episode_cast import seed


def insert(scene,source,folder,opening,words,width=1920,samples=8):
    from film.native_worker import render
    import OpenImageIO as oiio
    from film.character_materials import write
    rng=np.random.default_rng(seed(scene['show']))
    assets=[deepcopy(source['filmScene']['filmAssets'][0])]
    materials=[]
    objects=[]
    def surface(name,colour,roughness,metal=0):
        materials.append(dict(id=name,name=name,color=colour,roughness=roughness,metalness=metal))
    def add(name,mat,pos,size,shape='cube',angle=(0,0,0)):
        objects.append(dict(id=name,name=name,shape=shape,position=pos,size=size,material=mat,rotation=list(angle)))
    def asset(name,points,tri,uv=None):
        path=folder/(name+'.obj')
        with path.open('w') as f:
            for p in points:f.write('v %.6f %.6f %.6f\n'%tuple(p))
            if uv is not None:
                for pair in uv:f.write('vt %.6f %.6f\n'%tuple(pair))
            for face in tri:
                f.write('f '+' '.join(str(j+1) if uv is None else f'{j+1}/{j+1}' for j in face)+'\n')
        assets.append(embedded(name,path,'model/obj','Studio procedural surface','Creator generated'))
        add(name,name,[0,0,0],[2]*3,'obj')
        objects[-1]['asset']=name
    stud=next((p for o in reversed(source['stage3d']['objects']) for p in o['rig']['parts'] if p.get('name')=='Stud'),None)
    detail=not opening and stud and 'earring' in words.lower()
    n=126
    v,u=np.mgrid[:n,:n]/(n-1)
    x=(u-.5)*(28 if not detail else 5)
    z=3-34*v**2 if not detail else 2-5*v
    y=np.zeros_like(x)
    for k in range(10):
        freq=2.4*1.55**k
        y+=.11/freq*np.sin(freq*(z+x*rng.uniform(-.43,.43))+rng.uniform(-3,3))
    if detail:
        y=y*.12+rng.normal(0,.0017,y.shape)
        surface('shore',[.75,.68,.54],.36)
        grain=rng.uniform(.36,.88,(768,768,1))*np.array([137,111,82])
        write(oiio,folder/'grain.png',grain)
        assets.append(embedded('grain',folder/'grain.png','image/png','Studio procedural sand','Creator generated'))
        materials[-1].update(texture='grain',repeat=4)
    else:
        surface('shore',[.014,.073,.097],.105,.72)
    triangles=[]
    for j in range(n-1):
        for i in range(n-1):
            a=j*n+i
            triangles.extend([[a,a+1,a+n],[a+1,a+n+1,a+n]])
    asset('shore',np.stack([x,y,z],2).reshape(-1,3),triangles,np.stack([u,v],2).reshape(-1,2))
    if detail:
        surface('stud',[.99,.53,.12],.2,.96)
        points=np.asarray(stud['points'])
        points=(points-points.mean(0))*8
        points[:,1]+=.061
        asset('stud',points,np.asarray(stud['indices']).reshape(-1,3))
        add('post','stud',[.098,.049,-.012],[.124,.008,.008],angle=(0,8,-14))
        add('clasp','stud',[.144,.037,-.018],[.018,.054,.044],angle=(14,8,-12))
        for i in range(33):
            size=float(rng.uniform(.005,.018))
            add('shell'+str(i),'shore',[float(rng.uniform(-.36,.36)),0,float(rng.uniform(-.3,.3))],
                [size*1.5,size,size],angle=(12,i*7,23))
        origin=[.15,.24,.79];target=[.028,.05,0];focal=72
    else:
        origin=[0,.49,2.4];target=[0,.12,-2];focal=43
    scene['shots'][0]['focal']=focal
    scene['filmScene']=dict(schema='lightek.film-scene/1',shot=scene['shots'][0]['id'],renderer='mitsuba',
        filmAssets=assets,filmCamera=dict(id='lens',start=origin,end=origin,target=target,fstop=5.6),
        filmEnvironment=dict(id='world',asset='sky',strength=.8,rotation=125),
        filmGrade=dict(id='grade',exposure=.5),filmMaterials=materials,filmObjects=objects,
        filmLights=[dict(id='sun',name='Horizon',position=[-.6,.6,-1.4] if detail else [-1.2,2.3,-2.8],target=[0,0,0],
                         color=[1,.62,.29],power=12 if detail else 125,size=.41 if detail else .14)])
    doc=json.loads(json.dumps(scene))
    result=render(doc,folder,width,width*9//16,samples,'still',publish=False)
    return folder/'preview.png',result['renderer']
