"""Production style recipes write the existing Studio controls on a new projection."""
from copy import deepcopy
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import re

import lom_realism as characters
from lom_realism import check, number

RAW=(Path(__file__).parent/'schemas/production_styles.json').read_bytes()
SPEC=json.loads(RAW)
SHA=hashlib.sha256(RAW).hexdigest()
VERSION=SPEC['schema']
DOMAINS=SPEC['domains']
LOOKS=SPEC['productions']
SELECTORS={'Production.Style':'productionStyle','Environment.Style':'environmentStyle',
           'Props.Style':'propStyle','Lighting.Style':'lightingStyle',
           'Cinematography.Style':'cameraStyle','Music.Style':'musicStyle'}
FIELDS={
    'environment':dict(sky='color',floor='color',fog='color',density=(0,100),
                       weather={'clear','fog','rain','snow'},amount=(0,100),wind=(-100,100)),
    'props':dict(roughness=(0,1),metallic=(0,1),color='color',finish={'RATTAN','LEATHER','VELVET','WEAVE'}),
    'lighting':dict(light=(0,100),keyAzimuth=(-90,90),rimGain=(0,100),shadows=bool,
                    bloom=(0,100),key=(0,100),fill=(0,100),color='color',exposure=(-100,100)),
    'cinematography':dict(aperture=(.7,32),sway=(0,.5),inertia=(.3,3),focal=(8,800),
                          fadeIn=(0,2),fadeOut=(0,2)),
    'music':dict(low=(-12,12),mid=(-12,12),high=(-12,12),threshold=(-36,0),ratio=(1,12),
                 ceiling=(-6,-.1),reverb=(0,1),delay=(0,1),scoreGain=(0,1),masterDb=(-48,12))
}
TARGETS={'props','cinematography','music'}
OPTIONS={'style','groups','recipes','targets','overrides','characters'}

def register(db):
    db.execute("CREATE TABLE IF NOT EXISTS lom_starters(name TEXT PRIMARY KEY, params TEXT NOT NULL)")
    db.executemany("INSERT OR IGNORE INTO lom_starters VALUES(?,?)",
                   [(key,json.dumps(dict(style=key))) for key in ("auto",*LOOKS)])
    db.execute('INSERT OR IGNORE INTO lom_schemas VALUES(?,?,?)',(VERSION,SHA,RAW.decode()))
    check(db.execute('SELECT digest FROM lom_schemas WHERE schema_id=?',(VERSION,)).fetchone()[0]==SHA,
          'Production style version conflict.')

def fields(domain,values):
    check(type(values) is dict and values.keys()<=FIELDS[domain].keys(),'Unknown '+domain+' control')
    for name,v in values.items():
        spec=FIELDS[domain][name]
        if spec=='color':valid=isinstance(v,str) and re.fullmatch('#[0-9A-Fa-f]{6}',v)
        elif spec is bool:valid=type(v) is bool
        elif type(spec) is set:valid=isinstance(v,str) and v in spec
        else:valid=number(v) and spec[0]<=v<=spec[1]
        check(valid,'Invalid '+domain+'.'+name)

def normalize(kind,p):
    check(type(p) is dict,'Expected a style request')
    if kind!='Production.Style':
        domain=kind.split('.')[0].lower()
        check(p.keys()<={'style','bind','overrides'} and 'style' in p,'Choose a domain recipe')
        p={'groups':[domain],'recipes':{domain:p['style']},'overrides':{domain:p.get('overrides',{})},
           'targets':{domain:p['bind']} if 'bind' in p else {}}
    check(p.keys()<=OPTIONS,'Unknown production style option')
    style=p.get('style','auto')
    check(isinstance(style,str) and (style=='auto' or style in LOOKS),'Unknown production style')
    groups=p.get('groups',list(DOMAINS))
    check(type(groups) is list and groups and all(type(g) is str and g in DOMAINS for g in groups)
          and len(set(groups))==len(groups),'Choose distinct style groups')
    for key in ('recipes','targets','overrides'):
        data=p.get(key,{})
        check(type(data) is dict and data.keys()<=set(groups),'Settings outside selected groups')
        for g,v in data.items():
            if key=='recipes':
                check(isinstance(v,str) and v in DOMAINS[g],'Unknown '+g+' recipe')
            elif key=='targets':
                ids=[v] if isinstance(v,str) else v
                check(g in TARGETS and type(ids) is list and 0<len(ids)<=256
                      and all(isinstance(i,str) and i for i in ids) and len(set(ids))==len(ids),
                      'Invalid '+g+' targets')
            else:fields(g,v)
    if 'characters' in p:
        c=p['characters']
        check(type(c) is dict and c.keys()<={'bind','groups','style','overrides','characterType'},'Invalid cast style')
        characters.style_params(c)
    return p

@lru_cache(maxsize=64)
def template(domain,recipe):
    values=DOMAINS[domain][recipe]
    fields(domain,values)
    return tuple(values.items())

def automatic(doc):
    # Explicit style always wins. Infer from the cast only on first assignment.
    prior=doc.get('productionStyle',{}).get('style')
    if isinstance(prior,str) and prior in LOOKS:return prior
    tags=set(characters.tags(doc).values())
    if len(tags)==1:return SPEC['defaults'][next(iter(tags))]
    if any(t.get('rhythm') for t in doc.get('musicSession',{}).get('tracks',[])):return 'mas_night'
    return 'island_dawn'

def selected(items,targets):
    if targets is None:return items
    ids=[targets] if isinstance(targets,str) else targets
    result=[x for x in items if x['id'] in ids]
    check(len(result)==len(ids) and {x['id'] for x in result}==set(ids),'Missing or ambiguous style target')
    return result

def apply(doc,kind,params,opening=True,closing=True):
    p=normalize(kind,params)
    out=deepcopy(doc)
    style=p.get('style','auto')
    if style=='auto':style=automatic(doc)
    stage=out.get('stage3d')
    groups=p.get('groups',list(DOMAINS))
    provenance=out.setdefault('productionStyle',{'schema':VERSION,'style':style,'layers':[]})
    if kind=='Production.Style' and ('style' in p or len(groups)==len(DOMAINS)):
        provenance['style']=style
    layers={x['id']:x for x in provenance['layers']}
    effects=[]
    for domain in groups:
        recipe=p.get('recipes',{}).get(domain,LOOKS[style][domain])
        overrides=p.get('overrides',{}).get(domain,{})
        settings=dict(template(domain,recipe),**overrides)
        targets=p.get('targets',{}).get(domain)
        changes=[]
        def write(obj,path,**values):
            for field,value in values.items():
                if obj.get(field)!=value:
                    changes.append([path,field,obj.get(field),value])
                    obj[field]=value
        def take(*keys):
            return {k:settings[k] for k in keys if k in settings}
        s=settings
        if domain=='environment':
            if stage:
                write(stage,'stage',**take('sky','floor'))
                write(stage.setdefault('atmosphere',{}),'atmosphere',color=s['fog'],density=s['density'])
                write(stage.setdefault('precipitation',{}),'precipitation',
                      kind='none' if s['weather'] in ('fog','clear') else s['weather'],**take('amount','wind'))
            if not stage or out.get('use3D') is False or out.get('actors'):
                write(out.setdefault('ground',{'surface':'room'}),'ground',color=s['floor'])
                write(out.setdefault('weather',{}),'weather',kind=s['weather'],intensity=s['amount'],wind=s['wind'])
        elif domain=='props':
            props=[o for o in (stage or {}).get('objects',[]) if o['kind']!='character' and not o.get('performer')]
            if out.get('showChair') and out.get('chair'):props.append({'id':'@chair'})
            for obj in selected(props,targets):
                if obj['id']=='@chair':write(out['chair'],'chair',finish=s['finish'])
                else:write(obj,obj['id'],**take('roughness','metallic','color'))
        elif domain=='lighting':
            if stage:write(stage,'stage',**take('light','keyAzimuth','rimGain','shadows','bloom'))
            for shot in out['shots']:
                if not stage or out.get('use3D') is False:
                    lighting=shot.setdefault('lighting',{'cast':{}})
                    practical=lighting.setdefault('practical',{'x':70 if s['keyAzimuth']>0 else 30,'y':32,'radius':30})
                    write(practical,shot['id']+'/practical',intensity=s['fill'],color=s['color'])
                for actor in out['actors']:
                    cast=shot.setdefault('lighting',{}).setdefault('cast',{})
                    write(cast.setdefault(actor['id'],{}),shot['id']+'/'+actor['id'],
                          side='left' if s['keyAzimuth']<=0 else 'right',**take('key','fill','color','exposure'))
        elif domain=='cinematography':
            for shot in selected(out['shots'],targets):
                write(shot,shot['id'],**take('focal'))
                if stage and out.get('use3D') is not False:
                    camera=shot.setdefault('camera3d',dict(azimuth=25,elevation=15,distance=7,targetX=0,targetY=1,targetZ=0))
                    write(camera,shot['id'],**take('aperture','inertia','sway'))
                else:
                    for field,boundary in [('fadeIn',opening and shot is out['shots'][0]),
                                           ('fadeOut',closing and shot is out['shots'][-1])]:
                        if (boundary and field not in shot) or field in overrides:
                            write(shot,shot['id'],**take(field))
        elif domain=='music':
            session=out.get('musicSession')
            tracks=selected((session or {}).get('tracks',[]),targets)
            if targets is not None:
                check(overrides.keys()<={'reverb','delay'},'A track selection only affects track sends')
            if session and targets is None:
                write(session,'mix',**take('masterDb'))
                master=session.setdefault('mastering',{})
                write(master,'mastering',enabled=True,limiter=True,normalize=master.get('normalize',False),
                      target=master.get('target',-14),**take('low','mid','high','threshold','ratio','ceiling'))
            if targets is None and (out.get('music') or out.get('scoreNotes')):
                write(out,'score',musicGain=s['scoreGain'])
            for track in tracks:
                fx=track.setdefault('fx',dict(highpass=0,delayBeats=.75,feedback=.28,threshold=-18,ratio=3))
                write(fx,track['id'],**take('reverb','delay'))
        layer=dict(id=domain,recipe=recipe,overrides=deepcopy(overrides))
        if targets is not None:layer['bind']=deepcopy(targets)
        layers[domain]=layer
        effects.append(dict(domain=domain,recipe=recipe,changes=changes))
    provenance['layers']=list(layers.values())
    if 'characters' in p:
        out,cast=characters.apply_style(out,p['characters'])
        effects.extend(cast)
    return out,effects

def validate_record(record):
    check(type(record) is dict and set(record)=={'schema','style','layers'} and record['schema']==VERSION,
          'Unsupported production style')
    check(isinstance(record['style'],str) and record['style'] in LOOKS,'Unknown production style')
    layers=record['layers']
    check(type(layers) is list and 0<len(layers)<=len(DOMAINS),'Invalid production layers')
    seen=set()
    for layer in layers:
        check(type(layer) is dict and {'id','recipe','overrides'}<=layer.keys()<={'id','recipe','overrides','bind'},
              'Invalid style layer')
        g=layer['id']
        check(isinstance(g,str) and g in DOMAINS and g not in seen,'Unknown or duplicate domain')
        seen.add(g)
        normalize('Production.Style',dict(groups=[g],recipes={g:layer['recipe']},overrides={g:layer['overrides']},
                                         targets={g:layer['bind']} if 'bind' in layer else {}))

def apply_document(doc,kind,params):
    if doc.get('format')=='lightek.studio':
        return apply(doc,kind,params)
    check(doc.get('format')=='lightek.sequence' and doc.get('clips'),'Choose a scene or populated sequence')
    p=normalize(kind,params)
    check(not p.get('targets') and not p.get('characters'),'Bind individual targets in their source scenes')
    out={k:deepcopy(v) for k,v in doc.items() if k!='clips'}
    effects=[]
    # Resolve one palette for the cut even if the cast changes between shots.
    if p.get('style','auto')=='auto':
        p=dict(p,style=automatic(doc['clips'][0]['scene']))
    out['clips']=[]
    for i,clip in enumerate(doc['clips']):
        scene,changes=apply(clip['scene'],'Production.Style',p,i==0,i==len(doc['clips'])-1)
        out['clips'].append({**clip,'scene':scene})
        effects.extend(dict(change,clip=clip['id']) for change in changes)
    return out,effects


def starters(db):
    result={}
    for name,raw in db.execute('SELECT name,params FROM lom_starters ORDER BY name'):
        check(re.fullmatch('[a-z][a-z0-9_]{0,47}',name),'Invalid starter name')
        params=json.loads(raw)
        normalize('Production.Style',params)
        result[name]=params
    return result
