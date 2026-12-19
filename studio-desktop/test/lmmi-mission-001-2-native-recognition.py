"""Synthetic spectral-pattern fixtures, not human speech or recognition accuracy evidence."""
import importlib.util
import io
from pathlib import Path
import tempfile
import unittest
import wave
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('corpus',ROOT/'scripts/lmmi-caribbean-corpus.py')
core=importlib.util.module_from_spec(spec);spec.loader.exec_module(core)
rec=core.module('lmmi-native-recognition.py')
RATE=16000

def pattern(label,i=0):
    # Distinct, repeatable time-varying frequency patterns; not phonetic recordings.
    t=np.arange(RATE//3)/RATE
    shift=1+i*.004
    seq={'left':[320,920,520],'right':[920,320,520],'unknown':[1300,1300,1300]}[label]
    clips=[.18*np.sin(2*np.pi*f*shift*t)*np.minimum(1,np.minimum(t*100,(t[-1]-t)*100)) for f in seq]
    return np.concatenate([np.zeros(800),*clips,np.zeros(800)])

def wav(x):
    out=io.BytesIO()
    with wave.open(out,'wb') as w:
        w.setparams((1,2,RATE,0,'NONE','not compressed'));w.writeframes(np.round(x*32767).astype('<i2').tobytes())
    return out.getvalue()

class Recognition(unittest.TestCase):
    def test_fit_and_reject(self):
        examples=[(label,'train' if i<3 else 'test',str(i),rec.signature(pattern(label,i)))
                  for label in ('left','right') for i in range(5)]
        m=rec.fit(examples)
        self.assertEqual(m['status'],'research_model',m)
        self.assertEqual(m['heldout_correct'],4)
        self.assertFalse(m['unknown_speech_validated'])
        for label in ('left','right'):
            r=rec.recognize(pattern(label,5),m)
            self.assertEqual(r['text'],label,r)
            self.assertFalse(r['training_admitted'])
        unknown=rec.recognize(pattern('unknown'),m)
        self.assertEqual(unknown['status'],'needs_transcript',unknown)
        joined=rec.recognize(np.concatenate([pattern('left',5),np.zeros(RATE//2),pattern('right',5)]),m)
        self.assertEqual(joined['text'],'left right',joined)
        self.assertEqual(len(joined['segments']),2)
        mixed=rec.recognize(np.concatenate([pattern('left',5),np.zeros(RATE//2),pattern('unknown')]),m)
        self.assertEqual(mixed['status'],'needs_transcript')
        self.assertEqual(mixed['text'],'')
        self.assertEqual(rec.recognize(np.zeros(RATE),m)['segments'],[])
        with self.assertRaises(ValueError):
            rec.fit(examples+[('left','test','0',rec.signature(pattern('left')))])
        self.assertEqual(rec.fit(examples[:5])['status'],'waiting')
        # Same pattern with contradictory labels must not be accepted.
        bad=[('left' if label=='right' else 'right',s,g,f) if g=='4' else (label,s,g,f)
             for label,s,g,f in examples]
        self.assertEqual(rec.fit(bad)['status'],'blocked')

    def test_auto_intake_and_revocation(self):
        with tempfile.TemporaryDirectory() as d:
            c=core.Corpus(d,evidence='synthetic_fixture')
            first=None
            for i in range(5):
                code='speaker-'+str(i)
                c.enroll(code,'en-TT',True,'fixture','synthetic only')
                for label in ('left','right'):
                    clip=c.upload(code,wav(pattern(label,i)))
                    self.assertEqual(clip['status'],'needs_transcript')
                    self.assertFalse(c.confirmed(clip))
                    if first is None:first=clip['id']
                    with self.assertRaises(ValueError):c.confirm_transcript(clip['id'],label,'fixture',False)
                    result=c.confirm_transcript(clip['id'],label,'fixture',True)
                if i==0:
                    queued=c.upload(code,wav(pattern('right',6)))
                    self.assertEqual(queued['status'],'needs_transcript')
                    queued_id=queued['id']
            self.assertEqual(c.state['clips'][queued_id]['text'],'right')
            self.assertFalse(c.confirmed(c.state['clips'][queued_id]))
            self.assertEqual(result['status'],'research_model',result)
            model=Path(d)/'en-TT-recognition.json'
            self.assertTrue(model.is_file())
            self.assertNotIn('speaker-0',model.read_text())
            c.enroll('new','en-TT',True,'fixture','synthetic only')
            clip=c.upload('new',wav(pattern('left',5)))
            self.assertEqual(clip['text'],'left',clip)
            self.assertEqual(clip['transcript_origin'],'machine_candidate')
            self.assertFalse(c.confirmed(clip))
            self.assertNotIn('admitted',clip)
            self.assertNotEqual(clip['status'],'reviewed')
            # Correct/revoke evidence: stale models disappear immediately.
            c.revoke('speaker-0',True)
            self.assertFalse(model.exists())
            self.assertEqual(c.state['recognition']['en-TT']['status'],'waiting')
            again=c.retry_recognition(clip['id'])
            self.assertEqual(again['status'],'needs_transcript')
            self.assertEqual(again['text'],'')
            # Neither unreviewed machine output nor transcript-only review enters synthesis.
            self.assertEqual(c.train('en-TT')['reviewed_clips'],0)

if __name__=='__main__':unittest.main()
