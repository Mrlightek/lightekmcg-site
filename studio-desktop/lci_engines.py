"""Deterministic reviews over a single authorized LOM revision. No external I/O."""
import datetime as dt
import hashlib
import operator
from collections import Counter, defaultdict

import lci_policy as policy
from lom_lci import SPEC, TYPES, lineage, require

CAPS={c['id'][8:]:c for c in SPEC['capability_registry']}
CONTROLS={c['id']:c for c in SPEC['control_catalog']}
# External collection and target mutation have no dispatch path in this runtime.
UNAVAILABLE={k for k,c in CAPS.items() if c['action_class'] not in ('observe_passive','record_internal')}
UNAVAILABLE.update({'app.map_attack_surface','app.match_sbom_vulnerabilities','knowledge.submit_collective',
                    'iot.verify_update_signature'})
LOCAL=sorted(set(CAPS)-UNAVAILABLE)


def timestamp(text):
    if not text:return None
    d=dt.datetime.fromisoformat(text.replace('Z','+00:00'))
    require(d.tzinfo is not None,'Timestamp needs a time zone')
    return d.timestamp()


def check(row,rule,params,now):
    value=row.get(rule['path'])
    op=rule['operator']
    if op=='exists':return value is not None
    target=rule.get('expected')
    if isinstance(target,dict):target=params.get(target.get('param'))
    if target is None or value is None:return None
    if op=='within_days':
        return 0<=now-timestamp(value)<=target*86400
    if op=='contains_none_of':return set(value).isdisjoint(target)
    if op in ('in','not_in'):return (value in target)==(op=='in')
    return {'lte':operator.le,'gte':operator.ge,'eq':operator.eq,'ne':operator.ne}[op](value,target)


def posture(row,params,now):
    checks={}
    for profile in policy.PROFILES.values():
        if not policy.matches(row,profile):continue
        for member in profile['members']:
            control=CONTROLS[member['control_ref']]
            values=[check(row,r,params,now) for r in control['checks']]
            checks[control['control_key']]=('fail' if False in values else 'unresolved'
                if not values or None in values else 'pass')
    return checks


def group(rows,field):
    result=defaultdict(list)
    for r in rows:
        if field in r:result[r[field]].append(r['id'])
    return dict(result)


def evaluate(cap,rows,params,now):
    require(cap in LOCAL,'No local executor','UNSUPPORTED')
    by_id={r['id']:r for r in rows}
    kinds=defaultdict(list)
    for r in rows:
        for k in lineage(r['type']):kinds[k.split('.')[-1]].append(r)
    def select(kind,fn):
        return {r['id']:fn(r) for r in kinds[kind]}
    def fields(kind,names):
        return select(kind,lambda r:{k:r[k] for k in names.split() if k in r})
    def review(kind):
        return select(kind,lambda r:posture(r,params,now))
    def linked(r,k):return by_id.get(r.get(k),{})
    if cap=='ir.verify_custody':return select('ForensicArtifact',custody)
    if cap=='reasoning.replay':return select('ReasoningTrace',lambda r:replay_priority(r,by_id,now))
    if cap=='asset.discover_passive':
        return select('TelemetrySource',lambda r:dict(known=sum(i in by_id for i in r.get('covered_asset_refs',[])),
                  unresolved=sum(i not in by_id for i in r.get('covered_asset_refs',[]))))
    if cap=='asset.reconcile_identity':
        return {k:[v for v in group(kinds['HostAsset'],k).values() if len(v)>1] for k in ('serial_number','name')}
    if cap=='asset.ingest_sbom':
        return select('SoftwareComponent',lambda r:dict(identified=bool(r.get('purl') or r.get('cpe')),
            linked_assets=[i for i in r.get('installed_on_refs',[]) if i in by_id]))
    if cap=='asset.blast_radius':
        reverse=defaultdict(set)
        for r in kinds['BusinessService']:
            for ref in r.get('depends_on_refs',[]):reverse[ref].add(r['id'])
        def count(r):
            seen={r['id']};pending=[r['id']]
            while pending:
                for node in reverse[pending.pop()]-seen:
                    seen.add(node);pending.append(node)
            return len(seen)-1
        return select('Asset',count)
    if cap=='network.map_topology':
        return {k:len(v) for k,v in group(kinds['NetworkDevice'],'management_segment_ref').items()}
    if cap=='network.audit_rules':
        return select('AccessRule',lambda r:dict(unjustified=not r.get('justification'),
            expired=timestamp(r['expires_at'])<=now if r.get('expires_at') else None,logging=r.get('logging')))
    if cap in ('network.evaluate_segmentation','network.propose_segmentation'):
        return dict(defaults=group(kinds['SegmentationPolicy'],'default_stance'),
            flow_verdicts=dict(Counter(r.get('verdict','unknown') for r in kinds['NetworkFlow'])),
            review_default_deny=[r['id'] for r in kinds['NetworkSegment'] if r.get('default_stance')!='deny'])
    if cap.startswith('identity.'):
        if cap=='identity.audit_trusts':
            return select('IdentityProvider',lambda r:dict(unresolved=sum(i not in by_id for i in r.get('trust_refs',[])),
                        mfa=r.get('mfa_enforced')))
        if cap=='identity.detect_dormant':
            return select('Principal',lambda r:dict(days_since_auth=int((now-timestamp(r['last_authentication']))/86400)
                if r.get('last_authentication') else None))
        rights=defaultdict(set)
        privileged=[];expired=[]
        for grant in kinds['AccessGrant']:
            if grant.get('revoked_at'):continue
            if grant.get('expires_at') and timestamp(grant['expires_at'])<=now:
                expired.append(grant['id']);continue
            role=linked(grant,'role_ref')
            if role.get('privileged') in ('yes',True):privileged.append(grant['id'])
            links=rights[grant['principal_ref']]
            links.update(role.get('entitlement_refs',[]))
            if grant.get('entitlement_ref'):links.add(grant['entitlement_ref'])
        if cap=='identity.propose_revocation':return dict(expired_grants_for_review=expired)
        if cap=='identity.audit_privileged':return dict(privileged_grants=privileged,missing_owner=[
            r['id'] for r in kinds['Role'] if not r.get('owner_ref')])
        return {principal:dict(referenced=sorted(ids),missing=sorted(ids-by_id.keys()),
                 conditional_or_denied=sorted(i for i in ids if i in by_id and
                 (by_id[i].get('conditions') or by_id[i].get('effect')!='allow'))) for principal,ids in rights.items()}
    if cap=='endpoint.assess_posture':return review('Endpoint')
    if cap=='endpoint.assess_patch_state':return fields('PatchStatus','patch_state pending_security_updates oldest_pending_age_days reboot_pending')
    if cap=='endpoint.check_agent_health':
        return select('EndpointAgent',lambda r:dict(health=r.get('health'),age_seconds=now-timestamp(r['last_checkin'])
              if r.get('last_checkin') else None,tamper_protection=r.get('tamper_protection')))
    if cap=='app.compare_api_to_spec':
        return dict(documentation_gaps=sum(r.get('observed_in_traffic')=='yes' and
            r.get('documented_in_spec')=='no' for r in kinds['ApiEndpoint']))
    if cap=='cloud.evaluate_posture':return {**review('CloudResource'),**review('CloudAccount')}
    if cap=='cloud.scan_images':return fields('ContainerImage','signature_state vulnerability_counts runs_as_root')
    if cap=='cloud.detect_drift':return group(kinds['CloudResource'],'drift_state')
    if cap=='iot.assess_baseline':return review('IoTDevice')
    if cap=='iot.analyze_firmware':return fields('FirmwareImage','signature_state anti_rollback_enforced release_date')
    if cap=='iot.plan_staged_update':
        return select('DeviceFleet',lambda r:dict(canary_size=len(r.get('canary_member_refs',[])),
            stages=r.get('rollout_stage_percentages'),halt_threshold=r.get('halt_failure_rate_percent'),
            safety_review=any(by_id.get(i,{}).get('safety_impact')=='health_or_safety' for i in r.get('member_refs',[]))))
    if cap=='threat.ingest_feed':
        return select('ThreatIntelSource',lambda r:dict(format=r.get('feed_format'),age_seconds=now-timestamp(r['last_ingested_at'])
            if r.get('last_ingested_at') else None,licensed=bool(r.get('license_terms'))))
    if cap=='threat.match_indicators':
        seen=defaultdict(set)
        for e in kinds['Evidence']:
            obs=e.get('observation')
            if isinstance(obs,dict) and isinstance(obs.get('value'),str) and isinstance(obs.get('indicator_type'),str):seen[(obs.get('indicator_type'),obs['value'])].add(e['id'])
        return select('Indicator',lambda r:sorted(seen[(r.get('indicator_type'),r.get('value'))]))
    if cap=='threat.map_detection_coverage':
        mapped=defaultdict(list)
        for r in kinds['DetectionRule']:
            for ref in r.get('technique_refs',[]):mapped[ref].append(r['id'])
        return select('AttackTechnique',lambda r:mapped[r['id']])
    if cap=='threat.validate_rule':
        return select('DetectionRule',lambda r:dict(tested=any(i in by_id for i in r.get('test_evidence_refs',[])),
              missing_telemetry=sorted(set(r.get('required_telemetry_refs',[]))-by_id.keys())))
    if cap in ('threat.enrich_finding','risk.assess','risk.prioritize'):
        def enrich(r):
            asset=linked(r,'asset_ref');v=linked(r,'vulnerability_ref')
            data={k:v[k] for k in ('kev_listed','cvss_base_score','epss_score') if k in v}
            if 'exposure' in asset:data['internet_facing']=asset['exposure']=='internet_facing'
            if 'criticality' in asset:data['criticality']=asset['criticality']
            if 'reachability' in r:data['reachable_possible']=r['reachability']=='reachable_possible'
            return policy.priority(data) if cap=='risk.prioritize' else data
        return select('VulnerabilityFinding',enrich)
    if cap=='posture.auto_match_profiles':
        return select('Asset',lambda r:[p['profile_key'] for p in policy.PROFILES.values() if policy.matches(r,p)])
    if cap=='posture.resolve_profile':
        return {k:[dict(control=c,parameters=v) for (_,c),v in policy.resolve('template',[k],params).items()]
                for k in [params.get('profile','router')] if k in policy.PROFILES}
    if cap=='posture.detect_drift':
        return select('ConfigurationDrift',lambda r:r.get('observed_value')!=r.get('expected_value'))
    if cap=='posture.assess':
        return dict(counts=dict(Counter(r.get('status','unknown') for r in kinds['ControlImplementation'])),
                    results=select('Asset',lambda r:posture(r,params,now)))
    if cap=='ir.cluster_alerts':
        clusters=defaultdict(list)
        for r in kinds['Alert']:
            for ref in r.get('entity_refs',[]):clusters[ref].append(r['id'])
        return dict(clusters)
    if cap=='ir.build_timeline':
        return select('Incident',lambda r:[dict(at=e['at'],state=e['epistemic_state']) for e in policy.timeline(r.get('timeline',[]))])
    if cap=='ir.propose_containment':
        return select('Incident',lambda r:dict(approval_required=True,affected_count=len(r.get('affected_asset_refs',[])),
                   unresolved_hypotheses=sum(i not in by_id for i in r.get('hypothesis_refs',[]))))
    if cap=='crypto.inventory_certificates':return fields('Certificate','issuer_ref not_after revocation_status installed_on_refs')
    if cap=='crypto.assess_expiry':
        return select('Certificate',lambda r:dict(days_remaining=int((timestamp(r['not_after'])-now)//86400),
            manual=r.get('renewal_automation')=='manual',services=r.get('installed_on_refs',[])))
    if cap=='crypto.plan_rotation':
        return dict(keys=group(kinds['CryptographicKey'],'custodian_ref'),references=group(kinds['SecretReference'],'owner_ref'),
                    certificates=group(kinds['Certificate'],'private_key_ref'))
    if cap=='crypto.build_cbom':return group(kinds['CryptoUsage'],'used_by_ref')
    if cap=='crypto.assess_pqc_exposure':return group(kinds['CryptoUsage'],'pqc_status')
    if cap=='secrets.assess_exposure':return group(kinds['SecretReference'],'exposure')
    if cap=='risk.group_remediation':return group(kinds['VulnerabilityFinding'],'asset_ref')
    if cap=='risk.record_acceptance':
        return select('RiskAcceptance',lambda r:dict(expired=timestamp(r['expires_at'])<=now if r.get('expires_at') else None,
            approval_recorded=bool(linked(r,'approval_ref')),authorizes_change=False))
    if cap=='remediation.plan':
        from graphlib import TopologicalSorter
        graph={r['id']:set(r.get('depends_on_refs',[])) for r in kinds['RemediationItem']}
        require(all(v<=graph.keys() for v in graph.values()),'Missing dependency')
        return dict(review_order=list(TopologicalSorter({k:sorted(v) for k,v in sorted(graph.items())}).static_order()))
    if cap=='remediation.preflight':
        return select('RemediationPlan',lambda r:dict(missing_actions=sorted(set(r.get('action_refs',[]))-by_id.keys()),
            rollback_present=bool(linked(r,'rollback_plan_ref')),expired=timestamp(r['expires_at'])<=now if r.get('expires_at') else None,
            authorized=False))
    if cap=='knowledge.find_recipes':return group(kinds['KnowledgeEntry'],'validation_status')
    if cap=='knowledge.record_outcome':return group(kinds['VerificationResult'],'outcome')
    if cap=='knowledge.propose_entry':
        return select('OutcomeRecord',lambda r:policy.propose(linked(r,'verification_result_ref')))
    if cap=='knowledge.validate_local':
        return select('KnowledgeEntry',lambda r:dict(support=len(set(r.get('supporting_outcome_refs',[]))&by_id.keys()),
                     contested=bool(r.get('contradicting_outcome_refs'))))
    if cap=='knowledge.package_contribution':
        return select('KnowledgeEntry',lambda r:dict(deidentified=r.get('deidentified')=='yes',requires_review=True))
    if cap=='governance.check_scope':
        return select('AuthorizationScope',lambda r:dict(in_window=timestamp(r['window']['start'])<=now<timestamp(r['window']['end']),
            permitted=r.get('permitted_action_classes',[])))
    require(False,'Service operation requires authorization','UNSUPPORTED')


def custody(artifact):
    """Verify recorded digest continuity. No artifact bytes are pulled from a URI."""
    entries=artifact.get('custody_chain',[])
    prior=None
    at=None
    for index,item in enumerate(entries):
        when=timestamp(item['at'])
        if at is not None and when<at:return dict(status='time_order_error',index=index)
        if not item.get('digest_after') or (index and not item.get('digest_before')):
            return dict(status='incomplete',index=index)
        if index and item['digest_before']!=prior:return dict(status='broken',index=index)
        prior=item['digest_after']
        at=when
    if not entries:return dict(status='missing')
    return dict(status='continuous' if prior==artifact['digest_sha256'] else 'digest_mismatch',
                entries=len(entries),artifact_bytes_verified=False)


def replay_priority(trace,by_id,now):
    """Replay only the versioned offline priority rule over its pinned inputs."""
    if not trace.get('deterministic') or trace.get('engine_version')!='lci-review-1':
        return dict(status='unsupported_engine')
    keys=trace.get('input_refs',[])
    if not keys or not all(k in by_id for k in keys):return dict(status='missing_input')
    inputs=[by_id[k] for k in keys]
    if hashlib.sha256(policy.canonical(inputs)).hexdigest()!=trace['inputs_digest_sha256']:
        return dict(status='input_changed',epistemic_state='unresolved')
    outputs=[by_id.get(k,{}) for k in trace.get('output_refs',[])]
    decisions=evaluate('risk.prioritize',inputs,{},now)
    if not outputs or not decisions or any(r.get('type')!='lci.risk.PriorityRecord' for r in outputs):
        return dict(status='unsupported_output')
    expected={r['subject_ref']:r['tier'] for r in outputs}
    if {k:v['tier'] for k,v in decisions.items()}!=expected:
        return dict(status='NON_REPRODUCIBLE',epistemic_state='unresolved')
    return dict(status='tier_reproduced',count=len(expected))
