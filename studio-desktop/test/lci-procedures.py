"""Offline contract tests. Each test name maps to one supplied procedural ID."""
import hmac
import unittest
from copy import deepcopy
from lom_procedure import language_help
import lci_policy as p
import lom_lci as l

EX={x['id']:x['instance'] for x in l.SPEC['examples']}
PLAN=dict(requested_by='X',revision=3,action_class=p.STANDARD,valid_until=5,snapshot_ref='old',precondition='ok')
CASES={c['id']:c for c in l.SPEC['acceptance_tests']['procedural_tests']}


class Tests(unittest.TestCase):
    def setUp(self):
        self.scope=p.Scope(['10.20.0.0/16'],['10.20.99.0/24'],0,5)
        self.plan=p.approve(PLAN,'Y')

    def denied(self,code,fn,*args):
        with self.assertRaisesRegex(ValueError,'^LCI_E_'+code+' '):fn(*args)

    def test_SCOPE_001(self):
        dispatched=[]
        with self.assertRaisesRegex(ValueError,'SCOPE_VIOLATION'):
            self.scope.checkpoint('10.20.99.5',2)
            dispatched.append('would dispatch')
        self.assertFalse(dispatched)
        self.assertEqual(self.scope.audit.entries[-1]['event']['outcome'],'denied')

    def test_SCOPE_002(self):
        self.denied('SCOPE_VIOLATION',self.scope.checkpoint,'10.20.1.2',6)

    def test_SCOPE_003(self):
        self.scope.checkpoint('10.20.1.2',1)
        self.scope.halt()
        self.denied('SCOPE_VIOLATION',self.scope.checkpoint,'10.20.1.2',2)
        self.assertEqual(self.scope.audit.entries[1]['event']['outcome'],'decision')

    def test_AUTH_001(self):
        self.denied('SELF_APPROVAL_DENIED',p.approve,PLAN,'X')

    def test_AUTH_002(self):
        plan=p.approve(dict(PLAN,action_class='change_irreversible'),'Y')
        self.denied('APPROVAL_REQUIRED',p.approved,p.approve(plan,'Y'))
        p.approved(p.approve(plan,'Z'))

    def test_AUTH_003(self):
        p.approved(self.plan)
        self.denied('APPROVAL_REQUIRED',p.approved,dict(self.plan,revision=4,actions=['new']))

    def test_AUTH_004(self):
        self.denied('PERMISSION_DENIED',p.permission,{'lci.perm.network.read'},'lci.perm.ir.forensic_handle')

    def test_AUTH_005(self):
        held={x['id'] for x in l.SPEC['permission_registry']}
        self.denied('PERMISSION_DENIED',p.permission,held,next(iter(held)),'key_bytes')
        for t in l.TYPES.values():
            for f in t['functions']:self.assertNotIn(f['returns'],('bytes','key_bytes','private_key'))

    def test_EPI_001(self):
        self.denied('VALIDATION_FAILED',l.validate_record,dict(EX['ex-router'],evidence_refs=[]))

    def test_EPI_002(self):
        self.denied('VALIDATION_FAILED',p.evidence,dict(type='lci.core.Assertion',epistemic_state='inferred',confidence={'band':'high'}))

    def test_EPI_003(self):
        self.denied('INVALID_TRANSITION',p.transition,'inferred','verified')

    def test_EPI_004(self):
        self.denied('STALE_PLAN',p.preflight,self.plan,6,lambda:'ok')

    def test_EPI_005(self):
        self.denied('VALIDATION_FAILED',l.validate_record,dict(band='high',basis='analyst_judgment',numeric_value=.8),'lci.core.Confidence')

    def test_EPI_006(self):
        samples=[dict(independence_group=i,band=b) for i,b in enumerate(['high','low'])]
        self.assertEqual(p.corroborate(samples)['band'],'low')

    def test_EPI_007(self):
        self.assertEqual(p.absence(1,3,10),dict(epistemic_state='unresolved',coverage_gap=True))

    def test_EPI_008(self):
        a=dict(independence_group='one',band='moderate')
        self.assertEqual(p.corroborate([a]),p.corroborate([a,a.copy()]))

    def test_COR_001(self):
        f=p.component_match((1,2),(1,0),(1,3))
        self.assertEqual((f['epistemic_state'],f['confidence']),('inferred','moderate'))
        self.assertIn('backport',f['uncertainty'])
        self.assertIsNone(p.component_match((1,3),(1,0),(1,3)))

    def test_COR_002(self):
        self.assertEqual(p.reconcile({'hostname':'x'},{'hostname':'x'}),
                         dict(merge=False,relation='same_as',epistemic_state='inferred',band='low'))

    def test_COR_003(self):
        r=p.exposure(dict(seen=True,vantage='external',evidence_refs=['log']))
        self.assertEqual((r['epistemic_state'],r['vantage']),('observed','external'))

    def test_PRI_001(self):
        factors=dict(kev_listed=True,reachable_possible=True,internet_facing=True,criticality='high')
        r=p.priority(factors)
        self.assertEqual((r['tier'],r['factors']),('p1_urgent',factors))

    def test_PRI_002(self):
        r=p.priority(dict(cvss_base_score=10))
        self.assertTrue(r['tier']=='p3_scheduled' and r['uncertainty'])

    def test_PRI_003(self):
        r=p.priority({})
        self.denied('VALIDATION_FAILED',p.override,r,'p1_urgent','')
        self.assertEqual(p.override(r,'p1_urgent','Owner request')['tier'],'p3_scheduled')

    def test_PRF_001(self):
        profile=p.PROFILES['workstation']
        self.assertTrue(p.matches(dict(type='lci.endpoint.Endpoint',endpoint_kind='workstation'),profile))
        self.denied('PROFILE_CONFLICT',p.resolve,'pc',['workstation'],{'max_local_admins':1})
        rows=p.resolve('pc',['workstation'],dict(max_idle_seconds=300,max_local_admins=1))
        self.assertEqual(len(rows),len(profile['members']))

    def test_PRF_002(self):
        self.assertTrue(p.matches(EX['ex-router'],p.PROFILES['router']))
        self.assertFalse(p.matches(dict(EX['ex-router'],role='switch'),p.PROFILES['router']))

    def test_PRF_003(self):
        profiles={k:deepcopy(p.PROFILES['workstation']) for k in ['a','b']}
        for k,value in [('a',900),('b',300)]:
            for m in profiles[k]['members']:
                for param in m['parameters']:param['value']=value if param['name']=='max_idle_seconds' else 1
        for keys in ['ab','ba']:
            self.assertEqual(p.resolve('pc',keys,{},profiles)['pc','ctl-endpoint-screen_lock']['max_idle_seconds'],300)

    def test_PRF_004(self):
        self.denied('CYCLIC_INCLUDE',p.resolve,'pc',['a'],{},dict(a=dict(includes=['b']),b=dict(includes=['a'])))

    def test_PRF_005(self):
        rows=p.resolve('gw',['router','iot_device'])
        self.assertEqual(list(rows).count(('gw','ctl-common-no_default_credentials')),1)

    def test_REM_001(self):
        plan=EX['ex-plan'].copy()
        del plan['rollback_plan_ref']
        self.denied('VALIDATION_FAILED',l.validate_record,plan)

    def test_REM_002(self):
        self.denied('SNAPSHOT_MISSING',p.preflight,dict(self.plan,snapshot_ref=None),2,lambda:'ok')

    def test_REM_003(self):
        state=['ok']
        p.preflight(self.plan,1,lambda:state[0])
        state[0]='changed'
        self.denied('PRECONDITION_FAILED',p.preflight,self.plan,2,lambda:state[0])
        self.assertEqual(state,['changed'])

    def test_REM_004(self):
        self.assertEqual(p.after_execution(True),dict(state='remediated_pending_verification',epistemic_state='inferred'))

    def test_REM_005(self):
        self.denied('INSUFFICIENT_VALIDATION',p.verification,'a','a',True)
        result=p.verification('a','b',True)
        self.assertTrue(result['independence_satisfied'])
        self.assertEqual(result['outcome'],result['finding'])
        self.assertEqual(result['finding'],'verified_fixed')

    def test_REM_006(self):
        result=p.verification('a','b',False)
        self.assertEqual((result['outcome'],result['next_step']),('not_fixed','escalate_rollback'))

    def test_REM_007(self):
        plan=dict(action_class=p.HIGH,automatic_triggers=['verification_failed'])
        self.denied('VALIDATION_FAILED',p.rollback,plan)
        p.rollback(dict(plan,action_class=p.STANDARD))

    def test_REM_008(self):
        self.assertEqual(p.regression('verified_fixed',True),dict(result='regression_detected',state='reopened'))

    def test_REM_009(self):
        snap=dict(restorable='unknown',content='before')
        self.denied('SNAPSHOT_MISSING',p.restore_test,snap,lambda x:False,7)
        result=p.restore_test(snap,lambda x:x['content']=='before',7)
        self.assertEqual((result['restorable'],result['restore_tested_at']),('yes',7))

    def test_IOT_001(self):
        self.assertEqual(p.device_plan(dict(EX['ex-iot'],safety_impact='health_or_safety')),
                         dict(action_class=p.HIGH,operator_required=True,window_required=True))

    def test_IOT_002(self):
        self.assertEqual(p.rollout(2,10,10,'last-good'),dict(halted=True,next_stage=False,rollback_target='last-good'))

    def test_IOT_003(self):
        self.denied('VALIDATION_FAILED',p.rollback,dict(anti_rollback_enforced='yes',current_version=(2,0),target_version=(1,9)))

    def test_CRY_001(self):
        cert=dict(expires=120,services=['mail'],renewal_automation='manual')
        self.assertEqual(p.expiry(cert,100,30),dict(affected=['mail'],propose_renewal=True))
        self.assertIsNone(p.expiry(cert,50,30))

    def test_CRY_002(self):
        value=b'synthetic-example'
        first=p.fingerprint(value)
        self.assertNotIn(value,p.canonical(first))
        self.assertNotEqual(first,p.fingerprint(value))
        self.assertEqual(set(first),{'salt','fingerprint'})

    def test_IR_001(self):
        log=p.Journal()
        log.append(dict(actor='a'))
        changed=log.entries
        changed[0]['event']['actor']='b'
        self.denied('INTEGRITY_MISMATCH',log.verify,changed)
        log.append(dict(actor='b'))
        log.verify(log.entries)
        self.assertEqual(log.entries[0]['event']['actor'],'a')

    def test_IR_002(self):
        self.denied('APPROVAL_REQUIRED',p.approved,dict(PLAN,action_class='containment'))

    def test_IR_003(self):
        event=dict(at=1,epistemic_state='inferred')
        self.denied('VALIDATION_FAILED',p.timeline,[event])
        self.denied('VALIDATION_FAILED',p.timeline,[dict(at=1)])
        self.assertEqual(p.timeline([dict(event,confidence='low')])[0]['confidence'],'low')

    def test_KNW_001(self):
        self.denied('INSUFFICIENT_VALIDATION',p.propose,dict(outcome='unverified'))
        self.assertEqual(p.propose(p.verification('a','b',True))['state'],'candidate')

    def test_KNW_002(self):
        self.denied('SENSITIVE_DATA_PRESENT',p.share,dict(sharing_scope='collective_deidentified',deidentified='no'))

    def test_KNW_003(self):
        data=dict(sender='member',classification='public',entry=EX['ex-knowledge'])
        keys={'member':b'local fixture key'}
        def review(row,bad=False):
            signature=hmac.digest(keys['member'],p.canonical(row),'sha256')
            return p.review_package(row,b'' if bad else signature,keys)
        self.assertEqual(review(data)['state'],'pending_review')
        for delta,code in [({},'SIGNATURE_INVALID'),({'sender':'unknown'},'UNAUTHORIZED_CONTRIBUTOR'),
                           ({'classification':'confidential'},'SENSITIVE_DATA_PRESENT'),({'entry':{}},'VALIDATION_FAILED')]:
            self.assertEqual(review(dict(data,**delta),not delta),dict(state='rejected',error='LCI_E_'+code))

    def test_KNW_004(self):
        result=p.learn(dict(context='pc',state='validated'),'pc',False,True)
        self.assertTrue(result['state']=='contested' and result['applications_paused'])

    def test_KNW_005(self):
        inputs=dict(criticality='low')
        expected=p.priority(inputs)
        self.assertEqual(p.replay(p.priority,inputs,expected),expected)
        self.assertEqual(p.replay(p.priority,inputs,{}),dict(error='LCI_E_NON_REPRODUCIBLE',epistemic_state='unresolved'))

    def test_AUD_001(self):
        log=p.Journal()
        for i in range(3):log.append(dict(at=i))
        log.verify(log.entries)
        modified=log.entries
        modified[1]['event']['at']=9
        with self.assertRaisesRegex(ValueError,'INTEGRITY_MISMATCH 1'):log.verify(modified)

    def test_IDE_001(self):
        method=language_help()['methods']['lciNetworkDevice']
        members=method['ide']['completion_members']
        names={m['name'] for m in members}
        self.assertTrue(all(m['doc'] for m in members))
        self.assertTrue(l.FIELDS[method['kind']].keys()<=names)
        self.assertTrue(all(m['name'] in names for m in method['functions']+method['relations']))
        self.assertIn('router',method['enums']['role'])
        self.assertTrue(method['fields']['role']['enumDocs']['router'])

    def test_IDE_002(self):
        ids={x['id'] for x in l.discover([EX['ex-iot']])}
        self.assertTrue({'lci.cap.iot.assess_baseline','lci.cap.posture.auto_match_profiles'}<=ids)


if __name__=='__main__':
    names=unittest.defaultTestLoader.getTestCaseNames(Tests)
    ids={'T-'+name[5:].replace('_','-') for name in names}
    if len(ids)!=52 or ids!=CASES.keys():raise RuntimeError(ids^CASES.keys())
    unittest.main(verbosity=2)
