#!/usr/bin/env python3
"""Offline acoustic-duration forced alignment proposal; never creates reviewed labels."""
import argparse, hashlib, importlib.util, json, math, subprocess
from pathlib import Path
import numpy as np
from scipy.signal import resample_poly
spec=importlib.util.spec_from_file_location('corpus',Path(__file__).with_name('lmmi-train-vocal-corpus.py'))
corpus=importlib.util.module_from_spec(spec);spec.loader.exec_module(corpus)
RATE=16000
HOP=160
WINDOW=480
MAX_FRAMES=6000
MAX_STATES=400
VOWELS=set('AA AE AH AO EH ER IH IY UH UW AY AW EY OW OY AOPEN EMID OMID IBASE UBASE EOPEN OOPEN ISHORT USHORT ANAS ENAS ONAS ECLNAS ONOPEN INAS UNAS ALONG ILONG ULONG ANLONG INLONG UNLONG ELONG OLONG JIE JUO JOU'.split())
SONORANTS=set('M N NG L R W Y'.split())
UNVOICED=set('S SH F TH HH'.split())
VOICED=set('Z ZH V DH UVR'.split())
STOPS=set('P B T D K G CH JH'.split())
def acoustic_features(samples,rate):
    g=math.gcd(rate,RATE)
    x=resample_poly(samples,RATE//g,rate//g) if rate!=RATE else samples
    n=math.ceil(len(x)/HOP)
    if not 1<=n<=MAX_FRAMES:raise ValueError('Use a clip of at most 60 seconds')
    padded=np.pad(x,(WINDOW//2,WINDOW//2+HOP))
    frames=np.stack([padded[i*HOP:i*HOP+WINDOW] for i in range(n)])
    frames-=frames.mean(axis=1,keepdims=True)
    rms=np.sqrt(np.mean(frames**2,axis=1))
    db=20*np.log10(np.maximum(rms,1e-7))
    # Robust activity normalization, not fixed recording gain.
    top=np.percentile(db,90);floor=np.percentile(db,10)
    activity=np.clip((db-max(top-42,floor-3))/max(12,top-max(top-42,floor-3)),0,1)
    fft=np.fft.rfft(frames*np.hanning(WINDOW),n=512,axis=1)
    power=abs(fft)**2;freq=np.fft.rfftfreq(512,1/RATE)
    total=np.maximum(power.sum(axis=1),1e-12)
    high=power[:,freq>=2500].sum(axis=1)/total
    low=power[:,freq<=600].sum(axis=1)/total
    normalized=power/total[:,None]
    flux=np.r_[0,np.sqrt(np.sum(np.diff(normalized,axis=0)**2,axis=1))]
    flux=np.clip(flux/max(.02,np.percentile(flux,85)),0,1)
    periodicity=np.zeros(n)
    for lag in range(int(RATE/400),min(int(RATE/70),WINDOW//2)):
        a,b=frames[:,:-lag],frames[:,lag:]
        den=np.sqrt(np.sum(a*a,axis=1)*np.sum(b*b,axis=1))
        periodicity=np.maximum(periodicity,np.sum(a*b,axis=1)/np.maximum(den,1e-10))
    periodicity*=np.clip(activity*2,0,1)
    return np.column_stack((activity,periodicity,high,low,flux)),len(x)/RATE*1000

def costs(phone,f):
    a,v,h,l,_=f.T
    if phone=='REST':return 4*a*a+1.4*v*v
    if phone in VOWELS:return 1.8*(1-a)**2+2.0*(1-v)**2+1.6*h*h
    if phone in SONORANTS:return 1.4*(1-a)**2+1.1*(1-v)**2+1.4*h*h
    if phone in UNVOICED:return 1.2*(1-a)**2+2.4*v*v+1.4*(1-h)**2
    if phone in VOICED:return 1.0*(1-a)**2+.7*(v-.45)**2+1.0*(1-h)**2
    if phone in STOPS:return .5*a*a+.5*v*v+.15*l*l
    raise ValueError('Unsupported phoneme class: '+phone)

def align(states,f,duration_ms):
    n=len(f);m=len(states)
    if not 1<=m<=MAX_STATES or n>MAX_FRAMES:raise ValueError('Alignment study bounds exceeded')
    if not any(s['phone']!='REST' for s in states):raise ValueError('No speech phones')
    scale=np.clip(duration_ms/max(1,sum(s['prior_ms'] for s in states)),.35,3.)
    dp=np.full(n+1,np.inf);dp[0]=0
    back=np.full((m,n+1),-1,dtype=np.int32)
    # Semi-Markov monotonic search: each state consumes a bounded number of frames.
    # Optional word/edge silence may consume zero frames; phone labels may not.
    for i,s in enumerate(states):
        phone=s['phone'];rest=phone=='REST'
        prior=max(1,s['prior_ms']*scale/10)
        low=0 if rest else 2
        high=min(n,150 if rest else max(8,int(prior*3.5)))
        cumulative=np.r_[0,np.cumsum(costs(phone,f))]
        nxt=np.full(n+1,np.inf)
        for d in range(low,high+1):
            end=np.arange(d,n+1);start=end-d
            duration_penalty=(.12 if rest else .65)*((d-prior)/max(2,prior))**2
            if rest and d==0:duration_penalty=.035
            score=dp[start]+cumulative[end]-cumulative[start]+duration_penalty
            # Weak boundary reward: acoustic change, not inferred phoneme certainty.
            if not rest and d:score-=.20*np.r_[f[:,4],0][start]
            improve=score<nxt[end]
            nxt[end[improve]]=score[improve];back[i,end[improve]]=start[improve]
        dp=nxt
    if not np.isfinite(dp[n]):raise ValueError('No feasible alignment for transcript and duration')
    end=n;phones=[]
    for i in range(m-1,-1,-1):
        start=int(back[i,end]);s=states[i]
        if start<0:raise ValueError('Broken alignment path')
        if end>start:
            a,b=min(duration_ms,start*10),min(duration_ms,end*10)
            if b>a:
                phones.append({'phone':s['phone'],'stress':s['stress'],'word_index':s['word_index'],
                  'start_ms':round(a,3),'end_ms':round(b,3),
                  'mean_activity':round(float(f[start:end,0].mean()),4),
                  'mean_periodicity':round(float(f[start:end,1].mean()),4)})
        end=start
    if end!=0:raise ValueError('Incomplete alignment path')
    phones.reverse()
    return phones,float(dp[n]/n)

def propose(input_path):
    input_path=input_path.resolve();root=input_path.parent
    req=json.loads(input_path.read_text())
    if req.get('version')!=1 or not 1<=len(req.get('clips',[]))<=64:raise ValueError('Expected bounded alignment input')
    clips=req['clips']
    if len({c['id'] for c in clips})!=len(clips):raise ValueError('Duplicate clip id')
    planning=[{k:c[k] for k in ('id','text','language','pronunciations') if k in c} for c in clips]
    planned=json.loads(subprocess.run(['node',str(Path(__file__).with_name('lmmi-alignment-phones.mjs'))],
        input=json.dumps(planning),text=True,capture_output=True,check=True).stdout)
    results=[]
    for c,p in zip(clips,planned):
        # Validate actual source even when the transcript is blocked.
        path=corpus.checked_file(root,c['path'],c['sha256'])
        row={'id':c['id'],'sha256':c['sha256'],'language':c['language'],
             'transcript_sha256':hashlib.sha256(c['text'].encode()).hexdigest(),
             'alignment':'candidate_unreviewed','training_admitted':False}
        if p['status']=='blocked':
            results.append({**row,'status':'blocked','reason':p['reason']});continue
        try:
            x,rate=corpus.read_pcm(path);f,duration=acoustic_features(x,rate)
            phones,score=align(p['states'],f,duration)
            results.append({**row,'status':'candidate','duration_ms':duration,'method':'heuristic_semimarkov_v1',
                'objective_per_frame':score,'estimated_words':p['estimated_words'],'phones':phones})
        except ValueError as e:results.append({**row,'status':'blocked','reason':str(e)})
    return {'kind':'lmmi-phoneme-alignment-proposals','version':1,'review_required':True,
        'training_admitted':False,'source_input_sha256':hashlib.sha256(input_path.read_bytes()).hexdigest(),'clips':results}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('input',type=Path);p.add_argument('output',type=Path)
    a=p.parse_args();a.output.write_text(json.dumps(propose(a.input),indent=2,allow_nan=False)+'\n')
