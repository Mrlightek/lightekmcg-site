#!/usr/bin/env python3
"""Audit provisional human boundaries: no training model or reviewed labels."""
import argparse, hashlib, importlib.util, json
from pathlib import Path
from collections import Counter
import numpy as np
spec=importlib.util.spec_from_file_location('transitions',Path(__file__).with_name('lmmi-train-transitions.py'))
t=importlib.util.module_from_spec(spec);spec.loader.exec_module(t)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def audit(inp,proposals):
    root=inp.resolve().parent
    req=json.loads(inp.read_text());d=json.loads(proposals.read_text())
    if d.get('kind')!='lmmi-phoneme-alignment-proposals' or d.get('source_input_sha256')!=digest(inp):
        raise ValueError('Mismatched proposals')
    byid={c['id']:c for c in req['clips']}
    counts=Counter();rows=[];changes=[]
    for p in d['clips']:
        if p['status']!='candidate':continue
        c=byid[p['id']]
        if c['sha256']!=p['sha256'] or p['alignment']!='candidate_unreviewed':raise ValueError('Unexpected proposal provenance')
        path=t.a.corpus.checked_file(root,c['path'],c['sha256'])
        local=0
        for l,r,values in t.boundary_records(p,path):
            counts[l+'>'+r]+=1;local+=1
            changes.append(float(np.mean(abs(values[-1,:64]-values[0,:64]))))
        rows.append({'id':p['id'],'sha256':c['sha256'],'candidate_boundaries':local})
    return {'kind':'lmmi-quarantined-transition-audit','version':1,'date':'2026-12-18',
        'source_input_sha256':digest(inp),'proposal_sha256':digest(proposals),'clips':rows,
        'candidate_contiguous_boundaries':sum(counts.values()),'distinct_candidate_pairs':len(counts),
        'acoustic_windows':sum(counts.values())*t.KNOTS,'median_endpoint_spectrum_change_db':float(np.median(changes)) if changes else None,
        'training_admitted':False,'speaker_groups_verified':False,'phoneme_boundaries_verified':False,'model_created':False,
        'notice_reference':'lmmi-001.2i-cmu-pilot.json'}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for x in ('input','proposals','output'):p.add_argument(x,type=Path)
    a=p.parse_args();a.output.write_text(json.dumps(audit(a.input,a.proposals),indent=2,allow_nan=False)+'\n')
