"""Connect the actual Studio HTTPS client to the in-transaction Rails integration session."""
from http.server import HTTPServer, BaseHTTPRequestHandler
import json
import os
from pathlib import Path
import ssl
import subprocess
import sys
import tempfile
import threading

from lom import Engine


class Relay(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        assert self.path=='/api/nevaeh/execute'
        assert self.headers['Cookie']=='test=local' and self.headers['X-CSRF-Token']=='test-csrf'
        assert self.headers['Origin']==origin
        data=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        print(json.dumps(data),flush=True)
        raw=sys.stdin.buffer.readline()
        assert raw
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(raw)


with tempfile.TemporaryDirectory() as tmp, HTTPServer(('127.0.0.1',0),Relay) as server:
    root=Path(tmp)
    cert=str(root/'cert.pem')
    key=str(root/'key.pem')
    subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost',
                    '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],check=True,stderr=subprocess.DEVNULL)
    context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert,key)
    server.socket=context.wrap_socket(server.socket,server_side=True)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    origin='https://127.0.0.1:'+str(server.server_port)
    os.environ['SSL_CERT_FILE']=cert
    config=root/'session'
    config.touch(mode=0o600)
    config.write_text(json.dumps(dict(origin=origin,cookie='test=local',csrf='test-csrf')))
    os.environ['LIGHTEK_STUDIO_SITE_SESSION']=str(config)
    engine=Engine(root/'site.sqlite')
    doc=dict(format='lightek.studio',version=1,actors=[],lines=[],duration=6,shots=[dict(id='camera',target='both',focal=50)])
    row=engine.action(dict(action='import',document=doc))['project']
    answers={}
    for entry in engine.action(dict(action='kaisoHelp'))['intelligences']:
        if entry['scope']!='authenticatedSite':
            continue
        assert entry['connection']=='configured'
        expr=entry['program'].replace('YOUR_CLIENT_UUID',sys.argv[1])
        result=engine.action(dict(action='intelligenceRun',project=row['id'],revision=row['revision'],
                                  program=expr,version=entry['digest']))
        answers[result['selector']]=result['result']
    assert len(answers)==24
    assert answers['lsi.optics']['near_focus_m']<3
    assert answers['lsi.acoustics']['room_volume_m3']==72
    assert answers['lsi.kinematics']['wrist_y_m']==.25
    assert answers['lsi.lighting']['average_illuminance_lux']>0
    assert 'python' in answers['lti.languages']
    assert 'community_events' in answers['lmi.channels']
    assert not answers['lmi.experiment']['causal_claim_justified']
    assert answers['lmi.brief']['requires_verification']
    assert float(answers['lfi.reserves']['emergency_reserve_gap'])==250
    assert len(answers['discovery.decompose'])==3
    assert answers['discovery.compare']['status']=='unverified_evidence_held'
    assert answers['nerdGang.coverage']['gaps'][0]['skill']=='voice'
    assert answers['lti.optimizeGcd']['gcd']==6
    assert answers['lsi.power']['daily_energy_wh']==600
    assert float(answers['lmi.adEconomics']['net_margin_contribution_usd'])==100
    assert float(answers['lfi.forecast']['ending_cash'])==2200
    assert not answers['lfi.participation']['funded_reward']
    assert answers['lrsi.evaluateGcd']['trial']['verified']
    assert float(answers['li.solve']['value'])==6
    assert answers['nerdGang.inventory']['status']=='inventory_only'
    assert answers['brain.profile']['ultimate_origin']=='Allah'
    assert answers['brain.experience']['source']=='nevaeh_os_actions'
    assert answers['brain.catalog']
    assert float(answers['brain.operatingPlan']['finance']['ending_cash'])==2339.2
    server.shutdown()
