#!/usr/bin/env python3
"""Learn delivery changes from reviewed same-speaker, same-prompt neutral pairs."""
import argparse, importlib.util, json, math, tempfile
from pathlib import Path
import numpy as np
def load(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
cv=load('conversation','lmmi-train-conversation.py')
review=load('performance','lmmi-performance-review.py')
c=cv.c
FIELDS=('pitch_offset_st','pitch_range_scale','duration_scale','energy_offset_db')
BOUNDS=((-8,8),(.5,2),(.65,1.6),(-12,9))
BASE=np.array([0,1,1,0])
def signature(clip):
    return tuple(p['phone'] for p in clip['phones'] if p['phone']!='REST')
def measure(clip,path):
    x,rate=c.read_pcm(path);spans=cv.phrases(clip['phones']);f0=[];energy=[]
    for lo,hi in spans:
        for ms in np.arange(lo+20,hi-19,10):
            y=x[round((ms-20)*rate/1000):round((ms+20)*rate/1000)]
            f=c.pitch(y,rate)
            if f is not None:
                f0.append(12*np.log2(f));energy.append(20*np.log10(max(1e-5,np.sqrt(np.mean(y*y)))))
    if len(f0)<10 or not spans:return None
    return np.array([np.median(f0),max(1,np.percentile(f0,90)-np.percentile(f0,10)),
        spans[-1][1]-spans[0][0],np.median(energy)])
def fit(manifest):
    # Validate the full corpus, then train the neutral acoustic reference only on reviewed neutral takes.
    admitted=c.fit(manifest)
    m=json.loads(manifest.read_text());root=manifest.resolve().parent;pairs={}
    neutral_clips=[clip for clip in m['clips'] if 'performance' in clip and review.validate_performance(clip['performance'])['delivery']=='neutral']
    with tempfile.NamedTemporaryFile(mode='w',suffix='.json',dir=root) as neutral_manifest:
        json.dump({**m,'clips':neutral_clips},neutral_manifest);neutral_manifest.flush()
        model=cv.fit(Path(neutral_manifest.name))
    model['neutral_reference_sha256']=model['corpus_sha256']
    model['corpus_sha256']=admitted['corpus_sha256']
    for key in ('prosody','transitions','conversation'):model[key]['corpus_sha256']=model['corpus_sha256']
    model['source_notices']=admitted['source_notices']
    for clip in m['clips']:
        if 'performance' not in clip:continue
        p=review.validate_performance(clip['performance'])
        key=(clip['language'],clip['split'],clip['speaker_group'],clip['source'],p['prompt_id'])
        group=pairs.setdefault(key,{})
        if p['delivery'] in group:raise ValueError('Duplicate performance take for paired prompt; review one take per delivery')
        path=c.checked_file(root,clip['path'],clip['sha256'])
        group[p['delivery']]=(signature(clip),measure(clip,path))
    pools={}
    for (lang,split,speaker,source,prompt),group in pairs.items():
        if 'neutral' not in group:continue
        sig,neutral=group['neutral']
        if neutral is None:continue
        for delivery,(other,values) in group.items():
            if delivery=='neutral' or values is None:continue
            if other!=sig:raise ValueError('Matched performance prompt phonemes differ')
            delta=np.array([values[0]-neutral[0],values[1]/neutral[1],values[2]/neutral[2],values[3]-neutral[3]])
            # Do not fit extrapolated outlier effects.
            delta=np.clip(delta,[x[0] for x in BOUNDS],[x[1] for x in BOUNDS])
            pools.setdefault((lang,delivery),{}).setdefault((split,speaker),[]).append(delta)
    languages={}
    for (lang,delivery),groups in sorted(pools.items()):
        if lang not in model['conversation']['languages']:continue
        result=cv.pooled(groups)
        if result is None:continue
        target,held,n,h=result
        mae=np.mean(abs(held-target),axis=0);baseline=np.mean(abs(held-BASE),axis=0)
        languages.setdefault(lang,{})[delivery]={**dict(zip(FIELDS,target.tolist())),
            'train_speakers':n,'heldout_speakers':h,
            'heldout':{k:{'mae':float(e),'neutral_baseline_mae':float(b)} for k,e,b in zip(FIELDS,mae,baseline)}}
    if not languages:raise ValueError('No supported reviewed expressive pairs: require three training and one held-out speaker')
    model['expression']={'kind':'lmmi-pooled-expression','version':1,'evidence':model['evidence'],
        'corpus_sha256':model['corpus_sha256'],'acceptance':'research_only','languages':languages}
    return model
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for k in ('manifest','output'):p.add_argument(k,type=Path)
    a=p.parse_args();a.output.write_text(json.dumps(fit(a.manifest),indent=2,allow_nan=False)+'\n')
