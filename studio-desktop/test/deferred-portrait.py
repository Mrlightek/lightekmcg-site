"""Run from the desktop checkout with python test/deferred-portrait.py."""
import sys
from pathlib import Path
import unittest
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from artistry.deferred import Buffer,scene,SKIN,EYE,COTTON,HAIR,GOLD
from artistry.loft import recipe,recognition,controls,sample
from artistry.tissue import deform

class Deferred(unittest.TestCase):
    def test_occlusion(self):
        b=Buffer(1)
        b.put(b.x<0,b.x*0,120,.4,4,SKIN)
        b.put(b.x>=0,b.x*0+12,150,.8,0,COTTON)
        b.put(b.x>=0,b.x*0+8,90,.3,0,GOLD)
        self.assertEqual(b.id[50,110],COTTON)
        vis=b.visibility((1,0,0))
        self.assertLess(vis[50,105],.5)
        self.assertAlmostEqual(vis[50,80],1)
        self.assertAlmostEqual(vis[50,-1],1)

    def test_bilateral_barriers(self):
        b=Buffer(1)
        b.id[:]=SKIN
        E=np.zeros_like(b.A)
        E[:,110:]=1
        self.assertGreater(b.bilateral(E,1)[50,109,0],0)
        b.id[:,110:]=EYE
        self.assertEqual(b.bilateral(E,1)[50,109,0],0)
        b.id[:]=SKIN
        b.z[:,110:]+=3
        self.assertEqual(b.bilateral(E,1)[50,109,0],0)

    def test_expression(self):
        p=dict(recipe(),keys=recognition())
        q=controls(sample(p,2.62))
        self.assertGreater(q['squint'],0)
        self.assertEqual(q['zygomaticus'],0)
        x,y=np.meshgrid(np.arange(-40,41,dtype='f'),np.arange(49,71,dtype='f'))
        for yaw in (0,14):
            pose=dict(sample(p,3.4),turn=yaw)
            _,u,v,*_=deform(pose,x,y,1)
            np.testing.assert_allclose(u,-u[:,::-1],atol=1e-5)
            np.testing.assert_allclose(v,v[:,::-1],atol=1e-5)
            self.assertLessEqual(pose['part'],1.2)

    def test_materials(self):
        b=scene(recipe(),1)
        self.assertEqual(set(np.unique(b.id)),{0,SKIN,EYE,COTTON,HAIR,GOLD})
        self.assertTrue(np.isfinite(b.n).all())
        self.assertEqual(b.id[290,110],SKIN)
        clay=np.array(b.light(True))
        np.testing.assert_array_equal(clay[:,:,0],clay[:,:,2])

if __name__=='__main__':unittest.main(verbosity=2)
