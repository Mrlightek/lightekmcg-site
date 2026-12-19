#!/usr/bin/env python3
"""Bounded, local, speaker-pooled phrase recognition. No external model or inference."""
import math
import re
import unicodedata
import wave
from pathlib import Path
import hashlib
from collections import defaultdict

import numpy as np
from scipy.signal import resample_poly
from scipy.fft import dct

RATE=16000
HOP=160
FRAME=400
STEPS=48
DIMS=24
MAX_LABELS=128
MIN_TRAIN=3
MIN_TEST=2

def normalized_text(text):
    return ' '.join(re.findall(r"[^\W_]+(?:['’][^\W_]+)*",unicodedata.normalize('NFC',text).casefold(),re.UNICODE))

def read_audio(path,digest):
    path=Path(path)
    data=path.read_bytes()
    if hashlib.sha256(data).hexdigest()!=digest:raise ValueError('Recognition source hash mismatch')
    with wave.open(str(path)) as w:
        n,rate=w.getnframes(),w.getframerate()
        if w.getnchannels()!=1 or w.getsampwidth()!=2 or not 8000<=rate<=48000 or not 0<n<=rate*60:
            raise ValueError('Invalid recognition WAV')
        x=np.frombuffer(w.readframes(n),dtype='<i2').astype(float)/32768
    if len(x)!=n:raise ValueError('Truncated recognition WAV')
    g=math.gcd(rate,RATE)
    return resample_poly(x,RATE//g,rate//g) if rate!=RATE else x

def segment(x):
    """Energy-based speech activity candidates, not speaker diarization or word timing."""
    n=math.ceil(len(x)/HOP)
    chunks=np.pad(x,(0,n*HOP-len(x))).reshape(n,HOP)
    db=20*np.log10(np.maximum(1e-8,np.sqrt(np.mean(chunks**2,axis=1))))
    high=float(np.percentile(db,90))
    # Relative threshold, bounded floor to avoid interpreting silent noise as speech.
    active=db>=max(-48,high-28)
    idx=np.flatnonzero(active)
    if not len(idx):return []
    breaks=np.flatnonzero(np.diff(idx)>=36)+1 # at least 350 ms inactivity
    spans=[]
    for group in np.split(idx,breaks):
        if len(group)<12:continue
        lo=max(0,int(group[0])-8)*HOP
        hi=min(len(x),(int(group[-1])+9)*HOP)
        if hi-lo>=RATE*.25:spans.append((lo,hi))
    return spans

def features(x):
    if not RATE*.25<=len(x)<=RATE*12:
        raise ValueError('Native recognizer supports phrases of 0.25–12 seconds')
    n=math.ceil(len(x)/HOP)
    padded=np.pad(x,(FRAME//2,FRAME//2+HOP))
    f=np.stack([padded[i*HOP:i*HOP+FRAME] for i in range(n)])
    f-=f.mean(axis=1,keepdims=True)
    power=abs(np.fft.rfft(f*np.hanning(FRAME),n=512,axis=1))**2
    freq=np.fft.rfftfreq(512,1/RATE)
    mel=lambda v:2595*np.log10(1+v/700)
    bins=700*(10**(np.linspace(mel(90),mel(7600),34)/2595)-1)
    bank=np.stack([np.maximum(0,np.minimum((freq-a)/(b-a),(c-freq)/(c-b))) for a,b,c in zip(bins,bins[1:],bins[2:])])
    log=np.log(np.maximum(power@bank.T,1e-10))
    cep=dct(log,type=2,norm='ortho',axis=1)[:,1:13]
    # Clip-level cepstral mean normalization attenuates channel and vocal timbre.
    cep=cep-cep.mean(axis=0,keepdims=True)
    cep=np.clip(cep/5,-5,5)
    delta=np.gradient(cep,axis=0)
    values=np.c_[cep,delta]
    return np.stack([np.interp(np.linspace(0,n-1,STEPS),np.arange(n),values[:,i]) for i in range(DIMS)],axis=1)

def signature(x):
    spans=segment(x)
    if len(spans)!=1:raise ValueError('Use one uninterrupted phrase per recognition training example')
    lo,hi=spans[0]
    return features(x[lo:hi])

def distance(a,b):
    # Time-normalized cepstral distance; no saved individual recordings or templates.
    return float(np.sqrt(np.mean((a-b)**2)))

def fit(examples):
    """Examples contain (text, split, speaker, feature tensor); no test features enter prototypes."""
    grouped=defaultdict(lambda:defaultdict(list));split_by_speaker={}
    for text,split,speaker,f in examples:
        label=normalized_text(text)
        if not label or len(label)>180 or split not in ('train','test'):continue
        if np.shape(f)!=(STEPS,DIMS) or not np.isfinite(f).all():raise ValueError('Invalid features')
        if split_by_speaker.setdefault(speaker,split)!=split:raise ValueError('Recognition speaker leakage')
        grouped[label][(split,speaker)].append(np.asarray(f))
    if len(grouped)>MAX_LABELS:raise ValueError('Recognition pilot supports at most 128 distinct phrases')
    eligible={}
    for label,g in sorted(grouped.items()):
        train=[np.mean(v,axis=0) for (s,_),v in g.items() if s=='train']
        test=[np.mean(v,axis=0) for (s,_),v in g.items() if s=='test']
        if len(train)>=MIN_TRAIN and len(test)>=MIN_TEST:
            eligible[label]=(np.mean(train,axis=0),test,len(train),len(test))
    if len(eligible)<2:
        return {'status':'waiting','message':'Need at least two repeated reviewed phrases, each from three training and two held-out contributors.','eligible_phrases':len(eligible)}
    # Evaluate every held-out speaker average against all competing pooled prototypes.
    models={k:v[0] for k,v in eligible.items()}
    results={k:[] for k in models}
    for truth,(_,held,_,_) in eligible.items():
        for f in held:
            distances={k:distance(f,model) for k,model in models.items()}
            results[truth].append(distances)
    total=sum(map(len,results.values()))
    correct=sum(min(row,key=row.get)==truth for truth,rows in results.items() for row in rows)
    if correct!=total:
        return {'status':'blocked','message':'Held-out phrase confusion detected; add clearer or more diverse examples.',
                'eligible_phrases':len(eligible),'heldout_correct':correct,'heldout_total':total}
    labels={}
    for label,(proto,_,n,h) in eligible.items():
        positives=[r[label] for r in results[label]]
        negatives=[r[label] for other,rows in results.items() if other!=label for r in rows]
        worst=max(positives);nearest=min(negatives)
        margins=[min(v for key,v in row.items() if key!=label)-row[label] for row in results[label]]
        if worst>=nearest or min(margins)<=0:
            return {'status':'blocked','message':'Held-out distance bands overlap; cannot set a conservative rejection threshold.',
                    'eligible_phrases':len(eligible),'heldout_correct':correct,'heldout_total':total}
        labels[label]={'prototype':proto.tolist(),'distance_limit':worst+.20*(nearest-worst),
                       'minimum_margin':.80*min(margins),'training_speakers':n,'heldout_speakers':h}
    return {'kind':'lmmi-native-phrase-recognizer','version':1,'status':'research_model',
            'labels':labels,'eligible_phrases':len(labels),'heldout_correct':correct,'heldout_total':total,
            'acceptance':'research_only','unknown_speech_validated':False}

def recognize(x,model=None):
    spans=segment(x);parts=[]
    for lo,hi in spans:
        part={'start_ms':round(lo/RATE*1000,1),'end_ms':round(hi/RATE*1000,1),'status':'unrecognized'}
        if model and model.get('status')=='research_model':
            try:f=features(x[lo:hi])
            except ValueError:pass
            else:
                ranked=sorted((distance(f,np.asarray(v['prototype'])),key) for key,v in model['labels'].items())
                d,label=ranked[0];margin=ranked[1][0]-d;rule=model['labels'][label]
                if d<=rule['distance_limit'] and margin>=rule['minimum_margin']:
                    part.update(status='candidate',text=label,distance=d,margin=margin)
        parts.append(part)
    complete=bool(parts) and all(p['status']=='candidate' for p in parts)
    return {'status':'candidate' if complete else 'needs_transcript','segments':parts,
            'text':' '.join(p['text'] for p in parts) if complete else '',
            'method':'native_pooled_phrase_v1','training_admitted':False,
            'reason':'Research-only known-phrase candidates; verify words before learning.' if complete else
                     'No reliable complete phrase match. Recording retained; add or correct exact words when available.'}
