"""Simultaneous world-space hand/foot contact solve, baked into normal Studio clips.

Every target is solved in the same damped least-squares system (including pelvis
translation). No independent CCD pass can undo another target. Joint rotation
limits constrain corrections relative to the source animation, not anatomical
hinge definitions. The baked result is a standard editable clip.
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
    result={i:{k:[] for k in ('translation','rotation','scale')} for i in animated};errors=[];maxangle=math.radians(request.get('maxCorrection',65))
    for time in times:
        w=world_poses(source,float(time));local=[np.linalg.solve(w[p],w[i]) if p>=0 else w[i].copy() for i,p in enumerate(parents)]
        original=[a.copy() for a in local];matrix=placement(source,time)
        target_points=[];weights=[]
        for e in targets:
            ks=e['keys'];point=np.array([np.interp(time,[k['time'] for k in ks],[k['position'][a] for k in ks]) for a in range(3)])
            target_points.append(np.linalg.solve(matrix[:3,:3],point-matrix[:3,3])*fit['size']+shift)
            weights.append(math.sqrt(e.get('weight',1)))
        def solve():
            worlds={}
            for i in order:worlds[i]=worlds[parents[i]]@local[i] if parents[i]>=0 else local[i]
            return worlds
        def positions(worlds):
            return [worlds[i][:3,3]+worlds[i][:3,:3]@np.array(e.get('offset',[0,0,0])) for i,e in zip(tips,targets)]
        for _ in range(35):
            worlds=solve();pos=positions(worlds);err=np.concatenate([(g-p)*a for g,p,a in zip(target_points,pos,weights)])
            if np.max(np.abs(err))<.0008:break
            jac=np.zeros((3*len(tips),3+3*len(js)))
            for n,(tip,p,weight) in enumerate(zip(tips,pos,weights)):
                r=slice(3*n,3*n+3)
                if root in anc[n]:
                    jac[r,:3]=(worlds[parents[root]][:3,:3] if parents[root]>=0 else np.eye(3))*weight
                for j,i in enumerate(js):
                    if i not in anc[n]:continue
                    m=worlds[i];axes=m[:3,:3]/np.linalg.norm(m[:3,:3],axis=0)
                    jac[r,3+j*3:6+j*3]=np.cross(axes.T,p-m[:3,3]).T*weight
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
        pos=positions(solve());errors.append([float(np.linalg.norm(matrix[:3,:3]@(g-p)/fit['size'])) for g,p in zip(target_points,pos)])
        for i,channels in result.items():
            m=local[i];scale=np.linalg.norm(m[:3,:3],axis=0);q=matq(m[:3,:3]/scale)
            if channels['rotation'] and np.dot(q,channels['rotation'][-1])<0:q=-q
            channels['translation'].append(m[:3,3].tolist());channels['rotation'].append(q.tolist());channels['scale'].append(scale.tolist())
    clip={'name':'Full-body contact · '+request.get('name','performance')[:75],'channels':[{'node':i,'path':k,'mode':'LINEAR','times':times.tolist(),'values':v} for i,c in sorted(result.items()) for k,v in c.items()]}
    req(len(clip['channels'])<=256,'Contact clip exceeds channel budget.')
    err=np.array(errors)
    return {'clip':clip,'receipt':{'solver':'Damped least squares · simultaneous world contacts','frames':len(times),'maxErrorMetres':round(float(err.max()),6),'rmsErrorMetres':round(float(np.sqrt(np.mean(err**2))),6),'byTarget':{e['joint']:round(float(err[:,i].max()),6) for i,e in enumerate(targets)}}}

def planted(obj,duration):
    from film.rig_runtime import joint_position
    actual=deepcopy(obj);rules=actual.pop('ik',[])
    names=[n['name'] for n in actual['rig']['nodes']]
    req(all(x in names for x in ('root','foot.L','foot.R')),'This anatomy needs a named root and both feet.')
    w=world_poses(actual,0);goals=[]
    for f in ('foot.L','foot.R','toe1-1.L','toe1-1.R'):
        if f not in names:continue
        goals.append({'joint':f,'keys':[{'time':0,'position':joint_position(actual,w,names.index(f),0).tolist()}],'weight':5})
    fit=actual['rig']['fit'];m=placement(actual,0)
    for r in rules:
        target=(np.array(r['target'])-np.array(fit['center']))/fit['size'];target[1]-=fit['bottom']
        goals.append({'joint':names[r['tip']],'keys':[{'time':0,'position':(m[:3,:3]@target+m[:3,3]).tolist()}],'weight':max(.1,r['influence']*2)})
    joints=[n for n in names if any(n.startswith(p) for p in ('upperleg01','lowerleg01','foot.','upperarm01','lowerarm01','clavicle','spine01','spine03'))]
    return actual,{'name':'Planted feet','root':'root','joints':joints,'targets':goals,'maxRootShift':.09,'maxCorrection':65}
