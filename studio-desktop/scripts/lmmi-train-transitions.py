#!/usr/bin/env python3
"""Fit pooled context-dependent acoustic transition curves from reviewed speech."""
import argparse, importlib.util, json, math
from pathlib import Path
import numpy as np
spec=importlib.util.spec_from_file_location('acoustic',Path(__file__).with_name('lmmi-train-acoustic.py'))
a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a)
KNOTS=9
SPAN_MS=45

def centered(x,center,lo,hi):
    center=round(center)
    start,end=center-a.FRAME//2,center+a.FRAME//2
    left,right=max(lo,start),min(hi,end)
    frame=x[left:right]
    return np.pad(frame,(left-start,end-right))

def boundary_records(clip,path):
    """Measure contiguous speech boundaries, never bridge a rest or recording gap."""
    x=a.load_resampled(path)
    phones=clip['phones']
    # Same energy reference as the three-phase acoustic trainer.
    local=[]
    for p in phones:
        if p['phone']=='REST':continue
        lo,hi=(round(p[k]*a.RATE/1000) for k in ('start_ms','end_ms'))
        for phase in range(3):
            local.append(a.analyze(centered(x,lo+round((hi-lo)*(phase+.5)/3),lo,hi))[-1])
    if not local:return
    reference=float(np.median(local))
    for l,r in zip(phones,phones[1:]):
        if l['phone']=='REST' or r['phone']=='REST' or abs(l['end_ms']-r['start_ms'])> .5:continue
        ld,rd=l['end_ms']-l['start_ms'],r['end_ms']-r['start_ms']
        if min(ld,rd)<20:continue
        boundary=(l['end_ms']+r['start_ms'])/2
        lo,hi=round(l['start_ms']*a.RATE/1000),round(r['end_ms']*a.RATE/1000)
        spans=[min(SPAN_MS,ld*.4),min(SPAN_MS,rd*.4)]
        values=[]
        for t in np.linspace(-1,1,KNOTS):
            center=(boundary+t*spans[int(t>0)])*a.RATE/1000
            y=a.analyze(centered(x,center,lo,hi))
            y[-1]=np.clip(y[-1]-reference,-55,18)
            values.append(y)
        yield l['phone'],r['phone'],np.array(values)

def as_vector(phase):
    return np.array([*phase['spectrum_db'],phase['voicing'],phase['energy_db']])

def baseline(left,right):
    # A linear bridge between independent targets; measured curves are evaluated against it.
    return np.array([(1-t)*as_vector(left[-1])+t*as_vector(right[0]) for t in np.linspace(0,1,KNOTS)])

def fit(manifest):
    model=a.fit(manifest)
    root=manifest.resolve().parent
    m=json.loads(manifest.read_text())
    pools={}
    for c in m['clips']:
        path=a.corpus.checked_file(root,c['path'],c['sha256'])
        for l,r,values in boundary_records(c,path):
            phones=model['languages'].get(c['language'],{})
            if l not in phones or r not in phones:continue
            pools.setdefault((c['language'],l,r),{}).setdefault((c['split'],c['speaker_group']),[]).append(values)
    learned={}
    for (lang,l,r),groups in sorted(pools.items()):
        train=[np.mean(xs,axis=0) for (split,_),xs in groups.items() if split=='train']
        test=[np.mean(xs,axis=0) for (split,_),xs in groups.items() if split=='test']
        if len(train)<3 or not test:continue
        curve=np.mean(train,axis=0);held=np.array(test)
        base=baseline(model['languages'][lang][l],model['languages'][lang][r])
        err=np.mean(abs(held-curve),axis=(0,1));base_err=np.mean(abs(held-base),axis=(0,1))
        # Retain measurable held-out comparison, including regressions.
        target=[{'spectrum_db':x[:a.BANDS].tolist(),'voicing':float(x[-2]),'energy_db':float(x[-1])} for x in curve]
        learned.setdefault(lang,{})[l+'>'+r]={'knots':target,'train_speakers':len(train),
            'heldout_speakers':len(test),'heldout':{'spectrum_mae_db':float(err[:a.BANDS].mean()),
                'baseline_spectrum_mae_db':float(base_err[:a.BANDS].mean()),
                'voicing_mae':float(err[-2]),'baseline_voicing_mae':float(base_err[-2]),
                'energy_mae_db':float(err[-1]),'baseline_energy_mae_db':float(base_err[-1])}}
    if not learned:raise ValueError('No reviewed transitions with three training and independent held-out speakers')
    model['transitions']={'version':1,'kind':'lmmi-pooled-coarticulation','corpus_sha256':model['corpus_sha256'],
        'evidence':model['evidence'],'span_ms':SPAN_MS,'knots':KNOTS,'languages':learned}
    return model
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('manifest',type=Path);p.add_argument('output',type=Path)
    a0=p.parse_args();a0.output.write_text(json.dumps(fit(a0.manifest),indent=2,allow_nan=False)+'\n')
