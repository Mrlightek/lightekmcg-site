"""Revision-pinned music performance stored as an editorial sequence in LOM."""
import base64,json
from pathlib import Path
import lom

def session(engine,db,key,master_id,request):
    if not db.execute('SELECT 1 FROM projects WHERE id=?',(key,)).fetchone():
        root=Path(__file__).parent/'web/assets/empire'
        master=engine.materialize(db,engine.project(db,master_id))
        surfaces=['data:image/gif;base64,'+base64.b64encode((root/f'{i}.gif').read_bytes()).decode() for i in range(13)]
        engine.create(db,dict(format='lightek.sequence',singing=json.loads((root/'singing.json').read_text()),stageRigs=json.loads((root/'rigs.json').read_text()),version=1,title='Empire of Grace · Stage',source=(root/'Empire.kaiso').read_text(),motion=json.loads((root/'performance.json').read_text()),surfaces=surfaces,audio=master['data']),'Build label performance',ident=key)
    row=engine.project(db,key)
    film=engine.materialize(db,row)
    folder=Path(__file__).parent/'web/assets/empire'
    default=(folder/'Empire.kaiso').read_text()
    previous=''.join(line for line in default.splitlines(True) if not line.strip().startswith('film.key('))
    upgrade=row['revision']==1 and film['source']==previous and previous!=default
    if 'stageRigs' not in film or upgrade or 'singing' not in film:
        if upgrade:
            film['source']=default
        if 'stageRigs' not in film:
            film['stageRigs']=json.loads((folder/'rigs.json').read_text())
        if 'singing' not in film:
            film['singing']=json.loads((folder/'singing.json').read_text())
        row=engine.save(db,row,film,'Bind independent performance layers')
    if request['action']=='savePerformance':
        lom.require(request.get('revision')==row['revision'],'Reload the latest performance before editing.')
        code=request.get('source')
        lom.require(type(code) is str and 0<len(code)<50000,'Invalid performance program')
        film['source']=code
        row=engine.save(db,row,film,'Edit Kaiso performance')
    return dict(revision=row['revision'],film=film)
