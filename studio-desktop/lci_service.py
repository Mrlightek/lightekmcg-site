"""Project-scoped, offline capability reviews. Provisioning is never an RPC."""
import argparse
import hashlib
import json
import os
import secrets
import time

from lci_engines import CAPS, LOCAL, evaluate
from lci_policy import canonical, permission
from lom_lci import SPEC, SHA, require, validate

DDL="""
CREATE TABLE IF NOT EXISTS lci_grants(
 digest TEXT PRIMARY KEY, project TEXT NOT NULL, actor TEXT NOT NULL,
 permissions TEXT NOT NULL, expires INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS lci_requests(
 id TEXT PRIMARY KEY, project TEXT NOT NULL, head TEXT NOT NULL, revision INTEGER NOT NULL,
 author TEXT NOT NULL, operation TEXT NOT NULL, expires INTEGER NOT NULL, state TEXT NOT NULL,
 reviewer TEXT, result_digest TEXT);
CREATE TABLE IF NOT EXISTS lci_halts(project TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS lci_events(
 seq INTEGER PRIMARY KEY, project TEXT NOT NULL, event TEXT NOT NULL, digest TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS lci_event_project ON lci_events(project,seq);
CREATE TABLE IF NOT EXISTS lci_heads(project TEXT PRIMARY KEY, seq INTEGER, digest TEXT);
"""
PERMISSIONS={x['id'] for x in SPEC['permission_registry']}
APPROVE='lci.perm.governance.approve'
HALT='lci.perm.governance.halt'
REQUEST='lci.perm.governance.request_approval'
AUDIT='lci.perm.governance.audit_read'
SERVICES={'governance.request_approval','governance.verify_audit_chain'}
REVIEWS=sorted(set(LOCAL)-SERVICES)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def event(db,project,actor,action,outcome,request,now):
    row=db.execute('SELECT digest FROM lci_heads WHERE project=?',(project,)).fetchone()
    data=dict(project=project,actor=actor,action=action,outcome=outcome,request=request,
              previous=row[0] if row else None,at=now)
    raw=canonical(data)
    h=digest(raw)
    seq=db.execute('INSERT INTO lci_events(project,event,digest) VALUES(?,?,?)',
                   (project,raw.decode(),h)).lastrowid
    db.execute('INSERT OR REPLACE INTO lci_heads VALUES(?,?,?)',(project,seq,h))


def verify(db,project):
    previous=seq=None
    count=0
    for seq,raw,h in db.execute('SELECT seq,event,digest FROM lci_events WHERE project=? ORDER BY seq',(project,)):
        require(digest(raw.encode())==h and json.loads(raw)['previous']==previous and json.loads(raw)['project']==project,
                str(seq),'INTEGRITY_MISMATCH')
        previous=h
        count+=1
    head=db.execute('SELECT seq,digest FROM lci_heads WHERE project=?',(project,)).fetchone()
    require(head and tuple(head)==(seq,previous),'Audit head','INTEGRITY_MISMATCH')
    return dict(verified=count)


def issue(engine,project,actor,permissions,ttl):
    require(actor.strip() and len(actor)<=100 and permissions and set(permissions)<=PERMISSIONS and
            type(ttl)==int and 0<ttl<=86400,'Invalid local grant')
    token=secrets.token_urlsafe(32)
    now=int(time.time())
    with engine.connect(True) as db:
        engine.project(db,project)
        db.execute('INSERT INTO lci_grants VALUES(?,?,?,?,?,0)',
                   (digest(token.encode()),project,actor,json.dumps(sorted(permissions)),now+ttl))
        event(db,project,actor,'provision','issued',None,now)
    return token


def revoke(engine,project,actor):
    with engine.connect(True) as db:
        db.execute('UPDATE lci_grants SET revoked=1 WHERE project=? AND actor=?',(project,actor))
        db.execute("UPDATE lci_requests SET state='cancelled' WHERE project=? AND state IN ('pending','approved') AND (author=? OR reviewer=?)",
                   (project,actor,actor))
        event(db,project,actor,'revoke','revoked',None,int(time.time()))


def validate_plan(plan):
    require(type(plan)==dict and set(plan)=={'capability','settings'} and plan['capability'] in REVIEWS,
            'This capability has no local review adapter','UNSUPPORTED')
    settings=plan['settings']
    require(type(settings)==dict and settings.keys()<={'profile','max_idle_seconds','max_local_admins',
            'min_hsts_seconds','max_test_age_days','max_privileged_accounts'},'Invalid settings')
    for k,v in settings.items():
        if k=='profile':require(v in [p['profile_key'] for p in SPEC['profiles']],'Unknown profile')
        else:require(type(v)==int and 0<=v<=2147483647,k)
    return plan


def authenticated_grant(db, project, token, now):
    """Existing local LCI credential and audit gate, also used by preflight.

    Returns identity and held permissions only, never execution authority.
    Operation-specific checks remain in handle().
    """
    require(type(token)==str and 0 < len(token)<=128,
            'Credential unavailable','PERMISSION_DENIED')
    row=db.execute('SELECT actor,permissions,expires FROM lci_grants WHERE digest=? AND project=? AND revoked=0 AND expires>?',
                   (digest(token.encode()),project,now)).fetchone()
    require(row,'Credential unavailable','PERMISSION_DENIED')
    verify(db,project)
    return dict(actor=row[0],permissions=json.loads(row[1]),expires=row[2])


def handle(engine,request):
    """One writer transaction closes grant, approval and revision races."""
    project=request.get('project')
    op=request.get('operation')
    token=request.get('credential')
    rid=request.get('requestId')
    require(type(project)==str and type(op)==str and type(token)==str and len(token)<=128 and
            (rid is None or type(rid)==str and len(rid)==32),'Invalid request')
    actor=None
    error=None
    with engine.connect(True) as db:
        now=int(time.time())
        row=engine.project(db,project)
        try:
            grant=authenticated_grant(db,project,token,now)
            actor=grant['actor']
            held=grant['permissions']
            if op=='audit':
                permission(held,AUDIT)
                result=verify(db,project)
            elif op=='halt':
                permission(held,HALT)
                db.execute('INSERT OR IGNORE INTO lci_halts VALUES(?)',(project,))
                db.execute("UPDATE lci_requests SET state='cancelled' WHERE project=? AND state IN ('pending','approved')",(project,))
                result=dict(state='halted')
            else:
                require(not db.execute('SELECT 1 FROM lci_halts WHERE project=?',(project,)).fetchone(),'Halted','SCOPE_VIOLATION')
                engine.expected(row,request.get('revision'))
                doc=engine.materialize(db,row)
                plan=validate_plan(doc.get('lciReview'))
                cap=plan['capability']
                required=CAPS[cap]['required_permission']
                operation=digest(canonical([plan,SHA,row['head'],row['revision']]))
                if op=='request':
                    permission(held,REQUEST)
                    permission(held,required)
                    rid=secrets.token_hex(16)
                    db.execute("INSERT INTO lci_requests VALUES(?,?,?,?,?,?,?,'pending',NULL,NULL)",
                               (rid,project,row['head'],row['revision'],actor,operation,min(now+600,grant['expires'])))
                    result=dict(state='pending',requestId=rid,capability=cap)
                else:
                    req=db.execute('SELECT * FROM lci_requests WHERE project=? AND id=?',(project,rid)).fetchone()
                    require(req and req['operation']==operation and req['expires']>now,'Expired or changed request','STALE_PLAN')
                    if op=='approve':
                        permission(held,APPROVE)
                        require(actor!=req['author'],'Separate reviewer required','SELF_APPROVAL_DENIED')
                        require(req['state']=='pending','Already decided','CONFLICT')
                        db.execute("UPDATE lci_requests SET state='approved',reviewer=?,expires=? WHERE id=?",
                                   (actor,min(req['expires'],grant['expires']),rid))
                        result=dict(state='approved',requestId=rid,capability=cap)
                    else:
                        require(op=='run','Unknown operation')
                        permission(held,required)
                        require(req['author']==actor and req['state']=='approved','Approval required','APPROVAL_REQUIRED')
                        group=doc.get('lci')
                        validate(group)
                        result=dict(capability=cap,head=row['head'],requestId=rid,mode='saved records only',
                                    review=evaluate(cap,group['records'],plan['settings'],now))
                        db.execute("UPDATE lci_requests SET state='consumed',result_digest=? WHERE id=?",
                                   (digest(canonical(result)),rid))
        except (ValueError,KeyError,TypeError,OverflowError) as exc:
            error=exc if isinstance(exc,ValueError) and str(exc).startswith('LCI_E_') else ValueError('LCI_E_VALIDATION_FAILED Invalid review or stale revision')
        if error and 'INTEGRITY_MISMATCH' in str(error):raise error
        event(db,project,actor,op if op in ('request','approve','run','audit','halt') else 'invalid',
              'denied' if error else 'allowed',rid,now)
    if error:raise error
    return result


if __name__=='__main__':
    from lom import Engine
    parser=argparse.ArgumentParser(description='Offline administrator for the current Studio database')
    parser.add_argument('command',choices=['issue','revoke','resume'])
    parser.add_argument('project')
    parser.add_argument('--actor',required=True)
    parser.add_argument('--permission',action='append')
    parser.add_argument('--ttl',type=int,default=900)
    parser.add_argument('--output')
    a=parser.parse_args()
    engine=Engine()
    if a.command=='issue':
        if not a.output:parser.error('Provide a new private credential filename')
        with os.fdopen(os.open(a.output,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600),'w') as f:
            f.write(issue(engine,a.project,a.actor,a.permission,a.ttl))
    elif a.command=='revoke':revoke(engine,a.project,a.actor)
    else:
        with engine.connect(True) as db:
            verify(db,a.project)
            db.execute('DELETE FROM lci_halts WHERE project=?',(a.project,))
            event(db,a.project,a.actor,'resume','resumed',None,int(time.time()))

