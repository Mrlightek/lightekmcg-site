"""LOM source contract for a lofted head and reusable performance keys."""
import math
from .contract import num,require
LIMITS={'turn':(-28,28),'age':(0,1.2),'smile':(-.55,1),'part':(0,11),
        'blink':(0,1),'gaze':(-5,5),'eyes':(.82,1.13),'spacing':(27,35),
        'brow':(-4,5),'cheeks':(3,14),'nose':(.78,1.23),'lips':(.8,1.18),'jaw':(-6,5)}
CHANNELS=('turn','gaze','blink','brow','smile','part')
MUSCLES=('frontalis','corrugator','lidClose','squint','openEye','zygomaticus','levator','purse','depressor','mentalis','jawOpen')
def channels(p):
    return CHANNELS+tuple(k for k in ('pitch',*MUSCLES) if k=='pitch' and 'pitch' in p or k in p.get('muscles',{}))

def check(l):
    require(l['id']=='head' and not l.get('clipBase') and not l.get('variants'),'A loft belongs on the head surface.')
    p=l['loft']
    require(type(p) is dict and set(p)-{'identity','pitch','muscles'}==set(LIMITS)|{'skin','cloth','keys'},'Invalid facial parameters.')
    for key,(lo,hi) in LIMITS.items():require(num(p[key],lo,hi),'Out of range '+key)
    for key in ('skin','cloth'):
        a=p[key]
        require(type(a) is list and len(a)==3 and all(type(c) is int and 0<=c<=255 for c in a),'Invalid pigment.')
    if 'identity' in p:
        ident=p['identity']
        require(type(ident) is dict and set(ident)-{'ramp','lightRig'}=={'width','fat','habit'},'Invalid identity.')
        if 'lightRig' in ident:
            require(ident['lightRig']=='veranda','Invalid light rig.')
        if 'ramp' in ident:
            ramp=ident['ramp']
            require(type(ramp) is list and len(ramp)==4 and all(type(row) is list and len(row)==3
                    and all(num(c,0,lim) for c,lim in zip(row,(360,100,100))) for row in ramp),'Invalid HSV ramp.')
        for key,n,lo,hi in [('width',13,0,82),('fat',3,3,18),('habit',4,0,1)]:
            a=ident[key]
            require(type(a) is list and len(a)==n and all(num(v,lo,hi) for v in a),'Invalid '+key)
        require(ident['width'][-1]==0 and min(ident['width'][:-1])>=8,'Invalid skull profile.')
    else:require('pitch' not in p and 'muscles' not in p,'Choose a tissue identity first.')
    require(num(p.get('pitch',0),-18,18),'Invalid eye pitch.')
    muscles=p.get('muscles',{})
    require(type(muscles) is dict and set(muscles)<=set(MUSCLES) and all(num(v,0,1) for v in muscles.values()),'Invalid muscle override.')
    names=channels(p)
    bounds=dict(LIMITS,pitch=(-18,18))
    keys=p['keys']
    require(type(keys) is list and len(keys)<=48,'Invalid face performance.')
    last=-1
    for row in keys:
        require(type(row) is list and len(row)==len(names)+1 and num(row[0],0,5) and row[0]>last,'Check face key times.')
        for key,v in zip(names,row[1:]):require(num(v,*bounds.get(key,(0,1))),'Invalid face key.')
        last=row[0]

def sample(p,t,lead=True):
    keys=p['keys']
    if not keys:return p
    names=channels(p)
    left=[0]+[p.get(k,p.get('muscles',{}).get(k)) for k in names]
    values=keys[-1][1:]
    for right in keys:
        if right[0]>t:
            dt=right[0]-left[0]
            a=(t-left[0])/dt
            values=[]
            for key,x,y in zip(names,left[1:],right[1:]):
                w=a*a*(3-2*a)
                if 'identity' in p and key not in ('blink','turn'):
                    # Normalize a critically damped step so authored endpoints are exact.
                    omega=14 if key in ('pitch','gaze','openEye','brow') else 8
                    def step(z):return 1-(1+z)*math.exp(-z)
                    if dt>1e-5:w=step(omega*a*dt)/step(omega*dt)
                values.append(x+(y-x)*w)
            break
        left=right
    pose=dict(p)
    if 'muscles' in p:pose['muscles']=dict(p['muscles'])
    for key,v in zip(names,values):
        if key in p.get('muscles',{}):pose['muscles'][key]=v
        else:pose[key]=v
    if lead and 'identity' in p and 'squint' not in p.get('muscles',{}):
        future=sample(p,t+.06,False)
        pose.setdefault('muscles',{})['squint']=controls(future)['squint']
    return pose

def build():
    from .granny import build as wardrobe
    doc=wardrobe()
    doc['surfaces']=[s for s in doc['surfaces'] if s['id']=='head' or s['parent'] not in ('head','ear_l')]
    parts={s['id']:s for s in doc['surfaces']}
    head=parts['head']
    # Extend the top margin for the larger silhouette, including rotated head keys.
    doc["canvas"][1]+=96
    parts["body"]["offset"][1]+=96
    # Keep the body attachment and compensate for the garment's rest transform.
    head.update(scale=[1.78/1.13,1.78/1.22],offset=[-6,-8],clipBase=False,finish=dict(grain=0,weave=0),
                name='Face, hair and headwrap',shapes=[],loft=recipe())
    for key in ['hand_l','hand_r','forearm_l','forearm_r','arm_l','arm_r','shin_l','shin_r']:
        s=parts[key]
        s['shapes'][0].update(lift=13,softness=12)
        for shape in s['shapes'][1:]:
            if 'stroke' in shape:shape.update(feather=.75,opacity=.42)
    from .granny import L,R
    import re
    head["offset"]=[-6,72]
    head['rotation']=7.4
    parts['body']['rotation']=-1.5
    for name in ('skirt','thigh_l','thigh_r'):
        part=parts[name]
        part['rotation']=1.5
        part['offset'][1]+=(part['pivot'][0]-420)*.024
    head["loft"]["identity"]["lightRig"]="veranda"
    neck=parts['neck']
    # One continuous skin surface from behind the jaw to under the bodice.
    neck['shapes']=[dict(id="neck",d="M385 490 Q394 540 387 544 C370 555 340 551 314 568 Q370 613 424 630 Q487 610 535 567 C487 552 474 555 459 544 Q452 533 461 490 Z",
                         fill=L(401,526,431,603,"#713024","#a85232","#b6653b"),lift=10,softness=23)]
    for side in ('l','r'):
        left=side=='l'
        upper,fore,palm,shoe=[parts[k+'_'+side] for k in ('arm','forearm','hand','foot')]
        upper['shapes'][-1]['fill']=L(0,761,0,828,'#48222b','#874931','#79412e')
        fore['shapes'][0].update(fill=L(0,825,0,966,'#75402e','#925337','#663329'),lift=10,softness=18)
        fore['shapes'][1].update(opacity=.22)
        palm['shapes'][0].update(fill=L(0,959,0,1068,'#67392e','#905137','#693631'),lift=5,softness=6)
        # Sculpt each finger from its metacarpal to the distal pad.
        digits=([(280,1006,287,1045),(296,1008,301,1063),(307,1006,318,1058),
                 (317,1005,334,1048),(317,984,341,1017)] if left else
                [(601,992,595,1037),(589,991,579,1042),(579,994,565,1033),(571,991,557,1018),(571,978,548,1001)])
        palm['clipBase']=True
        for j,(x,y,a,b) in enumerate(digits):
            palm['shapes'].append(dict(id='digit'+str(j),d=f'M{x} {y} Q{x} {y+12} {a} {b}',
                stroke='#ac6a49',width=8,opacity=.31,feather=2,lift=3.6,softness=3.4))
        for j,dy in enumerate((0,6)):
            path='M275 960 Q293 959 312 968' if left else 'M566 962 Q589 974 609 974'
            palm['shapes'].append(dict(id='bangle'+str(j),d=path if not dy else
                ('M276 966 Q294 965 313 974' if left else 'M565 968 Q588 980 608 980'),
                stroke=L(277 if left else 566,960,310 if left else 604,963,'#704027','#ffd072','#ba772f','#71442b'),
                width=4,opacity=.98,lift=2,softness=1.6))
        # Closed stitched slippers, separate from each ankle.
        x=shoe['pivot'][0]
        shoe['name']='Leather slipper '+side
        shoe['shapes'][0].update(fill=L(x-32,1318,x+33,1382,'#291f27','#724434','#2c2028'),lift=14,softness=10)
        shoe['shapes']=[s for s in shoe['shapes'] if not s['id'].startswith('toe')]
        if left:
            shoe['scale']=[.91,1]
            shoe['offset']=[-6,0]
    for key in ('body','arm_l','arm_r','skirt'):
        s=parts[key]
        s['finish']['weave']=.93
        for shape in s['shapes']:
            if shape['id'].startswith(('stem','flower','leaf')):shape['opacity']=.14
    parts['body']['shapes'][3]['fill']=L(330,564,520,590,'#b97c37','#f2c781','#9b642d')
    # Neckline and pendant trace the clavicles and sternum.
    chain='M380 539 Q390 567 423 587 Q457 564 465 538'
    neck['shapes']+= [
        dict(id='chainShadow',d=chain,stroke='#381a1b',width=4,feather=2,opacity=.66),
        dict(id='chain',d=chain,stroke=L(376,550,479,565,'#ce8d46','#ffe192','#b87b31','#efb556'),width=1.7),
        dict(id='drop',d='M423 588 Q442 604 423 608 Q405 604 423 588 Z',fill=R(420,596,10,12,'#ffd37d','#a36428','#492421'))]
    # Cut the left slipper from an outward-facing last.
    for shape in parts['foot_l']['shapes']:
        def mirror(match):
            return match[1]+str(706-float(match[2]))+' '+match[3]
        shape['d']=re.sub(r'([MLCQ ]+)([0-9.]+) ([0-9.]+)',mirror,shape['d'])
    # Two lengths of woven trim. Each stripe remains editable in the workshop.
    for side in ('l','r'):
        sleeve=parts['arm_'+side]
        for i,(color,width) in enumerate([('#113044',12),('#efb455',1.6),('#f7dd99',1)]):
            y=740+i*3
            d=(f'M207 {y} Q254 {y+29} 294 {y+9}' if side=='l' else
               f'M556 {y+8} Q611 {y+32} 646 {y-2}')
            sleeve['shapes'].append(dict(id='border'+str(i),d=d,stroke=color,width=width,opacity=.78,feather=.55))
    skirt=parts['skirt']
    for i,y in enumerate((1190,1218,1237)):
        skirt['shapes'].append(dict(id='ribbon'+str(i),
            d=f'M229 {y} Q324 {y+32} 426 {y+12} Q533 {y+28} 610 {y-8}',
            stroke=['#153242','#af8246','#f3c374'][i],width=[45,5,2][i],opacity=.67,feather=1.2))
    for i in range(24):
        x=246+i*15
        y=int(1186+17*(1-((x-422)/180)**2)+4*math.sin(i*.45))
        skirt['shapes'].append(dict(id='hemMotif'+str(i),d=f'M{x-6} {y} L{x} {y-10} L{x+6} {y} L{x} {y+10} Z',stroke='#ecbd72',width=1.6,opacity=.76,feather=.44))
    for side in (-1,1):
        for j in range(2):
            for i in range(11):
                x=428+side*(23+8*i)
                y=646-5*i+13*j
                parts['body']['shapes'].append(dict(id=('sprigL' if side<0 else 'sprigR')+str(i+12*j),
                    d=f'M{x} {y} Q{x+side*9} {y-4} {x+side*3} {y-9} Q{x-side*4} {y-7} {x} {y} Z',
                    fill='#ffe6a2' if j==0 else '#daaa58',opacity=.84,feather=.38))
    parts['arm_l']['shapes'][0]['d']='M333 555 C294 560 250 587 228 626 C209 666 202 720 203 754 Q247 787 293 762 C288 712 319 694 305 651 Q296 604 333 555 Z'
    for name in ('arm_l','arm_r'):
        parts[name]['shapes'][1].update(opacity=.57,feather=4,lift=7,softness=10)
    from .granny import ellipse
    for layer in doc['surfaces']:
        layer['finish']=dict(grain=0,weave=.08 if layer['id'] in ('body','skirt') else 0)
    for item in parts['body']['shapes']:
        if item['id'].startswith('sprig'):
            cx,cy=map(float,item['d'][1:].split(' Q')[0].split())
            item.update(d=ellipse(cx,cy,4.8,4.8),fill=R(cx,cy,4.8,4.8,'#ffdd88','#ffc767','#ae5921'),opacity=1)
    head["loft"]["keys"]=recognition()
    return doc
def recipe():
    return dict(identity=dict(width=[15,52,66,67,68,70,66,57,48,37,24,13,0],
                              ramp=[[15,90,34],[19,82,62],[21,65,92],[26,40,100]],
                              fat=[5,13,9],habit=[.62,.78,.05,.73]),
                pitch=0,keys=[],cloth=[14,59,75],turn=14,age=.79,smile=.44,part=0,blink=0,gaze=-1,eyes=1.11,spacing=30,brow=0,cheeks=8,nose=.8,lips=.87,jaw=0,skin=[139,77,50])


def recognition():
    # Eyes find a familiar figure before the head follows. Pause for recognition.
    # time, yaw, gaze, blink, brow lift, smile, lip separation
    return [
        [0,-15,-1.6,0,0,0,.2,-6],[.47,-15,-1.6,0,0,0,.2,-6],
        [.52,-15,3.8,0,.6,0,.2,2],[.64,-15,3.8,0,1.6,0,.3,2],
        [.70,-13,3.6,0,2,0,.4,2],[.82,-8,3,1,2.6,0,.6,2],
        [1.07,2,2,0,3.2,0,1,1.2],[1.4,11,1.3,0,3.2,0,1.9,.8],
        [1.72,13,.6,0,3,0,1.8,.4],[2,13,0,0,1.7,0,.9,0],
        [2.32,12,-.6,0,1,0,.2,-1],[2.64,12,-.5,0,.3,0,0,-1],
        [2.84,13,-.75,0,.4,.26,.2,-.5],[3.04,14,-1,0,.5,.55,.5,0],[3.42,15,-1,0,.8,.69,1.1,0],
        [3.54,15,-1,1,.8,.68,.9,0],[3.79,15,-1,0,.7,.64,.6,0],
        [4.15,14,-1,0,.4,.59,.1,0],[4.5,14,-1,0,.2,.55,0,0]]

def controls(p):
    smile=p['smile']
    brow=p['brow']
    a=dict(frontalis=brow/8,corrugator=-brow/5,blink=p['blink'],
           squint=smile*.72,openEye=brow*.19,zygomaticus=smile,
           levator=smile*.43,purse=0,depressor=-smile,mentalis=-smile*.55,jaw=p['part']/11)
    for name,value in p.get('muscles',{}).items():
        a[{'jawOpen':'jaw','lidClose':'blink'}.get(name,name)]=value
    return {k:max(0,min(1,v)) for k,v in a.items()}


def override(p,key,value):
    """Switch a driven muscle to keyed control without erasing its old motion."""
    require('identity' in p and key in MUSCLES,'Choose a tissue muscle.')
    require(value is None or value=='auto' or num(value,0,1),'Invalid activation.')
    old=channels(p)
    targets=p.setdefault('muscles',{})
    source={'lidClose':'blink','jawOpen':'jaw'}.get(key,key)
    if value=='auto':
        if key in targets:
            col=old.index(key)+1
            for row in p['keys']:row.pop(col)
            del targets[key]
        return
    ahead=[controls(sample(p,row[0]))['squint'] for row in p['keys']] if key=='squint' else []
    initial=controls(p)[source]
    if key not in targets:
        targets[key]=initial
        col=channels(p).index(key)+1
        for i,row in enumerate(p['keys']):
            pose={**p,**dict(zip(CHANNELS,row[1:])),'muscles':{}}
            row.insert(col,ahead[i] if ahead else controls(pose)[source])
    if value is not None:targets[key]=value
