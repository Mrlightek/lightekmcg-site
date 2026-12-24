"""Tests use artificial tone classes and fabricated lexical labels, not human speech."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('fixtures',ROOT/'test/lmmi-mission-001-2-native-sequence.py')
fx=importlib.util.module_from_spec(spec);spec.loader.exec_module(fx)
seq,rec,core=fx.seq,fx.rec,fx.core

class Context(unittest.TestCase):
    def test_calibrated_context_and_unknowns(self):
        words=[{'text':w,'phones':p} for w,p in fx.WORDS.items()]
        words.append({'text':'mia','phones':fx.WORDS['ma']})
        text=[(['ti','ma'],'train',str(i)) for i in range(3)]
        held=[(['ti','ma'],fx.WORDS['ti']+fx.WORDS['ma'],str(i)) for i in (3,4)]
        c=seq.fit_context(text,held,words)
        self.assertEqual(c['status'],'research_model',c)
        self.assertEqual(c['calibration_correct'],2)
        model={'words':words,'context':c}
        phones=fx.spans(fx.WORDS['ti']+fx.WORDS['ma'])
        r=seq.resolve_region(phones,model)
        self.assertEqual(r['text'],'ti ma');self.assertTrue(r['context_used'])
        # No context, no arbitrary homophone choice.
        r=seq.resolve_region(fx.spans(fx.WORDS['ma']),model)
        self.assertEqual(r['status'],'unrecognized')
        self.assertEqual(set(r['alternatives']),{'ma','mia'})
        self.assertEqual(seq.resolve_region(fx.spans(fx.WORDS['ma']),model,left='ti')['text'],'ma')
        self.assertFalse(seq.resolve_region(fx.spans(fx.WORDS['ti']),model)['context_used'])
        self.assertEqual(seq.resolve_region(fx.spans(['M','T']),model)['status'],'unrecognized')
        self.assertEqual(seq.fit_context(text,held[:1],words)['status'],'waiting')
        self.assertEqual(seq.fit_context(text,held+[(['ti','mia'],fx.WORDS['ti']+fx.WORDS['ma'],'5')],words)['status'],'waiting')
        with self.assertRaises(ValueError):seq.fit_context(text,held+[(['ti','ma'],fx.WORDS['ti']+fx.WORDS['ma'],'1')],words)
        # Repeating a phrase from just one participant is not community-level evidence.
        self.assertEqual(seq.fit_context([text[0]]*100,held,words)['eligible_pairs'],0)
        # Ambiguous word segmentation cannot be settled with bigram counts.
        joined=words+[{'text':'tima','phones':fx.WORDS['ti']+fx.WORDS['ma']}]
        self.assertIsNone(seq.context_choice(seq.lexical_paths(phones,joined),c['pairs']))
        # Cross-pause inference works from a separately resolved neighbor, not a guessed one.
        pe=[]
        for i in range(5):
            for p in fx.WORDS.values():
                pe.extend((label,'train' if i<3 else 'test',str(i),f,d) for label,f,d in seq.examples(fx.signal(p,i),fx.spans(p)))
        acoustic=seq.fit(pe,[])
        acoustic.update(words=words,context=c)
        joined=np.concatenate([fx.signal(fx.WORDS['ti'],5),np.zeros(fx.RATE//2),fx.signal(fx.WORDS['ma'],5)])
        r=seq.recognize(joined,acoustic,rec.segment)
        self.assertEqual(r['text'],'ti ma',r)
        self.assertTrue(r['segments'][1]['context_used'])
        self.assertGreater(r['segments'][1]['words'][0]['start_ms'],r['segments'][0]['end_ms'])
    def test_reviewed_and_provisional_pronunciations(self):
        self.assertEqual(seq.reviewed_pronunciations(['new'],['T','AOPEN'],[]),[('new',['T','AOPEN'])])
        self.assertEqual(seq.reviewed_pronunciations(['new','ti'],['T','AOPEN','T','IBASE'],[['M','AOPEN'],['T','IBASE']]),
                         [('new',['T','AOPEN']),('ti',['T','IBASE'])])
        self.assertEqual(seq.reviewed_pronunciations(['new','ti'],['T','AOPEN','M','IBASE'],[['M','AOPEN'],['T','IBASE']]),[])
        words=[{'text':w,'phones':p} for w,p in fx.WORDS.items()]
        model={'words':words,'phones':{p:{} for p in fx.F}}
        self.assertEqual(seq.discover_word(['ti','new','ma'],['T','IBASE','T','AOPEN','M','AOPEN'],words),('new',('T','AOPEN')))
        self.assertIsNone(seq.discover_word(['new','other'],['T','AOPEN'],words))
        self.assertIsNone(seq.discover_word(['ti','new'],['M','AOPEN'],words))
        obs=[('new',('T','AOPEN'),'train' if i<3 else 'test',str(i)) for i in range(5)]
        self.assertEqual(seq.expand_vocabulary(model,obs)[0]['origin'],'confirmed_text_acoustic_candidate')
        self.assertEqual(seq.expand_vocabulary(model,obs[:4]),[])
        self.assertEqual(seq.expand_vocabulary(model,obs+[('new',('M','AOPEN'),'test','4')]),[])
        with self.assertRaises(ValueError):seq.expand_vocabulary(model,obs+[('new',('M','AOPEN'),'test','1')])
    def test_corpus_context_calibration(self):
        with tempfile.TemporaryDirectory() as td:
            c=core.Corpus(td,evidence='synthetic_fixture')
            for i in range(5):
                speaker='s'+str(i);c.enroll(speaker,'ht-native',True,'fixture','synthetic only')
                for w,labels,offset in [('ma',fx.WORDS['ma'],0),('mia',fx.WORDS['ma'],.2),
                                         ('ti',fx.WORDS['ti'],0),('ti ma',fx.WORDS['ti']+fx.WORDS['ma'],0)]:
                    clip=c.upload(speaker,fx.wav(fx.signal(labels,i+offset)),w)
                    c.approve(clip['id'],'fixture',fx.spans(labels),True)
            state=c.state['sequence_recognition']['ht-native']
            self.assertEqual(state['context']['status'],'research_model',state)
            c.enroll('new','ht-native',True,'fixture','synthetic only')
            x=np.concatenate([fx.signal(fx.WORDS['ti'],5),np.zeros(fx.RATE//2),fx.signal(fx.WORDS['ma'],5)])
            clip=c.upload('new',fx.wav(x))
            self.assertEqual(clip['text'],'ti ma',clip)
            self.assertTrue(clip['recognition']['segments'][1]['context_used'])
            self.assertFalse(c.confirmed(clip))
            self.assertNotIn('admitted',clip)
            c.revoke('s0',True)
            self.assertFalse((Path(td)/'ht-native-sequence.json').exists())
    def test_corpus_vocabulary_growth(self):
        with tempfile.TemporaryDirectory() as td:
            c=core.Corpus(td,evidence='synthetic_fixture')
            for i in range(5):
                speaker='s'+str(i);c.enroll(speaker,'ht-native',True,'fixture','synthetic only')
                for w,labels in fx.WORDS.items():
                    clip=c.upload(speaker,fx.wav(fx.signal(labels,i)),w)
                    c.approve(clip['id'],'fixture',fx.spans(labels),True)
            # New word has only confirmed text, no reviewed boundaries, spoken
            # within a two-word sequence anchored by existing reviewed "ti".
            for i in range(5):
                clip=c.upload('s'+str(i),fx.wav(fx.signal(['T','IBASE','T','AOPEN'],i)),'ti nou')
                c.confirm_transcript(clip['id'],'ti nou','fixture',True)
                self.assertNotIn('admitted',clip)
            state=c.state['sequence_recognition']['ht-native']
            self.assertEqual(state['provisional_words'],1,state)
            self.assertEqual(state['learned_words'],3)
            c.enroll('new','ht-native',True,'fixture','synthetic only')
            clip=c.upload('new',fx.wav(fx.signal(['T','AOPEN','M','AOPEN'],5)))
            self.assertEqual(clip['text'],'nou ma',clip)
            self.assertNotIn('admitted',clip)
            self.assertFalse(c.confirmed(clip))
            c.enroll('different-variety','en-TT',True,'fixture','synthetic only')
            other=c.upload('different-variety',fx.wav(fx.signal(['T','AOPEN','M','AOPEN'],6)))
            self.assertEqual(other['text'],'')
            c.revoke('s0',True)
            self.assertFalse((Path(td)/'ht-native-sequence.json').exists())
            self.assertEqual(c.retry_recognition(clip['id'])['text'],'')
if __name__=='__main__':unittest.main()
