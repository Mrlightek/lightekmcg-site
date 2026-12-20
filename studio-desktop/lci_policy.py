"""Pure defensive evaluations. No transport, credential access or target executor."""
import hashlib
import hmac
import ipaddress
import json
import secrets
from copy import deepcopy

from lom_lci import SPEC, lineage, require, validate_record

STANDARD='change_reversible_standard'
HIGH='change_reversible_high_impact'
BANDS=['very_low','low','moderate','high','confirmed']


def canonical(x):
    return json.dumps(x,sort_keys=True,separators=(',',':'),allow_nan=False).encode()


def evidence(record):
    state=record.get('epistemic_state')
    if state=='observed':require(record.get('evidence_refs'),'Evidence required')
    if state in ('verified','inferred','hypothesized'):
        require(record.get('confidence'),'Confidence required')
    if state=='inferred' and record.get('type')=='lci.core.Assertion':
        require(record.get('derivation_ref'),'Derivation required')
    if state in ('hypothesized','unresolved'):
        require(record.get('uncertainty',{}).get('open'),'Open uncertainty required')
    require(record.get('data_classification')!='secret_material','Secret material forbidden','SENSITIVE_DATA_PRESENT')
    confidence=record.get('confidence',record)
    numbers=[confidence[k] for k in ('interval_low','numeric_value','interval_high') if k in confidence]
    if numbers:
        require(numbers==sorted(numbers) and all(round(v,2)==v for v in numbers),'Invalid confidence interval')
        require(confidence.get('basis')=='calibrated_model' and confidence.get('calibration_ref'),'Calibration required')
    if confidence.get('band')=='confirmed':
        require(confidence.get('basis') in ('direct_measurement','corroborated_sources') and
                (state in ('observed','verified') or confidence is record),'Confirmed needs direct evidence')
    if record.get('human_override_tier'):require(record.get('override_reason'),'Override reason required')
    if record.get('max_action_class','').startswith('change_reversible'):
        require(record.get('rollback_plan_ref'),'Rollback plan required')


def transition(old,new):
    if new!=old:
        require(new!='verified' and any(t['from']==old and t['to']==new for t in SPEC['intelligence_model']['transitions']),
                'Unsupported direct transition','INVALID_TRANSITION')


def permission(held,needed,output='metadata'):
    require(needed in held and output=='metadata','Denied','PERMISSION_DENIED')


def approve(plan,actor):
    require(actor!=plan['requested_by'],'Separate approver required','SELF_APPROVAL_DENIED')
    approvals=dict(plan.get('approvals',{}))
    approvals[actor]=plan['revision']
    return dict(plan,approvals=approvals)


def approved(plan):
    count=sum(rev==plan['revision'] and actor!=plan['requested_by'] for actor,rev in plan.get('approvals',{}).items())
    minimum=2 if plan['action_class']=='change_irreversible' else 1
    require(count>=max(minimum,plan.get('required_approvals',1)),'Current approval missing','APPROVAL_REQUIRED')


class Journal:
    def __init__(self):
        self._entries=[]
        self.head=None

    def append(self,event):
        data=dict(previous=self.head,event=deepcopy(event))
        self.head=hashlib.sha256(canonical(data)).hexdigest()
        self._entries.append(dict(data,digest=self.head))

    @property
    def entries(self):return deepcopy(self._entries)

    def verify(self,entries):
        previous=None
        for i,r in enumerate(entries):
            digest=hashlib.sha256(canonical(dict(previous=previous,event=r.get('event')))).hexdigest()
            require(r.get('previous')==previous and r.get('digest')==digest,str(i),'INTEGRITY_MISMATCH')
            previous=digest
        require(previous==self.head,'head','INTEGRITY_MISMATCH')


class Scope:
    def __init__(self,include,exclude,start,end):
        self.include=[ipaddress.ip_network(n) for n in include]
        self.exclude=[ipaddress.ip_network(n) for n in exclude]
        self.start,self.end=start,end
        self.halted=False
        self.audit=Journal()

    def halt(self):
        self.halted=True
        self.audit.append(dict(action='halt',outcome='decision'))

    def checkpoint(self,target,now):
        addr=ipaddress.ip_address(target)
        inside=any(addr in n for n in self.include) and not any(addr in n for n in self.exclude)
        ok=not self.halted and self.start<=now<self.end and inside
        self.audit.append(dict(target=target,at=now,outcome='in_scope' if ok else 'denied'))
        require(ok,'Outside scope','SCOPE_VIOLATION')


def corroborate(premises):
    groups={p['independence_group'] for p in premises}
    return dict(band=min((p['band'] for p in premises),key=BANDS.index),independent=len(groups))


def absence(last,expected,now):
    return dict(epistemic_state='unresolved',coverage_gap=now-last>expected)


def component_match(version,lower,upper):
    if lower<=version<upper:
        return dict(type='lci.threat.VulnerabilityFinding',epistemic_state='inferred',
                    confidence='moderate',uncertainty=['backport','unconfirmed runtime'])


def reconcile(left,right):
    if left.get('serial') and left['serial']==right.get('serial'):return dict(merge=True)
    if left.get('hostname') and left['hostname']==right.get('hostname'):
        return dict(merge=False,relation='same_as',epistemic_state='inferred',band='low')
    return dict(merge=False)


def exposure(observation):
    if observation.get('seen') and observation.get('evidence_refs'):
        return dict(epistemic_state='observed',vantage=observation['vantage'],evidence_refs=observation['evidence_refs'])
    return dict(epistemic_state='unresolved')


def priority(x):
    factors={k:x[k] for k in ('kev_listed','reachable_possible','internet_facing','criticality','cvss_base_score') if k in x}
    urgent=(x.get('kev_listed') and x.get('reachable_possible') and x.get('internet_facing')
            and x.get('criticality') in ('high','critical'))
    return dict(tier='p1_urgent' if urgent else 'p3_scheduled',factors=factors,
                uncertainty=[k for k in ('internet_facing','criticality') if k not in x])


def override(original,tier,reason):
    require(reason.strip(),'Override reason required')
    return dict(original,human_override_tier=tier,override_reason=reason)


PROFILES={p['profile_key']:p for p in SPEC['profiles']}


def matches(asset,profile):
    if not set(lineage(asset['type']))&set(profile['target_types']):return False
    for rule in profile['applies_when']:
        value=asset.get(rule['path'])
        if rule['operator']=='eq' and value!=rule['expected']:return False
        if rule['operator']=='in' and value not in rule['expected']:return False
        if rule['operator'] not in ('eq','in'):return False
    return True


def resolve(target,keys,bindings=None,profiles=PROFILES):
    result={}
    visited=set()
    def visit(key,trail):
        require(key not in trail,key,'CYCLIC_INCLUDE')
        if key in visited:return
        profile=profiles[key]
        for parent in profile.get('includes',[]):visit(parent,trail+[key])
        for m in profile['members']:
            row=result.setdefault((target,m['control_ref']),{})
            for p in m['parameters']:
                name=p['name']
                value=(bindings or {}).get(name,p['value'])
                require(value is not None,name,'PROFILE_CONFLICT')
                if name=='max_idle_seconds':
                    require(type(value)==int and value>0,name)
                    value=min(value,row.get(name,value))
                else:require(row.get(name,value)==value,name,'PROFILE_CONFLICT')
                row[name]=value
        visited.add(key)
    for key in keys:visit(key,[])
    return result


def preflight(plan,now,observe):
    approved(plan)
    require(now<plan['valid_until'],'Stale evidence','STALE_PLAN')
    require(plan.get('snapshot_ref'),'Snapshot required','SNAPSHOT_MISSING')
    require(observe()==plan['precondition'],'Observed state changed','PRECONDITION_FAILED')


def after_execution(success):
    return dict(state='remediated_pending_verification' if success else 'failed',epistemic_state='inferred')


def verification(executor,collector,passed):
    require(executor and collector and executor!=collector,'Independent collector required','INSUFFICIENT_VALIDATION')
    return dict(type='lci.remediation.VerificationResult',outcome='verified_fixed' if passed else 'not_fixed',
                independence_satisfied=True,executor_ref=executor,verifier_ref=collector,
                finding='verified_fixed' if passed else 'open',next_step='review' if passed else 'escalate_rollback')


def rollback(plan):
    require(not plan.get('automatic_triggers') or plan['action_class']==STANDARD,'Manual rollback required')
    if plan.get('anti_rollback_enforced')=='yes':
        require(plan['target_version']>=plan['current_version'],'Downgrade forbidden')


def regression(state,vulnerable):
    if state=='verified_fixed' and vulnerable:return dict(result='regression_detected',state='reopened')
    return dict(state=state)


def restore_test(snapshot,test,now):
    require(test(snapshot),'Unable to restore','SNAPSHOT_MISSING')
    return dict(snapshot,restorable='yes',restore_tested_at=now)


def device_plan(asset):
    safety=asset['safety_impact']=='health_or_safety'
    return dict(action_class=HIGH if safety else STANDARD,operator_required=safety,window_required=safety)


def rollout(failed,total,threshold,rollback_target):
    require(0<=failed<=total and total>0 and 0<=threshold<=100,'Invalid stage')
    halt=100*failed>threshold*total
    return dict(halted=halt,next_stage=not halt,rollback_target=rollback_target if halt else None)


def expiry(cert,now,horizon):
    if cert['expires']-now<=horizon:
        return dict(affected=cert['services'],propose_renewal=cert['renewal_automation']=='manual')


def fingerprint(value):
    salt=secrets.token_bytes(16)
    return dict(salt=salt.hex(),fingerprint=hashlib.sha256(salt+value).hexdigest())


def timeline(entries):
    for entry in entries:
        require(entry.get('epistemic_state') in {v['id'] for v in SPEC['enums']['EpistemicState']['values']},'Unlabelled event')
        if entry['epistemic_state']=='inferred':require(entry.get('confidence'),'Confidence missing')
    return sorted(entries,key=lambda e:e['at'])


def propose(result):
    require(result.get('type')=='lci.remediation.VerificationResult' and result.get('independence_satisfied')
            and result.get('outcome')=='verified_fixed' and result.get('executor_ref')!=result.get('verifier_ref'),
            'Verified outcome required','INSUFFICIENT_VALIDATION')
    return dict(state='candidate')


def share(entry):
    require(entry.get('deidentified')=='yes','De-identification required','SENSITIVE_DATA_PRESENT')
    require(entry.get('approved') is True,'Review required','APPROVAL_REQUIRED')


def review_package(data,signature,keys):
    sender=data.get('sender')
    if sender not in keys:error='UNAUTHORIZED_CONTRIBUTOR'
    elif not hmac.compare_digest(hmac.digest(keys[sender],canonical(data),'sha256'),signature):error='SIGNATURE_INVALID'
    elif data.get('classification')!='public':error='SENSITIVE_DATA_PRESENT'
    else:
        try:
            require(set(data)=={'sender','classification','entry'},'Unexpected field')
            validate_record(data.get('entry'),'lci.knowledge.KnowledgeEntry')
        except ValueError:error='VALIDATION_FAILED'
        else:return dict(state='pending_review')
    return dict(state='rejected',error='LCI_E_'+error)


def learn(entry,context,effective,verified):
    if verified and not effective and entry['context']==context:
        return dict(entry,state='contested',applications_paused=True)
    return entry


def replay(fn,inputs,expected):
    actual=fn(deepcopy(inputs))
    if actual!=expected:return dict(error='LCI_E_NON_REPRODUCIBLE',epistemic_state='unresolved')
    return actual
