"""Parametric chairs with continuous profiles, upholstered seams and constructed frames."""
from math import cos, pi, sin, tan, radians, tau

from mathutils import Vector

STYLES = (
    ("DINING", "Upholstered Dining", "Tapered legs, padded seat and curved upholstered back"),
    ("LOUNGE", "Lounge Armchair", "Deep cushions, sloped padded arms and tapered feet"),
    ("CINEMA", "Cinema Recliner", "High split back, padded arms and metal cupholders"),
    ("PATIO", "Patio Rope Chair", "Rounded metal frame, woven seat and shaped back"),
)
DEFAULT_FINISHES = {
    "DINING": ("WEAVE", "OAK", "STITCH"),
    "LOUNGE": ("LEATHER", "OAK", "STITCH"),
    "CINEMA": ("VELVET", "METAL", "STITCH"),
    "PATIO": ("RATTAN", "METAL", "STITCH"),
}


def rounded_ring(cx, cy, z, rx, ry, radius):
    radius = min(radius, rx*.94, ry*.94)
    return [(cx+x+radius*cos(pi/2*(i+j/4)), cy+y+radius*sin(pi/2*(i+j/4)), z)
            for i,(x,y) in enumerate(((rx-radius,ry-radius),(-rx+radius,ry-radius),
                                      (-rx+radius,-ry+radius),(rx-radius,-ry+radius)))
            for j in range(5)]


def stitch_rings(g, rings, slot, cap=True, smooth=True):
    size = len(rings[0])
    first = len(g.vertices)
    g.vertices.extend(vertex for ring in rings for vertex in ring)
    if cap:
        g.indexed_face(tuple(reversed(range(first, first+size))), slot)
    for row in range(len(rings)-1):
        lower = first+row*size
        for i in range(size):
            j = (i+1) % size
            g.indexed_face((lower+i, lower+j, lower+size+j, lower+size+i), slot, smooth)
    if cap:
        last = first+(len(rings)-1)*size
        g.indexed_face(tuple(range(last,last+size)), slot)


def cushion(g, x, y, z, w, d, h, radius, slot="finish", seam=False):
    rounds = ((-.5,.87),(-.41,.96),(-.21,1),(.14,1.013),(.40,.96),(.5,.83))
    rings = [rounded_ring(x,y,z+h*step,w*width/2,d*width/2,radius*width) for step,width in rounds]
    stitch_rings(g,rings,slot)
    if seam:
        inset = min(.004, h*.05)
        band = [rounded_ring(x,y,z+h*.17+offset,w*.506+inset,d*.506+inset,radius+inset)
                for offset in (-inset*.3,inset*.3)]
        stitch_rings(g,band,"lines",cap=False)


def tube(g, points, radii, slot, ends=True, count=14):
    vectors = [Vector(point) for point in points]
    directions = [(vectors[min(i+1,len(vectors)-1)]-vectors[max(i-1,0)]).normalized()
                  for i in range(len(vectors))]
    axis = min((Vector((1,0,0)), Vector((0,1,0)), Vector((0,0,1))),
               key=lambda candidate: max(abs(direction.dot(candidate)) for direction in directions))
    rings = []
    for point, radius, direction in zip(vectors,radii,directions):
        normal = direction.cross(axis).normalized()
        binormal = direction.cross(normal).normalized()
        rings.append([tuple(point+radius*(normal*cos(tau*j/count)+binormal*sin(tau*j/count)))
                      for j in range(count)])
    stitch_rings(g,rings,slot,cap=ends)


def legs(g, w, d, seat, metal=False):
    for x in (-1,1):
        for y in (-1,1):
            r = min(w,d)*(.033 if metal else .045)
            top = (x*w*.34,y*d*.34,seat)
            foot = (x*w*.43,y*d*.43,0)
            lower = tuple(Vector(foot).lerp(top,.22))
            tube(g,(foot,lower,top),(r*.63,r*.72,r),"structure")
            tube(g,(foot,tuple(Vector(foot).lerp(top,.023/seat))),(r*.69,r*.70),"lines")


def back(g,w,d,z0,z1,recline,slot="finish",wide=1):
    lean = (z1-z0)*tan(radians(recline))
    rows = ((0,.63,.62),(.10,.88,.88),(.38,1,1),(.70,1.015,.92),(.93,.91,.74),(1,.74,.52))
    rings = [rounded_ring(0,d*(.285+.035*u)+lean*u,z0+(z1-z0)*u,w*.43*rx*wide,
                          d*.119*ry,min(w,d)*.085*ry)
             for u,rx,ry in rows]
    stitch_rings(g,rings,slot)


def dining(g,r):
    w,d,h,z = r.width,r.depth,r.height,r.seat_height
    pad = min(.084,z*.23)
    legs(g,w,d,z-pad*.7)
    cushion(g,0,0,z-pad*.79,w*.91,d*.88,pad*.54,.07,"structure")
    cushion(g,0,-d*.035,z-pad/2,w*.94,d*.91,pad,min(w,d)*.15,seam=r.seams)
    lean = (h-z)*tan(radians(r.back_recline))
    for x in (-w*.35,w*.35):
        tube(g,((x,d*.32,z-pad),(x,d*.335,z+(h-z)*.43),(x,d*.36+lean,h*.95)),
             (.025,.023,.02),"structure")
    back(g,w,d,z+(h-z)*.37,h,r.back_recline,wide=.87)


def lounge(g,r):
    w,d,h,z = r.width,r.depth,r.height,r.seat_height
    pad = min(.14,z*.34)
    legs(g,w,d,z-pad*1.34)
    cushion(g,0,d*.03,z-pad*1.1,w*.94,d*.96,pad*.68,min(w,d)*.13,"structure")
    cushion(g,0,-d*.075,z-pad/2,w*.77,d*.80,pad,min(w,d)*.15,seam=r.seams)
    back(g,w,d,z-pad*.24,h,r.back_recline,wide=.97)
    for x in (-w*.437,w*.437):
        arm_height = z+(h-z)*.40
        tube(g,((x,-d*.16,z-pad*.66),(x,-d*.16,arm_height)),(.029,.026),"structure")
        cushion(g,x,.007,arm_height,w*.165,d*.81,min(.17,h*.19),min(w,d)*.073,seam=r.seams)


def cupholder(g,x,y,z,radius):
    outer = [(x+radius*cos(tau*i/20),y+radius*sin(tau*i/20),z) for i in range(20)]
    inner = [(x+radius*.72*cos(tau*i/20),y+radius*.72*sin(tau*i/20),z+.002) for i in range(20)]
    for i in range(20):
        j = (i+1)%20
        g.face([outer[i],outer[j],inner[j],inner[i]],"lines")
    lower = [(p[0],p[1],z-.036) for p in inner]
    stitch_rings(g,[lower,inner],"structure",cap=False)
    g.face(lower,"structure")


def cinema(g,r):
    w,d,h,z = r.width,r.depth,r.height,r.seat_height
    pad = min(.15,z*.36)
    for x in (-w*.34,w*.34):
        cushion(g,x,.07,.042,w*.22,d*.62,.08,min(w,d)*.058,"structure")
        tube(g,((x,.06,.075),(x,.06,z-pad*.58)),(.033,.033),"structure")
    cushion(g,0,-d*.075,z-pad/2,w*.76,d*.84,pad,min(w,d)*.14,seam=r.seams)
    back(g,w,d,z-pad*.33,h,r.back_recline,wide=1)
    lean = (h-z)*tan(radians(r.back_recline))
    cushion(g,0,d*.238+lean*.77,h*.868,w*.67,d*.25,h*.145,min(w,d)*.12,seam=r.seams)
    for x in (-w*.435,w*.435):
        arm_height = z+(h-z)*.36
        tube(g,((x,.11,z-pad*.59),(x,.11,arm_height)),(.033,.028),"structure")
        cushion(g,x,.00,arm_height,w*.181,d*.80,.091,min(w,d)*.062,"structure")
        cupholder(g,x,-d*.23,arm_height+.048,min(w*.07,.048))


def patio(g,r):
    w,d,h,z = r.width,r.depth,r.height,r.seat_height
    pad = min(.045,z*.14)
    legs(g,w,d,z-pad*.5,metal=True)
    cushion(g,0,-d*.027,z-pad/2,w*.90,d*.87,pad,min(w,d)*.15,seam=r.seams)
    back(g,w,d,z+(h-z)*.16,h,r.back_recline,wide=1)
    lean = (h-z)*tan(radians(r.back_recline))
    for x in (-w*.447,w*.447):
        points = ((x,d*.45+lean,h*.96),(x,d*.36,z+(h-z)*.4),
                  (x,d*.02,z+(h-z)*.40),(x,-d*.31,z+(h-z)*.37),(x,-d*.42,z-pad*.09))
        tube(g,points,(min(w,d)*.034,)*len(points),"structure")


BUILD = {"DINING": dining, "LOUNGE": lounge, "CINEMA": cinema, "PATIO": patio}


def build(g, recipe):
    BUILD[recipe.chair_style](g, recipe)
