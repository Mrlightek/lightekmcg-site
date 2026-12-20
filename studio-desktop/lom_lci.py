"""Offline LCI records. Capability descriptors never grant execution authority."""
import hashlib
import json
import math
import re
from pathlib import Path

RAW=(Path(__file__).parent/'schemas/lci_schema_v1.0.0.json').read_bytes()
SPEC=json.loads(RAW)
SHA=hashlib.sha256(RAW).hexdigest()
VERSION='lci/'+SPEC['lci_spec_version']
TYPES=SPEC['object_types']
DEFS=SPEC['json_schema']['$defs']
CONCRETE={k:'lci'+v['name'] for k,v in TYPES.items()
          if v['kind']=='object_type' and not v['abstract']}


def require(ok,detail,code='VALIDATION_FAILED'):
    if not ok:
        raise ValueError('LCI_E_'+code+' '+detail)


def lineage(kind):
    result=[]
    while kind:
        require(kind in TYPES and kind not in result,'Invalid type hierarchy')
        result.append(kind)
        kind=TYPES[kind]['extends']
    return result[::-1]


def fields(kind):
    return {k:v for parent in lineage(kind) for k,v in DEFS[parent]['properties'].items()}


FIELDS={k:fields(k) for k in TYPES}


def register(db):
    row=db.execute('SELECT digest FROM lom_schemas WHERE schema_id=?',(VERSION,)).fetchone()
    if row:
        require(row[0]==SHA,'Registry version collision','CONFLICT')
        return
    db.execute('INSERT OR IGNORE INTO lom_schemas VALUES(?,?,?)',(VERSION,SHA,RAW.decode()))
    db.executemany('INSERT OR IGNORE INTO lom_properties VALUES(?,?,?,?,?,?)',
        ((VERSION,k,name,f.get('x-lci-enum',f.get('type',f.get('$ref'))),0,json.dumps(f))
         for k,props in FIELDS.items() for name,f in props.items()))


def validate_field(f,v,path,semantic):
    if '$ref' in f:
        return validate_record(v,f['$ref'].split('/')[-1],semantic)
    t=f.get('type')
    if not t:return
    require(type(v) in {'string':(str,), 'boolean':(bool,), 'array':(list,),
                        'object':(dict,), 'integer':(int,), 'number':(float,int)}[t],path)
    if 'enum' in f:require(v in f['enum'],path)
    if 'const' in f:require(v==f['const'],path)
    if t=='string':
        require(f.get('minLength',0)<=len(v)<=f.get('maxLength',len(v)),path)
        if 'pattern' in f:require(re.search(f['pattern'],v),path)
    if t in ('integer','number'):
        require((type(v)==int or math.isfinite(v)) and f.get('minimum',v)<=v<=f.get('maximum',v),path)
    if t=='array':
        require(len(v)>=f.get('minItems',0),path)
        for item in v:validate_field(f['items'],item,path+'[]',semantic)
    if t=='object':
        require(len(v)<=f.get('maxProperties',len(v)),path)
        for item in v.values():validate_field(f.get('additionalProperties',{}),item,path+'.*',semantic)


def validate_record(row,kind=None,semantic=True):
    require(type(row)==dict,'Expected record')
    kind=kind or row.get('type')
    require(type(kind)==str and kind in TYPES and not TYPES[kind]['abstract'],'Unknown or abstract type')
    props=FIELDS[kind]
    # Compile the supplied strict wrapper at the outside of the inheritance chain.
    if kind in CONCRETE:
        strict=DEFS[kind+'.strict']
        require(strict['unevaluatedProperties'] is False and row.get('type')==strict['properties']['type']['const'],kind)
    require(row.keys()<=props.keys(),kind+' unexpected field')
    for parent in lineage(kind):
        require(set(DEFS[parent].get('required',[]))<=row.keys(),parent+' missing required field')
    for key,v in row.items():validate_field(props[key],v,kind+'.'+key,semantic)
    if semantic:
        from lci_policy import evidence
        if kind in CONCRETE or kind=='lci.core.Confidence':evidence(row)
        if kind in CONCRETE:require(row['schema_version']==SPEC['lci_spec_version'],'Unsupported version')
    return row


def validate(group):
    require(type(group)==dict and set(group)=={'schema','records'} and group['schema']==VERSION
            and type(group['records'])==list,'Invalid LCI collection')
    records={}
    for row in group['records']:
        require(isinstance(row,dict) and isinstance(row.get('type'),str) and row['type'] in CONCRETE,'Concrete type required')
        validate_record(row)
        require(row['type'] in CONCRETE and row['id'] not in records,'Duplicate or embedded record')
        records[row['id']]=row
    for row in records.values():
        for _,dest,expected in references(row):
            if dest in records and expected in TYPES:
                require(expected in lineage(records[dest]['type']),'Reference type mismatch')
        if row['epistemic_state']=='verified':
            result=records.get(row.get('verification_result_ref')) if row['type']!='lci.remediation.VerificationResult' else row
            require(result and result['type']=='lci.remediation.VerificationResult' and
                    result.get('independence_satisfied') and result.get('executor_ref')!=result.get('verifier_ref'),
                    'Independent verification required','INVALID_TRANSITION')


def references(row):
    for key,value in row.items():
        f=FIELDS[row['type']][key]
        target=f.get('items',f).get('x-lci-ref')
        if target:
            for dest in value if isinstance(value,list) else [value]:
                yield key,dest,target


def apply(doc,kind,params):
    rows=list(doc.get('lci',{}).get('records',[]))
    index=next((i for i,r in enumerate(rows) if r['id']==params.get('id')),len(rows))
    old=rows[index] if index<len(rows) else {}
    if old:
        from lci_policy import transition
        transition(old['epistemic_state'],params.get('epistemic_state',old['epistemic_state']))
        if kind=='lci.ir.ForensicArtifact' and 'custody_chain' in params:
            before=old.get('custody_chain',[])
            require(params['custody_chain'][:len(before)]==before,'Append-only custody','INTEGRITY_MISMATCH')
        if kind=='lci.governance.AuditRecord':
            require(all(old.get(k)==v for k,v in params.items()),'Immutable audit record','INTEGRITY_MISMATCH')
    require(old.get('type',kind)==kind,'Cannot change record type')
    row=dict(old,**params,type=kind,schema_version=SPEC['lci_spec_version'])
    require(row.get('epistemic_state')!='verified' or old==row,'Use independent verification','INVALID_TRANSITION')
    rows[index:index+1]=[row]
    group=dict(schema=VERSION,records=rows)
    validate(group)
    return dict(doc,lci=group)


def describe(kind):
    props={}
    for parent in lineage(kind):
        for k,f in DEFS[parent]['properties'].items():
            item=f.get('items',f)
            info=dict(type={'number':'float','integer':'int','array':'list','boolean':'bool'}.get(f.get('type'),f.get('type','map')),
                      note=f.get('description',''),unit=f.get('x-lci-unit',''),owner=parent)
            for src,dst in [('minimum','min'),('maximum','max'),('default','default')]:
                if src in f:info[dst]=f[src]
            if 'enum' in item:
                info['enum']=item['enum']
                info['enumDocs']={e['id']:e['description'] for e in SPEC['enums'][item['x-lci-enum']]['values']}
            info['definition']=TYPES[parent]['properties'].get(k,{})
            props[k]=info
    return dict(fields=props,ide=TYPES[kind]['ide'],
                functions=[f for p in lineage(kind) for f in TYPES[p]['functions']],
                relations=[r for p in lineage(kind) for r in TYPES[p]['relationships']])


def discover(rows):
    assigned={r['target_ref'] for r in rows if r['type']=='lci.posture.ProfileAssignment'}
    suggestions=[]
    for cap in SPEC['capability_registry']:
        # Other predicates are natural-language guidance, not executable conditions.
        targets=[]
        if cap['id'] in ('lci.cap.iot.assess_baseline','lci.cap.posture.auto_match_profiles'):
            targets=[r['id'] for r in rows if 'lci.asset.Asset' in lineage(r['type']) and r['id'] not in assigned
                     and (cap['domain']!='iot' or r['type']=='lci.iot.IoTDevice')]
        if targets:suggestions.append(dict(id=cap['id'],targets=targets,condition=cap['discovery']['suggest_when']))
    return suggestions


def review(rows):
    from lci_policy import matches
    result=[]
    for row in rows:
        profiles=[p for p in SPEC['profiles'] if matches(row,p)]
        unbound={v['name'] for p in profiles for m in p['members'] for v in m['parameters'] if v['value'] is None}
        result.append(dict(id=row['id'],profiles=[p['profile_key'] for p in profiles],unbound=sorted(unbound)))
    return result


def index_values(row,kind,index):
    """Map embedded structs by identity during a single LOM write."""
    for key,value in row.items():
        field=FIELDS[kind][key]
        ref=field.get('items',field).get('$ref')
        if not ref:continue
        child=ref.split('/')[-1]
        for item in value if isinstance(value,list) else [value]:
            index[id(item)]=child
            index_values(item,child,index)


def preserve(previous,current):
    """Check append-only history when a project is saved outside Kaiso."""
    after={r['id']:r for r in current.get('records',[])}
    for before in previous.get('records',[]):
        row=after.get(before['id'])
        if before['type']=='lci.governance.AuditRecord':
            require(before==row,'Immutable audit record','INTEGRITY_MISMATCH')
        if before['type']=='lci.ir.ForensicArtifact':
            chain=before.get('custody_chain',[])
            require(row and row.get('custody_chain',[])[:len(chain)]==chain,'Append-only custody','INTEGRITY_MISMATCH')
        if row is None:continue
        from lci_policy import transition
        transition(before['epistemic_state'],row['epistemic_state'])
        if row['epistemic_state']=='verified':
            require(before==row,'Reverify a changed record','INVALID_TRANSITION')
