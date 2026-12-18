#!/usr/bin/env python3
"""Create a training manifest only from explicit source/speaker and alignment review."""
import argparse, hashlib, importlib.util, json
from pathlib import Path
spec=importlib.util.spec_from_file_location('corpus',Path(__file__).with_name('lmmi-train-vocal-corpus.py'))
corpus=importlib.util.module_from_spec(spec);spec.loader.exec_module(corpus)
pspec=importlib.util.spec_from_file_location('performance',Path(__file__).with_name('lmmi-performance-review.py'))
performance=importlib.util.module_from_spec(pspec);pspec.loader.exec_module(performance)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def reviewed_manifest(input_path,proposal_path,review_path):
    root=input_path.resolve().parent
    inputs=json.loads(input_path.read_text());proposals=json.loads(proposal_path.read_text());review=json.loads(review_path.read_text())
    if proposals.get('kind')!='lmmi-phoneme-alignment-proposals' or proposals.get('source_input_sha256')!=digest(input_path):
        raise ValueError('Proposal must match original input')
    if review.get('version')!=1 or review.get('proposal_sha256')!=digest(proposal_path):
        raise ValueError('Review must match exact proposal')
    if review.get('evidence') not in ('reviewed_speech','synthetic_fixture'):raise ValueError('Evidence status required')
    byid={c['id']:c for c in inputs['clips']};byproposal={c['id']:c for c in proposals['clips']}
    clips=[];seen=set()
    for r in review['clips']:
        i=r['id']
        if i in seen or i not in byid or byproposal[i]['status']!='candidate':raise ValueError('Invalid reviewed candidate')
        seen.add(i);c=byid[i];p=byproposal[i]
        if r.get('decision')!='approved' or r.get('speaker_metadata_verified') is not True or not str(r.get('speaker_metadata_reference','')).strip() or not str(r.get('reviewer','')).strip() or r.get('audio_sha256')!=c['sha256'] or r.get('transcript_sha256')!=p['transcript_sha256']:
            raise ValueError('Explicit speaker metadata and alignment review required')
        # Reviewer may change boundaries/labels, but must supply the exact final list.
        if not isinstance(r.get('phones'),list) or not r['phones']:raise ValueError('Final reviewed phone list required')
        phones=[{k:q[k] for k in ('phone','start_ms','end_ms','stress')} for q in r['phones']]
        clip={'source':r['source'],'language':c['language'],'split':r['split'],'speaker_group':r['speaker_group'],
              'path':c['path'],'sha256':c['sha256'],'alignment':'reviewed','phones':phones,
              'review_receipt':{'reviewer':r['reviewer'],'speaker_metadata_reference':r['speaker_metadata_reference'],
                                'proposal_sha256':review['proposal_sha256'],'transcript_sha256':p['transcript_sha256']}}
        if 'performance' in r:clip['performance']=performance.validate_performance(r['performance'])
        path=corpus.checked_file(root,c['path'],c['sha256'])
        # Verify actual audio length and phone timing using trainer's same validator.
        list(corpus.observations(clip,path))
        clips.append(clip)
    if not clips:raise ValueError('No reviewed clips')
    # Check source notices and all group splits before writing; trainer still revalidates.
    sources={}
    for s in review['sources']:
        if s['id'] in sources or s.get('commercial_training_reviewed') is not True or s.get('identity_policy')!='pooled_no_imitation' or not s.get('reviewer') or not s.get('license') or not s.get('url'):
            raise ValueError('Source review missing')
        corpus.checked_file(root,s['notice_path'],s['notice_sha256']);sources[s['id']]=s
    groups={}
    for c in clips:
        if c['source'] not in sources or c['split'] not in ('train','test') or not corpus.re.fullmatch(r'[a-zA-Z0-9_-]{1,64}',c['speaker_group']):raise ValueError('Invalid source or speaker group')
        if groups.setdefault(c['speaker_group'],c['split'])!=c['split']:raise ValueError('Speaker leakage')
    return {'version':1,'evidence':review['evidence'],'sources':list(sources.values()),'clips':clips}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for name in ('input','proposals','review','output'):p.add_argument(name,type=Path)
    a=p.parse_args()
    if a.output.resolve().parent!=a.input.resolve().parent:raise ValueError('Manifest must stay in corpus root')
    a.output.write_text(json.dumps(reviewed_manifest(a.input,a.proposals,a.review),indent=2,allow_nan=False)+'\n')
