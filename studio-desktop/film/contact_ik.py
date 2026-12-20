"""Simultaneous world-space hand/foot contact solve, baked into normal Studio clips.

Every target is solved in the same damped least-squares system (including pelvis
translation). No independent CCD pass can undo another target. Joint rotation
limits constrain corrections relative to the source animation; the anatomical
profile also constrains elbows/knees and supports orientation and balance goals.
"""
from copy import deepcopy
import math
import numpy as np
from film_scene import req,num,vec
from film.rig_runtime import world_poses,placement,trs,quaternion

def check(obj,request,duration):
    nodes=obj['rig']['nodes'];names={n['name'] for n in nodes}
    effectors=request.get('targets');joints=request.get('joints');root=request.get('root')
    req(type(effectors) is list and 1<=len(effectors)<=8 and type(joints) is list and 1<=len(joints)<=32 and len(set(joints))==len(joints) and set(joints)<=names and root in names,'Invalid full-body contact rig.')
    req(all(type(x) is dict and x.get('joint') in names and vec(x.get('offset',[0,0,0]),-.5,.5) and num(x.get('weight',1),.1,10) and type(x.get('keys')) is list and 1<=len(x['keys'])<=80 and all(num(k.get('time'),0,duration) and vec(k.get('position'),-30,30) for k in x['keys']) and all(a['time']<b['time'] for a,b in zip(x['keys'],x['keys'][1:])) for x in effectors),'Invalid world contact targets.')
    req(num(request.get('maxRootShift',.12),0,.3) and num(request.get('maxCorrection',65),1,135),'Invalid contact limits.')
    req(num(duration,1,60),'Bake up to 60 seconds.')
    req(request.get('profile','free') in ('free','anatomical'),'Unknown contact profile.')
    req(type(request.get('balance',False)) is bool,'Invalid balance option.')
    for e in effectors:
        if 'orientation' in e:
            req(type(e['orientation']) is list and len(e['orientation'])==4 and all(num(x,-1,1) for x in e['orientation']) and .9<np.linalg.norm(e['orientation'])<1.1 and num(e.get('orientationWeight',.35),.01,3),'Invalid world-space contact orientation.')
    return request

def matq(m):
    # Stable matrix to quaternion conversion (including near 180 degrees).
    m=np.asarray(m);t=np.trace(m)
    if t>0:
        s=math.sqrt(t+1)*2;q=[(m[2,1]-m[1,2])/s,(m[0,2]-m[2,0])/s,(m[1,0]-m[0,1])/s,s/4]
    else:
        i=int(np.argmax(np.diag(m)));j=(i+1)%3;k=(i+2)%3
        s=math.sqrt(max(1e-12,1+m[i,i]-m[j,j]-m[k,k]))*2;q=[0.,0.,0.,(m[k,j]-m[j,k])/s];q[i]=s/4;q[j]=(m[j,i]+m[i,j])/s;q[k]=(m[k,i]+m[i,k])/s
    return quaternion(q)

def rotvec(m):
    q=matq(m)
    if q[3]<0:q=-q
    norm=np.linalg.norm(q[:3])
    return q[:3]*(2*math.atan2(norm,q[3])/norm) if norm>1e-10 else np.zeros(3)

def exp_rotation(v):
    n=np.linalg.norm(v)
    return trs(q=[*(v*math.sin(n/2)/n),math.cos(n/2)])[:3,:3] if n>1e-10 else np.eye(3)

def anatomical_limit(node,rotation,nodes,ids):
    """Limit rotation from rest, not correction from an arbitrary source pose.

    Anatomical profile applies only to the known named skeleton. Hinge directions
    are derived from the bind-pose limb vectors, not hard-coded left/right signs.
    """
    name=node['name'];rest=trs(q=node.get('rotation',[0,0,0,1]))[:3,:3]
    v=rotvec(rest.T@rotation)
    if name.startswith(('lowerleg01.','lowerarm01.')):
        side=name[-1];is_leg=name.startswith('lowerleg')
        if is_leg:axis=np.array([1.,0,0]);minimum,maximum=-8,142
        else:
            # Distal forearm and humerus directions establish the positive flexion axis.
            proximal=np.asarray(node.get('translation',[0,-1,0]),float)
            distal=np.asarray(nodes[ids['lowerarm02.'+side]]['translation'],float)
            axis=np.cross(proximal,distal);axis/=max(np.linalg.norm(axis),1e-9)
            minimum,maximum=-12,145
        twist=np.dot(v,axis);off=v-twist*axis;n=np.linalg.norm(off)
        v=axis*np.clip(twist,math.radians(minimum),math.radians(maximum))+off*min(1,math.radians(22)/max(n,1e-9))
    elif name.startswith(('spine','neck','head','clavicle','foot.','wrist.')):
        lim=({'spine':(35,40,30),'neck':(45,50,35),'head':(50,75,40),'clavicle':(35,40,50),'foot':(52,30,35),'wrist':(75,50,45)})
        key=next(k for k in lim if name.startswith(k));limits=np.radians(lim[key]);v=np.clip(v,-limits,limits)
    else:
        n=np.linalg.norm(v);v=v*min(1,math.radians(150)/max(n,1e-9))
    return rest@exp_rotation(v)

def bake(obj,request,duration):
    check(obj,request,duration)
    source=deepcopy(obj);rig=source['rig'];nodes=rig['nodes'];parents=[n['parent'] for n in nodes];ids={n['name']:i for i,n in enumerate(nodes)}
    req(all('matrix' not in n for n in nodes),'Contact bake requires a TRS skeleton.')
    root=ids[request['root']];js=[ids[n] for n in request['joints']];targets=request['targets'];tips=[ids[e['joint']] for e in targets]
    def ancestors(n):
        a=set()
        while n>=0:a.add(n);n=parents[n]
        return a
    anc=[ancestors(i) for i in tips];need=set().union(*(ancestors(i) for i in js+tips+[root]))
    profile=request.get('profile','free')
    orient=[n for n,e in enumerate(targets) if 'orientation' in e]
    landmarks=[('root',.43),('spine01',.23),('head',.09),('upperleg01.L',.075),('upperleg01.R',.075),('lowerleg01.L',.035),('lowerleg01.R',.035),('upperarm01.L',.025),('upperarm01.R',.025)]
    masses=[(ids[k],v) for k,v in landmarks if k in ids];balance=request.get('balance',False) and bool(masses)
    if balance:need.update(set().union(*(ancestors(i) for i,_ in masses)))
    order=sorted(need,key=lambda n:len(ancestors(n)))
    fit=rig['fit'];shift=np.array(fit['center'])+np.array([0,fit['bottom']*fit['size'],0])
    times=np.linspace(0,duration,round(duration*24)+1)
    # All animated/modified channels are emitted, preserving the source clip separately.
    animated=set(js+[root])
    if source.get('clip',-1)>=0:animated.update(c['node'] for c in rig['clips'][source['clip']]['channels'])
    if source.get('filmBlend'):animated.update(c['node'] for c in rig['clips'][source['filmBlend']['clip']]['channels'])
    animated.update(int(n) for n in [*source.get('jointRolls',{}),*source.get('jointYaws',{})])
    if source.get('pose'):animated.add(source['pose']['joint'])
    req(not source.get('ik'),'Remove existing independent IK chains before simultaneous contact bake.')
    result={i:{k:[] for k in ('translation','rotation','scale')} for i in animated};errors=[];orientation_errors=[];balance_errors=[];maxangle=math.radians(request.get('maxCorrection',65))
    for time in times:
        w=world_poses(source,float(time));local=[np.linalg.solve(w[p],w[i]) if p>=0 else w[i].copy() for i,p in enumerate(parents)]
        original=[a.copy() for a in local];matrix=placement(source,time)
        target_points=[];weights=[]
        goal_rotations={}
        for index,e in enumerate(targets):
            ks=e['keys'];point=np.array([np.interp(time,[k['time'] for k in ks],[k['position'][a] for k in ks]) for a in range(3)])
            target_points.append(np.linalg.solve(matrix[:3,:3],point-matrix[:3,3])*fit['size']+shift)
            weights.append(math.sqrt(e.get('weight',1)))
            if index in orient:
                placement_rotation=matrix[:3,:3]/np.linalg.norm(matrix[:3,:3],axis=0)
                goal_rotations[index]=placement_rotation.T@trs(q=e['orientation'])[:3,:3]
        def solve():
            worlds={}
            for i in order:worlds[i]=worlds[parents[i]]@local[i] if parents[i]>=0 else local[i]
            return worlds
        def positions(worlds):
            return [worlds[i][:3,3]+worlds[i][:3,:3]@np.array(e.get('offset',[0,0,0])) for i,e in zip(tips,targets)]
        def rotation(worlds,i):
            m=worlds[i][:3,:3];return m/np.linalg.norm(m,axis=0)
        def center(worlds):
            return sum(worlds[i][:3,3]*m for i,m in masses)/sum(m for _,m in masses)
        foot_goals=[g for g,e in zip(target_points,targets) if e['joint'].startswith(('foot.','toe'))]
        # COM projected onto the foot support rectangle (approximate; not force dynamics).
        support=np.array(foot_goals) if foot_goals else None
        if support is not None:
            lo=support[:,[0,2]].min(0)-.025;hi=support[:,[0,2]].max(0)+.025
        use_balance=balance and support is not None
        # Enforce rest-space limits even if the incoming clip itself violates them.
        if profile=='anatomical':
            for i in js:
                scales=np.linalg.norm(local[i][:3,:3],axis=0)
                local[i][:3,:3]=anatomical_limit(nodes[i],local[i][:3,:3]/scales,nodes,ids)*scales
        for _ in range(45):
            worlds=solve();pos=positions(worlds);err=np.concatenate([(g-p)*a for g,p,a in zip(target_points,pos,weights)])
            extra=[]
            for n in orient:
                extra.extend(rotvec(goal_rotations[n]@rotation(worlds,tips[n]).T)*targets[n].get('orientationWeight',.35))
            if use_balance:
                com=center(worlds);p=com[[0,2]];extra.extend((np.clip(p,lo,hi)-p)*.45)
            err=np.concatenate([err,extra])
            if np.max(np.abs(err))<.0008:break
            jac=np.zeros((len(err),3+3*len(js)))
            for n,(tip,p,weight) in enumerate(zip(tips,pos,weights)):
                r=slice(3*n,3*n+3)
                if root in anc[n]:
                    jac[r,:3]=(worlds[parents[root]][:3,:3] if parents[root]>=0 else np.eye(3))*weight
                for j,i in enumerate(js):
                    if i not in anc[n]:continue
                    m=worlds[i];axes=m[:3,:3]/np.linalg.norm(m[:3,:3],axis=0)
                    jac[r,3+j*3:6+j*3]=np.cross(axes.T,p-m[:3,3]).T*weight
            for k,n in enumerate(orient):
                r=slice(3*len(tips)+3*k,3*len(tips)+3*k+3);w=targets[n].get('orientationWeight',.35)
                for j,i in enumerate(js):
                    if i in anc[n]:jac[r,3+j*3:6+j*3]=rotation(worlds,i)*w
            if use_balance:
                r=slice(len(err)-2,len(err))
                c=center(worlds)[[0,2]];active=(np.abs(np.clip(c,lo,hi)-c)>1e-8).astype(float)*.45
                root_basis=worlds[parents[root]][:3,:3] if parents[root]>=0 else np.eye(3)
                jac[r,:3]=root_basis[[0,2]]*active[:,None]
                for j,i in enumerate(js):
                    affected=[(k,m) for k,m in masses if i in ancestors(k)]
                    if affected:
                        derivative=sum(np.cross(rotation(worlds,i).T,worlds[k][:3,3]-worlds[i][:3,3]).T*m for k,m in affected)/sum(m for _,m in masses)
                        jac[r,3+j*3:6+j*3]=derivative[[0,2]]*active[:,None]
            # Discourage pelvis drift, prefer source posture and distribute corrections.
            jac[:,:3]*=.35
            delta=jac.T@np.linalg.solve(jac@jac.T+np.eye(len(err))*.0016,err)
            shiftnew=local[root][:3,3]+np.clip(delta[:3]*.35,-.018,.018)-original[root][:3,3]
            length=np.linalg.norm(shiftnew);local[root][:3,3]=original[root][:3,3]+shiftnew*min(1,request.get('maxRootShift',.12)/max(1e-12,length))
            for j,i in enumerate(js):
                a=delta[3+j*3:6+j*3];length=np.linalg.norm(a)
                if length<1e-10:continue
                half=min(.16,length)/2;local[i]=local[i]@trs(q=[*(a/length*math.sin(half)),math.cos(half)])
                correction=np.linalg.solve(original[i][:3,:3],local[i][:3,:3]);q=matq(correction)
                if q[3]<0:q=-q
                angle=2*math.acos(np.clip(q[3],-1,1))
                if angle>maxangle:
                    ax=q[:3]/max(np.linalg.norm(q[:3]),1e-12)
                    local[i][:3,:3]=original[i][:3,:3]@trs(q=[*(ax*math.sin(maxangle/2)),math.cos(maxangle/2)])[:3,:3]
                if profile=='anatomical':
                    scales=np.linalg.norm(local[i][:3,:3],axis=0)
                    local[i][:3,:3]=anatomical_limit(nodes[i],local[i][:3,:3]/scales,nodes,ids)*scales
        final=solve();pos=positions(final)
        if orient:orientation_errors.append(max(np.linalg.norm(rotvec(goal_rotations[n]@rotation(final,tips[n]).T)) for n in orient))
        if use_balance:
            c=center(final)[[0,2]];balance_errors.append(float(np.linalg.norm(c-np.clip(c,lo,hi))))
        errors.append([float(np.linalg.norm(matrix[:3,:3]@(g-p)/fit['size'])) for g,p in zip(target_points,pos)])
        for i,channels in result.items():
            m=local[i];scale=np.linalg.norm(m[:3,:3],axis=0);q=matq(m[:3,:3]/scale)
            if channels['rotation'] and np.dot(q,channels['rotation'][-1])<0:q=-q
            channels['translation'].append(m[:3,3].tolist());channels['rotation'].append(q.tolist());channels['scale'].append(scale.tolist())
    clip={'name':'Full-body contact · '+request.get('name','performance')[:75],'channels':[{'node':i,'path':k,'mode':'LINEAR','times':times.tolist(),'values':v} for i,c in sorted(result.items()) for k,v in c.items()]}
    req(len(clip['channels'])<=256,'Contact clip exceeds channel budget.')
    err=np.array(errors)
    return {'clip':clip,'receipt':{'solver':'Damped least squares · simultaneous world contacts','profile':profile,'maxOrientationErrorDegrees':round(math.degrees(max(orientation_errors,default=0)),4),'maxSupportErrorMetres':round(max(balance_errors,default=0),6),'frames':len(times),'maxErrorMetres':round(float(err.max()),6),'rmsErrorMetres':round(float(np.sqrt(np.mean(err**2))),6),'byTarget':{e['joint']:round(float(err[:,i].max()),6) for i,e in enumerate(targets)}}}

def planted(obj,duration):
    from film.rig_runtime import joint_position
    actual=deepcopy(obj);rules=actual.pop('ik',[])
    names=[n['name'] for n in actual['rig']['nodes']]
    req(all(x in names for x in ('root','foot.L','foot.R')),'This anatomy needs a named root and both feet.')
    w=world_poses(actual,0);goals=[]
    for f in ('foot.L','foot.R','toe1-1.L','toe1-1.R'):
        if f not in names:continue
        goal={'joint':f,'keys':[{'time':0,'position':joint_position(actual,w,names.index(f),0).tolist()}],'weight':5}
        if f.startswith('foot.'):
            m=placement(actual,0)[:3,:3]@w[names.index(f)][:3,:3];goal.update(orientation=matq(m/np.linalg.norm(m,axis=0)).tolist(),orientationWeight=.25)
        goals.append(goal)
    fit=actual['rig']['fit'];m=placement(actual,0)
    for r in rules:
        target=(np.array(r['target'])-np.array(fit['center']))/fit['size'];target[1]-=fit['bottom']
        goals.append({'joint':names[r['tip']],'keys':[{'time':0,'position':(m[:3,:3]@target+m[:3,3]).tolist()}],'weight':max(.1,r['influence']*2)})
    joints=[n for n in names if any(n.startswith(p) for p in ('upperleg01','lowerleg01','foot.','upperarm01','lowerarm01','clavicle','spine01','spine03'))]
    return actual,{'name':'Planted feet','root':'root','joints':joints,'targets':goals,'maxRootShift':.09,'maxCorrection':65,'profile':'anatomical','balance':True}
