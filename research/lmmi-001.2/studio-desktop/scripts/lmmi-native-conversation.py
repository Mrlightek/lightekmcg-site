"""Native multi-profile candidate decoding; no speaker identification or automatic admission."""
from collections import defaultdict
import math
import numpy as np

MAX_PROFILES=6
MAX_PATHS=128

def joint_phones(x,models,seq):
    """Segmental decode over independently calibrated profile models.
    Reject intervals whose eligible profiles disagree on the phone label.
    Keep profile evidence for the selected interval. Distances normalized by
    per-class rejection threshold are engineering costs, not probabilities.
    """
    if not 1<=len(models)<=MAX_PROFILES:raise ValueError('Select 1–6 ready profiles')
    f,active=seq.frame_features(x);n=len(f)
    if n>seq.MAX_FRAMES:raise ValueError('Region exceeds 12 seconds')
    specs=[]
    for lang,model in sorted(models.items()):
        keys=sorted(model['phones']);v=[model['phones'][p] for p in keys]
        if len(keys)<2:continue
        specs.append((lang,keys,np.array([p['prototype'] for p in v]),
          *[np.array([p[k] for p in v]) for k in ('min_frames','max_frames','typical_frames','limit','margin')]))
    if not specs:return []
    maxd=int(max(max(s[4]) for s in specs))
    cumulative=np.vstack((np.zeros((1,seq.DIMS)),np.cumsum(f,axis=0)))
    activity=np.r_[0,np.cumsum(active.astype(int))]
    dp=np.full(n+1,np.inf);dp[0]=0;back=[None]*(n+1)
    for end in range(1,n+1):
        if not active[end-1] and np.isfinite(dp[end-1]):
            dp[end]=dp[end-1]+.015;back[end]=(end-1,None,[],0.)
        durations=np.arange(2,min(end,maxd)+1);starts=end-durations
        possible=np.isfinite(dp[starts])&((activity[end]-activity[starts])>=durations*.60)
        durations=durations[possible];starts=starts[possible]
        if not len(starts):continue
        a=starts+durations//4;b=end-durations//4
        mean=(cumulative[b]-cumulative[a])/(b-a)[:,None]
        accepted=defaultdict(list)
        for lang,keys,proto,mins,maxs,typical,limits,margins in specs:
            ds=np.sqrt(np.mean((mean[:,None,:]-proto[None,:,:])**2,axis=2))
            idx=np.argmin(ds,axis=1);d=ds[np.arange(len(idx)),idx];second=np.partition(ds,1,axis=1)[:,1]
            ok=(durations>=mins[idx])&(durations<=maxs[idx])&(d<=limits[idx])&((second-d)>=margins[idx])
            for j in np.flatnonzero(ok):
                k=idx[j];cost=float(d[j]/max(limits[k],1e-12))**2*durations[j]+.22+.50*np.log(durations[j]/typical[k])**2
                accepted[j].append((keys[k],lang,cost))
        for j,items in accepted.items():
            if len({p for p,_,_ in items})!=1:continue
            cost=min(c for _,_,c in items);total=dp[starts[j]]+cost
            if total<dp[end]:
                dp[end]=total;back[end]=(int(starts[j]),items[0][0],sorted(l for _,l,_ in items),cost)
    if not np.isfinite(dp[n]):return []
    out=[];end=n
    while end:
        start,p,langs,cost=back[end]
        if p:out.append({'phone':p,'start_ms':start*10,'end_ms':min(end*10,len(x)/seq.RATE*1000),
                         'profiles':langs,'cost':float(cost)})
        end=start
    return out[::-1]

def tagged_paths(phones,models):
    """Exact tagged lexicon parsing. A word needs acoustic support in its own
    profile for every constituent phone; never choose a dialect on text alone."""
    index=defaultdict(list)
    for lang,model in sorted(models.items()):
        for w in model.get('words',[]):
            if w['phones']:index[w['phones'][0]].append((lang,w))
    n=len(phones);paths=[[] for _ in range(n+1)];paths[0]=[[]]
    for i in range(n):
        if not paths[i]:continue
        for lang,w in index[phones[i]['phone']]:
            end=i+len(w['phones'])
            if end>n or [p['phone'] for p in phones[i:end]]!=w['phones'] or any(lang not in p['profiles'] for p in phones[i:end]):continue
            token={'text':w['text'],'language':lang,'start_ms':phones[i]['start_ms'],'end_ms':phones[end-1]['end_ms']}
            for path in paths[i]:
                candidate=path+[token]
                if candidate not in paths[end]:
                    if len(paths[end])>=MAX_PATHS:return None
                    paths[end].append(candidate)
    return paths[n]

def analyze(x,models,rec,seq):
    spans=rec.segment(x);parts=[]
    for lo,hi in spans:
        region=x[lo:hi];p={'start_ms':lo/seq.RATE*1000,'end_ms':hi/seq.RATE*1000,'status':'unrecognized','phones':[],'words':[]}
        # Timing and signal descriptions, never inferred identity/emotion.
        p['rms_dbfs']=round(20*math.log10(max(1e-8,float(np.sqrt(np.mean(region**2))))),2)
        if models:
            try:phones=joint_phones(region,models,seq)
            except ValueError as e:p['reason']=str(e);phones=[]
            for phone in phones:
                for t in ('start_ms','end_ms'):phone[t]=round(phone[t]+p['start_ms'],1)
            p['phones']=phones
            paths=tagged_paths(phones,models) if phones else []
            if paths and len(paths)==1:
                p.update(status='candidate',words=paths[0],text=' '.join(w['text'] for w in paths[0]))
            elif paths:
                p['alternatives']=[[{'text':w['text'],'language':w['language']} for w in path] for path in paths[:8]]
                p['reason']='More than one profile or word sequence fits; review required'
            else:p.setdefault('reason','No reliable complete tagged word sequence')
        else:p['reason']='No current native sequence models for the selected profiles'
        parts.append(p)
    complete=bool(parts) and all(p['status']=='candidate' for p in parts)
    # Never assert a switch across ambiguous gaps. Only adjacent resolved words.
    switches=[]
    previous=None
    for p in parts:
        if p['status']!='candidate':previous=None;continue
        for w in p['words']:
            if previous and previous['language']!=w['language']:
                switches.append({'at_ms':w['start_ms'],'from':previous['language'],'to':w['language']})
            previous=w
    return {'status':'candidate' if complete else 'needs_review','segments':parts,
            'text':' '.join(p['text'] for p in parts) if complete else '',
            'switch_candidates':switches,'ready_profiles':sorted(models),
            'speech_region_count':len(parts),'detected_region_ms':round(sum(p['end_ms']-p['start_ms'] for p in parts),1),
            'inter_region_pause_ms':[round(b['start_ms']-a['end_ms'],1) for a,b in zip(parts,parts[1:])],
            'method':'native_tagged_sequence_v1','training_admitted':False,'speaker_identity_verified':False}
