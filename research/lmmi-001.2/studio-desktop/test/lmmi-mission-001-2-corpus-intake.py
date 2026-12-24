"""Synthetic integration only. No human speech or naturalness claim."""
import hashlib
from http.client import HTTPConnection
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import threading
import unittest
import wave
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
def load(name):
    s=importlib.util.spec_from_file_location(name,ROOT/'scripts'/name)
    m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
core=load('lmmi-caribbean-corpus.py')
server=load('lmmi-voice-corpus-server.py')

def tone(i=0,stereo=False):
    rate=24000;t=np.arange(19200)/rate
    f0=(125+i*9)*2**((2*(1-2*t/.8))/12)
    phase=2*np.pi*np.cumsum(f0)/rate
    y=.1*(np.sin(phase)+.15*np.sin(3*phase))
    pcm=np.round(y*32767).astype('<i2')
    if stereo:pcm=np.column_stack((pcm,pcm))
    out=io.BytesIO()
    with wave.open(out,'wb') as w:
        w.setparams((2 if stereo else 1,2,rate,0,'NONE','not compressed'));w.writeframes(pcm.tobytes())
    return out.getvalue()

class Intake(unittest.TestCase):
    def test_complete_flow(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            c=core.Corpus(root,evidence='synthetic_fixture')
            with self.assertRaises(ValueError):c.enroll('fixture','ht-native',False,'test','test')
            with self.assertRaises(ValueError):c.upload('missing',tone(),'Bonjou')
            for i in range(4):
                speaker=f'fixture-{i}'
                c.enroll(speaker,'ht-native',True,'test','synthetic fixture only')
                clip=c.upload(speaker,tone(i,True),'Ay')
                self.assertEqual(clip['status'],'candidate',clip.get('proposal'))
                self.assertEqual(clip['quality']['seconds'],.8)
                with self.assertRaises(ValueError):c.upload(speaker,tone(i),'Ay')
                with self.assertRaises(ValueError):c.approve(clip['id'],'test',[],False)
                # Explicit artificial boundaries for fixture, not human phonetic evidence.
                phones=[{'phone':'AOPEN','start_ms':0,'end_ms':400,'stress':1},
                        {'phone':'IBASE','start_ms':400,'end_ms':800,'stress':0}]
                result=c.approve(clip['id'],'test',phones,True)
                self.assertEqual(result['status'],'waiting' if i<3 else 'research_model',result)
            self.assertEqual(result['train_speakers'],3);self.assertEqual(result['heldout_speakers'],1)
            model=json.loads((root/'ht-native-model.json').read_text())
            self.assertEqual(model['evidence'],'synthetic_fixture')
            self.assertNotIn('speaker_group',json.dumps(model));self.assertNotIn('fixture-0',json.dumps(model))
            with self.assertRaises(ValueError):c.audition('ht-native','Ay')
            # Render CLI must reject a fixture even through this new intake workflow.
            with self.assertRaises(Exception):c.audition('ht-native','Bonjou')
            self.assertEqual(c.revoke('fixture-1',True)['status'],'removed')
            self.assertFalse((root/'ht-native-model.json').exists())
            self.assertEqual(c.state['training']['ht-native']['status'],'stale')
            self.assertEqual(len(c.state['clips']),3)
            self.assertEqual(len(list((root/'audio').glob('*.wav'))),3)
            with self.assertRaises(ValueError):core.Corpus(root) # fixture cannot reopen as human corpus
    def test_http_boundary(self):
        with tempfile.TemporaryDirectory() as td:
            c=core.Corpus(td,evidence='synthetic_fixture')
            http=server.HTTPServer(('127.0.0.1',0),server.handler_for(c,'test-token'))
            worker=threading.Thread(target=http.serve_forever,daemon=True);worker.start()
            url=f'http://127.0.0.1:{http.server_port}'
            try:
                def req(method,path,headers={},body=None):
                    conn=HTTPConnection('127.0.0.1',http.server_port,timeout=5)
                    conn.request(method,path,body,headers);response=conn.getresponse();data=response.read();status=response.status;conn.close();return status,data
                self.assertEqual(req('GET','/state')[0],403)
                self.assertEqual(req('GET','/',{'Host':'evil.test'})[0],403)
                self.assertEqual(req('GET','/')[0],200)
                self.assertEqual(req('GET','/state',{'X-Lightek-Token':'test-token'})[0],200)
                h={'X-Lightek-Token':'test-token','Content-Type':'application/json','Origin':'http://evil.test'}
                self.assertEqual(req('POST','/train',h,'{"language":"ht-native"}')[0],403)
                h['Origin']=url
                self.assertEqual(req('POST','/train',h,'{"language":"ht-native"}')[0],200)
            finally:http.shutdown();http.server_close();worker.join()
if __name__=='__main__':unittest.main()
