"""Conversation-only contextual timing and boundary learning; no audio in output."""
import importlib.util, hashlib, json, math
from collections import defaultdict
from pathlib import Path
import numpy as np
spec=importlib.util.spec_from_file_location('conversation',Path(__file__).with_name('lmmi-train-conversation.py'))
conv=importlib.util.module_from_spec(spec);spec.loader.exec_module(conv)
t=conv.t
a=t.a
c=a.corpus

def context(phones,i):
    p=phones[i]
    def neighbor(j):
        if not 0<=j<len(phones):return '#'
        q=phones[j]
        gap=p['start_ms']-q['end_ms'] if j<i else q['start_ms']-p['end_ms']
        return q['phone'] if gap<=.5 else '#'
    return '|'.join((neighbor(i-1),p['phone'],str(p['stress']),neighbor(i+1)))

def calibrated(groups, baseline=None, bounds=None):
    """Fit on pooled per-speaker means; compare paired errors on independent speakers."""
    if {g for split,g in groups if split=="train"} & {g for split,g in groups if split=="test"}:
        raise ValueError("Speaker leakage across immersion split")
    train=[np.mean(v,axis=0) for (split,_),v in groups.items() if split=='train']
    held=[np.array(v) for (split,_),v in groups.items() if split=='test']
    if len(train)<3 or len(held)<2:return None
    target=np.mean(train,axis=0)
    if bounds is not None:target=np.clip(target,*bounds)
    base=np.zeros_like(target) if baseline is None else baseline
    error=float(np.mean([np.mean(abs(v-target)) for v in held]))
    old=float(np.mean([np.mean(abs(v-base)) for v in held]))
    if error+1e-6>=old:return None
    return target,{'train_speakers':len(train),'heldout_speakers':len(held),'heldout_mae':error,'baseline_mae':old}

def fit(model,root,registry):
    """Only fully reviewed children whose parent and hashes remain current are eligible."""
    root=Path(root);timings=defaultdict(lambda:defaultdict(list));boundaries=defaultdict(lambda:defaultdict(list))
    switches=defaultdict(lambda:defaultdict(list));sources=[]
    for parent in registry.get('conversations',{}).values():
        if not all(p in registry['speakers'] for p in parent['participants']):continue
        path=c.checked_file(root,parent['path'],parent['sha256'])
        children=[]
        for turn in sorted(parent['turns'],key=lambda x:x['start_ms']):
            clip=registry['clips'].get(turn['clip_id'],{})
            admitted=clip.get('admitted')
            if (clip.get('status')!='reviewed' or not admitted or clip.get('conversation_id')!=parent['id']
                or clip.get('speaker')!=turn['speaker'] or clip.get('language')!=turn['language']
                or clip.get('transcript_review',{}).get('text_sha256')!=hashlib.sha256(clip.get('text','').encode()).hexdigest()
                or admitted['speaker_group']!=turn['speaker'] or admitted['split']!=registry['speakers'][turn['speaker']]['split']
                or admitted['sha256']!=clip['sha256']):
                children.append(None);continue
            lang=turn['language']
            if lang not in model['languages']:children.append(None);continue
            cp=c.checked_file(root,admitted['path'],admitted['sha256'])
            phones=admitted['phones'];list(c.observations(admitted,cp))
            group=(admitted['split'],admitted['speaker_group'])
            sources.append((parent['sha256'],turn['start_ms'],turn['end_ms'],admitted['sha256'],lang,group,phones))
            children.append((turn,admitted))
            for i,p in enumerate(phones):
                phone=p['phone']
                if phone=='REST' or phone not in model['languages'][lang]:continue
                coeff=model['prosody']['models'][lang][phone]['coefficients']['log_duration_ms']
                pred=float(np.dot(coeff,c.features(i/max(1,len(phones)-1),p['stress'],i==0,i==len(phones)-1)))
                residual=math.log(p['end_ms']-p['start_ms'])-pred
                timings[lang,context(phones,i)][group].append(residual)
            for l,r,values in t.boundary_records(admitted,cp):
                key=l+'>'+r
                if key in model.get('transitions',{}).get('languages',{}).get(lang,{}):
                    boundaries[lang,key][group].append(values)
        # Measure only reviewed same-speaker neighboring turns with a signal-verified quiet gap.
        # Do not count an unknown interval as silence, or a change of speaker as code-switching.
        if len(children)>1:
            x,rate=c.read_pcm(path)
            for left,right in zip(children,children[1:]):
                if left is None or right is None:continue
                lt,lc=left;rt,rc=right
                if lt['speaker']!=rt['speaker'] or lt['language']==rt['language']:continue
                l=[p for p in lc['phones'] if p['phone']!='REST'][-1]
                r=[p for p in rc['phones'] if p['phone']!='REST'][0]
                lo=lt['start_ms']+l['end_ms'];hi=rt['start_ms']+r['start_ms'];gap=hi-lo
                if not 20<=gap<=1000 or hi>len(x)*1000/rate:continue
                data=x[round(lo*rate/1000):round(hi*rate/1000)]
                if not len(data) or np.sqrt(np.mean(data**2))>.008:continue
                switches[lt['language']+'>'+rt['language']][(lc['split'],lc['speaker_group'])].append(gap)
    learned={}
    for (lang,key),groups in sorted(timings.items()):
        result=calibrated(groups,bounds=(-.5,.5))
        if result:
            v,m=result;learned.setdefault(lang,{'timing':{},'boundaries':{}})['timing'][key]={'log_scale':float(v),**m}
    for (lang,key),groups in sorted(boundaries.items()):
        baseline=np.array([t.as_vector(x) for x in model['transitions']['languages'][lang][key]['knots']])
        result=calibrated(groups,baseline)
        if result:
            v,m=result;learned.setdefault(lang,{'timing':{},'boundaries':{}})['boundaries'][key]={'knots':[{'spectrum_db':x[:a.BANDS].tolist(),'voicing':float(x[-2]),'energy_db':float(x[-1])} for x in v],**m}
    switch={}
    for key,groups in sorted(switches.items()):
        result=calibrated(groups,245.)
        if result:
            v,m=result;switch[key]={'ms':float(v),**m}
    return {'kind':'lmmi-conversation-immersion','version':1,'evidence':model['evidence'],'corpus_sha256':model['corpus_sha256'],
            'source_snapshot':hashlib.sha256(json.dumps(sources,sort_keys=True).encode()).hexdigest(),
            'acceptance':'research_only','languages':learned,'switch_pauses':switch}
