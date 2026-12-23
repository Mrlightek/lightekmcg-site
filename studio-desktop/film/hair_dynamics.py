"""Canonical live groom spring evaluator, identical to the viewport contract."""
import math

def clamp(v,a,b): return max(a,min(b,v))
def smooth(t):
    t=clamp(t,0,1);return t*t*(3-2*t)
def mix(a,b,t): return [v+(b[i]-v)*t for i,v in enumerate(a)]
def norm(v):
    d=math.hypot(*v) or 1;return [x/d for x in v]
def rotate(p,c,a):
    x,y,z=[v-c[i] for i,v in enumerate(p)]
    co,si=math.cos(a[0]),math.sin(a[0]);y,z=y*co-z*si,y*si+z*co
    co,si=math.cos(a[1]),math.sin(a[1]);x,z=x*co+z*si,z*co-x*si
    co,si=math.cos(a[2]),math.sin(a[2]);x,y=x*co-y*si,x*si+y*co
    return [x+c[0],y+c[1],z+c[2]]
def driver(m):
    up=norm(m[1]);fwd=norm(m[2]);pos=m[3]
    return [fwd[1]+pos[2]*4,fwd[0]+pos[0]*2,up[0]-pos[0]*4]
def intrusion(p,profiles):
    hit=0
    for rows in profiles:
        if p[1]>rows[0][0] or p[1]<rows[-1][0]:continue
        i=clamp(math.floor((rows[0][0]-p[1])/(rows[0][0]-rows[-1][0])*(len(rows)-1)),0,len(rows)-2)
        a,b=rows[i:i+2];t=clamp((a[0]-p[1])/(a[0]-b[0]),0,1)
        _,x,rx,z,rz=mix(a,b,t)
        d=math.hypot((p[0]-x)/rx,(p[2]-z)/rz);hit=max(hit,max(0,1-d)*min(rx,rz))
    return hit
def angles(config,time,sample):
    dt=1/60;steps=48;start=max(0,time-steps*dt);history=[]
    previous=driver(sample(start))
    for i in range(1,steps+1):
        t=min(time,start+i*dt);prior=min(time,start+(i-1)*dt);now=driver(sample(t));h=t-prior
        if h>1e-8:history.append((h,[clamp((v-previous[k])/h,-8,8) for k,v in enumerate(now)]))
        previous=now
        if t>=time:break
    result={}
    for lock in config['locks']:
        a,b,av,bv=([0.]*3 for _ in range(4))
        for h,v in history:
            for k in range(3):
                av[k]+=(-lock['stiffness']*a[k]-lock['damping']*av[k]-v[k]*lock['inertia'])*h;a[k]=clamp(a[k]+av[k]*h,-.21,.21)
                bv[k]+=(-22*b[k]-7*bv[k]+(a[k]-b[k])*20-v[k]*lock['inertia']*.55)*h;b[k]=clamp(b[k]+bv[k]*h,-.29,.29)
        def safe(f):
            ma=[v*f for v in a];ta=[v*f for v in b]
            for u,x,y,z,baseline in lock['samples']:
                p=[x,y,z];w=smooth((u-.22)/.37);t=smooth((u-.57)/.39)
                mid=rotate(p,lock['midP'],ma);tip=rotate(rotate(p,lock['tipP'],ta),lock['midP'],ma)
                if intrusion(mix(p,mix(mid,tip,t),w),config['profiles'])>baseline+.002:return False
            return True
        f=1
        while f>1/32 and not safe(f):f/=2
        if not safe(f):f=0
        result[lock['mid']]=[v*f for v in a];result[lock['tip']]=[v*f for v in b]
    return result

def validate(c,nodes):
    from film_scene import req,num
    def idx(i):return type(i) is int and 0<=i<len(nodes)
    def vec(v,n):return isinstance(v,list) and len(v)==n and all(num(x,-10,10) for x in v)
    req(isinstance(c,dict) and c.get('schema')=='ls-live-hair/1' and idx(c.get('driver')) and isinstance(c.get('locks'),list) and 0<len(c['locks'])<=64 and isinstance(c.get('profiles'),list) and len(c['profiles'])<=4,'Invalid live hair configuration.')
    for p in c['profiles']:
        req(isinstance(p,list) and 2<=len(p)<=64 and all(vec(r,5) and r[2]>0 and r[4]>0 and (i==0 or r[0]<p[i-1][0]) for i,r in enumerate(p)),'Invalid hair collision profile.')
    used=set()
    for l in c['locks']:
        req(isinstance(l,dict) and idx(l.get('mid')) and idx(l.get('tip')) and nodes[l['tip']]['parent']==l['mid'] and l['mid'] not in used and l['tip'] not in used and c['driver'] not in (l['mid'],l['tip']) and vec(l.get('midP'),3) and vec(l.get('tipP'),3) and num(l.get('stiffness'),10,100) and num(l.get('damping'),2,24) and num(l.get('inertia'),0,20) and isinstance(l.get('samples'),list) and 0<len(l['samples'])<=40 and all(vec(s,5) and 0<=s[0]<=1 and s[4]>=0 for s in l['samples']),'Invalid live hair lock.')
        used.update([l['mid'],l['tip']])
