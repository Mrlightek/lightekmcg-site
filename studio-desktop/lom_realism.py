"""Shared schema for the LOM store, Kaiso compiler and Studio inspectors."""
from copy import deepcopy
import hashlib
from functools import lru_cache
import json
import math
from pathlib import Path
import re

_RAW = (Path(__file__).parent / 'schemas/lom_realism_schema.json').read_bytes()
SPEC = json.loads(_RAW)
VERSION = SPEC['schema']
SHA = hashlib.sha256(_RAW).hexdigest()
OBJECTS = SPEC['objects']
PRESETS = {k:v for k,v in SPEC['presets'].items() if set(v) <= OBJECTS.keys()}
SELECTORS = {name:('facsChannel' if name=='FACSChannel' else name[0].lower()+name[1:])
             for name in (*OBJECTS,'Preset')}
IDENT = re.compile(r'[A-Za-z_][A-Za-z0-9_-]{0,79}')
DDL = """
CREATE TABLE IF NOT EXISTS lom_schemas(
 schema_id TEXT PRIMARY KEY, digest TEXT NOT NULL, definition TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lom_properties(
 schema_id TEXT REFERENCES lom_schemas(schema_id), object_type TEXT NOT NULL,
 property TEXT NOT NULL, value_type TEXT NOT NULL, animatable INTEGER NOT NULL,
 definition TEXT NOT NULL, PRIMARY KEY(schema_id,object_type,property));
"""

def check(ok, message):
    if not ok:
        raise ValueError(message)

def register(db):
    db.execute('INSERT OR IGNORE INTO lom_schemas VALUES(?,?,?)',
               (STYLES['schema'],STYLE_SHA,STYLE_RAW.decode()))
    check(db.execute('SELECT digest FROM lom_schemas WHERE schema_id=?',(STYLES['schema'],)).fetchone()[0]
          ==STYLE_SHA,'Style schema changed without a version change.')
    row = db.execute('SELECT digest FROM lom_schemas WHERE schema_id=?',(VERSION,)).fetchone()
    if row:
        check(row[0] == SHA, 'Realism schema changed without a version change.')
        return
    db.execute('INSERT INTO lom_schemas VALUES(?,?,?)',(VERSION,SHA,_RAW.decode()))
    db.executemany('INSERT INTO lom_properties VALUES(?,?,?,?,?,?)', (
        (VERSION,kind,name,s['type'],int(s.get('animatable',False)),json.dumps(s))
        for kind,obj in OBJECTS.items() for name,s in obj['props'].items()))

def number(x):
    return type(x) in (int,float) and abs(x) <= 1.7976931348623157e308 and math.isfinite(x)

def validate_value(path,s,v,warnings):
    t = s['type']
    error = path+' expects '+t
    if t == 'enum':
        check(any(type(v) is type(x) and x==v for x in s['enum']),error+' '+str(s['enum']))
        return
    if t == 'bool':
        check(type(v) is bool,error)
        return
    if t in ('string','ref','asset'):
        check(isinstance(v,str) and 0<len(v.strip())<=512,error)
        if t=='asset':
            check(re.fullmatch('[a-f0-9]{64}',v),path+' needs a SHA-256 asset ID')
        return
    if t=='list':
        check(type(v) is list,error)
        if path.endswith('.aovs'):
            check(all(isinstance(x,str) and x.strip() for x in v) and len(set(v))==len(v),error)
        return
    if t=='map':
        check(type(v) is dict and all(isinstance(k,str) and k for k in v),error)
        values = v.values()
    elif t in ('vec2','vec3','rgb_linear'):
        check(type(v) is list and len(v)==(2 if t=='vec2' else 3),error)
        values = v
    else:
        check(t=='float' or (t=='int' and type(v) is int),error)
        values = [v]
    for x in values:
        check(number(x),error)
        if 'min' in s:
            check(s['min']<=x<=s['max'],f"{path} outside [{s['min']}, {s['max']}]")
        if 'plausible' in s:
            lo,hi=s['plausible']
            if not lo<=x<=hi:
                warnings.append(f'{path} outside suggested range [{lo}, {hi}]')

def component(kind,params,warnings,fill=True):
    check(isinstance(kind,str) and kind in OBJECTS,'Unknown realism type')
    fields=OBJECTS[kind]['props']
    check(type(params) is dict and params.keys()<=fields.keys()|{'id','bind'},'Unknown '+kind+' field')
    result={'component':kind,'id':params.get('id',kind)}
    check(isinstance(result['id'],str) and IDENT.fullmatch(result['id']),'Invalid component ID')
    if 'bind' in params:
        check(isinstance(params['bind'],str) and params['bind'].strip(),'Invalid binding')
        result['bind']=params['bind']
    for name,s in fields.items():
        if name not in params and 'default' not in s:
            check(s['type'] in ('ref','asset'),kind+'.'+name+' is required')
            continue
        check(fill or name in params,kind+'.'+name+' missing')
        v=params.get(name,s.get('default'))
        validate_value(kind+'.'+name,s,v,warnings)
        result[name]=deepcopy(v)
    if kind=='Camera':
        check(result['near_clip']<result['far_clip'],'Camera clipping planes reversed')
    return result

def validate(block,character_type=None,bindings=None):
    check(type(block) is dict and set(block)=={'schema','components'} and block['schema']==VERSION,
          'Unsupported realism document')
    rows=block['components']
    check(type(rows) is list and len(rows)<=4096,'Invalid realism components')
    profiles={x.get('bind'):x.get('name') for x in rows if type(x) is dict
              and x.get('component')=='StyleProfile' and isinstance(x.get('bind',''),str)}
    by_id={}
    warnings=[]
    for row in rows:
        check(type(row) is dict,'Invalid realism component')
        local=[]
        component(row.get('component'),{k:v for k,v in row.items() if k!='component'},local,False)
        profile=profiles.get(row.get('bind'))
        tag=character_type or (bindings or {}).get(row.get('bind'))
        human=tag=='realistic' if tag else profile in (None,'photoreal')
        if row['component']=='FaceAnatomy' and not human:
            local=[]
        if row['component']=='StyleProfile' and not human:
            local=[msg for msg in local if not msg.startswith('StyleProfile.eye_scale ')]
        warnings.extend(local)
        check(row['id'] not in by_id,'Duplicate realism ID')
        by_id[row['id']]=row
    for row in rows:
        if row['component']!='AnimCurve':
            continue
        target,_,field=row['target'].partition('.')
        check(target in by_id,'Unknown curve target')
        spec=OBJECTS[by_id[target]['component']]['props'].get(field,{})
        check(spec.get('animatable'),row['target']+' is not keyable')
        last=None
        for key in row['keys']:
            check(type(key) is list and len(key)==4 and number(key[0]) and key[0]>=0,
                  'Expected [seconds,value,in_tangent,out_tangent]')
            t,v,a,b=key
            check(last is None or (t-last)*1000+1e-8>=row['min_key_gap'],'Keys too close or out of order')
            last=t
            validate_value(row['target'],spec,v,warnings)
            for tangent in (a,b):
                check(number(tangent) or (type(v) is list and type(tangent) is list
                      and len(tangent)==len(v) and all(map(number,tangent))),'Invalid tangent')
    return list(dict.fromkeys(warnings))

def apply(scene,kind,p):
    out=deepcopy(scene)
    block=out.setdefault('realism',{'schema':VERSION,'components':[]})
    entries={x['id']:x for x in block['components']}
    if kind=='Preset':
        check(p.get('name') in PRESETS,'Unknown realism preset')
        updates=PRESETS[p['name']]
    else:
        updates={kind:p}
    for typ,params in updates.items():
        key=params.get('id',typ)
        check(isinstance(key,str),'Invalid component ID')
        prev=entries.get(key,{})
        check(prev.get('component',typ)==typ,'Choose a distinct ID for a different component type')
        prior={k:v for k,v in prev.items() if k!='component'}
        row=component(typ,{**prior,**params},[])
        entries[key]=row
        if typ=='Camera' and 'focal_length' in params:
            shots=[x for x in out['shots'] if x['id']==row.get('bind',out['shots'][0]['id'])]
            check(shots,'Unknown camera shot')
            shots[0]['focal']=row['focal_length']
        if typ=='LightRig' and 'key_azimuth' in params and out.get('stage3d'):
            out['stage3d']['keyAzimuth']=row['key_azimuth']
    block['components']=list(entries.values())
    return out

# The type travels with the character. A style is a separately chosen set of effects.
STYLE_RAW = (Path(__file__).parent/'schemas/character_styles.json').read_bytes()
STYLES = json.loads(STYLE_RAW)
STYLE_SHA = hashlib.sha256(STYLE_RAW).hexdigest()
GROUP = {k:g for g,types in STYLES['groups'].items() for k in types}


def cast(doc):
    return [*doc.get('actors',[]),*(x for x in (doc.get('stage3d') or {}).get('objects',[])
                                 if x.get('kind')=='character')]


def tags(doc):
    return {x['id']:x['characterType'] for x in cast(doc) if 'characterType' in x}


def check_cast(doc):
    warnings=[]
    for actor in cast(doc):
        tag=actor.get('characterType')
        if 'characterType' in actor:
            check(tag in STYLES['types'],'Unknown character type')
        if 'realism' in actor:
            warnings.extend(actor['id']+' · '+x for x in validate(actor['realism'],tag))
    return warnings


def style_params(p):
    targets=p.get('bind')
    targets=[targets] if isinstance(targets,str) else targets
    check(type(targets) is list and 1<=len(targets)<=32 and all(isinstance(x,str) and x.strip() for x in targets)
          and len(set(targets))==len(targets),'Choose distinct character IDs')
    if 'characterType' in p:
        check(p['characterType'] in STYLES['types'],'Unknown character type')
    if 'style' in p:
        check(isinstance(p['style'],str) and p['style'] in STYLES['styles'],'Unknown style')
    groups=p.get('groups',list(STYLES['groups']))
    check(type(groups) is list and all(isinstance(g,str) and g in STYLES['groups'] for g in groups)
          and len(set(groups))==len(groups),'Invalid effect groups')
    overrides=p.get('overrides',{})
    check(type(overrides) is dict,'Expected component overrides')
    for kind,fields in overrides.items():
        check(GROUP.get(kind) in groups and type(fields) is dict and
              fields.keys()<=OBJECTS[kind]['props'].keys(),'Override outside selected groups')
        component(kind,fields,[])


@lru_cache(maxsize=128)
def _templates(style,groups):
    # Cache only validated shared defaults. Never retain a cast member or its overrides.
    return {kind:component(kind,fields,[]) for kind,fields in STYLES['styles'][style].items()
            if GROUP[kind] in groups}


def apply_style(doc,p):
    style_params(p)
    out=deepcopy(doc)
    targets=p['bind'] if type(p['bind']) is list else [p['bind']]
    effects=[]
    for key in targets:
        matches=[a for a in cast(out) if a['id']==key]
        check(len(matches)==1,'Select one unambiguous character')
        effects.append(_style_one(matches[0],p))
    return out,effects


def _style_one(actor,p):
    tag=p.get('characterType',actor.get('characterType','other'))
    actor['characterType']=tag
    style=p.get('style',STYLES['defaults'][tag])
    groups=p.get('groups',list(STYLES['groups']))
    templates=_templates(style,tuple(sorted(groups)))
    recipe=deepcopy(STYLES['styles'][style])
    for kind,fields in p.get('overrides',{}).items():
        recipe.setdefault(kind,{}).update(fields)
    before={r['id']:r for r in actor.get('realism',{}).get('components',[])}
    changed={}
    for kind,fields in recipe.items():
        group=GROUP[kind]
        if group not in groups:continue
        prior=before.get(kind,{})
        if not prior and kind in templates and kind not in p.get('overrides',{}):
            row=deepcopy(templates[kind])
        else:
            check(prior.get('component',kind)==kind,'Conflicting character component ID')
            row=component(kind,{**{k:v for k,v in prior.items() if k!='component'},**fields},[])
        before[kind]=row
        changed.setdefault(group,{})[kind]=fields
    if changed:
        actor['realism']={'schema':VERSION,'components':list(before.values())}
    # Translate supported surface values into canonical rig slots used by both
    # preview and export. Leave pigment, texture maps and unrelated slots intact.
    slots=[]
    roles={'complexion':'SkinMaterial','pinna':'SkinMaterial','silver':'HairMaterial',
           'cotton':'FabricMaterial','linen':'FabricMaterial','skin':'SkinMaterial','hair':'HairMaterial'}
    for i,m in enumerate(actor.get('rig',{}).get('materials',[])):
        role=m.get('surfaceType') or actor.get('materialStyles',{}).get(str(i))
        kind=roles.get(role)
        if not kind:continue
        fields=changed.get(GROUP[kind],{}).get(kind,{})
        if 'roughness' in fields:
            slots.append(dict(slot=i,name=m.get('name'),old=m.get('roughness'),new=fields['roughness']))
            m['roughness']=fields['roughness']
    return dict(bind=actor['id'],characterType=tag,style=style,groups=changed,materials=slots)
