"""Native layer -> opaque sample -> reusable detail, pigment and slope maps."""
import base64
from hashlib import sha256
from io import BytesIO
from .looks import check

def sample(part):
    import numpy as np
    from PIL import Image
    raw=base64.b64decode(part['art'].split(',')[1],validate=True)
    with Image.open(BytesIO(raw),formats=['PNG']) as image:
        check(image.size==(part['w'],part['h']) and max(image.size)<=1700,'Invalid layer dimensions')
        rgba=np.asarray(image.convert('RGBA'))
    # Integral mask excludes other features, transparent cuts and border pixels.
    mask=np.pad((rgba[:,:,3]!=255).astype('i'),((1,0),(1,0))).cumsum(0).cumsum(1)
    for size in (64,48,32,24,16,12,8):
        n=size+2
        holes=mask[n:,n:]+mask[:-n,:-n]-mask[n:,:-n]-mask[:-n,n:]
        y,x=np.where(holes==0)
        if not x.size:continue
        k=np.argmin(((x+n/2)/part['w']-.5)**2+((y+n/2)/part['h']-.37)**2)
        i,j=int(x[k])+1,int(y[k])+1
        return rgba[j:j+size,i:i+size,:3].astype('f'),[i,j,size,size],sha256(raw).hexdigest()
    raise ValueError('Choose a layer with at least 10 × 10 solid pixels.')

def maps(rgb):
    import numpy as np
    from artistry.tissue import blur
    # Suppress broad illumination. This is a detail proxy, not measured height.
    lum=np.log2(1+rgb @ np.array([.213,.715,.072],dtype='f'))
    detail=np.clip(lum-blur(lum,1.6),-.32,.32)
    detail-=detail.mean()
    tile=np.pad(detail,((0,len(rgb)),(0,len(rgb))),mode='symmetric')
    def channel(a):
        return np.clip(np.rint(128+320*a),0,255).astype('uint8')
    dx,dy=[(np.roll(tile,-1,k)-np.roll(tile,1,k))*.5 for k in (1,0)]
    data=np.stack([channel(tile),channel(dx),channel(dy)],axis=-1)
    return dict(size=len(tile),pigment=np.median(rgb,axis=(0,1)).round().astype(int).tolist(),
                detail=base64.b64encode(data.tobytes()).decode())

def bake(study,index,layer):
    parts=study['chibiRig']['parts']
    check(type(layer) is int and 0<=layer<len(parts),'Choose an existing layer')
    p=parts[layer]
    rgb,rect,digest=sample(p)
    return dict(version=1,source=index,layer=p['name'],material=p['material'],rect=rect,
                sourceDigest=digest,**maps(rgb))

def library():
    from lom_multimedia import SPEC
    from lom_intelligence import ACTIVE
    return dict(bindings=[dict(name=k,domain=v['domain'],selector=v['selector'],
        description=v['description'],processor=v.get('processor') or v.get('adapter'),
        controls=list(v['props'])) for k,v in SPEC['objects'].items()],
        operations=[dict(program=v['program'],description=v['description'],requires=v['requires'])
                    for k,v in ACTIVE.items() if k.startswith('lmmi.')],
        workflow=['Studio portrait trace or saved guides → editable layer masks',
                  'Pillow + NumPy → solid sample excluding cutouts',
                  'Artistry tissue blur → separate fine detail from broad light',
                  'Mirrored tile → pigment, detail and two slope channels',
                  'Studio portrait mesh + cinematic surface → local material preview',
                  'Human graph + anatomical controls → full-body skin and rig'],
        modules=[
          ['Portrait preparation','portrait_trace · portrait-mesh','Locate a visible face and fit a single-view relief. Check landmarks before reuse.'],
          ['Character anatomy','anatomy-library · human-anatomy · human-character-graph','Adjust part proportions and control cages. Recompile a native character rig.'],
          ['Face lighting','human-cinematic-face · human-character-painter','Shade eyes, lips and skin with separate facial layers and detail normals.'],
          ['Texture transfer','artistry.tissue · Pillow · NumPy · look-material','Extract high-frequency detail from a solid patch. Source highlights may remain.'],
          ['Mesh construction','mesh-trace-construction · mesh-trace-surface','Use registered mesh guides and UVs to bake traced surface artwork. Requires a mesh.'],
          ['Pose solving','pose-capture · chibi-ik · performance-library','Retarget compatible joint tracks and solve end effectors. Requires a bound rig.'],
          ['Singing cues','Rhubarb · stage-singing · mouth','Estimate speech shapes from an audio take. Inspect cue timing against the vocal.'],
          ['Production review','lmmi-engine · lmmi_review · FFmpeg','Render and check delivery, exposure and audio levels against a saved revision.']])

def transfer(texture,study,part_index,amount):
    """Produce a non-destructive Studio preview using the same shader as the editor."""
    import json,subprocess
    from pathlib import Path
    parts=study['chibiRig']['parts']
    check(type(part_index) is int and 0<=part_index<len(parts),'Choose a destination layer')
    target=parts[part_index]
    check(target['material']==texture['material'],'Choose matching materials')
    check(type(amount) in (float,int) and 0<=amount<=1,'Tint must be between zero and one')
    controls=dict(texture=0,detail=1,repeat=2,pigment=amount)
    edits={name:{k:v for k,v in values.items() if k!='texture'} for name,values in study['edits'].items()}
    edits.setdefault(target['name'],{}).update(controls)
    worker=Path(__file__).with_name('material-preview.mjs')
    data=dict(study=dict(study,edits=edits),texture=texture,target=target['name'])
    result=subprocess.run(['node',str(worker)],input=json.dumps(data).encode(),capture_output=True,timeout=60)
    check(result.returncode==0,'Studio could not shade the selected layer')
    return dict(texture=texture,layer=target['name'],controls=controls,preview=result.stdout.decode())
