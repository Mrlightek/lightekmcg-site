#!/usr/bin/env python3
"""Owner-local Lightek corpus interface; no remote listener or external inference."""
import argparse
import base64
import fcntl
from http.server import BaseHTTPRequestHandler, HTTPServer
import importlib.util
import json
from pathlib import Path
import re
import secrets
import sys
import wave
import subprocess

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('corpus',HERE/'lmmi-caribbean-corpus.py')
core=importlib.util.module_from_spec(spec);spec.loader.exec_module(core)

def handler_for(corpus,token):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args): pass
        def respond(self,status,data,mime='application/json'):
            if not isinstance(data,bytes):data=json.dumps(data,ensure_ascii=False).encode()
            self.send_response(status);self.send_header('Content-Type',mime)
            self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store')
            self.send_header('X-Content-Type-Options','nosniff');self.send_header('Referrer-Policy','no-referrer')
            self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'nonce-"+token+"'; style-src 'nonce-"+token+"'; connect-src 'self'; media-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
            self.end_headers();self.wfile.write(data)
        def local(self):
            return self.headers.get('Host')==f'127.0.0.1:{self.server.server_port}'
        def authorized(self):
            return self.local() and secrets.compare_digest(self.headers.get('X-Lightek-Token',''),token)
        def do_GET(self):
            if not self.local():return self.respond(403,{'error':'Local host required'})
            if self.path=='/':
                page=(HERE/'lmmi-voice-corpus.html').read_text().replace('__SESSION_TOKEN__',token)
                return self.respond(200,page.encode(),'text/html; charset=utf-8')
            if not self.authorized():return self.respond(403,{'error':'Local session required'})
            if self.path=='/state':
                # Consent record references and reviewer details stay in private registry.
                state=corpus.state
                return self.respond(200,{'speakers':{k:{'language':v['language'],'profiles':v.get('profiles',[v['language']]),'split':v['split']} for k,v in state['speakers'].items()},
                  'clips':[{k:v for k,v in c.items() if k not in ('admitted','review','path')} for c in state['clips'].values()],
                  'training':state['training'],'recognition':state['recognition'],'sequence_recognition':state['sequence_recognition'],
                  'conversations':[corpus.conversation_view(c) for c in state['conversations'].values()],
                  'conversation_learning':corpus.conversation_learning()})
            m=re.fullmatch(r'/audio/([a-f0-9]{32})',self.path)
            if m and (m[1] in corpus.state['clips'] or m[1] in corpus.state['conversations']):
                c=corpus.state['clips'].get(m[1]) or corpus.state['conversations'][m[1]];data=(corpus.root/c['path']).read_bytes()
                if core.sha(data)!=c['sha256']:return self.respond(409,{'error':'Audio integrity check failed'})
                return self.respond(200,data,'audio/wav')
            m=re.fullmatch(r'/audition/([a-f0-9]{32})/(male|female)\.wav(\.candidate\.wav)?',self.path)
            if m:
                folder=corpus.root/'auditions'/m[1]
                p=folder/(m[2]+'.wav'+(m[3] or ''))
                if m[3]:
                    try:
                        if not core.audition_diagnosis(folder,m[2])['candidate']:
                            return self.respond(404,{'error':'No signal candidate'})
                    except (OSError,ValueError,KeyError,TypeError):
                        return self.respond(409,{'error':'Signal candidate integrity check failed'})
                if p.is_file():return self.respond(200,p.read_bytes(),'audio/wav')
            return self.respond(404,{'error':'Not found'})
        def do_POST(self):
            if not self.authorized() or self.headers.get('Origin')!=f'http://127.0.0.1:{self.server.server_port}':
                return self.respond(403,{'error':'Local session required'})
            try:
                n=int(self.headers.get('Content-Length','0'))
                if not 0<n<=17_000_000 or self.headers.get_content_type()!='application/json':
                    raise ValueError('Invalid or oversized upload')
                d=json.loads(self.rfile.read(n))
                if not isinstance(d,dict):raise ValueError('Invalid request')
                if self.path=='/enroll':result=corpus.enroll(d['code'],d['language'],d['consent'],d['reviewer'],d['reference'])
                elif self.path=='/upload':result=corpus.upload(d['speaker'],base64.b64decode(d['audio'],validate=True),d.get('text',''),d.get('suffix','.wav'),d.get('language'))
                elif self.path=='/conversation-upload':result=corpus.upload_conversation(d['participants'],base64.b64decode(d['audio'],validate=True),d.get('suffix','.wav'),d['confirmed'])
                elif self.path=='/conversation-analyze':result=corpus.analyze_conversation(d['id'])
                elif self.path=='/conversation-review-turn':result=corpus.admit_turn(d['id'],d['speaker'],d['language'],d['start_ms'],d['end_ms'],d['text'],d['reviewer'],d['confirmed'])
                elif self.path=='/recognize':result=corpus.retry_recognition(d['id'])
                elif self.path=='/confirm-transcript':result=corpus.confirm_transcript(d['id'],d['text'],d['reviewer'],d['confirmed'])
                elif self.path=='/train-recognition':result=corpus.train_recognition(d['language'])
                elif self.path=='/revoke':result=corpus.revoke(d['speaker'],d['confirmed'])
                elif self.path=='/align':result=corpus.align(d['id'],d['text'])
                elif self.path=='/approve':result=corpus.approve(d['id'],d['reviewer'],d['phones'],d['confirmed'])
                elif self.path=='/train':result=corpus.train(d['language'])
                elif self.path=='/audition':result=corpus.audition(d['language'],d['text'],d.get('second_language'),d.get('second_text'))
                else:return self.respond(404,{'error':'Not found'})
                return self.respond(200,result)
            except (ValueError,KeyError,TypeError,EOFError,wave.Error,OSError,subprocess.SubprocessError) as e:
                return self.respond(400,{'error':str(e)[:500]})
    return Handler

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--corpus',type=Path,default=Path.home()/'Library'/'Application Support'/'Lightek'/'VoiceCorpus')
    p.add_argument('--port',type=int,default=8765)
    a=p.parse_args()
    a.corpus.mkdir(parents=True,exist_ok=True,mode=0o700)
    with (a.corpus/'.lock').open('a') as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except OSError:sys.exit('Corpus already open by another process')
        corpus=core.Corpus(a.corpus);token=secrets.token_hex(24)
        server=HTTPServer(('127.0.0.1',a.port),handler_for(corpus,token))
        print(f'Lightek Voice Corpus: http://127.0.0.1:{server.server_port}',flush=True)
        try:server.serve_forever()
        except KeyboardInterrupt:pass
        finally:server.server_close()


