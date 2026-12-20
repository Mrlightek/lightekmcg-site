"""LOM source contract for a lofted head and reusable performance keys."""
import math
from .contract import num,require
LIMITS={'turn':(-28,28),'age':(0,1.2),'smile':(-.55,1),'part':(0,11),
        'blink':(0,1),'gaze':(-5,5),'eyes':(.82,1.13),'spacing':(27,35),
        'brow':(-4,5),'cheeks':(6,14),'nose':(.78,1.23),'lips':(.8,1.18),'jaw':(-6,5)}
CHANNELS=('turn','gaze','blink','brow','smile','part')
def check(l):
    require(l['id']=='head' and not l.get('clipBase') and not l.get('variants'),'A loft belongs on the head surface.')
    p=l['loft']
    require(type(p) is dict and set(p)==set(LIMITS)|{'skin','cloth','keys'},'Invalid facial parameters.')
    for key,(lo,hi) in LIMITS.items():require(num(p[key],lo,hi),'Out of range '+key)
    for key in ('skin','cloth'):
        a=p[key]
        require(type(a) is list and len(a)==3 and all(type(c) is int and 0<=c<=255 for c in a),'Invalid pigment.')
    keys=p['keys']
    require(type(keys) is list and len(keys)<=48,'Invalid face performance.')
    last=-1
    for row in keys:
        require(type(row) is list and len(row)==7 and num(row[0],0,5) and row[0]>last,'Check face key times.')
        for key,v in zip(CHANNELS,row[1:]):require(num(v,*LIMITS[key]),'Invalid face key.')
        last=row[0]

def sample(p,t):
    keys=p['keys']
    if not keys:return p
    left=[0]+[p[k] for k in CHANNELS]
    for right in keys:
        if right[0]>t:
            a=(t-left[0])/(right[0]-left[0])
            a=a*a*(3-2*a)
            return dict(p,**{k:x+(y-x)*a for k,x,y in zip(CHANNELS,left[1:],right[1:])})
        left=right
    return dict(p,**dict(zip(CHANNELS,left[1:])))

def build():
    from .granny import build as wardrobe
    doc=wardrobe()
    doc['surfaces']=[s for s in doc['surfaces'] if s['id']=='head' or s['parent'] not in ('head','ear_l')]
    parts={s['id']:s for s in doc['surfaces']}
    head=parts['head']
    # Keep the body attachment and compensate for the garment's rest transform.
    head.update(scale=[1/1.13,1/1.22],offset=[-6,-8],clipBase=False,finish=dict(grain=0,weave=0),
                name='Face, hair and headwrap',shapes=[],loft=recipe())
    for key in ['hand_l','hand_r','forearm_l','forearm_r','arm_l','arm_r','shin_l','shin_r']:
        s=parts[key]
        s['shapes'][0].update(lift=13,softness=12)
        for shape in s['shapes'][1:]:
            if 'stroke' in shape:shape.update(feather=.75,opacity=.42)
    from .granny import L,R
    import re
    head['offset']=[-6,11]
    neck=parts['neck']
    neck['shapes'][0].update(fill=L(415,482,417,586,'#291822','#452124','#82432b','#9b5334'),lift=19,softness=24)
    neck['shapes'][1].update(opacity=.27,lift=4)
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
    chain='M383 519 Q380 567 423 592 Q464 573 469 520'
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
    head["loft"]["keys"]=recognition()
    return doc
def recipe():
    return dict(keys=[],cloth=[14,59,75],turn=14,age=.79,smile=.44,part=0,blink=0,gaze=-1,eyes=.94,spacing=30,brow=0,cheeks=11,nose=1.03,lips=1,jaw=1,skin=[139,77,50])


def recognition():
    # Eyes find a familiar figure before the head follows. Pause for recognition.
    # time, yaw, gaze, blink, brow lift, smile, lip separation
    return [
        [0,-15,-2,0,-1,-.11,1],[.42,-15,-2,0,-1,-.11,1],
        [.54,-14,4,0,1,-.1,1],[.72,-11,4,0,2,-.1,1],
        [.82,-8,3,1,2,-.1,1],[.94,-3,2,0,2.5,-.1,1],
        [1.4,11,1.6,0,3,0,3.4],[1.72,13,.5,0,3,.02,3.6],
        [2,13,0,0,2,.08,2],[2.3,12,-.6,0,1,.21,.3],
        [2.65,12,-.5,0,0,.54,0],[3.04,14,-1,0,1,.8,3.8],
        [3.4,15,-1,0,1,.85,5],[3.54,15,-1,1,1,.84,4.8],
        [3.68,15,-1,0,1,.83,4.4],[4.15,14,-1,0,.5,.73,1.1],
        [4.5,14,-1,0,0,.7,0]]
