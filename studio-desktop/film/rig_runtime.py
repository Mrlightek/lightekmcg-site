"""CPU evaluator for Studio's canonical stage3d rig. No alternate skeleton format."""
import math
import numpy as np
from pathlib import Path
from film_scene import req
from film.ocular_rig import gaze_angles, lid_corrections

def quaternion(q):
    q=np.asarray(q,dtype=float); n=np.linalg.norm(q)
    req(n>1e-8,"Invalid joint quaternion.")
    return q/n

def slerp(a,b,t):
    a,b=quaternion(a),quaternion(b);dot=np.dot(a,b)
    if dot<0:b=-b;dot=-dot
    if dot>.9995:return quaternion(a+(b-a)*t)
    angle=math.acos(min(1,dot))
    return (a*math.sin((1-t)*angle)+b*math.sin(t*angle))/math.sin(angle)

def trs(t=(0,0,0),q=(0,0,0,1),s=(1,1,1)):
    x,y,z,w=quaternion(q)
    m=np.eye(4);m[:3,:3]=np.array([[1-2*y*y-2*z*z,2*x*y-2*w*z,2*x*z+2*w*y],
      [2*x*y+2*w*z,1-2*x*x-2*z*z,2*y*z-2*w*x],[2*x*z-2*w*y,2*y*z+2*w*x,1-2*x*x-2*y*y]])*np.array(s)
    m[:3,3]=t
    return m

def axq(axis,angle):
    angle=math.radians(angle)/2
    return [*(np.asarray(axis)*math.sin(angle)),math.cos(angle)]

def interpolate(c,time):
    from bisect import bisect_right
    ts=c["times"];vals=c["values"];cubic=c["mode"]=="CUBICSPLINE"
    l=max(0,bisect_right(ts,time)-1);r=min(l+1,len(ts)-1)
    a=np.array(vals[l*3+1 if cubic else l]);b=np.array(vals[r*3+1 if cubic else r])
    if l==r or time<=ts[l] or c["mode"]=="STEP":return a
    d=ts[r]-ts[l];u=(time-ts[l])/d
    if cubic:
        v=(2*u**3-3*u**2+1)*a+(u**3-2*u**2+u)*d*np.array(vals[l*3+2])+(-2*u**3+3*u**2)*b+(u**3-u**2)*d*np.array(vals[r*3])
        return quaternion(v) if c["path"]=="rotation" else v
    return slerp(a,b,u) if c["path"]=="rotation" else a+(b-a)*u

def sample(rig,index,time):
    nodes=[{"translation":n.get("translation",[0,0,0]),"rotation":n.get("rotation",[0,0,0,1]),"scale":n.get("scale",[1,1,1])} for n in rig["nodes"]]
    channels=rig["clips"][index]["channels"] if 0<=index<len(rig["clips"]) else []
    duration=max((c["times"][-1] for c in channels),default=0)
    t=time%duration if duration and time>duration else max(0,time)
    for c in channels:nodes[c["node"]][c["path"]]=interpolate(c,t)
    return nodes

def hair_driver(obj,rig,index,t):
    """Sample the actual animated head ancestor chain, including clip blend.
    Use the canonical shortest-hemisphere normalized quaternion interpolation
    for driver sampling; do not invoke a native process for every substep."""
    nodes=rig['nodes'];values=sample(rig,obj.get('clip',-1),t)
    if (blend:=obj.get('filmBlend')):
        second=sample(rig,blend['clip'],t)
        at=obj.get('clipStart',0)+t/obj.get('clipRate',1)
        w=float(np.interp(at,[x['time'] for x in blend['keys']],[x['value'] for x in blend['keys']]))
    else:second=None
    chain=[];i=index
    while i>=0:chain.append(i);i=nodes[i]['parent']
    result=np.eye(4)
    for i in reversed(chain):
        n,v=nodes[i],values[i]
        if second is not None:
            v={k:np.asarray(x)*(1-w)+np.asarray(second[i][k])*w for k,x in v.items()}
            q=np.asarray(values[i]['rotation']);r=np.asarray(second[i]['rotation'])
            v['rotation']=quaternion(q*(1-w)+(r if q@r>=0 else -r)*w)
        m=np.array(n['matrix']).reshape(4,4).T if 'matrix' in n else trs(v['translation'],v['rotation'],v['scale'])
        p=obj.get('pose',{});roll=obj.get('jointRolls',{}).get(str(i),p.get('turn',0) if p.get('joint')==i else 0);yaw=obj.get('jointYaws',{}).get(str(i),0)
        result=result@m@trs(q=axq([0,1,0],yaw))@trs(q=axq([0,0,1],roll))
    return result.T[:,:3].tolist()

def posed_hair_probe(rig,worlds):
    from film.hair_dynamics import intrusion
    cfg=rig.get('hairDynamics',{})
    if 'profileJoints' not in cfg:return None
    skin=rig['skins'][0]
    palettes={j:worlds[j]@np.asarray(skin['bind'][i]).reshape(4,4).T for i,j in enumerate(skin['joints'])}
    inverses=[np.linalg.inv(palettes[j]) for j in cfg['profileJoints']]
    parents={l['mid']:rig['nodes'][l['mid']]['parent'] for l in cfg['locks']}
    relative={j:[(m@palettes[j])[:3].tolist() for m in inverses] for j in set(parents.values())}
    def probe(lock,p):
        return max([0]+[intrusion([row[0]*p[0]+row[1]*p[1]+row[2]*p[2]+row[3] for row in m],[profile])
                        for m,profile in zip(relative[parents[lock['mid']]],cfg['profiles'])])
    return probe

def world_poses(obj,time):
    rig=obj["rig"];nodes=rig["nodes"]
    t=max(0,time-obj.get("clipStart",0))*obj.get("clipRate",1)
    values=sample(rig,obj.get("clip",-1),t)
    if (blend:=obj.get("filmBlend")):
        from film.native_ops import blend as ozz
        second=sample(rig,blend["clip"],t)
        w=float(np.interp(time,[x["time"] for x in blend["keys"]],[x["value"] for x in blend["keys"]]))
        a=[list(map(float,[*v["translation"],*v["rotation"]])) for v in values]
        b=[list(map(float,[*v["translation"],*v["rotation"]])) for v in second]
        blended=ozz({"a":a,"b":b,"weight":w})["poses"]
        for i,(v,p) in enumerate(zip(values,blended)):
            v["translation"]=p[:3];v["rotation"]=p[3:];v["scale"]=np.array(v["scale"])*(1-w)+np.array(second[i]["scale"])*w
    gaze=expression_weights(obj,time)
    local=[]
    for i,(n,v) in enumerate(zip(nodes,values)):
        m=np.array(n["matrix"]).reshape(4,4).T if "matrix" in n else trs(v["translation"],v["rotation"],v["scale"])
        p=obj.get("pose",{});roll=obj.get("jointRolls",{}).get(str(i),p.get("turn",0) if p.get("joint")==i else 0)
        yaw=obj.get("jointYaws",{}).get(str(i),0)
        m=m@trs(q=axq([0,1,0],yaw))@trs(q=axq([0,0,1],roll))
        if n.get('gaze'):
            yaw,pitch=gaze_angles(n['gaze'],gaze);m=m@trs(q=axq([0,1,0],yaw))@trs(q=axq([1,0,0],pitch))
        local.append(m)
    def solve():
        cache={}
        def world(i,seen=()):
            req(i not in seen,"Cyclic character skeleton.")
            if i not in cache:
                p=nodes[i]["parent"];cache[i]=local[i] if p==-1 else world(p,(*seen,i))@local[i]
            return cache[i]
        return [world(i) for i in range(len(local))]
    worlds=solve()
    for rule in obj.get("ik",[]):
        tip,root=rule["tip"],rule["root"];chain=[];i=nodes[tip]["parent"]
        while i>=0:
            chain.append(i)
            if i==root:break
            i=nodes[i]["parent"]
        if root not in chain:continue
        aim=worlds[tip][:3,3]*(1-rule["influence"])+np.array(rule["target"])*rule["influence"]
        for _ in range(24):
            if np.linalg.norm(aim-worlds[tip][:3,3])<.0001:break
            for i in chain:
                m=worlds[i];inv=np.linalg.inv(m[:3,:3]);a=inv@(worlds[tip][:3,3]-m[:3,3]);b=inv@(aim-m[:3,3])
                if min(np.linalg.norm(a),np.linalg.norm(b))<1e-10:continue
                a/=np.linalg.norm(a);b/=np.linalg.norm(b);axis=np.cross(a,b);length=np.linalg.norm(axis);dot=np.clip(a@b,-1,1)
                if dot>.999999:continue
                if length<1e-10:axis=np.cross(a,[0,1,0] if abs(a[0])>.8 else [1,0,0]);length=np.linalg.norm(axis)
                angle=min(.64,math.acos(dot));local[i]=local[i]@trs(q=[*(axis/length*math.sin(angle/2)),math.cos(angle/2)])
                worlds=solve()
    if rig.get('hairDynamics') and t>0 and (obj.get('clip',-1)>=0 or obj.get('filmBlend')):
        from film.hair_dynamics import angles
        cfg=rig['hairDynamics']
        for i,(x,y,z) in angles(cfg,t,lambda at:hair_driver(obj,rig,cfg['driver'],at),posed_hair_probe(rig,worlds)).items():
            local[i]=local[i]@trs(q=axq([0,0,1],math.degrees(z)))@trs(q=axq([0,1,0],math.degrees(y)))@trs(q=axq([1,0,0],math.degrees(x)))
        worlds=solve()
    return worlds

def placement(obj,time):
    from film.frame_links import placement as sample_placement
    x,y,z,yaw=sample_placement(obj,time)
    p=np.array([x,y,z],dtype=float)
    if "drop" in obj:p[1]=max(0,obj["y"]-.5*obj["drop"]["gravity"]*max(0,time-obj["drop"]["start"])**2)
    return trs(p,axq([0,1,0],yaw),[obj["width"],obj["height"],obj["depth"]])

def resolve_facial_gaze(weights):
    out=dict(weights)
    for side in ('R','L'):
        def key(d):return 'Gaze '+side+' '+d
        def value(d):return max(0,min(1,out.get(key(d),0)))
        if not any(key(d) in out for d in ('left','right','up','down')):continue
        x,y=value('right')-value('left'),value('up')-value('down')
        f=(1-max(0,min(1,out.get('Blink '+side,0))))/max(1,math.hypot(x,y))
        for d,a in (('left',-x),('right',x),('up',y),('down',-y)):out[key(d)]=max(0,a)*f
    return out

def expression_weights(obj,time):
    morphs=dict(obj.get('morphWeights',{}))
    for name,keys in obj.get('filmExpressions',{}).items():morphs[name]=float(np.interp(time,[k['time'] for k in keys],[k['value'] for k in keys]))
    return resolve_facial_gaze(morphs)

def skin(obj,time,worlds=None):
    rig=obj["rig"];worlds=world_poses(obj,time) if worlds is None else worlds
    palettes=[np.array([worlds[j]@np.array(s["bind"][i]).reshape(4,4).T for i,j in enumerate(s["joints"])]) for s in rig["skins"]]
    morphs=expression_weights(obj,time)
    fit=rig["fit"];m=placement(obj,time);result=[];vertices=[]
    for p in rig["parts"]:
        v=np.array(p["points"],dtype=float)
        for target in p.get("morphs",[]):v+=np.asarray(target["deltas"])*morphs.get(target["name"],0)
        vertices.append(v)
    correction=lid_corrections(rig,vertices)
    for i,(p,v) in enumerate(zip(rig["parts"],vertices)):
        for k,dz in correction.get(i,{}).items():v[k,2]+=dz
        if rig.get('tissueSolver')=='tetrahedral/1' and p.get('name')=='head':
            from film.lai_v1.soft_volume import deform
            v=deform(p,np.asarray(p['points'],dtype=float),v,obj.get('filmExpressions',{}),time)
        if rig.get('tissueSolver')=='facial-pbd/1' and p.get('name')=='head':
            from film.lai_v1.living_face import relax
            v=relax(p,np.asarray(p['points'],dtype=float),v,obj.get('filmExpressions',{}),time)
        points=np.column_stack((v,np.ones(len(v))))
        base=(worlds[p["node"]]@points.T).T[:,:3]
        if "skin" in p:
            w=np.asarray(p["weights"]);total=w.sum(axis=1,keepdims=True)
            mats=palettes[p["skin"]][np.asarray(p["joints"])]
            posed=np.einsum('nvij,nj->nvi',mats,points)[:,:,:3]
            base=np.where(total>1e-8,(posed*w[:,:,None]).sum(1)/np.maximum(total,1e-8),base)
        v=(base-np.array(fit["center"]))/fit["size"]
        v[:,1]-=fit["bottom"]
        result.append((m[:3,:3]@v.T).T+m[:3,3])
    return result

def joint_position(obj,worlds,index,time,offset=(0,0,0)):
    fit=obj["rig"]["fit"];v=(worlds[index][:3,3]+worlds[index][:3,:3]@np.asarray(offset)-fit["center"])/fit["size"];v[1]-=fit["bottom"]
    m=placement(obj,time)
    return m[:3,:3]@v+m[:3,3]

class BulletCloth:
    """A real Bullet deformable body with moving pinned nodes and body colliders."""
    def __init__(self,obj,part,worlds,folder):
        import pybullet as pb
        self.pb=pb;self.obj=obj;self.part=part;self.folder=folder
        self.pid=pb.connect(pb.DIRECT)
        p=self.pid
        try:
            pb.resetSimulation(pb.RESET_USE_DEFORMABLE_WORLD,physicsClientId=p)
            pb.setGravity(0,-9.81,0,physicsClientId=p);pb.setTimeStep(1/240,physicsClientId=p)
            cfg=obj["filmCloth"];self.cfg=cfg
            v=skin(obj,0,worlds)[part];f=np.array(obj["rig"]["parts"][part]["indices"]).reshape(-1,3)
            path=folder/("cloth-"+obj["id"]+".obj")
            path.write_text("".join("v %.8f %.8f %.8f\n"%tuple(x) for x in v)+"".join("f %d %d %d\n"%tuple(x+1) for x in f))
            self.soft=pb.loadSoftBody(str(path),mass=cfg.get("mass",.18),useNeoHookean=0,useMassSpring=1,useBendingSprings=1,springElasticStiffness=cfg.get("stiffness",35),springDampingStiffness=.12,useSelfCollision=1,frictionCoeff=.5,useFaceContact=1,collisionMargin=.006,physicsClientId=p)
            self.anchors=[]
            actual=np.array(pb.getMeshData(self.soft,-1,flags=pb.MESH_DATA_SIMULATION_MESH,physicsClientId=p)[1])
            req(len(actual)==len(v),"Cloth mesh contains welded/unused vertices.")
            # Bullet can reorder vertices; establish one-to-one correspondence.
            self.order=np.array([np.argmin(np.sum((actual-x)**2,axis=1)) for x in v]);req(len(set(self.order))==len(v),"Cloth vertices must be unique.")
            for idx in cfg["pins"]:
                body=pb.createMultiBody(0,-1,basePosition=v[idx],physicsClientId=p)
                pb.createSoftBodyAnchor(self.soft,int(self.order[idx]),body,-1,physicsClientId=p)
                self.anchors.append((idx,body))
            floor=pb.createCollisionShape(pb.GEOM_PLANE,planeNormal=[0,1,0],physicsClientId=p)
            pb.createMultiBody(0,floor,physicsClientId=p)
            self.colliders=[]
            for c in cfg.get("colliders",[]):
                start=joint_position(obj,worlds,c["joint"],0,c.get("offset",[0,0,0]))
                end=joint_position(obj,worlds,c["toJoint"],0) if "toJoint" in c else start
                length=float(np.linalg.norm(end-start))
                shape=pb.createCollisionShape(pb.GEOM_CAPSULE if length>1e-6 else pb.GEOM_SPHERE,radius=c["radius"],height=max(0,length),physicsClientId=p)
                q=self.capsule_rotation(start,end)
                body=pb.createMultiBody(0,shape,basePosition=(start+end)*.5,baseOrientation=q,physicsClientId=p)
                self.colliders.append((c,body))
            self.previous=v.copy()
            self.previous_colliders=[self.collider_pose(c,worlds,0) for c,_ in self.colliders]
            for _ in range(36):pb.stepSimulation(physicsClientId=p)
            self.t=0
        except Exception:
            pb.disconnect(p);raise
    @staticmethod
    def capsule_rotation(start,end):
        axis=np.asarray(end)-start;length=np.linalg.norm(axis)
        if length<1e-9:return [0,0,0,1]
        d=axis/length;cross=np.cross([0,0,1],d)
        if d[2]<-.999999:return [1,0,0,0]
        return quaternion([*cross,1+d[2]]).tolist()
    def collider_pose(self,c,worlds,time):
        start=joint_position(self.obj,worlds,c["joint"],time,c.get("offset",[0,0,0]))
        end=joint_position(self.obj,worlds,c["toJoint"],time) if "toJoint" in c else start
        return (start+end)*.5,np.array(self.capsule_rotation(start,end))
    def step(self,obj,time,worlds,vertices):
        pb,p=self.pb,self.pid
        newcoll=[self.collider_pose(c,worlds,time) for c,_ in self.colliders]
        steps=max(1,round((time-self.t)*240))
        for step in range(steps):
            a=(step+1)/steps
            for idx,body in self.anchors:
                pb.resetBasePositionAndOrientation(body,self.previous[idx]*(1-a)+vertices[idx]*a,[0,0,0,1],physicsClientId=p)
            for (_,body),(pos,q),(oldpos,oldq) in zip(self.colliders,newcoll,self.previous_colliders):
                pb.resetBasePositionAndOrientation(body,oldpos*(1-a)+pos*a,slerp(oldq,q,a).tolist(),physicsClientId=p)
            pb.stepSimulation(physicsClientId=p)
        self.previous=vertices.copy();self.previous_colliders=newcoll;self.t=time
        v=np.array(pb.getMeshData(self.soft,-1,flags=pb.MESH_DATA_SIMULATION_MESH,physicsClientId=p)[1])[self.order]
        req(np.isfinite(v).all() and np.max(np.linalg.norm(v-vertices,axis=1))<2,"Bullet cloth became physically unstable; reduce stiffness or choose position-based cloth.")
        return v
    def close(self):self.pb.disconnect(self.pid)

class PositionCloth:
    """Local position-based garment dynamics with explicit stretch/bend constraints.

    The solver projects rest-length edges, flexion diagonals and segmented
    body collisions, then integrates the corrected velocities. Pins follow
    the skinned waistband. It is not a complete self-collision cloth solver.
    """
    def __init__(self,obj,part,worlds,folder):
        self.obj=obj;self.part=part;self.cfg=obj["filmCloth"];v=skin(obj,0,worlds)[part]
        self.x=v.copy();self.v=np.zeros_like(v);self.previous=v.copy();self.t=0
        self.pins=np.asarray(self.cfg["pins"],dtype=int);self.inv=np.ones(len(v));self.inv[self.pins]=0
        faces=np.array(obj["rig"]["parts"][part]["indices"]).reshape(-1,3)
        edge_to_opposites={}
        for f in faces:
            for a,b,c in ((f[0],f[1],f[2]),(f[1],f[2],f[0]),(f[2],f[0],f[1])):edge_to_opposites.setdefault(tuple(sorted((a,b))),[]).append(c)
        edges=list(edge_to_opposites);bend=[tuple(v) for v in edge_to_opposites.values() if len(v)==2 and v[0]!=v[1]]
        self.constraints=[]
        strength=self.cfg.get("stiffness",70)/100
        for pairs,stiffness in ((edges,min(.99,.53+.5*strength)),(bend,.05+.10*strength)):
            if not pairs:continue
            e=np.array(pairs,dtype=int);a,b=e[:,0],e[:,1];length=np.linalg.norm(v[a]-v[b],axis=1)
            degree=np.bincount(e.flatten(),minlength=len(v));self.constraints.append((a,b,length,stiffness,np.maximum(degree,1)))
        self.previous_colliders=self.colliders(worlds,0)
        # Pre-roll at rest so the skirt settles without an initial jump.
        for _ in range(20):self.substep(v,self.previous_colliders,1/120)
    def colliders(self,worlds,t):
        result=[]
        for c in self.cfg.get("colliders",[]):
            a=joint_position(self.obj,worlds,c["joint"],t,c.get("offset",[0,0,0]))
            b=joint_position(self.obj,worlds,c["toJoint"],t) if "toJoint" in c else a
            result.append((a,b,c["radius"]+.004))
        return result
    def substep(self,pin,colliders,dt):
        old=self.x.copy()
        self.v[:,1]-=9.81*dt
        self.x+=self.v*dt
        # Fixed-step Jacobi PBD, mass weighting only free vertices.
        for _ in range(10):
            for a,b,rest,stiffness,degree in self.constraints:
                d=self.x[a]-self.x[b];length=np.linalg.norm(d,axis=1);w=self.inv[a]+self.inv[b]
                delta=d*((length-rest)/np.maximum(length,1e-8)*stiffness/np.maximum(w,1))[:,None]
                change=np.zeros_like(self.x);np.add.at(change,a,-delta*self.inv[a,None]);np.add.at(change,b,delta*self.inv[b,None])
                self.x+=change/degree[:,None]
            for a,b,radius in colliders:
                d=b-a;u=np.clip((self.x-a)@d/max(float(d@d),1e-12),0,1)
                closest=a+u[:,None]*d;d=self.x-closest;dist=np.linalg.norm(d,axis=1)
                inside=(dist<radius)&(self.inv>0)
                self.x[inside]+=d[inside]*(radius/np.maximum(dist[inside],1e-8)-1)[:,None]
            self.x[:,1]=np.maximum(self.x[:,1],.008);self.x[self.pins]=pin[self.pins]
        self.v=(self.x-old)/dt*.94
        self.v[self.pins]=0
    def step(self,obj,time,worlds,vertices):
        goals=self.colliders(worlds,time);steps=max(0,round((time-self.t)*120))
        for s in range(steps):
            t=(s+1)/steps
            self.substep(self.previous*(1-t)+vertices*t,[(a*(1-t)+c*t,b*(1-t)+d*t,r) for (a,b,_),(c,d,r) in zip(self.previous_colliders,goals)],1/120)
        self.previous=vertices.copy();self.previous_colliders=goals;self.t=time
        self.x[self.pins]=vertices[self.pins]
        req(np.isfinite(self.x).all() and np.max(np.linalg.norm(self.x-vertices,axis=1))<1,"Garment dynamics failed its physical bounds.")
        return self.x.copy()
    def close(self):pass

def Cloth(obj,part,worlds,folder):
    return (PositionCloth if obj["filmCloth"].get("solver")=="pbd" else BulletCloth)(obj,part,worlds,folder)
