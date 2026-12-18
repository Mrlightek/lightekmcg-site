#!/usr/bin/env python3
"""Native speaker-pooled segmental phoneme recognition and learned word decoding.

Research-only, bounded vocabulary; no external models, waveform retrieval or automatic
admission of labels. The decoder can compose word sequences never present in training.
"""
from collections import defaultdict
import math
import numpy as np
from scipy.fft import dct

RATE=16000
HOP=160
FRAME=400
DIMS=14
MAX_PHONES=96
MAX_WORDS=1024
MAX_FRAMES=1200
MAX_PHONE_FRAMES=160
MIN_TRAIN=3
MIN_TEST=2
VOWELS=set('AA AE AH AO EH ER IH IY UH UW AY AW EY OW OY AOPEN EMID OMID IBASE UBASE EOPEN OOPEN ISHORT USHORT ANAS ENAS ONAS ECLNAS ONOPEN INAS UNAS ALONG ILONG ULONG ANLONG INLONG UNLONG ELONG OLONG JIE JUO JOU'.split())

def frame_features(x):
    n=math.ceil(len(x)/HOP)
    if not 1<=n<=6000:raise ValueError('Expected bounded 16 kHz audio')
    padded=np.pad(x,(FRAME//2,FRAME//2+HOP))
    f=np.stack([padded[i*HOP:i*HOP+FRAME] for i in range(n)])
    f-=f.mean(axis=1,keepdims=True)
    db=20*np.log10(np.maximum(1e-8,np.sqrt(np.mean(f**2,axis=1))))
    active=db>=max(-48,float(np.percentile(db,90))-28)
    power=abs(np.fft.rfft(f*np.hanning(FRAME),n=512,axis=1))**2
    freq=np.fft.rfftfreq(512,1/RATE)
    mel=lambda v:2595*np.log10(1+v/700)
    bins=700*(10**(np.linspace(mel(90),mel(7600),34)/2595)-1)
    bank=np.stack([np.maximum(0,np.minimum((freq-a)/(b-a),(c-freq)/(c-b))) for a,b,c in zip(bins,bins[1:],bins[2:])])
    log=np.log(np.maximum(power@bank.T,1e-12))
    # Frame-relative spectrum, not utterance mean normalization (which would
    # erase useful phoneme differences across distinct utterances).
    log=np.maximum(log-log.max(axis=1,keepdims=True),-18)
    cep=dct(log,type=2,norm='ortho',axis=1)[:,1:DIMS+1]/5
    return cep,active

def examples(x,phones):
    f,active=frame_features(x)
    result=[]
    for p in phones:
        if p['phone']=='REST':continue
        lo=max(0,math.ceil(p['start_ms']/10));hi=min(len(f),math.ceil(p['end_ms']/10))
        if not 2<=hi-lo<=MAX_PHONE_FRAMES:continue
        # Use the central half to estimate each phone's spectrum and avoid
        # neighboring phones; train and decode use the identical summarizer.
        a=lo+(hi-lo)//4;b=hi-(hi-lo)//4
        if not np.any(active[a:b]):continue
        result.append((p['phone'],f[a:b].mean(axis=0),hi-lo))
    return result

def metric(a,b):
    return float(np.sqrt(np.mean((a-b)**2)))

def fit(phone_examples,word_examples):
    """phone_examples: phone, split, speaker, vector, duration (10 ms frames).
    word_examples: written word, reviewed matching phone tuple, split, speaker.
    Only training speakers contribute to models and lexicon.
    """
    groups=defaultdict(lambda:defaultdict(list));splits={}
    for phone,split,speaker,f,d in phone_examples:
        if split not in ('train','test') or phone=='REST':continue
        if splits.setdefault(speaker,split)!=split:raise ValueError('Sequence recognition speaker leakage')
        if np.shape(f)!=(DIMS,) or not np.isfinite(f).all() or not 2<=d<=MAX_PHONE_FRAMES:
            raise ValueError('Invalid phoneme feature')
        groups[phone][split,speaker].append((np.asarray(f),d))
    if len(groups)>MAX_PHONES:raise ValueError('Too many phoneme classes')
    eligible={}
    for phone,g in sorted(groups.items()):
        tr=[v for (s,_),v in g.items() if s=='train']
        te=[v for (s,_),v in g.items() if s=='test']
        if len(tr)>=MIN_TRAIN and len(te)>=MIN_TEST:
            proto=np.mean([np.mean([f for f,_ in v],axis=0) for v in tr],axis=0)
            eligible[phone]=(proto,tr,te)
    if len(eligible)<2:return {'status':'waiting','eligible_phones':len(eligible),'message':'Need two or more phones reviewed across three training and two held-out speakers.'}
    # Calibrate against all eligible competing phone classes. Individual held-out
    # occurrences, not merely a speaker mean, must meet the distance separation.
    models={}
    for phone,(proto,tr,te) in eligible.items():
        positives=[metric(f,proto) for v in te for f,_ in v]
        negatives=[metric(f,proto) for other,(_,_,held) in eligible.items() if other!=phone for v in held for f,_ in v]
        margins=[min(metric(f,op) for other,(op,_,_) in eligible.items() if other!=phone)-metric(f,proto) for v in te for f,_ in v]
        if max(positives)>=min(negatives) or min(margins)<=0:continue
        durations=[d for v in tr+te for _,d in v]
        models[phone]={'prototype':proto.tolist(),'limit':max(positives)+.15*(min(negatives)-max(positives)),
                       'margin':.60*min(margins),'min_frames':max(2,math.floor(min(durations)*.65)),
                       'max_frames':min(MAX_PHONE_FRAMES,math.ceil(max(durations)*1.5)),
                       'typical_frames':float(np.median([d for v in tr for _,d in v])),
                       'train_speakers':len(tr),'heldout_speakers':len(te),'heldout_occurrences':len(positives)}
    lex=defaultdict(set)
    for word,phones,split,speaker in word_examples:
        if splits.setdefault(speaker,split)!=split:raise ValueError('Lexicon speaker leakage')
        if split=='train' and word and len(word)<=80 and 1<=len(phones)<=32 and all(p in models for p in phones):
            lex[word,tuple(phones)].add(speaker)
    if len(lex)>MAX_WORDS:raise ValueError('Too many learned word pronunciations')
    words=[{'text':w,'phones':list(p),'training_speakers':len(s)} for (w,p),s in sorted(lex.items()) if len(s)>=MIN_TRAIN]
    if len(models)<2:
        return {'status':'waiting','eligible_phones':len(eligible),'calibrated_phones':len(models),
                'learned_words':len({w['text'] for w in words}),'message':'Need at least two separated phoneme classes.'}
    return {'kind':'lmmi-native-phoneme-sequence','version':1,'status':'research_model','phones':models,'words':words,
            'eligible_phones':len(eligible),'calibrated_phones':len(models),'learned_words':len({w['text'] for w in words}),
            'pronunciation_variants':len(words)-len({w['text'] for w in words}),
            'heldout_phone_occurrences':sum(v['heldout_occurrences'] for v in models.values()),
            'acceptance':'research_only','unknown_speech_validated':False}

def decode_phones(x,model):
    f,active=frame_features(x);n=len(f)
    if n>MAX_FRAMES:raise ValueError('Speech region exceeds 12-second decoder limit')
    keys=sorted(model['phones'])
    specs=[model['phones'][p] for p in keys]
    proto=np.array([p['prototype'] for p in specs])
    mins=np.array([p['min_frames'] for p in specs]);maxs=np.array([p['max_frames'] for p in specs])
    typical=np.array([p['typical_frames'] for p in specs])
    limits=np.array([p['limit'] for p in specs]);margins=np.array([p['margin'] for p in specs])
    maxd=int(max(maxs))
    cumulative=np.vstack((np.zeros((1,DIMS)),np.cumsum(f,axis=0)))
    activity=np.r_[0,np.cumsum(active.astype(int))]
    dp=np.full(n+1,np.inf);dp[0]=0
    back=[None]*(n+1)
    for end in range(1,n+1):
        # Only inactive frames may be passed without a recognized phone.
        if not active[end-1] and np.isfinite(dp[end-1]):
            dp[end]=dp[end-1]+.015;back[end]=(end-1,None,0.)
        durations=np.arange(2,min(end,maxd)+1)
        if not len(durations):continue
        starts=end-durations
        possible=np.isfinite(dp[starts])&((activity[end]-activity[starts])>=durations*.60)
        if not possible.any():continue
        durations=durations[possible];starts=starts[possible]
        inner_lo=starts+durations//4;inner_hi=end-durations//4
        mean=(cumulative[inner_hi]-cumulative[inner_lo])/(inner_hi-inner_lo)[:,None]
        distances=np.sqrt(np.mean((mean[:,None,:]-proto[None,:,:])**2,axis=2))
        nearest=np.argmin(distances,axis=1);d=distances[np.arange(len(nearest)),nearest]
        second=np.partition(distances,1,axis=1)[:,1]
        ok=(durations>=mins[nearest])&(durations<=maxs[nearest])&(d<=limits[nearest])&((second-d)>=margins[nearest])
        cost=dp[starts]+durations*d*d+.22+.50*np.log(durations/typical[nearest])**2
        cost=np.where(ok,cost,np.inf)
        j=int(np.argmin(cost))
        if cost[j]<dp[end]:
            dp[end]=cost[j];back[end]=(int(starts[j]),keys[nearest[j]],float(d[j]))
    if not np.isfinite(dp[n]):return []
    out=[];end=n
    while end:
        start,p,d=back[end]
        if p:out.append({'phone':p,'start_ms':start*10,'end_ms':min(end*10,len(x)/RATE*1000),'distance':d})
        end=start
    return out[::-1]

MAX_PATHS=128
MAX_CONTEXT_PAIRS=8192

def lexical_paths(phones,words):
    """Enumerate exact paths; overflow is an abstention, never a pruned winner."""
    index=defaultdict(list)
    for word in words:
        if word['phones']:index[word['phones'][0]].append(word)
    labels=[p['phone'] for p in phones];n=len(labels)
    paths=[[] for _ in range(n+1)];paths[0]=[[]]
    for i in range(n):
        for w in index[labels[i]]:
            k=len(w['phones']);end=i+k
            if end>n or labels[i:end]!=w['phones']:continue
            item={'text':w['text'],'start_ms':phones[i]['start_ms'],'end_ms':phones[end-1]['end_ms'],
                  'phone_start':i,'phone_end':end}
            for path in paths[i]:
                candidate=path+[item]
                if candidate not in paths[end]:
                    if len(paths[end])>=MAX_PATHS:return None
                    paths[end].append(candidate)
    return paths[n]

def lexical_decode(phones,words):
    paths=lexical_paths(phones,words)
    return paths[0] if paths and len(paths)==1 else None

def context_choice(paths,pairs,left=None,right=None):
    """Resolve same-boundary alternatives only with independently repeated local context.
    Counts are speaker support, not probabilities. No words are invented.
    """
    if not paths:return None
    if len(paths)==1:return paths[0]
    boundaries=lambda p:[(w['phone_start'],w['phone_end']) for w in p]
    if any(boundaries(p)!=boundaries(paths[0]) for p in paths):return None
    def score(path):
        words=([left] if left else [])+[w['text'] for w in path]+([right] if right else [])
        return sum(math.log1p(pairs.get(a+' '+b,0)) for a,b in zip(words,words[1:]))
    ranked=sorted(((score(p),i) for i,p in enumerate(paths)),reverse=True)
    if ranked[0][0]-ranked[1][0]<math.log(4)-1e-9:return None
    return paths[ranked[0][1]]

def fit_context(text_examples,heldout_examples,words):
    """Fit local word-neighborhood statistics on speakers, calibrate on held-out reviewed labels.
    text_examples: (normalized word list, split, speaker).
    heldout_examples: (normalized word list, reviewed phone labels, speaker).
    Calibration operates on labels, not acoustic recognition accuracy.
    """
    vocab={w['text'] for w in words}
    counts=defaultdict(set);splits={}
    for tokens,split,speaker in text_examples:
        if split not in ('train','test'):raise ValueError('Invalid context split')
        if splits.setdefault(speaker,split)!=split:raise ValueError('Context speaker leakage')
        if split!='train':continue
        for a,b in zip(tokens,tokens[1:]):
            if a in vocab and b in vocab:
                counts[a+' '+b].add(speaker)
                if len(counts)>MAX_CONTEXT_PAIRS:raise ValueError('Too many contextual pairs')
    pairs={p:len(s) for p,s in sorted(counts.items()) if len(s)>=MIN_TRAIN}
    attempted=correct=wrong=abstained=0;validated=set()
    for truth,labels,speaker in heldout_examples:
        if splits.setdefault(speaker,'test')!='test':raise ValueError('Context calibration speaker leakage')
        phones=[{'phone':p,'start_ms':i*10,'end_ms':(i+1)*10} for i,p in enumerate(labels)]
        paths=lexical_paths(phones,words)
        if not paths or len(paths)<2 or truth not in [[w['text'] for w in p] for p in paths]:continue
        attempted+=1
        chosen=context_choice(paths,pairs)
        if chosen is None:abstained+=1
        elif [w['text'] for w in chosen]==truth:
            correct+=1;validated.add(speaker)
        else:wrong+=1
    enabled=wrong==0 and len(validated)>=MIN_TEST
    return {'status':'research_model' if enabled else 'waiting','pairs':pairs if enabled else {},
            'eligible_pairs':len(pairs),'calibration_cases':attempted,'calibration_correct':correct,
            'calibration_wrong':wrong,'calibration_abstained':abstained,'calibration_speakers':len(validated),
            'acceptance':'label_context_only','human_conversation_validated':False}

def reviewed_pronunciations(tokens,labels,planned):
    """Learn exact canonical matches, or a single changed pronunciation anchored by
    all remaining canonical words. No arbitrary segmentation of multiple unknowns.
    A reviewed isolated word needs no pronunciation planner.
    """
    if not tokens or not labels:return []
    if len(tokens)==1:return [(tokens[0],labels)] if len(labels)<=32 else []
    if len(planned)!=len(tokens):return []
    if all(planned) and [p for w in planned for p in w]==labels:
        return list(zip(tokens,planned))
    candidates=[]
    for i in range(len(tokens)):
        if any(not p for j,p in enumerate(planned) if j!=i):continue
        prefix=[p for w in planned[:i] for p in w];suffix=[p for w in planned[i+1:] for p in w]
        end=len(labels)-len(suffix)
        if labels[:len(prefix)]!=prefix or labels[end:]!=suffix or not 1<=end-len(prefix)<=32:continue
        variant=labels[len(prefix):end]
        if variant==planned[i]:continue
        candidates.append(list(zip(tokens,planned[:i]+[variant]+planned[i+1:])))
    return candidates[0] if len(candidates)==1 else []

def discover_word(tokens,labels,words):
    """Anchor one new token with already reviewed pronunciations. Return no guess
    if there is more than one unknown token or more than one possible boundary.
    """
    pronunciations=defaultdict(list)
    for w in words:pronunciations[w['text']].append(w['phones'])
    unknown=[i for i,w in enumerate(tokens) if w not in pronunciations]
    if len(unknown)!=1:return None
    i=unknown[0]
    left={0}
    for word in tokens[:i]:
        left={k+len(p) for k in left for p in pronunciations[word] if labels[k:k+len(p)]==p}
    right={len(labels)}
    for word in reversed(tokens[i+1:]):
        right={k-len(p) for k in right for p in pronunciations[word] if k>=len(p) and labels[k-len(p):k]==p}
    bounds={(a,b) for a in left for b in right if 1<=b-a<=32}
    if len(bounds)!=1 or len(tokens[i])>80:return None
    a,b=next(iter(bounds))
    return tokens[i],tuple(labels[a:b])

def expand_vocabulary(model,observations):
    """Candidate lexical-only learning from independently confirmed words.
    observations: (word, candidate phone tuple, split, speaker).
    A pronunciation must recur in three train and two held-out speakers, with
    no contradictory observed sequences among held-out contributors. Never
    contributes features or timing labels to the acoustic/synthesis trainer.
    """
    groups=defaultdict(lambda:defaultdict(set));splits={}
    existing={w['text'] for w in model['words']}
    for word,phones,split,speaker in observations:
        if split not in ('train','test'):raise ValueError('Invalid lexical split')
        if splits.setdefault(speaker,split)!=split:raise ValueError('Lexical speaker leakage')
        if word not in existing and 1<=len(phones)<=32 and all(p in model['phones'] for p in phones):
            groups[word][split,speaker].add(tuple(phones))
    learned=[]
    for word,g in sorted(groups.items()):
        train=defaultdict(set);test=defaultdict(set)
        for (split,speaker),variants in g.items():
            if len(variants)!=1:continue
            (train if split=='train' else test)[next(iter(variants))].add(speaker)
        # A contradictory held-out sequence is not silently discarded.
        held={p for (split,_),variants in g.items() if split=='test' for p in variants}
        if len(held)!=1:continue
        p=next(iter(held))
        if len(train[p])>=MIN_TRAIN and len(test[p])>=MIN_TEST:
            learned.append({'text':word,'phones':list(p),'training_speakers':len(train[p]),
                            'heldout_speakers':len(test[p]),'origin':'confirmed_text_acoustic_candidate'})
    return learned[:max(0,MAX_WORDS-len(model['words']))]

def syllable_candidates(phones):
    """Vowel-nucleus grouping. Approximate onset allocation; not linguistic syllabification."""
    nuclei=[i for i,p in enumerate(phones) if p['phone'] in VOWELS]
    if not nuclei:return []
    boundaries=[0]+[max(a+1,b-1) for a,b in zip(nuclei,nuclei[1:])]+[len(phones)]
    return [{'phones':[p['phone'] for p in phones[lo:hi]],'start_ms':phones[lo]['start_ms'],
             'end_ms':phones[hi-1]['end_ms'],'nucleus':phones[n]['phone']}
            for lo,hi,n in zip(boundaries,boundaries[1:],nuclei)]

def decode_region(x,model,left=None,right=None):
    phones=decode_phones(x,model)
    if not phones:return {'status':'unrecognized','phones':[],'syllables':[],'words':[]}
    return resolve_region(phones,model,left,right)

def resolve_region(phones,model,left=None,right=None):
    paths=lexical_paths(phones,model['words'])
    context=model.get('context',{})
    words=paths[0] if paths and len(paths)==1 else None
    contextual=False
    if paths and len(paths)>1 and context.get('status')=='research_model':
        words=context_choice(paths,context['pairs'],left,right)
        contextual=words is not None
    if not words:
        return {'status':'unrecognized','phones':phones,'syllables':syllable_candidates(phones),'words':[],
                'alternatives':[' '.join(w['text'] for w in path) for path in (paths or [])[:8]],
                'reason':'Ambiguous or unknown learned-word sequence; review actual words'}
    syllables=[s for w in words for s in syllable_candidates(phones[w['phone_start']:w['phone_end']])]
    return {'status':'candidate','text':' '.join(w['text'] for w in words),'phones':phones,'syllables':syllables,
            'words':words,'context_used':contextual}

def recognize(x,model,segment):
    parts=[]
    for lo,hi in segment(x):
        part={'start_ms':lo/RATE*1000,'end_ms':hi/RATE*1000}
        try:part.update(decode_region(x[lo:hi],model))
        except ValueError as e:part.update(status='unrecognized',reason=str(e),phones=[],words=[],syllables=[])
        for key in ('phones','words','syllables'):
            for unit in part[key]:
                for t in ('start_ms','end_ms'):unit[t]=round(unit[t]+lo/RATE*1000,1)
        parts.append(part)
    # Only unambiguous adjacent acoustic anchors, never recursively inferred context.
    anchors=[p['words'] if p['status']=='candidate' and not p.get('context_used') else [] for p in parts]
    for i,part in enumerate(parts):
        if part['status']=='candidate' or not part['phones']:continue
        left=anchors[i-1][-1]['text'] if i and anchors[i-1] and part['start_ms']-parts[i-1]['end_ms']<=2000 else None
        right=anchors[i+1][0]['text'] if i+1<len(parts) and anchors[i+1] and parts[i+1]['start_ms']-part['end_ms']<=2000 else None
        if left or right:part.update(resolve_region(part['phones'],model,left,right))
    complete=bool(parts) and all(p['status']=='candidate' for p in parts)
    return {'status':'candidate' if complete else 'needs_transcript','segments':parts,
            'text':' '.join(p['text'] for p in parts) if complete else '',
            'method':'native_phoneme_sequence_v1','training_admitted':False,
            'reason':'Research sequence candidate; confirm actual words before learning.' if complete else
                     'Speech was not reliably resolved into a unique learned word sequence; retained for review.'}
