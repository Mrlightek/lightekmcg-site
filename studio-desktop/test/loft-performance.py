"""Integration test using the desktop LOM and its actual local image worker."""
from pathlib import Path
import json,sqlite3,sys,tempfile,unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom
from artistry.service import source,edit
from artistry.loft import sample

class TestPortrait(unittest.TestCase):
    def test_contract(self):
        doc=source('loft')
        def patch(name,value):return edit(doc,[dict(surface='head',field=name,value=value)])
        for name,v in [('turn',29),('jaw',float('nan')),('keys',[[1,0,0,0,0,0,0]]*2),('blink',True),('skin',[1,2,256])]:
            with self.assertRaises(ValueError):patch(name,v)
        self.assertNotEqual(patch('turn',-14),doc)
        p=next(l['loft'] for l in doc['surfaces'] if l['id']=='head')
        self.assertEqual(sample(p,.82)['blink'],1)
        self.assertAlmostEqual(sample(p,3.04)['smile'],.55)
        self.assertAlmostEqual(sample(p,3.42)['smile'],.69)
        self.assertLessEqual(max(row[6] for row in p['keys'] if row[0]>=3),1.2)
        self.assertEqual(sample(p,.52)['turn'],-15)
        self.assertGreater(sample(p,.52)['gaze'],3)
        self.assertEqual(sample(p,5)['turn'],14)
        self.assertEqual(sample(p,0)['turn'],-15)

    def test_roundtrip(self):
        with tempfile.TemporaryDirectory() as temp:
            db=Path(temp)/'objects.sqlite3'
            def act(action,**data):return lom.act(dict(action=action,**data),db)
            doc=dict(format='lightek.studio',version=1,title='Recognition',scene='Veranda',
                     show='The Island That Dreamed',actors=[],duration=4.5,bpm=78,
                     music=False,musicGain=.2,lines=[],shots=[dict(id='master',name='Master',target='both',start=0,focal=50)])
            base=act('import',document=doc)['project']
            ref=json.dumps(dict(project=base['id'],commit=base['head']))
            program='workflow Portrait { let src = [LOM project: '+ref+']; let cast = [src artistry: {"object":"granny","name":"Granny","preset":"loft","edits":[{"surface":"head","field":"nose","value":1.08}]}]; let done = [cast output: {"title":"Recognition"}]; return done; }'
            data=dict(project=base['id'],revision=1,program=program,mode='new')
            preview=act('previewProgram',**data)
            result=act('applyProgram',**data,receipt=preview['receipt'])
            uid=result['project']['id']
            opened=act('open',project=uid)['document']
            self.assertEqual(opened,result['document'])
            self.assertEqual(act('open',project=base['id'])['document'],doc)
            self.assertEqual(len(act('query',project=uid,type='Artistry.FaceLoft')['objects']),1)
            rig=opened['actors'][0]['chibiRig']
            loft=next(l['loft'] for l in rig['meta']['artistry']['surfaces'] if 'loft' in l)
            self.assertEqual(loft['nose'],1.08)
            frames=next(part['performance'] for part in rig['parts'] if part['name']=='head')
            self.assertEqual(len(frames),55)
            self.assertNotEqual(frames[0]['art'],frames[-1]['art'])
            with sqlite3.connect(db) as conn:self.assertEqual(conn.execute('PRAGMA integrity_check').fetchone()[0],'ok')
if __name__=='__main__':unittest.main(verbosity=2)
