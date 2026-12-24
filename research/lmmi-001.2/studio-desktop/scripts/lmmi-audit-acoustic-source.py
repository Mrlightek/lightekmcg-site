#!/usr/bin/env python3
"""Measure a quarantined speech source without admitting it to model training."""
import argparse, hashlib, importlib.util, json
from pathlib import Path
import numpy as np
spec=importlib.util.spec_from_file_location('acoustic',Path(__file__).with_name('lmmi-train-acoustic.py'))
acoustic=importlib.util.module_from_spec(spec);spec.loader.exec_module(acoustic)
def audit(paths, notice):
    records=[]
    for path in paths:
        x,rate=acoustic.corpus.read_pcm(path)
        s=acoustic.load_resampled(path)
        rows=[acoustic.analyze(s[i:i+acoustic.FRAME]) for i in range(0,len(s)-acoustic.FRAME+1,acoustic.HOP)]
        if not rows: raise ValueError('No complete frames')
        a=np.array(rows)
        records.append({'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'sample_rate':rate,
          'duration_seconds':len(x)/rate,'frames':len(a),'active_frames':int(np.sum(a[:,-1]>-45)),
          'periodic_frames':int(np.sum(a[:,-2]>.65))})
    if len({r['sha256'] for r in records})!=len(records):raise ValueError('Duplicate clips')
    return {'kind':'lmmi-quarantined-acoustic-audit','version':1,'source_notice_sha256':hashlib.sha256(notice.read_bytes()).hexdigest(),
      'source_notice':notice.read_text(),'clips':records,'total_seconds':sum(r['duration_seconds'] for r in records),
      'total_frames':sum(r['frames'] for r in records),'admitted_for_training':False,
      'speaker_groups_verified':False,'phoneme_alignments_verified':False,'model_created':False}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--notice',type=Path,required=True)
    p.add_argument('--output',type=Path,required=True);p.add_argument('wav',type=Path,nargs='+')
    a=p.parse_args();a.output.write_text(json.dumps(audit(a.wav,a.notice),indent=2,allow_nan=False)+'\n')
