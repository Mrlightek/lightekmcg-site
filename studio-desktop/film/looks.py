"""Build a portable Studio look without touching a performance or a source file."""
import json
from pathlib import Path
import subprocess
import base64
import re
from portrait_trace import fit_portrait

def check(condition,message):
    if not condition:
        raise ValueError(message)

def automatic(data):
    # Analyze only the Studio portrait solver's low-resolution sample.
    cmd=['ffmpeg','-v','error','-protocol_whitelist','pipe','-i','pipe:0','-frames:v','1',
         '-vf','scale=192:192:force_original_aspect_ratio=decrease','-pix_fmt','rgba','-f','image2pipe','-c:v','pam','-']
    preview=subprocess.run(cmd,input=data,capture_output=True,timeout=20,check=True).stdout
    head,pixels=preview.split(b'ENDHDR\n',1)
    w,h=(int(re.search(k+rb' (\d+)',head)[1]) for k in [b'WIDTH',b'HEIGHT'])
    if min(w,h)<24:return None
    trace=fit_portrait(dict(width=w,height=h,pixels=base64.b64encode(pixels).decode()))
    if not trace:return None
    return dict(trace=trace,regions=[])


def build(doc,index):
    sources=doc.get('surfaces',[])
    check(type(index) is int and 0<=index<len(sources),'Choose a saved reference')
    url=sources[index]
    check(isinstance(url,str) and len(url)<12000000 and re.fullmatch('data:image/(png|gif|jpeg);base64,[A-Za-z0-9+/=]+',url),'Expected a local GIF, PNG or JPEG')
    data=base64.b64decode(url.split(',')[1],validate=True)
    check(data.startswith((b'GIF89a',b'GIF87a',b'\x89PNG\r\n\x1a\n',b'\xff\xd8\xff')),'Invalid reference image')
    recipe=doc.get('referenceRecipes',{}).get(str(index))
    views=doc.get('sets',[])
    actors=views[index]['actors'] if index<len(views) else []
    if recipe is None and not actors and not (index<len(views) and index in (9,11)):
        recipe=automatic(data)
        if not recipe:return dict(status='needsGuides',reason='Mark visible regions before building the look.')
    worker=Path(__file__).with_name('reference-look.mjs')
    result=subprocess.run(['node',str(worker)],input=json.dumps(dict(url=url,index=index,actors=actors,recipe=recipe)).encode(),
                          stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=160)
    check(result.returncode==0,'Check the face guides, layer names, image size and local FFmpeg installation.')
    study=json.loads(result.stdout)
    group=study.get('face',{}).get('group')
    graph=doc.get('characters',{}).get(group,{})
    for node in graph.get('nodes',[]):
        if node.get('type')=='face':
            study['anatomy']=node['params']
    return study

def edit(film,request):
    index=request.get('index')
    if 'reference' in request:
        check(index==len(film['surfaces']) and index<45,'Refresh the reference list')
        url=request['reference']
        check(type(url) is str and url.startswith('data:image/png;base64,'),'Use a Studio reference still')
        recipe=request.get('recipe')
        if recipe is not None:
            check(type(recipe) is dict and set(recipe)=={'regions'} and type(recipe['regions']) is list
                  and 1<=len(recipe['regions'])<=30 and len(json.dumps(recipe))<80000,'Invalid guides')
            film.setdefault('referenceRecipes',{})[str(index)]=recipe
        film['surfaces'].append(url)
    check(type(index) is int and 0<=index<len(film['surfaces']),'Invalid reference index')
    studies=film.setdefault('lookStudies',{})
    key=str(index)
    study=studies.get(key)
    if study is None:
        study=build(film,index)
        check('chibiRig' in study,'Mark the reference regions first')
        studies[key]=study
    edits=request.get('edits')
    if edits is not None:
        names={p['name'] for p in study['chibiRig']['parts']}
        limits={'exposure':(-2,2),'warmth':(-1,1),'sheen':(-1,1),'light':(-1,1),'visible':(0,1)}
        limits.update({key:(.35,1.8) for key in ('nose','cheek','brow','jaw')})
        check(type(edits) is dict and edits.keys()<=names,'Unknown reference layer')
        limits.update(texture=(0,127),detail=(0,2),pigment=(0,1),repeat=(.25,8))
        materials={p['name']:p['material'] for p in study['chibiRig']['parts']}
        for name,controls in edits.items():
            check(type(controls) is dict and controls.keys()<=limits.keys(),'Unknown material property')
            for field,v in controls.items():
                lo,hi=limits[field]
                check(type(v) in (float,int) and lo<=v<=hi and (field!='visible' or v in (0,1)),'Invalid material value')
            if 'texture' in controls:
                slot=controls['texture']
                shelf=film.get('materialShelf',[])
                check(type(slot) is int and slot<len(shelf) and shelf[slot]['material']==materials[name],'Choose a compatible texture')
        study['edits']=edits
    return study

def save_texture(film,study,index,layer):
    from .material_tools import bake
    material=bake(study,index,layer)
    shelf=film.setdefault('materialShelf',[])
    if material not in shelf:
        check(len(shelf)<128,'Material shelf full')
        shelf.append(material)
    return shelf.index(material)
