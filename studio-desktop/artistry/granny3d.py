"""Granny's editable section and joint recipe. Run with the approved 1086 x 1448 design."""
from pathlib import Path
import sys
import numpy as np
from PIL import Image,ImageDraw
from .volume import Model,loft,bell,grid

SKIN=(157,72,35)
TEAL=(12,86,93)
GOLD=(207,129,34)
FOCUS=724*200/18*16/9
S=.00115

def blend(a,b,center,span,axis=1):
    def bind(points):
        f=np.clip(.5+(points[:,axis]-center)/span,0,1)
        f=f*f*(3-2*f)
        return [a,b],np.stack((1-f,f),1)
    return bind

def drape(points):
    x,y,z=points.T
    # The waist stays on the pelvis. Let the pleats follow each thigh.
    t=np.clip((y-876)/370,0,1)
    follow=.68*t*t*(3-2*t)
    left=np.clip(.5+(x-510)/245,0,1)
    return ['Pelvis','Hip.R','Hip.L'],np.stack((1-follow,follow*(1-left),follow*left),1)

def head_shape(x,y):
    X=x-541
    Y=y-362-.12*X
    z=27*bell(X-10,25)*bell(Y+4,41)+34*bell(X-12,29)*bell(Y-23,16)
    z+=13*bell(abs(X-10)-27,13)*bell(Y-24,11)
    z+=21*bell(X,55)*bell(Y-72,24)+11*bell(X,43)*bell(Y-121,19)
    z+=17*bell(abs(X)-108,42)*bell(Y-19,29)
    z-=16*bell(abs(X-12)-67,38)*bell(Y+29,21)
    z+=12*bell(abs(X-12)-67,35)*bell(Y+26,12)
    z+=3*bell(X,53)*bell(Y-84,9)
    eye=abs(X-10)-66
    arch=Y+27+.006*eye**2
    z+=9*bell(eye,24)*bell(arch,11)+5*bell(eye,31)*bell(arch+14,4)
    z+=6*bell(eye,32)*bell(arch+40,9)
    lip=Y-77+.003*X**2
    z+=bell(X,47)*(4*bell(lip+6,6)+4*bell(lip-8,7)-2*bell(lip,4))
    z-=7*bell(abs(X)-68,9)*bell(lip,8)
    return z

def expression(P):
    x,y,z=P.T
    front=np.clip((z-45)/70,0,1)
    out={}
    for j,cx in enumerate((486,616)):
        name=('R','L')[j]
        a=x-cx
        b=y-(325,344)[j]-.15*a
        w=front*bell(a,34)
        zero=np.zeros_like(x)
        out['Brow '+name]=np.stack((zero,12*w*bell(b+42,18),3*w*bell(b+42,18)),1)

    dx=x-540
    dy=y-437-.12*dx
    w=front*bell(dx,66)*bell(dy,33)
    out['Jaw open']=np.stack((zero,-18*w*np.clip((dy+8)/17,0,1),-6*w),1)
    w=front*bell(abs(dx)-66,26)*bell(dy+8,23)
    out['Smile lift']=np.stack((6*np.sign(dx)*w,12*w,6*w),1)
    # Relax the painted smile to a straight seam in the head's tilted frame.
    seam=442+.125*dx-20*(dx/67)**2
    corners=np.clip((abs(dx)-69)/42,0,1)
    relax=front*bell(y-seam,30)*(1-corners)**2
    down=(19*np.minimum(1,(dx/67)**2)-1)*relax
    out['Soften smile']=np.stack((-3*np.sign(dx)*w,-down,-1.5*w),1)
    pad=front*bell(abs(dx)-93,34)*bell(y-370-.12*dx,24)
    out['Cheek lift']=np.stack((1.6*np.sign(dx)*pad,5*pad,4*pad),1)
    return out

def sweep(path):
    """Paint the empty seamless, including shoe contact pools at the bind pose."""
    y,x=np.mgrid[0:1448:2,-744:1830:2]
    def pool(cx,cy,w,h):
        return (bell(x-cx,w)*bell(y-cy,h))[...,None]
    rgb=[71.,19.,33.]+pool(482,609,308,662)*[88,29,20]
    rgb+=pool(320,1381,232,44)*[149,73,43]+pool(791,1371,381,47)*[47,15,8]
    rgb+=pool(78,1448,313,57)*[29,20,16]
    rgb*=1-.47*pool(583,1414,194,14)-.36*pool(408,1430,84,7)-.21*pool(560,1417,87,6)
    rgb+=np.random.default_rng(41).normal(0,2,(*x.shape,1))
    Image.fromarray(rgb.clip(0,255).astype('uint8')).save(path.with_suffix('.jpg'),quality=94)

def under_hand(image,left,top):
    # Continue a neighbouring teal pleat behind the hanging hand.
    y,x=np.indices((image.height,image.width))
    pixels=np.asarray(image).copy()
    hidden=(x+left<326)&(y+top<1077)
    pixels[hidden]=pixels[y[hidden],(x+63)[hidden]]
    return Image.fromarray(pixels)

def under_palm(image,left,top):
    y,x=np.indices((image.height,image.width))
    pixels=np.asarray(image).copy()
    X,Y=x+left,y+top
    # Continue the folding fabric around the fingers.
    fill=pixels[y,608-left-(X-617)%33]
    alpha=np.clip(np.minimum.reduce([X-617,Y-738,820-Y])/4,0,1)[...,None]
    pixels[:]=pixels*(1-alpha)+fill*alpha
    return Image.fromarray(pixels)

def build(source,path):
    im=Image.open(source)
    if im.size!=(1086,1448):raise ValueError('Use the original 1086 × 1448 Granny design.')
    m=Model(im,S,FOCUS)
    J=m.joint
    J('Root',None,[530,1428,0])
    J('Pelvis','Root',[520,840,0])
    J('Spine','Pelvis',[526,728,0])
    J('Chest','Spine',[531,595,0])
    J('Neck','Chest',[523,536,0])
    J('Head','Neck',[535,472,0])
    J('Wrap','Head',[530,187,5])
    J('Pendant','Chest',[532,556,147])
    for side,arm,leg in [
      ('R',[(347,593,0),(309,822,11),(281,934,49),(272,994,80)],[(428,850,6),(442,1126,12),(430,1337,12),(407,1408,82)]),
      ('L',[(671,586,0),(757,707,24),(692,791,112),(656,778,133)],[(592,850,-8),(571,1129,-20),(531,1339,-21),(563,1406,49)])]:
        for parent,chain,points in [('Chest',['Shoulder','Elbow','Wrist','Palm'],arm),('Pelvis',['Hip','Knee','Ankle','Toe'],leg)]:
            for key,pt in zip(chain,points):
                J(key+'.'+side,parent,pt)
                parent=key+'.'+side
        from .facial3d import piercing
        J('Hoop.'+side,'Head',piercing(side))
        J('Temple.'+side,'Head',[(363,673)[side=='L'],250,108])
    def L(label,j,rows,c=SKIN,**kw):loft(m,label,j,rows,c,**kw)
    skull=[(85,491,580,-10,49),(130,411,664,-6,136),(183,371,693,-2,179),
        (242,350,700,0,191),(304,352,692,0,190),(352,359,688,1,181),(392,370,681,3,166),
        (418,387,669,9,155),(448,416,653,24,137),(470,446,629,35,120),(490,476,603,54,83),
        (502,513,575,69,47),(506,540,559,79,13)]
    L('Portrait','Head',skull,cols=72,step=5,form=head_shape,morph=expression)
    L('Wrap cotton','Wrap',[(12,543,583,-14,12),(15,505,609,-14,65),(27,457,647,-14,114),(47,406,677,-14,166),
        (75,375,709,-14,192),(104,353,728,-14,203),(140,333,740,-14,211),(172,322,748,-14,220),
        (196,319,750,-14,222),(226,324,747,-14,221),(244,331,743,-14,212),(257,355,721,-14,185),(263,370,704,-14,160)],(9,72,87),cols=48,step=8,
        form=lambda x,y:9*np.cos((y+.15*(x-510)+11*np.sin(x*.024))*.108))
    L('Tied silk','Wrap',[(79,530,555,181,9),(98,502,583,184,24),(119,475,592,201,37),(144,461,585,205,44),(172,436,560,209,32),(195,425,507,208,23),(218,438,478,191,12)],TEAL,cols=24,step=7)
    L('Neck','Neck',[(394,473,583,-12,60),(461,447,573,-8,72),(497,441,565,0,68),(512,428,580,3,73),(529,390,619,2,104),(551,373,624,9,116),(580,426,622,8,131),(607,512,568,12,132)],bind=blend('Neck','Chest',512,47))
    tunic=[(508,417,484,-3,69),(519,387,622,0,90),(530,353,654,0,102),(550,325,680,0,118),(594,325,688,0,152),(647,337,702,8,163),(689,370,694,6,142),(729,365,651,4,122),(768,350,666,2,126),(813,328,702,0,143),(850,304,716,0,173),(866,311,706,0,178),(880,324,701,0,178),(884,329,698,0,176)]
    def dart(x,y):return 27*bell(abs(x-531)-75,48)*bell(y-644,59)
    L('Bodice','Chest',tunic,TEAL,paint=under_palm,cols=48,step=11,form=dart,bind=blend('Chest','Spine',709,170))
    L('Skirt','Pelvis',[(804,389,657,0,119),(855,333,681,0,144),(893,315,697,0,164),(941,306,711,0,178),(1002,297,719,0,188),(1089,277,734,0,202),(1161,253,752,0,220),(1228,235,771,0,236),(1283,231,775,0,241)],(9,75,82),bind=drape,paint=under_hand,cols=64,step=15,form=lambda x,y:11*np.sin((x-507)/(1+.00095*(y-822))*.119))
    L('Sleeve R','Shoulder.R',[(528,369,398,0,10),(536,341,419,2,27),(555,321,416,1,44),(590,302,399,2,52),(640,289,382,6,52),(695,272,370,7,53),(735,257,354,8,48),(793,252,347,12,52),(824,249,348,12,54),(837,284,348,16,40),(843,328,339,21,11)],TEAL,cols=24,step=12,bind=blend('Shoulder.R','Elbow.R',790,80))
    L('Sleeve L','Shoulder.L',[(528,630,653,-4,16),(541,609,686,-4,37),(573,629,721,-7,52),(630,657,785,-2,68),(656,677,805,12,68),(683,697,809,20,63),(712,698,808,20,54),(744,711,801,21,44),(761,749,784,24,21)],TEAL,cols=26,step=11,bind=blend('Shoulder.L','Elbow.L',691,63))
    L('Forearm R','Elbow.R',[(777,281,324,3,20),(819,264,338,4,39),(860,258,326,24,35),(906,250,310,46,32),(947,250,302,66,28),(972,252,293,75,23)],bind=blend('Elbow.R','Wrist.R',936,39))
    L('Forearm L','Elbow.L',[(694,725,756,26,26),(719,707,781,43,55),(742,701,785,63,57),(766,685,760,87,53),(790,669,734,105,40),(809,676,716,112,28),(818,695,704,115,8)],bind=blend('Elbow.L','Wrist.L',777,44))
    L('Palm R','Palm.R',[(925,261,295,61,18),(943,250,306,70,27),(968,241,319,82,36),(998,242,321,86,37),(1021,254,300,91,22),(1034,261,292,92,15)],bind=blend('Wrist.R','Palm.R',969,43))
    palm=[(741,645,654,172,11),(746,640,674,176,14),(756,631,697,184,23),(773,633,712,189,33),(794,640,717,190,31),(811,656,710,179,16),(818,695,706,173,6)]
    L('Palm L','Palm.L',[(y,x,r,z-67,d) for y,x,r,z,d in palm],step=7)
    for side,rows,shoe in [
      ('R',[(810,372,481,5,59),(1040,372,487,6,63),(1180,381,484,9,54),(1260,387,474,9,47),(1313,391,469,14,39),(1342,383,464,16,39),(1372,368,469,28,51),(1400,378,451,35,33)],
       [(1330,391,448,13,26),(1345,375,462,19,47),(1366,361,472,32,66),(1396,346,472,68,108),(1414,342,457,85,116),(1427,353,440,100,94),(1434,374,415,116,55)]),
      ('L',[(810,528,648,-14,62),(1022,510,622,-17,57),(1210,500,598,-19,54),(1270,502,585,-19,46),(1315,499,567,-17,37),(1342,482,562,-9,42),(1362,482,585,-3,49),(1399,504,551,18,23)],
       [(1331,499,524,-18,24),(1341,484,553,-11,40),(1358,473,580,6,61),(1377,472,614,18,74),(1393,478,631,33,88),(1406,480,635,37,88),(1417,534,611,52,64),(1421,558,600,65,29)])]:
        L('Leg '+side,'Hip.'+side,rows,bind=blend('Hip.'+side,'Knee.'+side,1115,121))
        L('Leather '+side,'Ankle.'+side,shoe,(67,32,25),step=7,bind=blend('Ankle.'+side,'Toe.'+side,1388,54))
        cx,cz=(421,-11) if side=='R' else (519,-44)
        L('Heel '+side,'Ankle.'+side,[(1375,cx-30,cx+30,cz,30),
            (1412,cx-22,cx+22,cz,22),(1433,cx-23,cx+23,cz,24)],
            (52,28,21),cols=10,step=25)
    details(m,L,J)
    from .facial3d import sculpt,beading
    beading(m,tunic,dart,blend('Chest','Spine',709,170))
    sculpt(m,skull,head_shape,expression)
    times=[0,.60,.72,.95,1.27,1.6,2.15,2.48,2.76,3.]
    m.clip('Recognition',[(bone,axis,times,values) for bone,axis,values in [
       ('Head',1,[-15,-15,-15,-17,-20,-19,-19,-18,-16,-16]),
       ('Neck',0,[0,0,0,-2,-3,0,1,0,-1,0]),
       ('Spine',2,[0,0,0,.25,.55,.6,.6,1,1.2,.8]),
       ('Chest',0,[0,0,0,0,0,0,0,-.4,-1.5,-.3]),
       ('Shoulder.R',2,[0,0,0,-.6,-1,-1,-1,-1,-2,-1]),
       ('Hoop.L',2,[0,0,0,3,-2,1,0,1,-1,0]),('Hoop.R',2,[0,0,0,3,-2,1,0,1,-1,0])]])
    m.save(path)
    sweep(path)

def cord(m,name,bone,keys,color,sides=8,metal=False):
    pts=np.array(keys,float)
    a=np.linspace(0,2*np.pi,sides+1)[None,:]
    u,v,z,w=pts.T
    dx,dy=np.gradient(u),np.gradient(v)
    length=np.hypot(dx,dy)
    x=u[:,None]+(w*dy/length)[:,None]*np.sin(a)
    y=v[:,None]-(w*dx/length)[:,None]*np.sin(a)
    Z=z[:,None]+w[:,None]*np.cos(a)
    P=np.stack([x,y,Z],-1).reshape(-1,3)
    faces=grid(len(pts),sides+1)
    for i in (0,(len(pts)-1)*(sides+1)):
        cap=np.array([[i,i+j,i+j+1] for j in range(1,sides-1)])
        faces=np.vstack([faces,cap if i else cap[:,::-1]])
    lo=np.floor(P[:,:2].min(0)).astype(int)-2
    size=np.ceil(P[:,:2].max(0)).astype(int)-lo+3
    tex=m.im.crop((*lo,*(lo+size)))
    mask=Image.new('L',tuple(size))
    pen=ImageDraw.Draw(mask)
    for f in faces:pen.polygon([tuple(p) for p in P[f,:2]-lo],fill=255)
    tex=Image.composite(tex,Image.new('RGB',tex.size,color),mask)
    m.mesh(name,P,faces,(P[:,:2]-lo)/size,tex,[bone],metal=metal)

def details(m,L,J):
    from .facial3d import pinna
    for side in ['R','L']:pinna(m,side)
    from .groom import groom
    groom(m)
    cord(m,'Necklace','Chest',[(439,500,38,1.6),(450,514,84,1.8),(490,535,111,1.6),(529,563,137,1.6),(550,534,106,1.5),(562,506,55,1.4)],GOLD,metal=True)
    L('Pendant','Pendant',[(563,526,532,137,4),(575,519,540,142,10),(586,518,542,143,12),(594,526,535,140,5)],GOLD,cols=12,step=5)
    fingers=[
      [(258,998,91,14),(251,1024,98,10),(258,1046,94,7),(265,1056,96,3)],
      [(268,1002,106,14),(269,1032,113,11),(285,1060,112,9),(294,1065,111,4)],
      [(278,999,110,13),(281,1030,118,12),(296,1061,120,10),(307,1072,119,5)],
      [(291,994,112,12),(294,1021,120,10),(308,1054,121,10),(309,1065,120,4)],
      [(304,968,104,15),(319,988,105,10),(322,1015,101,6)],
      [(675,761,199,13),(649,750,205,12),(637,755,207,11),(626,764,209,8),(621,766,208,4)],
      [(684,770,208,12),(657,767,218,12),(636,779,215,10),(626,792,215,9),(623,795,214,6),(622,797,213,2)],
      [(690,783,205,12),(665,781,218,11),(641,800,217,9),(637,806,214,9),(634,809,213,6),(632,811,212,2)],
      [(695,796,198,12),(675,796,210,11),(655,811,212,8),(653,814,210,7),(650,817,210,5),(648,819,210,2)],
      [(680,762,180,12),(674,749,187,10),(663,744,192,5)]]
    for i,keys in enumerate(fingers):
        side='R' if i<5 else 'L'
        name=('Little','Ring','Middle','Index','Thumb')[i%5]+'.'+side
        if side=='L':
            keys=[(x,y,z-73+min(10,(680-x)*.18),r) for x,y,z,r in keys]
        J(name,'Palm.'+side,keys[0][:3])
        cord(m,name,name,keys,SKIN,12)
    cord(m,'Bangle','Wrist.R',[(246,951,74,4),(253,940,92,4),(269,933,101,4),(287,929,96,4),(303,925,75,4)],GOLD,metal=True)

if __name__=='__main__':build(Path(sys.argv[1]),Path(sys.argv[2]))
