"""Frame channels shared by the LOM catalog, Kaiso and native film workers."""
from math import isfinite

def req(ok,message):
    if not ok:raise ValueError(message)

def channels(o):
    for key in ('x','y','z','rotation'):
        if key in o:yield ('placement',key,None)
    rig=o.get('rig') or {}
    for i,node in enumerate(rig.get('nodes',[])):
        for kind in ('jointYaws','jointRolls'):
            yield (kind,node.get('name') or str(i),i)
    for name in sorted({m['name'] for p in rig.get('parts',[]) for m in p.get('morphs',[])}):
        yield ('expression',name,None)
    for i,rule in enumerate(o.get('ik',[])):
        yield ('ik',str(rule['root'])+'To'+str(rule['tip']),i)
    clip=o.get('clip',-1)
    if 0<=clip<len(rig.get('clips',[])):
        for ch in rig['clips'][clip]['channels']:
            i=ch['node']
            name=rig['nodes'][i].get('name') or str(i)
            for axis in ('XYZW' if ch['path']=='rotation' else 'XYZ'):
                yield ('clip'+ch['path'].title()+axis,name,i)
    if 'filmBlend' in o:yield ('blend','weight',None)

def ref(o,channel):
    kind,name,slot=channel
    return dict(bind=o['id'],channel=kind,key=name,slot=slot)

def bounds(kind,key):
    if kind in ('expression','blend','ik'):return 0,1
    if kind.startswith('clip'):return (-1,1) if 'Rotation' in kind else (-10000,10000)
    if kind=='placement' and key!='rotation':return (-6 if key=='y' else -12),12
    return -180,180

def compile_links(stage):
    links=stage.get('frameLinks',[])
    req(type(links) is list and len(links)<=512,'Invalid frame links.')
    if not links:return
    available={}
    for obj in stage['objects']:
        for c in channels(obj):
            k=(obj['id'],*c)
            available[k]=obj if k not in available else None
    def point(r):
        req(type(r) is dict and set(r)=={'bind','channel','key','slot'} and
            all(type(r[k]) is str for k in ('bind','channel','key')) and
            (r['slot'] is None or type(r['slot']) is int),'Invalid frame reference.')
        k=tuple(r[n] for n in ('bind','channel','key','slot'))
        obj=available.get(k)
        req(obj is not None,'Missing or ambiguous frame channel '+r['key'])
        if r['channel']=='placement':
            req(not obj.get('motion') and not obj.get('drop'),'Bake physics before linking placement.')
        return k
    pending={}
    for link in links:
        req(type(link) is dict and {'source','target'}<=link.keys()<={'source','target','scale','offset','limits'}
            and all(type(v) in (int,float) and abs(v)<=1e12 for v in (link.get('scale',1),link.get('offset',0))),
            'Invalid frame link.')
        src,dst=point(link['source']),point(link['target'])
        req(not dst[1].startswith('clip'),'Clip samples are read-only.')
        req(dst not in pending,'Multiple frame drivers for '+dst[2])
        req(available[dst]['kind'] in ('character','mesh'),'Choose a rigged character or mesh target.')
        pending[dst]=src,dict(link,limits=list(bounds(dst[1],dst[2])))
    ordered=[]
    spans={}
    while pending:
        ready=[dst for dst,(src,_) in pending.items() if src not in pending]
        req(ready,'Cyclic frame dependency.')
        for dst in ready:
            src,link=pending.pop(dst)
            # Linear curves reach their extrema at keys. Reject impossible
            # drivers before commit, including errors downstream in a chain.
            obj=available[src]
            if src not in spans and src[1] in ('expression','blend'):
                keys=(obj['filmBlend']['keys'] if src[1]=='blend' else
                      obj.get('filmExpressions',{}).get(src[2],[]))
                values=[k['value'] for k in keys] or [obj.get('morphWeights',{}).get(src[2],0)]
                spans[src]=(min(values),max(values))
            if src in spans:
                spans[dst]=[v*link.get('scale',1)+link.get('offset',0) for v in spans[src]]
                lo,hi=link['limits']
                req(all(lo<=v<=hi for v in spans[dst]),'Frame link exceeds range of '+dst[2])
            ordered.append(link)
    links[:]=ordered

def curve(keys,t):
    prev=keys[0]
    for k in keys[1:]:
        if t<=k['time']:
            elapsed=max(0,t-prev['time'])
            return prev['value']+(k['value']-prev['value'])*elapsed/(k['time']-prev['time'])
        prev=k
    return prev['value']

def placement(o,t):
    prev=dict(time=0,location=[o[k] for k in 'xyz'],rotation=o['rotation'])
    for k in o.get('blocking',[]):
        if t<k['time']:
            a=max(0,(t-prev['time'])/(k['time']-prev['time']))
            a=a*a*(3-2*a)
            yaw=prev.get('rotation',o['rotation'])
            return [x+(y-x)*a for x,y in zip(prev['location'],k['location'])]+[yaw+((k.get('rotation',o['rotation'])-yaw+540)%360-180)*a]
        prev=k
    return [*prev['location'],prev.get('rotation',o['rotation'])]

def sample(stage,t):
    """Project overrides onto shallow frame copies. Never write back into a rig."""
    objects={o['id']:o for o in stage['objects']}
    for l in stage.get('frameLinks',[]):
        s,d=l['source'],l['target']
        o=objects[s['bind']]
        kind,key,i=s['channel'],s['key'],s['slot']
        if kind.startswith('clip'):
            from film.rig_runtime import interpolate
            tracks=o['rig']['clips'][o['clip']]['channels']
            end=max(c['times'][-1] for c in tracks)
            play=max(0,t-o.get('clipStart',0))*o.get('clipRate',1)
            track=next(c for c in tracks if c['node']==i and c['path']==kind[4:-1].lower())
            v=float(interpolate(track,play%end if end and play>end else play)['XYZW'.index(kind[-1])])
        elif kind=='ik':v=o['ik'][i]['influence']
        elif kind=='placement':v=placement(o,t)[('x','y','z','rotation').index(key)]
        elif kind=='expression':
            keys=o.get('filmExpressions',{}).get(key)
            v=curve(keys,t) if keys else o.get('morphWeights',{}).get(key,0)
        elif kind=='blend':v=curve(o['filmBlend']['keys'],t)
        else:
            pose=o.get('pose',{})
            v=o.get(kind,{}).get(str(i),pose.get('turn',0) if kind=='jointRolls' and pose.get('joint')==i else 0)
        v=v*l.get('scale',1)+l.get('offset',0)
        kind,key,i=d['channel'],d['key'],d['slot']
        lo,hi=bounds(kind,key)
        req(isfinite(v) and lo<=v<=hi,f'{key} out of range at {t:.3f}s')
        obj=objects[d['bind']]=objects[d['bind']].copy()
        if kind=='placement':
            obj.update(zip(('x','y','z','rotation'),placement(obj,t)))
            obj.pop('blocking',None)
            obj[key]=v
        elif kind=='expression':
            obj['filmExpressions']={**obj.get('filmExpressions',{}),key:[dict(time=0,value=v)]}
        elif kind=='ik':
            obj['ik']=list(obj['ik'])
            obj['ik'][i]=dict(obj['ik'][i],influence=v)
        elif kind=='blend':obj['filmBlend']=dict(obj['filmBlend'],keys=[dict(time=0,value=v)])
        else:obj[kind]={**obj.get(kind,{}),str(i):v}
    return objects
