"""Canonical rigid gaze and nonlinear lid contact, paired with web/ocular-rig."""
import math
from film_scene import req, num, vec

DIRECTIONS=('left','right','up','down')

def facial_controls(rig):
    return {m['name'] for p in rig.get('parts',[]) for m in p.get('morphs',[])} | {
        'Gaze '+n['gaze']['side']+' '+d for n in rig.get('nodes',[]) if n.get('gaze') for d in DIRECTIONS}

def gaze_angles(g, weights):
    v=lambda d:weights.get('Gaze '+g['side']+' '+d,0)
    return (v('right')-v('left'))*g['yaw'], -(v('up')-v('down'))*g['pitch']

def contact_depth(g,x,y):
    rr=(g['radius']*1.04)**2-(x-g['center'][0])**2-(y-g['center'][1])**2
    return g['center'][2]+math.sqrt(rr)+g['clearance'] if rr>0 else -math.inf

def lid_corrections(rig,points):
    eyes={n['gaze']['side']:n['gaze'] for n in rig['nodes'] if n.get('gaze')}
    links={};result={}
    for i,p in enumerate(rig['parts']):
        for e in p.get('lidContact',[]):
            k=e['index'];x,y,z=points[i][k];dz=max(0,contact_depth(eyes[e['side']],x,y)-z)
            result.setdefault(i,{})[k]=dz;links[p['surfaceGroup'],p['surfaceLinks'][k]]=dz
    for i,p in enumerate(rig['parts']):
        if (a:=p.get('lidAttachments')):
            for root in a['roots']:
                dz=links.get((a['surfaceGroup'],root['lidLink']),0)
                if dz:result.setdefault(i,{}).update({k:dz for k in range(root['rootVertices'][0],root['tipVertex']+1)})
    return result

def validate_ocular_rig(rig):
    eyes={};error='Invalid ocular globe or lid contact dependency.'
    for i,n in enumerate(rig['nodes']):
        if 'gaze' not in n:continue
        g=n['gaze']
        req(type(g) is dict and g.get('side') in ('R','L') and g['side'] not in eyes and n['parent']>=0 and rig['nodes'][n['parent']].get('name')=='head' and
            vec(g.get('center'),-100,100) and num(g.get('radius'),1e-6,.5) and num(g.get('clearance'),0,g['radius']*.15) and
            all(num(g.get(k),.001,45) for k in ('yaw','pitch')),error)
        s=next((s for s in rig['skins'] if i in s['joints']),None)
        req(s is not None and n['parent'] in s['joints'] and 'translation' in n and 'matrix' not in n,error)
        b=s['bind'][s['joints'].index(i)][12:15];parent=s['bind'][s['joints'].index(n['parent'])][12:15]
        req(all(abs(a+v)<2e-6 and abs(t-a-q)<2e-6 for a,v,t,q in zip(g['center'],b,n['translation'],parent)),error)
        for role in ('eye_','iris_'):
            p=next((p for p in rig['parts'] if p.get('name')==role+g['side']),None)
            req(p is not None and 'skin' in p and p.get('surfaceGroup')=='ocular-globe-'+g['side'],error)
            s=rig['skins'][p['skin']]
            req(all(w==[1,0,0,0] and s['joints'][j[0]]==i for w,j in zip(p['weights'],p['joints'])) and
                (rig['materials'][p['material']].get('physicalSurface')=='ocular/1' or rig['materials'][p['material']].get('traceUnlit') is True) and
                all(math.dist(v,g['center'])<=g['radius']*1.04+2e-6 for v in p['points']) and
                not any(any(any(v for v in d) for d in m['deltas']) for m in p.get('morphs',[])),error)
        req(not any(m['name'] in {'Gaze '+g['side']+' '+d for d in DIRECTIONS} for p in rig['parts'] for m in p.get('morphs',[])),error)
        socket=next((p for p in rig['parts'] if p.get('name')=='orbital_socket_'+g['side']),None)
        req(socket is not None and 'surfaceLinks' in socket and any(e['side']==g['side'] for e in socket.get('lidContact',[])),error)
        eyes[g['side']]=g
    contacts=set();links={}
    for p in rig['parts']:
        local={}
        if 'lidContact' in p:req(type(p['lidContact']) is list and 'surfaceLinks' in p and 'surfaceGroup' in p,error)
        for e in p.get('lidContact',[]):
            req(type(e) is dict and type(e.get('index')) is int and 0<=e['index']<len(p['points']) and e['index'] not in local and e.get('side') in eyes,error)
            local[e['index']]=e['side'];contacts.add(e['side'])
        for i,k in enumerate(p.get('surfaceLinks',[])):
            key=(p['surfaceGroup'],k);side=local.get(i)
            req(key not in links or links[key]==side,error);links[key]=side
    req(set(eyes)<=contacts,error)
    for p in rig['parts']:
        if (a:=p.get('lidAttachments')) and p.get('name','')[-1:] in eyes:
            req(all(links.get((a['surfaceGroup'],r['lidLink']))==p['name'][-1] for r in a['roots']),error)
