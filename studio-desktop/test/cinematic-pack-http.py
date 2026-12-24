"""Actual loopback service integration; never downloads or generates a mock PNG."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]


def main():
    with tempfile.TemporaryDirectory(prefix='ls-cinematic-http-') as d:
        env = dict(os.environ, HOME=d, XDG_DATA_HOME=d, XDG_CACHE_HOME=d, LIGHTEK_RENDER_QUEUE=str(Path(d)/'renders'))
        # Import the actual serving handler, exercising auth and routing without
        # kicking off unrelated production shelf indexing or runtime installers.
        code = ('import studio; from http.server import ThreadingHTTPServer; '
                's=ThreadingHTTPServer(("127.0.0.1",0),studio.StudioHandler); '
                'print(s.server_port,studio.TOKEN,flush=True);s.serve_forever()')
        proc = subprocess.Popen([sys.executable,'-c',code],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        try:
            port,token=proc.stdout.readline().split()
            url='http://127.0.0.1:'+port
            def post(path,body,auth=True):
                headers={'Content-Type':'application/json','Origin':url}
                if auth:headers['X-Studio-Token']=token
                req=urllib.request.Request(url+'/api/lii/'+path,json.dumps(body).encode(),headers)
                try:
                    with urllib.request.urlopen(req,timeout=20) as res:return res.status,json.load(res)
                except urllib.error.HTTPError as exc:return exc.code,json.load(exc)
            for route in ('cinematic','matte'):
                status,body=post(route,{'action':'status'});assert status==200 and body['ready'] is False,(status,body)
                assert post(route,{'action':'status'},False)[0]==403
                assert post(route,{'action':'install'})[0]==400
            status,body=post('generate',{'provider':'dreamshaper8-fp16','prompt':'local character','size':'256x320','steps':4,'seed':42})
            assert status==400 and 'not verified' in body['error'],(status,body)
            print('PASS authenticated cinematic/matte status; no-auth and missing consent rejected; unverified provider fails closed')
        finally:
            proc.terminate()
            try:proc.communicate(timeout=5)
            except subprocess.TimeoutExpired:proc.kill();proc.communicate()

if __name__=='__main__': main()
