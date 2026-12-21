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
