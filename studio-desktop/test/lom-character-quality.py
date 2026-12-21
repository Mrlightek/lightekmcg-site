"""Native anatomy, material and canonical object regression."""
import copy,json,os,sys,tempfile,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import film_binding,film_scene,lom,lom_procedure
from film.character_contract import design_profile

class CharacterQuality(unittest.TestCase):
    def test_profile_contract(self):
        self.assertEqual(design_profile()['hair'],'coils')
        for bad in ({'hair':'external'},{'arbitrary':'unsafe'},[]):
            with self.assertRaises(ValueError):design_profile(bad)
        code='workflow Character {let p=[LOM project: {"project":"p","commit":"c"}];let h=[p human: {"object":"granny","name":"Granny","age":1,"design":{"hair":"coils","face":"rounded"}}];let s=[h film: {}];let l=[s location: {"template":"portrait-studio","object":"granny"}];let o=[l output: {"title":"Portrait"}];return o;}'
        graph=lom_procedure.Parser(code).parse()
        self.assertEqual([n['type'] for n in graph['nodes']],['Project.Source','Film.Human','Film.Bind','Film.Set','Production.Output'])
        self.assertEqual(lom_procedure.Parser(lom_procedure.source_code(graph)).parse(),graph)

    @unittest.skipUnless(os.getenv('LIGHTEK_FILM_NATIVE_TESTS'),'Native film runtime required.')
    def test_character_mesh_and_materials(self):
        import numpy as np
        import OpenImageIO as oiio
        from film.human_author import build
        from film.rig_runtime import skin
        from film.character_materials import export_maps
        elderly,cloth=build(1)
        adult,_=build(.18,{'hair':'wrap','face':'angular','complexion':'deep','wardrobe':'terracotta'})
        def face(o):return next(p for p in o['rig']['parts'] if p.get('name')=='Face, ears and neck')
        self.assertGreater(np.max(np.abs(np.asarray(face(elderly)['points'])-np.asarray(face(adult)['points']))),.005)
        for o in (elderly,adult):
            parts=o['rig']['parts'];self.assertLessEqual(sum(len(p['indices'])//3 for p in parts),60000)
            self.assertGreater(len(o['rig']['nodes']),150)
            self.assertEqual(len(face(o)['morphs']),15)
            for p in parts:
                self.assertEqual(len(p['points']),len(p['weights']))
                self.assertTrue(np.isfinite(p['points']).all())
                self.assertTrue(np.allclose(np.asarray(p['weights']).sum(axis=1),1,atol=1e-6))
            eyes=[p for p in parts if p.get('name','').startswith('Eye ')]
            self.assertEqual(len(eyes),2)
            self.assertNotEqual(eyes[0]['joints'][0][0],eyes[1]['joints'][0][0])
            unique={}
            f=face(o)
            for i,x in enumerate(f['points']):
                key=tuple(x)
                if key in unique:
                    j=unique[key];self.assertEqual(f['weights'][i],f['weights'][j]);self.assertEqual(f['joints'][i],f['joints'][j])
                else:unique[key]=i
            self.assertLess(len(unique),len(f['points'])) # actual face UV seams retained
            i=parts.index(f);normal=skin(o,1)[i]
            o['filmExpressions']={'mouth-corner-puller':[{'time':0,'value':1},{'time':3,'value':1}]}
            self.assertGreater(np.max(np.abs(normal-skin(o,1)[i])),.0005)
            with tempfile.TemporaryDirectory() as tmp:
                m=o['rig']['materials'][f['material']]
                maps=export_maps(m,o,Path(tmp),'skin')
                for key in ('image','normalImage','roughImage','metalImage'):
                    self.assertTrue(Path(maps[key]).is_file())
                rough=oiio.ImageBuf(maps['roughImage']).get_pixels(oiio.FLOAT)
                self.assertGreater(np.ptp(rough),.025)
                relief=oiio.ImageBuf(maps['normalImage']).get_pixels(oiio.FLOAT)
                self.assertGreater(np.ptp(relief[:,:,0]),.01)
        self.assertTrue(any('coils' in m['name'] for m in elderly['rig']['materials']))
        self.assertTrue(any('wrap' in p.get('name','').lower() for p in adult['rig']['parts']))
        self.assertEqual(elderly['rig']['parts'][cloth['part']]['name'],'Flared woven skirt')

    @unittest.skipUnless(os.getenv('LIGHTEK_FILM_NATIVE_TESTS'),'Native film runtime required.')
    def test_lom_character_persistence(self):
        source=film_scene.preset();source.pop('filmScene');source['duration']=3
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'characters.sqlite3';e=lom.Engine(path)
            p=e.action({'action':'import','document':source})['project']
            code='workflow Character {let p=[LOM project: '+json.dumps({'project':p['id'],'commit':p['head']})+'];let g=[p human: {"object":"granny","name":"Granny","age":1,"design":{"hair":"coils"}}];let a=[g human: {"object":"asha","name":"Asha","age":0.18,"design":{"hair":"wrap","face":"angular","complexion":"deep","wardrobe":"terracotta"}}];let s=[a film: {}];let c=[s location: {"template":"portrait-studio","object":"asha"}];let out=[c output: {"title":"Character review"}];return out;}'
            req={'project':p['id'],'revision':p['revision'],'mode':'new','program':code}
            preview=e.action({'action':'previewProgram',**req})
            applied=e.action({'action':'applyProgram','receipt':preview['receipt'],**req})
            reopened=lom.Engine(path).action({'action':'open','project':applied['project']['id']})['document']
            self.assertEqual(applied['document'],reopened)
            actors=reopened['stage3d']['objects'];self.assertEqual([a['id'] for a in actors],['granny','asha'])
            self.assertEqual(actors[1]['characterDesign']['hair'],'wrap')
            self.assertNotEqual(actors[0]['x'],actors[1]['x'])
            self.assertEqual([x['type'] for x in preview['trace']],['Project.Source','Film.Human','Film.Human','Film.Bind','Film.Set','Production.Output'])
            film_binding.validate(reopened)

if __name__=='__main__':unittest.main()
