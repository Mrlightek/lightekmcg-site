#!/usr/bin/env python3
"""Measure and learn speaker-balanced phrase contours; no recording retrieval."""
import argparse, importlib.util, json
from pathlib import Path
import numpy as np
spec=importlib.util.spec_from_file_location('transitions',Path(__file__).with_name('lmmi-train-transitions.py'))
t=importlib.util.module_from_spec(spec);spec.loader.exec_module(t)
c=t.a.corpus
KNOTS=7
PAUSE_MS=120

def phrases(phones):
    """Split at long inter-phone gaps or rests; ignore leading/trailing silence."""
    spans=[]
    for p in phones:
        if p['phone']=='REST':continue
        lo,hi=p['start_ms'],p['end_ms']
        if spans and lo-spans[-1][1]<PAUSE_MS:
            spans[-1][1]=hi
        else:spans.append([lo,hi])
    return spans

def measure(clip,path):
    x,rate=c.read_pcm(path)
    spans=phrases(clip['phones'])
    frames=[]
    for lo,hi in spans:
        local=[]
        for ms in np.arange(lo+20,hi-19,10):
            a,b=round((ms-20)*rate/1000),round((ms+20)*rate/1000)
            y=x[a:b]
            f=c.pitch(y,rate)
            energy=20*np.log10(max(1e-5,np.sqrt(np.mean(y*y))))
            local.append(((ms-lo)/(hi-lo),f,energy))
        frames.append(local)
    allframes=[f for fs in frames for f in fs]
    voiced=[f[1] for f in allframes if f[1] is not None]
    ref=float(np.median(voiced)) if voiced else None
    energy_ref=float(np.median([f[2] for f in allframes])) if allframes else 0
    curves=[]
    for span,fs in zip(spans,frames):
        if span[1]-span[0]<350 or not ref:continue
        bins=[[] for _ in range(KNOTS)];eb=[[] for _ in range(KNOTS)]
        for pos,f,e in fs:
            i=min(KNOTS-1,int(pos*KNOTS))
            if f is not None:bins[i].append(12*np.log2(f/ref))
            eb[i].append(e-energy_ref)
        known=[i for i,b in enumerate(bins) if b]
        if len(known)<4 or known[0]>1 or known[-1]<KNOTS-2 or not all(eb):continue
        pitch=np.interp(range(KNOTS),known,[np.median(bins[i]) for i in known])
        energy=[np.median(b) for b in eb]
        curves.append(np.c_[np.clip(pitch,-12,12),np.clip(energy,-18,12)])
    pauses=[b[0]-a[1] for a,b in zip(spans,spans[1:]) if PAUSE_MS<=b[0]-a[1]<=1500]
    return curves,pauses,{'phrases':len(spans),'frames':len(allframes),'voiced_frames':len(voiced),'eligible_curves':len(curves)}

def pooled(groups):
    train=[np.mean(v,axis=0) for (split,_),v in groups.items() if split=='train' and v]
    test=[np.mean(v,axis=0) for (split,_),v in groups.items() if split=='test' and v]
    if len(train)<3 or not test:return None
    target=np.mean(train,axis=0)
    return target,np.array(test),len(train),len(test)

def fit(manifest):
    # Reuse all source, speaker split, timing and audio hash checks, and K acoustic model.
    model=t.fit(manifest)
    m=json.loads(manifest.read_text());root=manifest.resolve().parent;curves={};pauses={}
    for clip in m['clips']:
        path=c.checked_file(root,clip['path'],clip['sha256'])
        v,p,_=measure(clip,path)
        key=(clip['split'],clip['speaker_group']);lang=clip['language']
        curves.setdefault(lang,{}).setdefault(key,[]).extend(v)
        pauses.setdefault(lang,{}).setdefault(key,[]).extend(p)
    languages={}
    for lang,groups in curves.items():
        if lang not in model['languages']:continue
        fit_result=pooled(groups)
        if fit_result is None:continue
        target,test,n,h=fit_result
        baseline=np.mean(np.abs(test),axis=(0,1))
        mae=np.mean(np.abs(test-target),axis=(0,1))
        result={'pitch_st':target[:,0].tolist(),'energy_db':target[:,1].tolist(),
                'train_speakers':n,'heldout_speakers':h,
                'heldout':{'pitch_mae_st':float(mae[0]),'flat_pitch_mae_st':float(baseline[0]),
                           'energy_mae_db':float(mae[1]),'flat_energy_mae_db':float(baseline[1])}}
        pause=pooled(pauses[lang])
        if pause is not None:
            v,held,pn,ph=pause
            result['pause']={'ms':float(v),'train_speakers':pn,'heldout_speakers':ph,
                'heldout_mae_ms':float(np.mean(abs(held-v))),
                'baseline_245ms_mae':float(np.mean(abs(held-245)))}
        languages[lang]=result
    if not languages:raise ValueError('No supported phrase contours: require three training and one held-out speaker')
    model['conversation']={'kind':'lmmi-pooled-conversation','version':1,'corpus_sha256':model['corpus_sha256'],
        'evidence':model['evidence'],'knots':KNOTS,'pause_threshold_ms':PAUSE_MS,
        'languages':languages,'acceptance':'research_only'}
    return model

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for name in ('manifest','output'):p.add_argument(name,type=Path)
    a=p.parse_args();a.output.write_text(json.dumps(fit(a.manifest),indent=2,allow_nan=False)+'\n')
