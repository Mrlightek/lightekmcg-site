"""Revision-pinned music performance stored as an editorial sequence in LOM."""
import base64,json,subprocess
import lom_multimedia as lmmi
from pathlib import Path
import lom

def build_assets(film):
    source=dict(surfaces=film['surfaces'],stageRigs=film['stageRigs'])
    worker=Path(__file__).parent/'film/empire-cast.mjs'
    result=subprocess.run(['node',str(worker)],input=json.dumps(source).encode(),
                          stdout=subprocess.PIPE,check=True,timeout=300)
    film.update(json.loads(result.stdout))
    del film["stageRigs"]
    # Keep originals for re-authoring. Playback and export read the PNG assets.
    plan=dict(format='lightek.studio',version=1,duration=len(film['motion'])/24,shots=[dict(focal=50)])
    plan=lmmi.apply(plan,'LMMI.Sequence',dict(width=1280,height=560),'picture')
    plan=lmmi.apply(plan,'LMMI.VisualIntelligence',dict(push=.036),'direction')
    plan=lmmi.apply(plan,'LMMI.Master',dict(container='mp4',bitrate=3200,sequenceId='picture'),'print')
    plan=lmmi.apply(plan,'LMMI.ProductionIntelligence',dict(targetLuma=.34,maxStops=.18),'quality')
    lmmi.validate(plan)
    film['production']=plan

def session(engine,db,key,master_id,request):
    if not db.execute('SELECT 1 FROM projects WHERE id=?',(key,)).fetchone():
        root=Path(__file__).parent/'web/assets/empire'
        master=engine.materialize(db,engine.project(db,master_id))
        surfaces=['data:image/gif;base64,'+base64.b64encode((root/f'{i}.gif').read_bytes()).decode() for i in range(13)]
        film=dict(format='lightek.sequence',singing=json.loads((root/'singing.json').read_text()),stageRigs=json.loads((root/'rigs.json').read_text()),version=1,title='Empire of Grace · Stage',source=(root/'Empire.kaiso').read_text(),motion=json.loads((root/'performance.json').read_text()),surfaces=surfaces,audio=master['data'])
        build_assets(film)
        engine.create(db,film,'Build label performance',ident=key)
    row=engine.project(db,key)
    film=engine.materialize(db,row)
    folder=Path(__file__).parent/'web/assets/empire'
    default=(folder/'Empire.kaiso').read_text()
    keyed=''.join(line for line in default.splitlines(True) if not line.strip().startswith('film.motion('))
    previous=''.join(line for line in keyed.splitlines(True) if not line.strip().startswith('film.key('))
    upgrade=row['revision']==1 and film['source'] in (previous,keyed) and film['source']!=default
    if upgrade or 'singing' not in film or 'sets' not in film:
        if upgrade:
            film['source']=default
        if 'sets' not in film and 'stageRigs' not in film:
            film['stageRigs']=json.loads((folder/'rigs.json').read_text())
        if 'singing' not in film:
            film['singing']=json.loads((folder/'singing.json').read_text())
        if 'sets' not in film:
            build_assets(film)
        row=engine.save(db,row,film,'Bind independent performance layers')
    if request['action']=='lookStudy':
        from film.looks import edit
        lom.require(request.get('revision')==row['revision'],'Reload before editing the look.')
        cached=str(request.get('index')) in film.get('lookStudies',{})
        study=edit(film,request)
        from film.material_tools import library
        selected=None
        if 'bakeLayer' in request:
            from film.looks import save_texture
            selected=save_texture(film,study,request['index'],request['bakeLayer'])
        if not cached or request.get('edits') is not None or selected is not None:
            row=engine.save(db,row,film,'Edit reference look')
        return dict(revision=row['revision'],study=study,tools=library(),shelf=film.get('materialShelf',[]),selected=selected)
    if request['action']=='savePerformance':
        lom.require(request.get('revision')==row['revision'],'Reload the latest performance before editing.')
        code=request.get('source')
        lom.require(type(code) is str and 0<len(code)<50000,'Invalid performance program')
        film['source']=code
        row=engine.save(db,row,film,'Edit Kaiso performance')
    return dict(revision=row['revision'],film=film)
