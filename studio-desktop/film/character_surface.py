"""Local character look development from the editable anatomy; no remote assets.

Surface detail is authored in the anatomical coordinate system and projected into
source UVs. These are procedural maps, not scans or claims of measured skin.
"""
import base64, math, struct, zlib
import numpy as np


def png_map(pixels):
    pixels=np.ascontiguousarray(pixels,dtype=np.uint8)
    if pixels.ndim==2:pixels=pixels[...,None]
    h,w,c=pixels.shape
    if c not in (1,3,4):raise ValueError('Unsupported texture channels')
    def chunk(k,d):return struct.pack('>I',len(d))+k+d+struct.pack('>I',zlib.crc32(k+d)&0xffffffff)
    raw=b''.join(b'\0'+r.tobytes() for r in pixels)
    enc=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,{1:0,3:2,4:6}[c],0,0,0))+chunk(b'IDAT',zlib.compress(raw,8))+chunk(b'IEND',b'')
    return 'data:image/png;base64,'+base64.b64encode(enc).decode()


def anatomical_uv(vertices, faces, texcoords, size):
    pos=np.zeros((size,size,3),np.float32);mask=np.zeros((size,size),bool)
    for face in faces:
        for i in range(1,len(face)-1):
            corners=[face[j] for j in (0,i,i+1)]
            p=np.array([vertices[j] for j,k in corners]);uv=np.array([texcoords[k] for j,k in corners]);uv[:,1]=1-uv[:,1];uv*=size-1
            lo=np.maximum(np.floor(uv.min(0)).astype(int),0);hi=np.minimum(np.ceil(uv.max(0)).astype(int),size-1)
            if np.any(hi<lo):continue
            xx,yy=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));a,b,c=uv;det=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
            if abs(det)<1e-8:continue
            u=((xx-a[0])*(c[1]-a[1])-(yy-a[1])*(c[0]-a[0]))/det
            v=((b[0]-a[0])*(yy-a[1])-(b[1]-a[1])*(xx-a[0]))/det
            good=(u>=-.001)&(v>=-.001)&(u+v<=1.001)
            if good.any():
                yy=yy[good];xx=xx[good];pos[yy,xx]=p[0]+u[good,None]*(p[1]-p[0])+v[good,None]*(p[2]-p[0]);mask[yy,xx]=True
    return pos,mask


def skin_detail(vertices, faces, texcoords, age, size=768):
    """Rasterize the source face UVs, then sculpt microroughness and age lines.

    The tensor is a texture-space relief map, not paint lines on the render.
    UV seam neighborhoods are dilated by edge values before differentiation.
    """
    pos,mask=anatomical_uv(vertices,faces,texcoords,size)
    x,y,z=np.moveaxis(pos,-1,0);ax=np.abs(x)
    face=np.clip((z-.10)/.045,0,1)*mask
    def line(distance,width):return np.exp(-(distance/width)**2)
    def zone(value,center,width):return np.exp(-((value-center)/width)**4)
    # Forehead creases follow the arch of the brow, taper towards the temples.
    forehead=0
    for cy,amp in ((.748,.65),(.761,.9),(.773,.5)):
        forehead+=amp*line(y-cy-.0025*np.cos(x/.052*2.4)-.0008*np.sin(x*85),.0011)*zone(ax,0,.057)
    # Lower eyelid creases, crow's feet and smile/fold from nose to mouth.
    under=(line(y-(.702-.003*np.cos((ax-.029)*95)),.0009)+.55*line(y-.695,.0010))*zone(ax,.029,.020)
    crow=0
    for dy,slope in ((.005,.45),(.000,.02),(-.005,-.37)):
        crow+=line(y-(.716+dy+slope*(ax-.048)),.0008)*zone(ax,.054,.014)
    smile=line(ax-(.026+.50*(.699-y)),.0013)*zone(y,.678,.021)
    chin=line(y-(.631+.008*np.cos(x*90)),.0010)*zone(ax,0,.029)
    brow=line(ax-.008-.001*np.sin(y*100),.0009)*zone(y,.737,.010)
    # Relief in face coordinates, independent of the unwrap's orientation.
    depth=-(.65*forehead+.65*under+.46*crow+.8*smile+.45*chin+.55*brow)*float(age)*face
    yy,xx=np.mgrid[:size,:size];rng=np.random.default_rng(1551)
    fine=.065*(np.sin(xx*2.31)*np.cos(yy*2.17)+.3*rng.standard_normal((size,size)))
    depth+=fine*face
    # Stencil-safe map: nearest valid texture edge extension for 3 pixels.
    for _ in range(3):
        old=mask.copy()
        for axis in (0,1):
            for direction in (-1,1):
                source=np.roll(old,direction,axis=axis);use=(~mask)&source
                depth[use]=np.roll(depth,direction,axis=axis)[use];mask|=use
    gy,gx=np.gradient(depth);normal=np.stack([-gx*1.05,gy*1.05,np.ones_like(gx)],axis=-1)
    normal/=np.maximum(np.linalg.norm(normal,axis=-1,keepdims=True),1e-6)
    normal=np.clip((normal*.5+.5)*255+.5,0,255).astype(np.uint8)
    rough=np.clip(.58+.06*np.sin(xx*.032)*np.sin(yy*.041)+.07*(-depth)-.10*zone(ax,.017,.022)*zone(y,.698,.047)*face,.40,.82)
    packed=np.zeros((size,size,3),np.uint8);packed[...,0]=255;packed[...,1]=np.uint8(rough*255+.5)
    return png_map(normal),png_map(packed)


def iris_map(tone='brown',size=256):
    """A full eye surface with radial stromal fibres and a defined limbal ring."""
    y,x=np.mgrid[:size,:size];x=(x+.5-size/2)/(size/2);y=(y+.5-size/2)/(size/2)
    r=np.sqrt(x*x+y*y);a=np.arctan2(y,x);rng=np.random.default_rng(7)
    # iris diameter ~11.5 mm on an approximately 29 mm eyeball.
    iris=.445;pupil=.178
    tissue=np.empty((size,size,3),float);tissue[:]=[183,176,168]
    edge=np.clip((r-.47)/.53,0,1);tissue-=edge[...,None]*np.array([16,24,28])
    fibres=(np.sin(a*91+r*42)+.55*np.sin(a*137-r*81)+.45*np.sin(a*57+r*73))/2
    tone_rgb={'brown':[49,27,15],'hazel':[86,64,30]}[tone]
    shade=.80+.20*fibres+.18*np.sin((r-pupil)*29)+.22*rng.random(r.shape)
    region=(r<iris)&(r>pupil);tissue[region]=np.array(tone_rgb)*shade[region,None]
    ring=(r>=iris-.026)&(r<iris);tissue[ring]=[35,26,18]
    tissue[r<=pupil]=[9,8,7]
    return png_map(np.clip(tissue,0,255).astype(np.uint8))


def eye_mesh(center, radii, seg=40, rings=20):
    """Closed ovoid eye surface, pole in gaze direction; no iris overlay Z-fight."""
    points=[];uv=[];indices=[]
    center=np.array(center);radii=np.array(radii)
    # Use single pole vertices and shared rings; projected UV on front hemisphere.
    for j in range(rings+1):
        theta=math.pi*j/rings
        for i in range(seg if 0<j<rings else 1):
            f=2*math.pi*i/seg;d=np.array([math.sin(theta)*math.cos(f),math.sin(theta)*math.sin(f),math.cos(theta)])
            points.append(center+radii*d)
            uv.append([.5+.5*d[0],.5+.5*d[1]] if j<=rings/2 else [.985,.985])
    for i in range(seg):indices.extend([0,1+i,1+(i+1)%seg])
    for j in range(rings-2):
        a=1+j*seg;b=a+seg
        for i in range(seg):
            k=(i+1)%seg;indices.extend([a+i,b+i,b+k,a+i,b+k,a+k])
    end=len(points)-1;start=end-seg
    for i in range(seg):indices.extend([start+i,end,start+(i+1)%seg])
    p=np.array(points);f=np.array(indices).reshape(-1,3);n=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]])
    wrong=np.einsum('ij,ij->i',n,p[f].mean(1)-center)<0;f[wrong]=f[wrong][:,[0,2,1]]
    return p.round(6).tolist(),f.flatten().tolist(),uv


def groom(vertices, scalp_faces, age, seed=210, strands=750):
    """Seed fitted curl tubes on real scalp triangles, not a solid hair helmet.

    Each curl has its own deterministic centreline, cross section, taper, and
    salt/pepper material. All vertices are editable after construction.
    """
    rng=np.random.default_rng(seed);tri=np.asarray(scalp_faces,dtype=int)
    pv=vertices[tri];centres=pv.mean(1);n=np.cross(pv[:,1]-pv[:,0],pv[:,2]-pv[:,0]);area=np.linalg.norm(n,axis=1)
    normal=n/np.maximum(area[:,None],1e-12)
    centre=np.array([0,.749,.09]);flip=np.einsum('ij,ij->i',normal,centres-centre)<0;normal[flip]*=-1
    x,y,z=centres.T
    # High forehead, taper around temples and lower at the nape.
    threshold=.689+.085*np.clip((z-.04)/.112,0,1)-.018*np.clip(np.abs(x)/.075,0,1)
    select=(y>threshold)&(y>.69)&(np.einsum('ij,ij->i',normal,centres-centre)>0)&(area>1e-10)
    selected_faces=tri[select];pv=pv[select];normal=normal[select];area=area[select]
    # Dense cropped base follows selected scalp facets and supports the fine
    # curls. This is a separate editable scalp-hair mesh, not a bald cap.
    root_inds=np.unique(selected_faces);scalp=vertices[root_inds].copy();delta=scalp-centre;delta/=np.maximum(np.linalg.norm(delta,axis=1,keepdims=True),1e-12)
    ridge=.0020+.0008*np.sin(scalp[:,0]*1800)*np.sin(scalp[:,1]*1400)*np.sin(scalp[:,2]*1700)
    scalp+=delta*ridge[:,None];lookup={int(k):i for i,k in enumerate(root_inds)}
    cap_indices=[lookup[int(i)] for i in selected_faces.flatten()];angles=np.arctan2(scalp[:,0]-centre[0],scalp[:,2]-centre[2]);cap_uv=np.column_stack([(angles/(2*math.pi)+.5),(scalp[:,1]-.685)/.16])
    cap=(scalp.round(6).tolist(),cap_indices,cap_uv.tolist())
    if not len(pv):raise ValueError('No scalp surfaces match the hairline')
    # Stratified area-biased distribution avoids isolated clumps.
    weights=area/area.sum();picked=rng.choice(len(pv),strands,p=weights)
    output=[([],[],[]) for _ in range(3)];sides=3;steps=7
    for i in picked:
        b=rng.random(2)
        if b.sum()>1:b=1-b
        r=pv[i,0]+b[0]*(pv[i,1]-pv[i,0])+b[1]*(pv[i,2]-pv[i,0]);d=normal[i]
        u=np.cross(d,[0,0,1] if abs(d[2])<.8 else [1,0,0]);u/=np.linalg.norm(u);v=np.cross(d,u)
        radius=rng.uniform(.0018,.0031);height=rng.uniform(.0045,.0090);phase=rng.uniform(0,2*math.pi);turn=rng.uniform(.8,1.1)
        length=rng.uniform(.00052,.00085)
        t=np.linspace(0,1,steps);angle=phase+turn*2*math.pi*t
        amp=radius*(.40+.60*np.sin(t*math.pi*.93));centres=r+(height*t+.0016)[:,None]*d+amp[:,None]*(np.cos(angle)[:,None]*u+np.sin(angle)[:,None]*v)
        bucket=int(rng.choice(3,p=[.90-.43*age,.08+.21*age,.02+.22*age]));points,ind,uv=output[bucket];offset=len(points)
        for j,p in enumerate(centres):
            tangent=centres[min(j+1,steps-1)]-centres[max(j-1,0)];tangent/=np.linalg.norm(tangent);a=np.cross(tangent,d)
            if np.linalg.norm(a)<1e-8:a=u
            a/=np.linalg.norm(a);bb=np.cross(tangent,a);width=length*(.3+.7*math.sin((.1+.9*t[j])*math.pi*.91))
            for k in range(sides):
                theta=k*2*math.pi/sides;points.append((p+width*(a*math.cos(theta)+bb*math.sin(theta))).round(6).tolist());uv.append([k/sides,t[j]])
        for j in range(steps-1):
            for k in range(sides):
                a=offset+j*sides+k;b=offset+j*sides+(k+1)%sides;c=b+sides;d=a+sides;ind.extend([a,b,c,a,c,d])
    return cap,output


def headwrap(vertices, triangles):
    """Loft a cloth wrap over measured scalp cross sections, with sewn pleats.

    The underlayer is fitted to actual source vertices; the pleats are raised
    along continuous parameter-space curves. A separate tied fabric panel can
    be swapped or edited as its own object surface.
    """
    p=vertices[np.unique(np.asarray(triangles))];p=p[(p[:,1]>.685)&(np.abs(p[:,0])<.11)]
    low=p[p[:,1]<.795];cx=(low[:,0].max()+low[:,0].min())*.5;cz=(low[:,2].max()+low[:,2].min())*.5
    top=float(p[:,1].max());sx=max(abs(p[:,0]-cx));sz=max(abs(p[:,2]-cz));seg=72;rows=22
    points=[];uv=[];ind=[]
    # Angular ray fit on bands of the actual scalp point cloud.
    for j in range(rows+1):
        t=j/rows
        for i in range(seg):
            theta=2*math.pi*i/seg;look=math.cos(theta);side=math.sin(theta)
            floor=.706+.064*max(0,look)-.012*max(0,-look)
            y=floor+(top+.008-floor)*t
            d=np.array([side,look]);delta=p[:,[0,2]]-[cx,cz];rad=delta@d;cross=delta@np.array([look,-side])
            score=((p[:,1]-min(y,top))/.012)**2+(cross/.012)**2
            near=np.argsort(score)[:16];eligible=rad[near][rad[near]>0]
            fit=float(np.percentile(eligible,78)) if len(eligible) else 0
            ideal=math.sqrt(max(.003,1-((y-(top-.078))/.085)**2)) * math.hypot(sx*side,sz*look)
            radius=max(fit,ideal*.88)+.0045
            if t>.92:radius*=max(.12,(1-t)/.08)
            # Angled wrap folds laid around the head rather than rigid strips.
            fold=(.0018+.0028*np.sin(t*math.pi))*((.5+.5*math.cos(t*math.pi*8+theta*2.0))**6)
            radius+=fold
            points.append([round(cx+side*radius,6),round(y+.0012*math.sin(theta*3+2*t),6),round(cz+look*radius,6)]);uv.append([i/seg*3,t*1.7])
    for j in range(rows):
        for i in range(seg):
            a=j*seg+i;b=j*seg+(i+1)%seg;c=b+seg;d=a+seg;ind.extend([a,b,c,a,c,d])
    # Seal the crown without a visible hole.
    end=len(points);points.append([cx,top+.011,cz]);uv.append([.5,1.7]);ind.extend([k for i in range(seg) for k in ((rows*seg+i),end,rows*seg+(i+1)%seg)])
    # Cloth tie on the back: a folded surface, not a rigid spherical knot.
    tail=[];ti=[];tu=[];N=20;M=9
    for j in range(N):
        t=j/(N-1)
        for i in range(M):
            u=i/(M-1)-.5
            tail.append([round(cx+.035+.050*t+u*.027*(1-.26*t),6),round(top-.053-.063*t+.003*math.cos(u*math.pi*4),6),round(cz-sz-.004+.009*math.sin(t*math.pi)+.006*math.sin(u*7+t*2),6)]);tu.append([(u+.5)*.8,t])
    for j in range(N-1):
        for i in range(M-1):
            a=j*M+i;b=a+1;c=b+M;d=a+M;ti.extend([a,b,c,a,c,d,c,b,a,d,c,a])
    return [('Fitted wrap and stitched pleats',points,ind,uv),('Wrap tie',tail,ti,tu)]


def hair_ground_map(size=384):
    y,x=np.mgrid[:size,:size];rng=np.random.default_rng(44);p=(np.sin(x*2.45+y*.55)+np.sin(x*.91-y*2.1)+np.cos(y*2.7+x*.47))/3
    shade=np.clip(54+19*p+12*rng.standard_normal(p.shape),15,99);return png_map(np.stack([shade,shade*.96,shade*.93],axis=-1))

def woven_madras(size=512):
    y,x=np.mgrid[:size,:size];u=x%128;v=y%128
    base=np.empty((size,size,3),float);base[:]=[156,83,34]
    for mask,col in [((u<8)|(v<8),[218,170,89]),((u>66)&(u<101),[65,94,88]),((v>66)&(v<101),[65,94,88]),((u>70)&(u<74),[234,180,99]),((v>70)&(v<74),[234,180,99]),((u>21)&(u<26),[71,42,38]),((v>21)&(v<26),[71,42,38])]:
        base[mask]=base[mask]*.18+np.array(col)*.82
    weave=3*np.sin(x*math.pi/2)+3*np.cos(y*math.pi/2)+1.5*np.sin((x+y)*1.9);return png_map(np.clip(base+weave[...,None],0,255).astype(np.uint8))
