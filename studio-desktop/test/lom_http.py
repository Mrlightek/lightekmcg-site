"""Isolated browser integration harness using the actual LOM service.

Not the complete native worker; no external generation or render dependencies.
"""
import argparse
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom

class Handler(SimpleHTTPRequestHandler):
    token="lom-integration-local"
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=str(Path(__file__).resolve().parents[1]/"web"),**kwargs)
    def reply(self,data,code=200):
        raw=json.dumps(data,ensure_ascii=False).encode()
        self.send_response(code);self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(raw)));self.end_headers();self.wfile.write(raw)
    def do_GET(self):
        if self.path=="/api/status":
            self.reply({"token":self.token,"lom":True,"lomProcedures":True,"ffmpeg":False,"blender":False,"rhubarb":False})
        else:super().do_GET()
    def do_POST(self):
        expected="127.0.0.1:"+str(self.server.server_port)
        if self.headers.get("Host")!=expected or self.headers.get("Origin")!="http://"+expected or self.headers.get("X-Studio-Token")!=self.token:
            return self.reply({"error":"Unauthorized"},403)
        if self.path not in ("/api/lom","/api/nevaeh"):return self.reply({})
        try:
            size=int(self.headers["Content-Length"])
            if not 0<=size<=100_000_000:raise ValueError("Invalid request size.")
            request=json.loads(self.rfile.read(size))
            if self.path=="/api/nevaeh":
                request=request.get("lom",{})
                if request.get("action") not in ("list","query","inspect","history","previewPatch","planProduction","previewGraph","previewProgram","previewRebase","readGraph"):
                    raise ValueError("Review object mutations using the Studio object transaction service.")
            self.reply(lom.act(request,self.server.database))
        except (ValueError,KeyError,TypeError) as e:self.reply({"error":str(e)},400)

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--database",required=True);p.add_argument("--port",type=int,default=18786);a=p.parse_args()
    server=ThreadingHTTPServer(("127.0.0.1",a.port),Handler);server.database=a.database
    server.serve_forever()
