"""Verify the saved screenplay contract without opening the editor."""
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom


class EpisodePlan(unittest.TestCase):
    def setUp(self):
        root=tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.engine=lom.Engine(Path(root.name)/'test.db')
        self.doc=dict(format='lightek.studio',version=1,title='Test',duration=4,
                      actors=[],lines=[],shots=[dict(id='one',focal=35,target='both')])

    def source(self,script):
        self.doc['planning']=dict(script=script,notes='',casting={})
        return self.engine.action(dict(action='import',document=self.doc))['project']

    def plan(self,p):
        return self.engine.action(dict(action='intelligenceRun',project=p['id'],
                                       revision=p['revision'],program='Nevaeh.produceEpisode()'))

    def test_beats_and_shots(self):
        p=self.source('Title: The Garden\n\nEXT. GARDEN - DAY\n\n[[BEAT Asha | Zane | save the orchids | A storm is coming]]\n\n[[SHOT 1.5 A]]')
        result=self.plan(p)['result']
        self.assertEqual(result['commit'],p['head'])
        scene=result['scenes'][0]
        self.assertEqual(scene['cast'],['ASHA','ZANE'])
        self.assertEqual(scene['recipe'],'park')
        self.assertEqual(scene['shots'][0]['time'],1.5)
        self.assertEqual(len(scene['dialogue']),3)
        self.assertIn('orchids',scene['dialogue'][0]['text'])

    def test_missing_and_invalid_scripts(self):
        for script in ('','No scene','INT. CABIN\n[[SHOT error]]','INT. CABIN\n[[BEAT one | two]]'):
            with self.subTest(script=script), self.assertRaises(ValueError):
                self.plan(self.source(script))

    def test_reject_unrelated_and_stale_runs(self):
        p=self.source('EXT. ROAD\n\nJune walks left.')
        result=self.plan(p)
        self.assertEqual(result['result']['scenes'][0]['cast'],['JUNE'])
        other=self.source('INT. SHOP')
        def save(target):
            self.engine.action(dict(action='saveEpisodeCut',project=target['id'],revision=target['revision'],
                                    run=result['run'],document={}))
        with self.assertRaisesRegex(ValueError,'does not belong'):
            save(other)
        self.doc['title']='Revision'
        self.engine.action(dict(action='commit',project=p['id'],revision=p['revision'],document=self.doc))
        with self.assertRaisesRegex(ValueError,'changed'):
            save(p)
        self.assertEqual(len(self.engine.action({'action':'list'})['projects']),2)


if __name__=='__main__':
    unittest.main()
