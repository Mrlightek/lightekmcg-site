"""Exercise Kaiso authoring, pinned SQLite revisions and one-use local review grants."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import json
import os
import threading
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import studio

from lom import Engine
import lom_lci as lci
import lci_engines as engines
import lci_service as service


def denied(code,fn,*args):
    try:fn(*args)
    except ValueError as e:
        assert code in str(e),e
        return
    raise AssertionError('Expected '+code)


def test(folder,port):
    path=Path(folder)/'test.sqlite'
    db=Engine(path)
    rows=[e['instance'] for e in lci.SPEC['examples']]
    doc=dict(format='lightek.studio',version=1,title='Offline checks',duration=3,actors=[],lines=[],
             shots=[dict(id='master',target='both',focal=35)],lci=dict(schema=lci.VERSION,records=rows))
    original=db.action(dict(action='import',document=doc))['project']
    def call(action,**kw):
        return db.action(dict(action=action,project=original['id'],revision=1,**kw))
    source='''func LocalReview() {
        let source = LOM.project(project: "%s", commit: "%s")
        let review = source.lciReview(capability: .riskPrioritize)
        let result = review.output(title: "Asset review")
        return result
    }'''%(original['id'],original['head'])
    graph=call('syncKaiso',program=source)['graph']
    assert graph['nodes'][1]['params']==dict(capability='risk.prioritize')
    preview=call('previewProgram',mode='new',program=source)
    saved=call('applyProgram',mode='new',program=source,receipt=preview['receipt'])['project']
    project=saved['id']
    perm=engines.CAPS['risk.prioritize']['required_permission']
    def grant(actor,*perms):
        return service.issue(db,project,actor,perms,1800)
    user=grant('owner',perm,service.REQUEST,service.APPROVE)
    peer=grant('reviewer',service.APPROVE)
    auditor=grant('auditor',service.AUDIT,service.HALT)
    def rpc(key,op,rid=None,proj=project,rev=1,transport=studio.TOKEN):
        client=HTTPConnection('127.0.0.1',port,timeout=12)
        try:
            client.request('POST','/api/lom',json.dumps(dict(action='lciAuthorize',project=proj,
              revision=rev,operation=op,requestId=rid,credential=key)),headers={
              'Origin':f'http://127.0.0.1:{port}','X-Studio-Token':transport,'Content-Type':'application/json'})
            reply=client.getresponse()
            payload=json.loads(reply.read())
            if reply.status!=200:raise ValueError(payload['error'])
            return payload
        finally:client.close()
    denied('Open this tool',rpc,user,'request',None,project,1,'invalid')
    denied('PERMISSION_DENIED',rpc,'unknown','request')
    denied('PERMISSION_DENIED',rpc,user,'request',None,original['id'])
    denied('PERMISSION_DENIED',rpc,peer,'request')
    ticket=rpc(user,'request')['requestId']
    denied('SELF_APPROVAL_DENIED',rpc,user,'approve',ticket)
    denied('APPROVAL_REQUIRED',rpc,user,'run',ticket)
    rpc(peer,'approve',ticket)
    denied('CONFLICT',rpc,peer,'approve',ticket)
    def run(_):
        try:
            return db.action(dict(action='intelligenceRun',project=project,revision=1,grant=user,
                program='Nevaeh.lci.runApproved(requestId: "'+ticket+'")'))['result']
        except ValueError as e:
            assert 'APPROVAL_REQUIRED' in str(e)
    with ThreadPoolExecutor(2) as pool:
        results=[r for r in pool.map(run,range(2)) if r]
    assert len(results)==1
    decision=results[0]['review'][rows[4]['id']]
    assert decision['factors']['criticality']==rows[2]['criticality']
    assert results[0]['head']==saved['head']
    denied('APPROVAL_REQUIRED',rpc,user,'run',ticket)
    ticket=rpc(user,'request')['requestId']
    with patch('lci_service.time.time',return_value=service.time.time()+650):
        denied('STALE_PLAN',rpc,peer,'approve',ticket)
    rpc(peer,'approve',ticket)
    service.revoke(db,project,'reviewer')
    denied('PERMISSION_DENIED',rpc,peer,'approve',ticket)
    denied('APPROVAL_REQUIRED',rpc,user,'run',ticket)
    ticket=rpc(user,'request')['requestId']
    peer=grant('reviewer2',service.APPROVE)
    rpc(peer,'approve',ticket)
    snapshot=db.action(dict(action='open',project=project))['document']
    assert user not in json.dumps(snapshot)
    snapshot['title']='Updated'
    db.action(dict(action='commit',project=project,document=snapshot,revision=1))
    denied('STALE_PLAN',rpc,user,'run',ticket,project,2)
    all_reviews=grant('review-user',service.REQUEST,*{engines.CAPS[k]['required_permission'] for k in service.REVIEWS})
    for index,cap in enumerate(service.REVIEWS):
        draft=json.loads(json.dumps(graph))
        draft['nodes'][1]['params']['capability']=cap
        program=call('syncKaiso',graph=draft)['program']
        assert call('syncKaiso',program=program)['graph']==draft
        review=call('previewProgram',program=program,mode='new')['receipt']
        assert review
        snapshot['lciReview']=dict(capability=cap,settings={})
        current=db.action(dict(action='commit',project=project,document=snapshot,revision=index+2))['project']
        rev=current['revision']
        rid=rpc(all_reviews,'request',None,project,rev)['requestId']
        rpc(peer,'approve',rid,project,rev)
        payload=dict(action='intelligenceRun',project=project,revision=rev,grant=all_reviews,
                     program='Nevaeh.lci.runApproved(requestId: "'+rid+'")')
        client=HTTPConnection('127.0.0.1',port,timeout=12)
        try:
            client.request('POST','/api/nevaeh',json.dumps(dict(lom=payload)),headers={
              'Origin':f'http://127.0.0.1:{port}','X-Studio-Token':studio.TOKEN,'Content-Type':'application/json'})
            reply=client.getresponse()
            body=json.loads(reply.read())
            assert reply.status==200,body
            result=body['result']
        finally:client.close()
        assert result['capability']==cap and result['head']==current['head']
        if cap=='iot.assess_baseline':assert result['review'][rows[16]['id']]
        if cap=='crypto.assess_expiry':assert 'days_remaining' in result['review'][rows[17]['id']]
        if cap=='posture.auto_match_profiles':assert 'router' in result['review'][rows[2]['id']]
    print(len(service.REVIEWS),'Kaiso preview + HTTP approval and review cycles')
    rpc(auditor,'halt')
    denied('SCOPE_VIOLATION',rpc,user,'request',None,project,2)
    assert rpc(auditor,'audit')['verified']>=15
    with db.connect(True) as conn:
        assert not conn.execute('SELECT count(*) FROM lci_events WHERE instr(event,?)',(user,)).fetchone()[0]
        conn.execute("UPDATE lci_events SET event='{}' WHERE seq=1")
    denied('INTEGRITY_MISMATCH',rpc,auditor,'audit')
    print('Kaiso, LOM, re-open, authorization, approval, concurrent consumption, revocation, halt, audit passed')
    for cap in service.REVIEWS:
        data=engines.evaluate(cap,rows,{},1800000000)
        assert data==engines.evaluate(cap,rows,{},1800000000)
        json.dumps(data,allow_nan=False)
    for cap in engines.UNAVAILABLE:
        denied('UNSUPPORTED',service.validate_plan,dict(capability=cap,settings={}))
    assert len(service.REVIEWS)+len(service.SERVICES)+len(engines.UNAVAILABLE)==len(engines.CAPS)==75
    print(len(service.REVIEWS),'offline review paths smoke-tested,',len(engines.UNAVAILABLE),'unavailable paths rejected')


with TemporaryDirectory() as folder, patch.dict(os.environ,{'LIGHTEK_OBJECT_DB':str(Path(folder)/'test.sqlite')}):
    with ThreadingHTTPServer(('127.0.0.1',0),studio.StudioHandler) as server:
        thread=threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:test(folder,server.server_port)
        finally:
            server.shutdown()
            thread.join()
