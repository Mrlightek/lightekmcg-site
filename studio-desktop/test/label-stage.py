from tempfile import TemporaryDirectory
from pathlib import Path
import json,os,shutil,sqlite3,subprocess
import lom_music_label as label
with TemporaryDirectory() as tmp:
    root=Path(tmp)
    os.environ.update(LIGHTEK_BUNDLED_LABEL=tmp,LIGHTEK_MUSIC_LIBRARY=str(root/'local'))
    catalog=Path('web/assets/label')
    master=next(m for m in json.loads((catalog/'catalog.json').read_text())['masters'] if m['id']=='empire-grace')
    for part in master['parts']:shutil.copy(catalog/part,root)
    (root/'catalog.json').write_text(json.dumps(dict(version=1,masters=[master])))
    def call(action='performance',**kw):return label.act(dict(id='bundled-empire-grace',action=action,**kw),root/'db')
    original=call()
    (root/'catalog.json').unlink()
    assert call()==original
    code=original['film']['source'].replace('camera: 1','camera: 0')
    film=original['film']
    assert len(film['sets'])==13 and len(film['characters'])==5
    assert 'stageRigs' not in film
    with sqlite3.connect(root/'db') as con:
        assert con.execute("SELECT COUNT(*) FROM objects WHERE type='Rig.Character'").fetchone()[0]==17
        assert con.execute("SELECT COUNT(*) FROM edges WHERE relation='bindsBone'").fetchone()[0]==66
    standalone=dict(film)
    del standalone['surfaces']
    score=root/'independent.json'
    score.write_text(json.dumps(standalone))
    subprocess.run(['node','test/empire-assets.mjs',str(score)],check=True)
    code=code.replace('return film','film.key(shot: 6, actor: .Conductor, joint: .hand_l, frame: 22, degrees: 14)\n    return film')
    revised=call('savePerformance',source=code,revision=1)
    assert revised['revision']==2 and call()['film']['source']==code
    try:call('savePerformance',revision=1,source=code)
    except ValueError:pass
    else:raise AssertionError('Stale save')
    print('Performance storage and stale write passed')
    import lom
    pin=dict(project=label.identifier('empire-stage'),revision=2)
    program='Nevaeh.lmmi.referenceLook(index: 0)'
    generated=lom.act(dict(action='intelligenceRun',**pin,program=program),root/'db')['result']
    assert generated['anatomy']['age']==32
    look=call('lookStudy',index=0,revision=2)
    assert look['study']==generated
    assert 'Crown_face' in {p['name'] for p in look['study']['chibiRig']['parts']}
    controls={'Crown_face':{'light':.82,'nose':1.45}}
    saved=call('lookStudy',index=0,revision=look['revision'],edits=controls)
    assert call('lookStudy',index=0,revision=saved['revision'])['study']['edits']==controls
    assert call()['film']['source']==code
    try:call('lookStudy',index=0,revision=look['revision'],edits={})
    except ValueError:pass
    else:raise AssertionError('Stale material edit')
    try:call('lookStudy',index=0,revision=saved['revision'],edits={'Crown_face':{'nose':9}})
    except ValueError:pass
    else:raise AssertionError('Invalid face control')
    print('Reference compilation, Nevaeh, persistence and edit bounds passed')
    look_path=root/'still.json'
    look_path.write_text(json.dumps(generated))
    subprocess.run(['node','test/look-material.mjs',str(look_path)],check=True)
    pin['revision']=saved['revision']
    def run_tool(command):
        return lom.act(dict(action='intelligenceRun',**pin,program='Nevaeh.lmmi.'+command),root/'db')['result']
    catalog=run_tool('toolLibrary()')
    assert any('transferTexture' in x['program'] for x in catalog['operations'])
    texture=run_tool('bakeTexture(index: 0, layer: 8)')
    assert texture['material']=='skin' and texture['layer']=='Crown_face'
    out=run_tool('transferTexture(index: 0, layer: 8, target: 3, part: 6, tint: 0.35)')
    assert out['layer']=='Guardian_face' and out['texture']==texture and out['preview'].startswith('data:image/png;base64,')
    baked=call('lookStudy',index=0,revision=pin['revision'],bakeLayer=8)
    assert baked['selected']==0 and baked['shelf']==[texture]
    dest=call('lookStudy',index=3,revision=baked['revision'],edits={'Guardian_face':out['controls']})
    again=call('lookStudy',index=3,revision=dest['revision'])
    assert again['study']['edits']['Guardian_face']==out['controls'] and again['shelf']==[texture]
    for invalid in [{'Guardian_eye_0':{'texture':0}},{'Guardian_face':{'texture':1}},{'Guardian_face':{'detail':9}}]:
        try:call('lookStudy',index=3,revision=again['revision'],edits=invalid)
        except ValueError:pass
        else:raise AssertionError('Invalid texture binding accepted')
    print('LMMI material extraction, transfer, reopening and rejection passed')
