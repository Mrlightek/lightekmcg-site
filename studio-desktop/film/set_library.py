"""Editable scene templates built into the same LOM scene model."""
from copy import deepcopy
import json
from pathlib import Path
from film_scene import embedded,validate,req
from film_binding import bind_stage
ROOT=Path(__file__).resolve().parents[1]

def apply(doc,config):
    req(config.get('template') in ('veranda-sunrise','portrait-studio'),'Unknown local film set.')
    d=bind_stage(doc,config.get('shot'));s=d['filmScene']
    req(config.get('replace',False) is True or all(o['id']=='floor' for o in s['filmObjects']),
        'This replaces the film set. Confirm explicitly; the previous revision remains intact.')
    if config['template']=='portrait-studio':
        return portrait(d,s,config)
    # Stage characters and user-authored animation remain exactly as-is.
    p=json.loads((ROOT/'film/asset-provenance.json').read_text())['assets']['lenong-sunrise.hdr']
    if not any(a['id']=='sunrise' for a in s['filmAssets']):
        s['filmAssets'].append(embedded('sunrise',ROOT/'assets/film/lenong-sunrise.hdr','application/x-radiance',p['source'],p['license']))
    s['filmEnvironment']={'asset':'sunrise','strength':.35,'rotation':125}
    s['filmMaterials']=[
      {'id':'boards','name':'Warm aged timber','color':[.19,.085,.031],'roughness':.82,'metalness':0},
      {'id':'paint','name':'Deep green painted wood','color':[.052,.135,.104],'roughness':.65,'metalness':0},
      {'id':'trim','name':'Weathered cream paint','color':[.47,.35,.19],'roughness':.8,'metalness':0},
      {'id':'railing','name':'Oiled hardwood','color':[.28,.12,.035],'roughness':.52,'metalness':0}]
    s['filmObjects']=[]
    def box(id,mat,pos,size):s['filmObjects'].append({'id':id,'name':id.replace('-',' ').title(),'shape':'cube','material':mat,'position':pos,'size':size,'rotation':[0,0,0]})
    for i in range(15):box('floorboard-'+str(i),'boards',[(i-7)*.25,-.055,-.45],[.247,.105,4.2])
    for i,x in enumerate([-1.55,1.55]):
        box('column-'+str(i),'paint',[x,1.38,-.74],[.19,2.76,.19])
        for j,y in enumerate([.13,.99,2.38]):box('column-trim-'+str(i)+'-'+str(j),'trim',[x,y,-.74],[.23,.09,.23])
    box('roof-beam','paint',[0,2.57,-.73],[3.4,.27,.3]);box('roof-edge','trim',[0,2.71,-.65],[3.5,.16,.36])
    box('top-rail','railing',[0,1.0,-.79],[3.25,.10,.15]);box('lower-rail','paint',[0,.18,-.79],[3.25,.10,.13])
    for i in range(11):box('baluster-'+str(i),'paint',[(i-5)*.27,.59,-.79],[.062,.76,.066])
    # Foreground doorway edge creates genuine multi-plane separation.
    box('foreground-frame','paint',[-.75,1.4,1.0],[.12,2.8,.17])
    s['filmLights']=[
      {'id':'key','name':'Low golden key','position':[1.5,2.1,1.75],'target':[0,1.46,0],'color':[1,.70,.43],'power':8.2,'size':1.0},
      {'id':'fill','name':'Cool soft reflected light','position':[-1.55,1.82,2],'target':[0,1.46,0],'color':[.68,.83,1],'power':2.2,'size':2.2},
      {'id':'rim','name':'Window edge light','position':[-1.9,2.15,-1.65],'target':[0,1.52,0],'color':[1,.61,.29],'power':5.6,'size':.8}]
    s['filmAtmosphere']={'id':'atmosphere','center':[0,1.6,-3.2],'size':[9,2.7,5.0],'color':[1,.89,.74],'density':.014,'anisotropy':.30,
       'field':{'resolution':32,'seed':73,'variation':.8}}
    s['filmGrade']['exposure']=-.1
    sh=next(x for x in d['shots'] if x['id']==s['shot'])
    sh['focal']=95;sh['camera3d']={'azimuth':-12,'distance':1.96,'elevation':1,'targetX':0,'targetY':1.50,'targetZ':.04,'travelX':.14,'travelZ':-.10,'aperture':4.5}
    sh['name']='Veranda · close portrait'
    validate(s,d['shots'],d['duration']);return d


def portrait(d,s,config):
    """A real editable portrait stage shared by character and film workflows."""
    s['filmEnvironment']={'asset':'sky','strength':.15,'rotation':20}
    s['filmMaterials']=[{'id':'backdrop','name':'Deep slate seamless','color':[.026,.046,.062],'roughness':.91,'metalness':0},
      {'id':'floor','name':'Slate floor','color':[.035,.055,.07],'roughness':.83,'metalness':0}]
    s['filmObjects']=[{'id':'backdrop','name':'Seamless portrait background','shape':'cube','material':'backdrop','position':[0,2,-2.8],'size':[8,4.0,.15],'rotation':[0,0,0]},
      {'id':'floor','name':'Portrait floor','shape':'cube','material':'floor','position':[0,-.055,0],'size':[9,.1,9],'rotation':[0,0,0]}]
    sh=next(x for x in d['shots'] if x['id']==s['shot'])
    # Frame the selected character by its canonical position and height.
    objs=d.get('stage3d',{}).get('objects',[]);char=next((o for o in objs if o['id']==config.get('object')),objs[0]);x,y,z=char['x'],char['y'],char['z'];h=char['height'];target=[x,y+1.48*h,z+.055*h]
    s['filmLights']=[
      {'id':'key','name':'Warm portrait softbox','position':[x-1.1,y+2.14*h,z+1.45],'target':target,'color':[1,.87,.73],'power':7.5,'size':.95},
      {'id':'fill','name':'Neutral eye catchlight','position':[x+.92,y+1.63*h,z+1.68],'target':target,'color':[.89,.94,1],'power':3.8,'size':1.1},
      {'id':'rim','name':'Silver hair edge','position':[x+1.45,y+2.30*h,z-.62],'target':target,'color':[.60,.78,1],'power':4.6,'size':.65}]
    s.pop('filmAtmosphere',None);s['filmGrade']['exposure']=.35
    sh['focal']=90;sh['camera3d']={'azimuth':-8,'distance':1.52*h,'elevation':1,'targetX':target[0],'targetY':target[1],'targetZ':target[2],'aperture':5.6};sh['name']='Character · portrait'
    validate(s,d['shots'],d['duration']);return d
