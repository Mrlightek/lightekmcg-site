"""Ground-contact output is measured from the actual baked clip, not solver claims."""
import json,os,sys,tempfile,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
@unittest.skipUnless(os.getenv('LIGHTEK_FILM_NATIVE_TESTS'),'Native film runtime required')
class Contact(unittest.TestCase):
    def test_simultaneous_world_contacts_and_source_retention(self):
        import numpy as np
        import film_binding,film_scene,lom
        from film.human_author import build
        from film.contact_ik import planted
        from film.rig_runtime import world_poses,joint_position
        obj,c=build();obj['filmCloth']=c
        obj,request=planted(obj,1);ids={n['name']:i for i,n in enumerate(obj['rig']['nodes'])}
        hand=joint_position(obj,world_poses(obj,0),ids['wrist.L'],0)
        target=(hand+np.array([-.08,.12,.02])).tolist()
        request['targets'] += [{'joint':'wrist.L','keys':[{'time':0,'position':hand.tolist()},{'time':1,'position':target}],'weight':2}]
        d=film_scene.preset();d.pop('filmScene');d.update(duration=1,use3D=True,stage3d={'objects':[obj],'floor':'#333333','sky':'#222222','light':75})
        d=film_binding.bind_stage(d);old=len(obj['rig']['clips'])
        with tempfile.TemporaryDirectory() as tmp:
            engine=lom.Engine(Path(tmp)/'test.sqlite3');rec=engine.action({'action':'import','document':d})['project']
            result=engine.action({'action':'filmContactBake','project':rec['id'],'revision':rec['revision'],'object':obj['id'],'contact':request})
            baked=result['document']['stage3d']['objects'][0]
            self.assertEqual(len(baked['rig']['clips']),old+1)
            self.assertEqual(baked['rig']['clips'][:old],obj['rig']['clips'])
            self.assertLess(baked['filmContact']['receipt']['maxErrorMetres'],.005)
            for time in (0,.25,.5,.75,1):
                w=world_poses(baked,time)
                for target in request['targets']:
                    expected=np.array([np.interp(time,[k['time'] for k in target['keys']],[k['position'][a] for k in target['keys']]) for a in range(3)])
                    actual=joint_position(baked,w,ids[target['joint']],time)
                    self.assertLess(np.linalg.norm(actual-expected),.005)
            self.assertEqual(engine.action({'action':'open','project':rec['id']})['document'],result['document'])
    def test_skirt_remains_bounded_over_complete_motion(self):
        import numpy as np
        from film.human_author import build
        from film.rig_runtime import skin,world_poses,Cloth
        obj,cfg=build();obj['filmCloth']=cfg;self.assertEqual(cfg['solver'],'pbd')
        part=cfg['part'];moved=False
        with tempfile.TemporaryDirectory() as tmp:
            cl=Cloth(obj,part,world_poses(obj,0),Path(tmp))
            for i in range(97):
                t=i/24;w=world_poses(obj,t);base=skin(obj,t,w)[part];v=cl.step(obj,t,w,base)
                self.assertTrue(np.isfinite(v).all());self.assertLess(np.max(np.linalg.norm(v-base,axis=1)),.6)
                self.assertTrue(np.allclose(v[cfg['pins']],base[cfg['pins']]))
                moved|=np.max(np.abs(v-base))>.01
            self.assertTrue(moved);cl.close()
    @unittest.skipUnless(os.getenv('LIGHTEK_OPENVDB_PYTHON'),'OpenVDB runtime required')
    def test_vdb_is_real_and_reconstructs_sparse_density(self):
        import numpy as np
        from film.openvdb_runtime import run
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp);r=run(path,{'resolution':24,'seed':12,'variation':.8});v=np.load(path/'atmosphere-density.npy',allow_pickle=False)
            self.assertTrue(r['roundTrip']);self.assertLess(r['activeVoxels'],24**3);self.assertGreater(r['activeVoxels'],0)
            self.assertEqual(v.shape,(24,24,24));self.assertGreater(v.max()-v.min(),.5)
            self.assertTrue((path/'atmosphere.vdb').read_bytes().startswith(b' BDV'))
if __name__=='__main__':unittest.main()
