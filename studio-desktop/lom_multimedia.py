"""Versioned multimedia specifications and explicit Studio control bindings."""
from copy import deepcopy
import hashlib
import json
from pathlib import Path

from lom_realism import check, validate_value, IDENT

RAW = (Path(__file__).parent/'schemas/lmmi_multimedia.json').read_bytes()
SPEC = json.loads(RAW)
SHA = hashlib.sha256(RAW).hexdigest()
VERSION = SPEC['schema']
TYPES = {'LMMI.'+name: obj for name,obj in SPEC['objects'].items()}


def register(db):
    import lom_lbi
    lom_lbi.register(db)
    row = db.execute('SELECT digest FROM lom_schemas WHERE schema_id=?',(VERSION,)).fetchone()
    if row:
        check(row[0]==SHA,'LMMI schema changed without a version change.')
        return
    db.execute('INSERT OR IGNORE INTO lom_schemas VALUES(?,?,?)',(VERSION,SHA,RAW.decode()))
    check(db.execute('SELECT digest FROM lom_schemas WHERE schema_id=?',(VERSION,)).fetchone()[0]==SHA,
          'LMMI registry conflict')
    db.executemany('INSERT OR IGNORE INTO lom_properties VALUES(?,?,?,?,?,?)',(
        (VERSION,kind,key,f['type'],int(f['animatable']),json.dumps(f))
        for kind,obj in TYPES.items() for key,f in obj['props'].items()))


def params(kind,p,*,partial=False):
    obj = TYPES[kind]
    props = obj['props']
    allowed = set(props)|{'id'}
    if obj['adapter'] in ('lens','rig'):
        allowed.add('bind')
    check(type(p) is dict and p.keys()<=allowed,'Unknown '+kind+' property')
    if 'id' in p:
        check(isinstance(p['id'],str) and IDENT.fullmatch(p['id']),'Invalid specification ID')
    if 'bind' in p or obj['adapter']=='rig':
        validate_value(kind+'.bind',{'type':'string'},p.get('bind'),[])
    values = {}
    for key,field in props.items():
        value = p.get(key,field['default'])
        if field['type']!='ref' or value is not None:
            validate_value(kind+'.'+key,field,value,[])
        if field['type']=='list' and 'source' in field:
            bands=value
            if value and isinstance(value[0],list):
                check(len(value)<=1024 and all(type(row) is list and
                      0<len(row)==len(value[0])<=1024 for row in value),'Ragged audio curve')
                if key=='freqResponseCurve':
                    check(len(value[0])==2 and all(type(row[0]) in (int,float)
                          and 0<=row[0]<=96000 for row in value)
                          and all(a[0]<b[0] for a,b in zip(value,value[1:])),
                          'Use ascending frequency and gain pairs')
                    bands=[x[1] for x in value]
                else:
                    check(key=='timeFreqMask','Expected a flat list')
                    bands=[x for row in value for x in row]
            check(len(value)<=1024 and all(type(x) in (float,int) and
                  field['min']<=x<=field['max'] for x in bands),'Invalid '+key+' bands')
            if key=='formantsHz':
                check(1<=len(value)<=12 and all(a<b for a,b in zip(value,value[1:])),
                      'Use ascending formants')
        if key=='holdMs':
            check(len(value)<=128 and all(type(ms) is int and 0<=ms<=2000 for ms in value),
                  'Enter vowel extensions in whole milliseconds, 0 through 2000')
        if key=='melody':
            check(len(value)<=128 and all(type(note) is int and 36<=note<=84 for note in value),
                  'Enter up to 128 MIDI notes from 36 to 84, one per sung vowel')
        values[key]=value
    if partial:
        return values
    if kind=='LMMI.VocalTractFilter':
        check(len(values['formantsHz'])==len(values['formantBandwidthsHz']),
              'Supply a bandwidth for each formant')
    if kind=='LMMI.Edit':
        check(values['inFrame']<values['outFrame'],'Out frame must follow in frame')
    if kind=='LMMI.Caption':
        check(values['end']>values['start'],'Caption must have positive duration')
    if kind=='LMMI.Instrument':
        check(values['lowKey']<=values['rootKey']<=values['highKey'],'Root note outside instrument zone')
    if kind=='LMMI.Sequence' and values['timecode']=='drop':
        from fractions import Fraction
        check(Fraction(values['fpsNumerator'],values['fpsDenominator']) in
              (Fraction(30000,1001),Fraction(60000,1001)),'Unsupported drop-frame rate')
    if kind=='LMMI.Master':
        from film.lmmi_delivery import encoding
        encoding(values)
    return values


def upgrade(group):
    # 1.0 predates optional specification links. Keep stored revisions immutable.
    if isinstance(group,dict) and group.get('schema') in ('lmmi.multimedia/1.0','lmmi.multimedia/1.1','lmmi.multimedia/1.2','lmmi.multimedia/1.3','lmmi.multimedia/1.4','lmmi.multimedia/1.5','lmmi.multimedia/1.6','lmmi.multimedia/1.7','lmmi.multimedia/1.8','lmmi.multimedia/1.9','lmmi.multimedia/1.10'):
        group=deepcopy(group)
        group['schema']=VERSION
        check(isinstance(group.get('specifications'),list),'Invalid legacy plans')
        for row in group['specifications']:
            check(isinstance(row,dict) and isinstance(row.get('kind'),str)
                  and isinstance(row.get('values'),dict),'Invalid legacy plan')
            for key,field in TYPES.get(row['kind'],{}).get('props',{}).items():
                row['values'].setdefault(key,field['default'])
    return group


def validate(doc):
    group = upgrade(doc['lmmi'])
    check(doc.get('format')=='lightek.studio' and type(group) is dict and
          set(group)=={'schema','specifications'} and group['schema']==VERSION,'Unsupported LMMI document')
    rows = group['specifications']
    check(type(rows) is list and len(rows)<=4096,'Invalid LMMI specifications')
    seen={}
    for row in rows:
        check(type(row) is dict and isinstance(row.get('kind'),str) and row['kind'] in TYPES
              and set(row)=={'kind','id','values'},'Invalid LMMI record')
        check(type(row['values']) is dict and row['values'].keys()==TYPES[row['kind']]['props'].keys(),
              'Incomplete LMMI record')
        check(not TYPES[row['kind']]['adapter'],'Store live controls on their Studio objects')
        params(row['kind'],dict(row['values'],id=row['id']))
        check(row['id'] not in seen,'Duplicate LMMI ID')
        seen[row['id']]=row['kind']
    for row in rows:
        for key,spec in TYPES[row['kind']]['props'].items():
            target=row['values'][key]
            if spec['type']=='ref' and target is not None:
                check(seen.get(target)==spec['target'],'Missing or incompatible '+key+' on '+row['id'])


def apply(doc,kind,p,node,*,voice_source=None):
    check(doc.get('format')=='lightek.studio','Select a Studio scene')
    defaults=params(kind,p,partial=True)
    adapter=TYPES[kind]['adapter']
    # Evaluation retains each intermediate. Share immutable mesh/texture payloads
    # unless a property solver can modify nested values downstream.
    result=deepcopy(doc) if doc.get('propertyLinks') else dict(doc)
    if not adapter:
        if 'lmmi' in result:
            result['lmmi']=upgrade(deepcopy(result['lmmi']))
        rows=result.setdefault('lmmi',dict(schema=VERSION,specifications=[]))['specifications']
        ident=p.get('id',node)
        row=next((r for r in rows if r['id']==ident),None)
        if row is None:
            rows.append(dict(id=ident,kind=kind,values=params(kind,p)))
        else:
            check(row['kind']==kind,'LMMI ID belongs to another type')
            row['values'].update({key:p[key] for key in defaults if key in p})
            params(kind,row['values'])
        if kind=='LMMI.GlottalPhonationModel':
            from dialogue.lmmi_take import dry_take, performance
            cue=next(r['values'] for r in rows if r['id']==ident)
            takes=result['lmmiTakes']=dict(result.get('lmmiTakes',{}))
            if cue['text']=='…':
                takes.pop(ident,None)
            else:
                check(cue['start']<doc['duration'],'Speech cue starts outside production')
                if cue['actorId']!='unbound':
                    actor=next((o for o in doc.get('stage3d',{}).get('objects',[])
                                if o['id']==cue['actorId']),None)
                    check(actor and actor.get('rig'),'Choose a rigged dialogue actor')
                if cue['recordedLine']!='synthesis':
                    from dialogue.project_take import recorded
                    take=recorded(doc,cue)
                    check(take['phones'][-1][1]/take['rate']+cue['start']<=doc['duration'],
                          'Extend the scene to fit the recording')
                elif cue['accent']!='system' or cue['emotion']!='neutral' or cue['actorId']!='unbound':
                    if voice_source:
                        take=voice_source(cue)
                    elif doc.get('portraitBrief') and cue['accent'] in ('trinidadEnglish','trinidadElder'):
                        from dialogue.lmmi_portrait import render
                        take=render(cue,doc['portraitBrief'])['dry']
                    else:
                        take=performance(cue['text'],cue['pace'],cue['f0Hz'],cue['accent'],cue['emotion'])
                    check(take['phones'][-1][1]/take['rate']+cue['start']<=doc['duration'],
                          'Extend the scene to fit the spoken line')
                else:
                    take=dry_take(cue['text'],cue['pace'])
                if cue['holdMs']:
                    from dialogue.sustain import sustain
                    check(cue['delivery']=='singing','Use singing delivery for sustained notes')
                    take=sustain(take,cue['holdMs'])
                    check(take['phones'][-1][1]/take['rate']+cue['start']<=doc['duration'],
                          'Extend the scene to fit the sung performance')
                takes[ident]=take.copy()
        return result
    # Preserve unspecified controls, especially authored shot and rig settings.
    changes={key:p[key] for key in defaults if key in p}
    if adapter=='score':
        if 'music' in changes:
            changes['music']=changes['music']=='enabled'
        result.update(changes)
    elif adapter=='lens':
        result['shots']=[dict(s) for s in doc['shots']]
        shots=[s for s in result['shots'] if 'bind' not in p or s['id']==p['bind']]
        check(shots,'No matching shot')
        for shot in shots:
            shot.update(changes)
    elif adapter in ('stage','rig'):
        stage=result.get('stage3d')
        check(isinstance(stage,dict),'Select a 3D scene')
        result['stage3d']=stage=dict(stage)
        if adapter=='stage':
            stage.update(changes)
        else:
            stage['objects']=[dict(o) for o in stage['objects']]
            targets=[o for o in stage['objects'] if o['id']==p['bind'] and o.get('rig')]
            check(len(targets)==1,'Select one rigged stage object')
            check(changes.get('clipStart',0)<result['duration'],'Clip starts outside the scene')
            targets[0].update(changes)
    else:
        raise ValueError('Unsupported Studio binding')
    return result


def reconstruct_character(raw, scene, *, image=None, fit=None):
    """Single Artistry-to-stage binding for manual, assisted and autonomous casting."""
    from artistry.render import compile_character
    from film.reference_rig import reconstruct

    neutral = bool(image and (fit or {}).get("mode") == "neutral-head")
    relief=bool(image and (fit or {}).get("mode")=="portrait-relief")
    if relief:
        from film.portrait_relief import build
        rig,fit=build(image,fit)
        height=1.7
        raw=image
    elif neutral:
        from film.neutral_head import build
        optimize = fit.get("mitsuba", True) is not False
        rig, fit = build(image, fit)
        fit["mitsuba"] = optimize
        if optimize:
            from film.mitsuba_fit import correct
            correction = correct(image, fit, rig)
        height = 1.7
        raw = image
    elif image:
        from film.reference_rig import raster_character

        pigment = image
        if (fit or {}).get("mode") == "portrait-bust":
            from film.portrait_auto import prepare
            pigment, fit = prepare(image, fit)
        rig = raster_character(image, fit)
        if pigment != image:
            rig["materials"][0]["baseMap"] = pigment
        height = 1.7
        raw = image
    else:
        character = compile_character(json.loads(raw))
        rig = reconstruct(character)
        height = character["height"]
    stage = scene["stage3d"]
    check(len(stage["objects"]) == 1, "Choose one target performer")
    obj = stage["objects"][0]
    obj.update(
        rig=rig,
        kind="character",
        performer=True,
        clip=0 if rig["clips"] else -1,
        width=height,
        height=height,
        depth=height,
        color="#ffffff",
    )
    result = apply(
        scene,
        "LMMI.Performance",
        dict(bind=obj["id"], clipRate=1, clipStart=0),
        "performance",
    )
    result = apply(result, "LMMI.Lens", dict(focal=70), "lens")
    result["shots"][0]["camera3d"] = dict(
        azimuth=0,
        elevation=0,
        distance=max(1, height * 3.7),
        targetX=0,
        targetY=height / 2,
        targetZ=0,
    )
    result.setdefault("lmmi", dict(schema=VERSION, specifications=[]))
    for row in result["lmmi"]["specifications"]:
        if (
            row["kind"] == "LMMI.GlottalPhonationModel"
            and row["id"] == "dialogue"
            and any(
                m["name"] == "Jaw open"
                for p in rig["parts"]
                for m in p.get("morphs", [])
            )
        ):
            row["values"]["actorId"] = obj["id"]
    validate(result)
    if image and fit.get("mode") in ("portrait-bust","portrait-relief"):
        result["shots"][0]["focal"] = 135
        result["shots"][0]["camera3d"].update(distance=4*height,aperture=16)
    if neutral:
        result.pop("referenceImage",None)
        result.pop("artistrySource",None)
        result["referenceFit"]=fit
        result.pop("neutralCorrection", None)
        if optimize:
            result["neutralCorrection"] = correction
        result["shots"][0]["focal"]=105
        result["shots"][0]["camera3d"].update(distance=4.8,aperture=16,targetZ=-.06)
    elif image:
        result.update(referenceImage=image, referenceFit=fit)
    else:
        result["artistrySource"] = raw
    result.update(
        conceptSource=hashlib.sha256(raw.encode()).hexdigest(),
        reconstruction=dict(
            schema="portrait-relief/1" if relief else "neutral-head/1" if neutral else "portrait-volume/1" if image else "artistry-volume/1",
            provider="LMMI",
            depth="estimated",
            surfaces=len(rig["parts"]),
            joints=len(rig["nodes"]),
        ),
    )
    return result
