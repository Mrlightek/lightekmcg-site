"""Synthetic tone fixtures test engineering only, not human speech accuracy."""
import importlib.util, tempfile, unittest
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('fx',ROOT/'test/lmmi-mission-001-2-native-sequence.py')
fx=importlib.util.module_from_spec(spec);spec.loader.exec_module(fx)
core,seq,rec=fx.core,fx.seq,fx.rec
conv=core.module('lmmi-native-conversation.py')
PROFILES={'ht-native':'ma','en-TT':'ti'}
def models():
    out={}
    for lang,w in PROFILES.items():
        labels=fx.WORDS[w];pe=[];we=[]
        for i in range(5):
            split='train' if i<3 else 'test'
            pe.extend((p,split,str(i),f,d) for p,f,d in seq.examples(fx.signal(labels,i),fx.spans(labels)))
            we.append((w,labels,split,str(i)))
        out[lang]=seq.fit(pe,we)
    return out
class Conversation(unittest.TestCase):
    def test_joint(self):
        m=models()
        for words in [('ma','ti'),('ti','ma')]:
            x=fx.signal(sum((fx.WORDS[w] for w in words),[]),5)
            r=conv.analyze(x,m,rec,seq)
            self.assertEqual(r['text'],' '.join(words),r)
            self.assertEqual(len(r['switch_candidates']),1)
            self.assertFalse(r['speaker_identity_verified']);self.assertFalse(r['training_admitted'])
        r=conv.analyze(np.concatenate([fx.signal(fx.WORDS['ma'],5),np.zeros(fx.RATE//2),fx.signal(fx.WORDS['ti'],5)]),m,rec,seq)
        self.assertEqual(r['text'],'ma ti',r);self.assertEqual(len(r['inter_region_pause_ms']),1)
        x=fx.signal(fx.WORDS['ma'],5)
        self.assertEqual(conv.analyze(x,{},rec,seq)['text'],'')
        self.assertEqual(conv.analyze(fx.signal(['UNKNOWN','UNKNOWN']),m,rec,seq)['text'],'')
        m['en-TT']=m['ht-native']
        r=conv.analyze(x,m,rec,seq);self.assertEqual(r['text'],'');self.assertTrue(r['segments'][0]['alternatives'])
    def test_intake(self):
        with tempfile.TemporaryDirectory() as td:
            c=core.Corpus(td,evidence='synthetic_fixture')
            for i in range(5):
                speaker='s'+str(i)
                for lang,w in PROFILES.items():
                    s=c.enroll(speaker,lang,True,'fixture','synthetic only')
                    labels=fx.WORDS[w]
                    clip=c.upload(speaker,fx.wav(fx.signal(labels,i)),w,language=lang)
                    c.approve(clip['id'],'fixture',fx.spans(labels),True)
                self.assertEqual(len(s['profiles']),2)
            for lang in PROFILES:
                self.assertEqual(c.state['sequence_recognition'][lang]['status'],'research_model')
                c.enroll('new',lang,True,'fixture','synthetic only')
            x=fx.wav(fx.signal(fx.WORDS['ma']+fx.WORDS['ti'],7))
            with self.assertRaises(ValueError):c.upload_conversation(['new'],x,'.wav',False)
            with self.assertRaises(ValueError):c.upload_conversation(['unknown'],x,'.wav',True)
            parent=c.upload_conversation(['new','s0'],x,'.wav',True);id=parent['id']
            self.assertEqual(parent['analysis']['text'],'ma ti',parent)
            with self.assertRaises(ValueError):c.upload('new',x)
            with self.assertRaises(ValueError):c.admit_turn(id,'new','ht-native',50,650,'ma','fixture',False)
            a=c.admit_turn(id,'new','ht-native',50,650,'ma','fixture',True)
            with self.assertRaises(ValueError):c.admit_turn(id,'new','en-TT',600,1250,'ti','fixture',True)
            b=c.admit_turn(id,'new','en-TT',650,1250,'ti','fixture',True)
            for result in (a,b):
                clip=c.state['clips'][result['clip_id']]
                self.assertTrue(c.confirmed(clip));self.assertNotIn('admitted',clip)
            self.assertEqual(c.conversation_view(parent)['analysis']['status'],'stale')
            learn=c.conversation_learning()
            self.assertEqual(learn['reviewed_turns'],2)
            self.assertEqual(len(learn['switch_observations']),1)
            self.assertFalse(learn['switch_observations'][0]['repeated_evidence'])
            self.assertFalse(learn['used_for_decoding'])
            c.revoke('s0',True)
            self.assertNotIn(id,c.state['conversations'])
            for r in (a,b):self.assertNotIn(r['clip_id'],c.state['clips'])
            self.assertEqual(c.conversation_learning()['reviewed_turns'],0)
if __name__=='__main__':unittest.main()
