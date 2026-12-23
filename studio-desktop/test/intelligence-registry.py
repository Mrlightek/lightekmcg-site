"""Exercise the actual Studio and Nevaeh HTTP handlers on the concert database."""
import json
import os
from pathlib import Path
import sys
import tempfile
from threading import Thread
from urllib.request import Request, urlopen
from urllib.error import HTTPError

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import studio
from production_shelf import VERANDA
from lightek_intelligence.store import WorkflowStore

os.environ['LIGHTEK_OBJECT_DB'] = str(Path(sys.argv[1]).resolve())
project = next(k for k,v in VERANDA.items() if v=='remembered')


def call(action, api='nevaeh', token=studio.TOKEN, **params):
    data = dict(action=action, **params)
    if api=='nevaeh':
        data = {'lom':data}
    req = Request(base+'/api/'+api, json.dumps(data).encode(),
                  headers={'Origin':base, 'X-Studio-Token':token,'Content-Type':'application/json'})
    try:
        with urlopen(req, timeout=120) as response:
            return json.load(response)
    except HTTPError as error:
        error.add_note("Studio action "+action+": "+error.read().decode(errors="replace")[:800])
        raise


def reject(status=400, **params):
    try:
        call('intelligenceRun', **dict(pin, **params))
    except HTTPError as error:
        assert error.code==status, error
    else:
        raise AssertionError(params)


def portrait_source():
    root=Path(__file__).resolve().parents[1]
    doc=json.loads((root/"examples/Granny-Veranda.ltkstudio").read_text())
    doc["artistrySource"]=(root/"examples/Granny-Artistry.ltkcharacter").read_text()
    row=studio.lom.Engine().action(dict(action="import",document=doc))["project"]
    return dict(project=row["id"],revision=row["revision"])


def portrait_analysis(item, source_pin):
    result=call("intelligenceRun",**source_pin,program=item["program"],version=item["digest"])["result"]
    agent=result["pack"]["ext"]["studio.lightek:agent"]
    assert agent["record_class"]=="fictional"
    assert agent["ext"]["studio.lightek:portraitBrief"]["name"]=="Granny"
    assert result["pack"]["handoff"]=="LMMI"
    assert call("intelligenceHistory",**source_pin)["runs"]
    return result


with tempfile.TemporaryDirectory() as tmp, studio.ThreadingHTTPServer(('127.0.0.1',0),studio.StudioHandler) as server:
    os.environ['LIGHTEK_WORKFLOW_STORE'] = tmp+'/workflow.sqlite3'
    with WorkflowStore(os.environ['LIGHTEK_WORKFLOW_STORE']) as store:
        head = store.main()['commit']
    base = 'http://127.0.0.1:'+str(server.server_port)
    Thread(target=server.serve_forever,daemon=True).start()
    if "--portrait-only" in sys.argv:
        item=next(i for i in call("intelligenceCatalog")["capabilities"] if i["selector"]=="lbi.buildContextPack")
        invalid=json.loads((Path(__file__).resolve().parents[1]/"examples/Granny-Veranda.ltkstudio").read_text())
        invalid.pop("portraitBrief")
        invalid["title"]="No portrait brief"
        row=studio.lom.Engine().action(dict(action="import",document=invalid))["project"]
        pin=dict(project=row["id"],revision=row["revision"])
        reject(program=item["program"])
        portrait_analysis(item,portrait_source())
        server.shutdown()
        print("Studio HTTP portrait dependency rejection and valid LBI → LMMI handoff passed")
        sys.exit(0)
    row = studio.lom.Engine().action(dict(action='openOriginal', id=project))['project']
    pin = dict(project=project, revision=row['revision'])
    items = call('intelligenceCatalog')['capabilities']
    assert items == call('kaisoHelp',api='lom')['intelligences']
    site = [i for i in items if i['scope']=='authenticatedSite']
    assert len(site)==24
    os.environ.pop('LIGHTEK_STUDIO_SITE_SESSION',None)
    for item in site:
        reject(program=item['program'])
    items = [i for i in items if i['scope']=='localAnalysis']
    before = len(call('intelligenceHistory',**pin)['runs'])
    answers = {}
    concert_calls=0
    for item in items:
        if item["selector"]=="lbi.buildContextPack":
            # This function consumes a fictional portrait brief, not a concert timeline.
            reject(program=item["program"])
            answers[item["selector"]]=portrait_analysis(item,portrait_source())
        else:
            answer = call('intelligenceRun',**pin,program=item['program'],version=item['digest'])
            answers[item['selector']] = answer['result']
            concert_calls+=1
    assert len(answers['lci.capabilities']['operations'])==75
    for name in ('vocal','acoustic','musical','visual','production'):
        assert answers['lmmi.'+name]['bindings']
    assert answers['li.workflow']['commit']==head
    assert answers['nevaeh.scenario']==dict(adCents=4000,closing=48000)
    assert answers['lsi.energy']['wattHours']==.075
    assert answers['lrsi.compare']['speedup']>1
    assert answers['lti.gcd']==dict(divisor=80)
    production = answers['nevaeh.production']
    assert 'Granny' in production['lom.cast']['actors'], production['lom.cast']
    assert production['lmmi.inspect']['nodes']>0
    assert production['lmmi.review']==answers['lmmi.review']
    if '--encoded' in sys.argv:
        assert production['lmmi.review']['technical']['status']=='technicalPass'
        assert answers['li.evidence']['observations'][0]['job']==production['lmmi.review']['job']
    assert not production['lmmi.review']['releaseApproved']
    assert call('intelligenceRun',api='lom',**pin,selector='lti.gcd',arguments=dict(a=48,b=18))['result']=={'divisor':6}
    reject(403, token='invalid')
    reject(selector='lci.authorize')
    reject(selector='li.workflow',revision=0)
    reject(selector='li.workflow',version='stale')
    reject(program='Nevaeh.lti.gcd(a: true, b: 5)')
    reject(program='Nevaeh.lti.gcd(a: 2, a: 4, b: 5)')
    reject(program='Nevaeh.li.workflow() extra')
    reject(program='Nevaeh.li.workflow()',selector='li.workflow')
    runs = call('intelligenceHistory',**pin)['runs']
    assert len(runs)==min(50,before+concert_calls+1)
    assert runs[0]['source']==row['head']
    server.shutdown()
    print('Studio, Kaiso and Nevaeh registry passed',len(items),'calls and rejection checks')
