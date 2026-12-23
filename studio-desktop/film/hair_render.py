"""Render-only microbundles derived from exactly the posed editable UV sweep.

Companion to web/hair-render.mjs; the acceptance gate compares both outputs.
No asset duplication or meshes are written back to the canonical rig.
"""
import math,re
import numpy as np
TAU=math.pi*2
GOLD=2.399963229728653
PATTERN=re.compile(r'^hair_(?:back|front|curl)(?:_lock_\d+)?$|^hair_(?:crown|temple_sweep|edge)_\d+$')
BUDGET=1_200_000

def guide_rows(part):
    uv=part.get('uv')
    if not PATTERN.fullmatch(part.get('name','')) or not isinstance(uv,list) or len(uv)!=len(part['points']) or not uv or uv[0][1]!=0:return None
    rows=[];i=1;last=0
    while i<len(uv) and uv[i][1]<1:
        t=uv[i][1];row=[]
        if not last<t<1:return None
        while i<len(uv) and uv[i][1]==t:row.append(i);i+=1
        sides=len(row)-1
        if sides<4 or sides>16 or sides%2 or any(abs(uv[v][0]-k/sides)>1e-6 for k,v in enumerate(row)):return None
        if rows and sides!=len(rows[0]):return None
        rows.append(row[:-1]);last=t
    return dict(rows=rows,start=0,end=i) if len(rows)>=3 and i<len(uv) and uv[i][1]==1 else None

def groom_plan(rig,quality='cinematic',scale=1):
    if not rig.get('hairDynamics') or quality=='guide':return []
    if quality not in ('cinematic','detail'):raise ValueError('Invalid hair render quality.')
    out=[]
    for i,p in enumerate(rig['parts']):
        if not PATTERN.fullmatch(p.get('name','')):continue
        g=guide_rows(p)
        if not g:raise ValueError('Hair guide topology changed; rebuild groom: '+p['name'])
        edge=p['name'].startswith('hair_edge');crown=p['name'].startswith(('hair_crown','hair_temple'))
        count=max(1,math.floor((16 if edge else 112 if crown else 164)*(.55 if quality=='detail' else 1)*scale))
        segments=10 if edge else 20 if crown else 30
        out.append(dict(index=i,guide=g,count=count,segments=segments,seed=(i+1)*7919,triangles=count*segments*8))
    return out

def stage_plans(objects):
    entries=[(o,groom_plan(o.get('rig',{}),o.get('hairFinal','cinematic'))) for o in objects if o.get('kind')=='character']
    total=sum(p['triangles'] for _,rows in entries for p in rows);scale=min(1,BUDGET/max(1,total))
    result={o['id']:{p['index']:p for p in groom_plan(o['rig'],o.get('hairFinal','cinematic'),scale)} for o,_ in entries}
    if sum(p['triangles'] for rows in result.values() for p in rows.values())>BUDGET:raise ValueError('Render groom exceeds stage fiber budget.')
    return result

def noise(seed,n):
    return ((np.asarray(seed+n*977,dtype=np.int64)*1664525+1013904223)&0xffffffff)/4294967296

def unit(a):
    d=np.linalg.norm(a,axis=-1,keepdims=True);return np.where(d>1e-12,a/np.maximum(d,1e-12),[0,1,0])

def fiber_mesh(points,plan):
    g,count,segments,seed=(plan[k] for k in ('guide','count','segments','seed'))
    points=np.asarray(points,dtype=float);p=points[np.asarray(g['rows'])]
    th=TAU*np.arange(p.shape[1])/p.shape[1]
    c=p.mean(axis=1);a=(p*np.cos(th)[None,:,None]).mean(axis=1)*2;b=(p*np.sin(th)[None,:,None]).mean(axis=1)*2
    rows=np.stack([c,a,b],axis=1)
    rows=np.concatenate([np.array([[points[g['start']],a[0]*.24,b[0]*.24]]),rows,np.array([[points[g['end']],a[-1]*.24,b[-1]*.24]])])
    f=np.arange(count);u=np.arange(segments+1)/segments
    rnd=noise(seed,f);r=np.sqrt((f+.5)/count);angle=f*GOLD+seed*.017;outer=f%5!=0;radial=np.where(outer,.72+.33*r,.12+.60*r)
    begin=.002+.024*noise(seed+11,f);end=.88+.12*noise(seed+37,f);t=begin[:,None]+(end-begin)[:,None]*u[None,:]
    q=t*(len(rows)-1);i=np.minimum(len(rows)-2,np.floor(q).astype(int));x=(q-i)[...,None,None];x2=x*x;x3=x2*x
    before=rows[np.maximum(0,i-1)];a=rows[i];b=rows[i+1];after=rows[np.minimum(len(rows)-1,i+2)]
    spline=.5*(2*a+(-before+b)*x+(2*before-5*a+4*b-after)*x2+(-before+3*a-3*b+after)*x3)
    c,a,b=np.moveaxis(spline,-2,0)
    th=angle[:,None]+.09*np.sin(TAU*t*1.25+rnd[:,None]*TAU)+.035*np.sin(TAU*t*3+angle[:,None])
    flare=1+.045*np.sin(math.pi*u)[None,:]*np.sin(TAU*u[None,:]*2+angle[:,None])
    path=c+a*(np.cos(th)*radial[:,None]*flare)[...,None]+b*(np.sin(th)*radial[:,None]*flare)[...,None]
    ref=a+b*.31
    radius=np.sqrt(np.maximum(1e-14,np.linalg.norm(a,axis=-1)*np.linalg.norm(b,axis=-1))/count)*np.where(outer,.69+.23*rnd,.83+.27*rnd)[:,None]*np.maximum(.06,np.minimum(np.minimum(1,u*18),(1-u)*5+.06))[None,:]
    tangent=unit(np.concatenate([path[:,1:2]-path[:,:1],path[:,2:]-path[:,:-2],path[:,-1:]-path[:,-2:-1]],axis=1))
    a=unit(np.cross(tangent,ref));b=unit(np.cross(tangent,a));th=TAU*np.arange(4)/4
    n=a[:,:,None,:]*np.cos(th)[None,None,:,None]+b[:,:,None,:]*np.sin(th)[None,None,:,None]
    v=path[:,:,None,:]+n*radius[...,None,None]
    uv=np.stack([np.broadcast_to(np.clip(.025+.95*noise(seed+73,f)[:,None,None]+.0008*np.arange(4)[None,None,:],.001,.999),(count,segments+1,4)),np.broadcast_to(t[...,None],(count,segments+1,4))],axis=-1)
    ids=np.arange(count*(segments+1)*4,dtype=np.int32).reshape(count,segments+1,4);a=ids[:,:-1];b=np.roll(a,-1,axis=-1)
    idx=np.stack([a,b,a+4,b,b+4,a+4],axis=-1).reshape(-1)
    return dict(vertices=v.reshape(-1,3).astype(np.float32),normals=n.reshape(-1,3).astype(np.float32),uv=uv.reshape(-1,2).astype(np.float32),indices=idx)

def posed_mesh(obj,time,vertices,plan):
    """Evaluate normalized actor-space render fibers and reapply the exact
    stage placement. This keeps native/viewport geometry equivalent even
    when the stage object is scaled, rotated or translated."""
    from film.rig_runtime import placement
    return placed_mesh(vertices,plan,placement(obj,time),obj['rig']['fit']['bottom'])

def placed_mesh(vertices,plan,m,bottom):
    m=np.asarray(m,dtype=float)
    local=(np.asarray(vertices)-m[:3,3])@np.linalg.inv(m[:3,:3]).T
    local[:,1]+=bottom
    result=fiber_mesh(local,plan);v=result['vertices'].astype(float)
    v[:,1]-=bottom;result['vertices']=(v@m[:3,:3].T+m[:3,3]).astype(np.float32)
    return result

def material(style):
    """Fine cylinders supply true surface normals; do not reapply the proxy
    ribbon's bump map. Keep authored pigment, dielectric and roughness."""
    return {**style,'roughness':max(.34,style.get('roughness',.43)),'metalness':0,
            **({'normalImage':None} if 'normalImage' in style else {}),
            **({'normalTexture':None} if 'normalTexture' in style else {}),'renderFiber':True,'fiberAnisotropy':.70,'fiberIOR':1.55}

def frame_vertices(part,poses,frame):
    # The archive stores compact posed guides, not millions of final vertices.
    # Expand a single part just in time in either Cycles provider.
    vertices=poses[part['id']][frame]
    if 'hairRender' not in part:return vertices
    h=part['hairRender']
    return placed_mesh(vertices,h['plan'],h['placements'][frame],h['bottom'])['vertices']

def render_packet(part,ident,style,uv,plan=None,bottom=0,top_left=False):
    # Shared by the film compiler and the low-level provider acceptance probe.
    packet={'id':ident,'indices':part['indices'],'uv':uv,'material':style}
    if part.get('surfaceGroup') and part.get('surfaceLinks') is not None:
        # Scope weld IDs to the actor; different actors reuse semantic names.
        packet['joinedSurface']=ident.rsplit('-',1)[0]+'/'+part['surfaceGroup']
        packet['surfaceLinks']=part['surfaceLinks']
    if top_left or plan:packet['uvOrigin']='top-left'
    if plan:
        dense=fiber_mesh(part['points'],plan)
        style=material(style)
        for k in ('normalImage','normalTexture','metalImage','metalTexture'):
            style.pop(k,None)
        packet.update(indices=dense['indices'].tolist(),uv=(dense['uv']*style.get('repeat',1)).tolist(),
                      material=style,hairRender={'plan':plan,'bottom':bottom,'placements':[]})
    return packet

def renderer_uv(part):
    # WebGL's canonical swept/semantic raster UVs are top-down. Cycles
    # image coordinates are bottom-up. Flip exactly once at the provider
    # boundary, preserving the legacy plate path and texture repeat.
    uv=part.get('uv')
    if uv is not None and part.get('uvOrigin')=='top-left':
        repeat=part['material'].get('repeat',1)
        return [[u,repeat-v] for u,v in uv]
    return uv


def curve_geometry(part, vertices):
    """Recover exact posed fiber centerlines/radii from the shared LS sweep.

    The mesh provider builds four vertices per fiber sample. Native curve
    renderers can consume that same geometry as circular curve primitives,
    rather than lighting the polygonal proxy. The canonical rig and dense
    mesh packet are unchanged; only the provider representation differs.
    """
    plan = part["hairRender"]["plan"]
    count, points = int(plan["count"]), int(plan["segments"]) + 1
    v = np.asarray(vertices, dtype=np.float32)
    if v.shape != (count * points * 4, 3) or not np.isfinite(v).all():
        raise ValueError("Invalid posed fiber rings for curve renderer.")
    rings = v.reshape(count, points, 4, 3)
    centers = rings.mean(axis=2)
    # Geometric mean of the two opposing radii supports the same
    # placement transform (including nonuniform actor scale).
    a = np.linalg.norm(rings[:, :, 0] - rings[:, :, 2], axis=-1) * .5
    b = np.linalg.norm(rings[:, :, 1] - rings[:, :, 3], axis=-1) * .5
    radius = np.sqrt(a * b)
    if not np.isfinite(radius).all() or np.any(radius <= 0):
        raise ValueError("Degenerate posed fiber radius.")
    uv = np.asarray(renderer_uv(part), dtype=np.float32)
    if uv.shape != (count * points * 4, 2) or not np.isfinite(uv).all():
        raise ValueError("Invalid curve pigment coordinates.")
    uv = uv.reshape(count, points, 4, 2).mean(axis=2)
    uv = np.concatenate([uv, np.zeros((count, points, 1), dtype=np.float32)], axis=-1)
    return dict(count=count, pointsPerCurve=points, positions=centers.reshape(-1, 3),
                radius=radius.reshape(-1), uv=uv.reshape(-1, 3))
