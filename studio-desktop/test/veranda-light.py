"""Regression checks on the actual styled character and shared light."""
from pathlib import Path
import sys,unittest,colorsys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import numpy as np
from artistry.loft import build,sample
from artistry.light import VERANDA,for_document
from artistry.deferred import scene,SKIN,HAIR,COTTON
from artistry.contract import validate

class Lighting(unittest.TestCase):
    def setUp(self):
        self.doc=validate(build())
        self.layers={s['id']:s for s in self.doc['surfaces']}
        self.p=self.layers['head']['loft']

    def test_opt_in(self):
        self.assertIs(for_document(self.doc),VERANDA)
        self.p['identity']['lightRig']='bad'
        with self.assertRaises(ValueError):validate(self.doc)
        del self.p['identity']['lightRig']
        self.assertIsNone(for_document(validate(self.doc)))

    def test_junction(self):
        # The neck belongs to the chest, never to the rotating head.
        b=scene(sample(self.p,3.4),1)
        self.assertFalse(np.any((b.id==SKIN)&(b.y>84)))
        self.assertGreater(np.count_nonzero(b.id==HAIR),80)
        self.assertGreater(np.count_nonzero(b.id==COTTON),500)
        self.assertEqual(self.layers['neck']['shapes'][0]['id'],'neck')
        self.assertTrue(all(l['finish']['grain']==0 for l in self.layers.values()))
        roll=self.layers['body']['rotation']
        self.assertTrue(1<=abs(roll)<=2)
        self.assertTrue(5<=abs(roll+self.layers['head']['rotation'])<=8)

    def test_incidence(self):
        key,rim,ambient=VERANDA.fields(np.array([-.93,.93]),np.zeros(2),np.array([.36,.36]))
        self.assertGreater(key[0],key[1])
        self.assertGreater(rim[0],rim[1])
        self.assertGreater(ambient[1,2],ambient[1,0])

    def test_palette(self):
        b=scene(dict(sample(self.p,3.4),turn=0),2)
        rgb=np.asarray(b.light())[:,:,:3]
        sats=[]
        for x,y in [(0,-29),(-36,22),(-3,27),(51,29)]:
            mask=(abs(b.x-x)<=2)&(abs(b.y-y)<=2)
            self.assertTrue((b.id[mask]==SKIN).all())
            h,s,v=colorsys.rgb_to_hsv(*rgb[mask].mean(0))
            self.assertLessEqual(abs(360*h-self.p['identity']['ramp'][1][0]),3)
            sats.append(s)
        self.assertGreater(sats[-1],max(sats[:-1]))

if __name__=='__main__':unittest.main(verbosity=2)
