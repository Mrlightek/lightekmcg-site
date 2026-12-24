#!/usr/bin/env python3
"""Measure candidate phrase statistics without admitting or fitting human speech."""
import argparse, hashlib, importlib.util, json
from pathlib import Path
import numpy as np
spec=importlib.util.spec_from_file_location('conversation',Path(__file__).with_name('lmmi-train-conversation.py'))
cv=importlib.util.module_from_spec(spec);spec.loader.exec_module(cv)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def audit(inp,proposals):
    req=json.loads(inp.read_text());prop=json.loads(proposals.read_text())
    if prop.get('kind')!='lmmi-phoneme-alignment-proposals' or prop.get('source_input_sha256')!=digest(inp):raise ValueError('Mismatched proposals')
    byid={c['id']:c for c in req['clips']};rows=[];pauses=[];ranges=[]
    for p in prop['clips']:
        if p['status']!='candidate':continue
        c=byid[p['id']]
        if c['sha256']!=p['sha256'] or p['alignment']!='candidate_unreviewed':raise ValueError('Unexpected proposal provenance')
        path=cv.c.checked_file(inp.resolve().parent,c['path'],c['sha256'])
        v,ps,stats=cv.measure(p,path)
        rows.append({'id':p['id'],'sha256':c['sha256'],**stats,'interphrase_pauses':len(ps)})
        pauses.extend(ps);ranges.extend(float(np.ptp(x[:,0])) for x in v)
    return {'kind':'lmmi-quarantined-conversation-audit','version':1,'date':'2026-12-18',
        'source_input_sha256':digest(inp),'proposal_sha256':digest(proposals),'clips':rows,
        **{k:sum(r[k] for r in rows) for k in ('phrases','frames','voiced_frames','eligible_curves','interphrase_pauses')},
        'median_candidate_pause_ms':float(np.median(pauses)) if pauses else None,
        'median_candidate_pitch_range_st':float(np.median(ranges)) if ranges else None,
        'training_admitted':False,'speaker_groups_verified':False,'phoneme_boundaries_verified':False,
        'conversational_style_verified':False,'model_created':False,'notice_reference':'lmmi-001.2i-cmu-pilot.json'}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for name in ('input','proposals','output'):p.add_argument(name,type=Path)
    a=p.parse_args();a.output.write_text(json.dumps(audit(a.input,a.proposals),indent=2,allow_nan=False)+'\n')
