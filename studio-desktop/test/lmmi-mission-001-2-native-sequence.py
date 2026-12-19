"""Artificial frequency patterns only; no natural speech or human accuracy claim."""
import importlib.util,io,tempfile,unittest,wave
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('corpus',ROOT/'scripts/lmmi-caribbean-corpus.py')
core=importlib.util.module_from_spec(spec);spec.loader.exec_module(core)
seq=core.module('lmmi-native-sequence.py')
rec=core.module('lmmi-native-recognition.py')
RATE=16000
F={'M':250,'AOPEN':650,'T':1700,'IBASE':1050,'UNKNOWN':3000}
WORDS={'ma':['M','AOPEN'],'ti':['T','IBASE']}
def signal(labels,i=0):
    t=np.arange(4800)/RATE
    return np.concatenate([np.zeros(800),*[.18*np.sin(2*np.pi*F[p]*(1+.003*i)*t)*np.minimum(1,np.minimum(t*150,(t[-1]-t)*150)) for p in labels],np.zeros(800)])
def spans(labels):
    return [{'phone':p,'start_ms':50+j*300,'end_ms':350+j*300,'stress':int(p in seq.VOWELS)} for j,p in enumerate(labels)]
def wav(x):
    f=io.BytesIO()
    with wave.open(f,'wb') as w:
        w.setparams((1,2,RATE,0,'NONE','not compressed'));w.writeframes(np.round(x*32767).astype('<i2').tobytes())
    return f.getvalue()
class Sequence(unittest.TestCase):
    def test_composition(self):
        pe=[];we=[]
        for i in range(5):
            split='train' if i<3 else 'test'
            for w,labels in WORDS.items():
                pe.extend((p,split,str(i),f,d) for p,f,d in seq.examples(signal(labels,i),spans(labels)))
                we.append((w,labels,split,str(i)))
        model=seq.fit(pe,we)
        self.assertEqual(model['status'],'research_model',model)
        self.assertEqual(model['calibrated_phones'],4)
        self.assertEqual(model['learned_words'],2)
        for phrase in ('ti ma','ma ma'):
            labels=[p for w in phrase.split() for p in WORDS[w]]
            r=seq.recognize(signal(labels,5),model,rec.segment)
            self.assertEqual(r['text'],phrase,r)
            self.assertEqual(len(r['segments'][0]['phones']),4)
            self.assertEqual(len(r['segments'][0]['syllables']),2)
            self.assertFalse(r['training_admitted'])
        r=seq.recognize(signal(['M','T'],5),model,rec.segment)
        self.assertEqual(r['status'],'needs_transcript',r)
        self.assertEqual([p['phone'] for p in r['segments'][0]['phones']],['M','T'])
        self.assertEqual(seq.recognize(signal(['UNKNOWN','UNKNOWN']),model,rec.segment)['status'],'needs_transcript')
        phone_only=seq.fit(pe,[])
        self.assertEqual(phone_only['status'],'research_model')
        self.assertEqual(seq.decode_region(signal(WORDS['ma']),phone_only)['status'],'unrecognized')
        self.assertIsNone(seq.lexical_decode(spans(WORDS['ma']),model['words']+[{'text':'homophone','phones':WORDS['ma']}]))
        with self.assertRaises(ValueError):seq.fit(pe+[('M','test','0',np.zeros(seq.DIMS),20)],we)
    def test_corpus(self):
        with tempfile.TemporaryDirectory() as d:
            c=core.Corpus(d,evidence='synthetic_fixture')
            for i in range(5):
                speaker='s'+str(i);c.enroll(speaker,'ht-native',True,'fixture','synthetic only')
                for w,labels in WORDS.items():
                    clip=c.upload(speaker,wav(signal(labels,i)),w)
                    self.assertEqual(clip['status'],'candidate',clip)
                    c.approve(clip['id'],'fixture',spans(labels),True)
            record=c.state['sequence_recognition']['ht-native']
            self.assertEqual(record['status'],'research_model',record)
            self.assertEqual(record['learned_words'],2)
            c.enroll('new','ht-native',True,'fixture','synthetic only')
            clip=c.upload('new',wav(signal(WORDS['ti']+WORDS['ma'],5)))
            self.assertEqual(clip['text'],'ti ma',clip)
            self.assertEqual(clip['recognition']['method'],'native_phoneme_sequence_v1')
            self.assertFalse(c.confirmed(clip));self.assertNotIn('admitted',clip)
            c.revoke('s0',True)
            self.assertFalse((Path(d)/'ht-native-sequence.json').exists())
            self.assertEqual(c.retry_recognition(clip['id'])['text'],'')
if __name__=='__main__':unittest.main()
