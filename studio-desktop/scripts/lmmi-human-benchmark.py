#!/usr/bin/env python3
"""Private native held-out calibration comparison. Never rates human naturalness."""
import argparse
from collections import defaultdict, Counter
import fcntl
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import re
import secrets
import statistics
import subprocess
import tempfile
import wave
import numpy as np

HERE=Path(__file__).resolve().parent
def module(name):
    spec=importlib.util.spec_from_file_location(name,HERE/name)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
a=module('lmmi-train-acoustic.py')
c=a.corpus
FAMILIES=('male','female')
CONDITIONS=('baseline','immersion')
STYLE={'en-TT':('en-tt','trinidad'),'en-JM':('en','jamaica'),'en-DM':('en','dominica'),
       'ht-native':('ht-native','haiti'),'jam-native':('jam-native','jamaica'),
       'kweyol-dm-native':('kweyol-dm-native','dominica')}
METRICS=('planned_phone_error_rate','duration_mae_ms','stress_disagreement_rate','gap_mae_ms',
         'relative_pitch_mae_st','relative_energy_mae_db','spectrum_mae_db','periodicity_mae')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def text_sha(s):return hashlib.sha256(s.encode()).hexdigest()

def load_inputs(root,language):
    """Join only the current immutable training manifest and explicitly reviewed registry."""
    if language not in STYLE:raise ValueError('Unknown speech variety')
    registry=root/'registry.json'; manifest=root/(language+'-manifest.json'); model=root/(language+'-model.json')
    for path in (registry,manifest,model):
        if not path.is_file() or path.resolve().parent!=root:raise ValueError('Current corpus/model not available')
    state=json.loads(registry.read_text());m=json.loads(manifest.read_text());f=json.loads(model.read_text())
    record=state.get('training',{}).get(language,{})
    if state.get('version')!=1 or m.get('version')!=1 or any(obj.get('evidence')!='reviewed_speech' for obj in (state,m,f)):
        raise ValueError('Human benchmark requires reviewed speech, never synthetic fixtures')
    if (record.get('status')!='research_model' or sha(model)!=record.get('model_sha256') or
        sha(manifest)!=f.get('corpus_sha256') or record.get('corpus_sha256')!=f.get('corpus_sha256') or
        f.get('kind')!='lmmi-pooled-acoustic' or f.get('acceptance')!='research_only'):
        raise ValueError('Model/manifest is stale or not the current research fit')
    sources={}
    for s in m['sources']:
        if (s['id'] in sources or s.get('commercial_training_reviewed') is not True or
            s.get('identity_policy')!='pooled_no_imitation' or not all(s.get(k) for k in ('license','reviewer','url'))):
            raise ValueError('Missing source rights')
        c.checked_file(root,s['notice_path'],s['notice_sha256']);sources[s['id']]=s
    reviewed=[clip for clip in state['clips'].values() if clip['language']==language and clip.get('status')=='reviewed']
    index={}
    seen=set()
    for clip in reviewed:
        admitted=clip.get('admitted',{})
        text=clip.get('text',''); speaker=clip['speaker']; group=state['speakers'].get(speaker,{})
        if (not isinstance(text,str) or not text.strip() or clip.get('transcript_review',{}).get('text_sha256')!=text_sha(text) or
            admitted.get('review_receipt',{}).get('transcript_sha256')!=text_sha(text) or
            not admitted.get('review_receipt',{}).get('reviewer') or
            not admitted.get('review_receipt',{}).get('speaker_metadata_reference') or
            not group.get('reviewer') or not group.get('consent_reference') or
            language not in group.get('profiles',[group.get('language')]) or
            admitted.get('split')!=group.get('split') or admitted.get('speaker_group')!=speaker or
            admitted.get('language')!=language or admitted.get('sha256')!=clip.get('sha256') or
            admitted.get('path')!=clip.get('path') or admitted.get('alignment')!='reviewed' or admitted.get('source') not in sources or
            admitted.get('split') not in ('train','test')):
            raise ValueError('Unreviewed or mismatched registry alignment')
        h=admitted['sha256']
        if h in seen:raise ValueError('Duplicate recording')
        seen.add(h);path=c.checked_file(root,admitted['path'],h)
        index[h]=(clip,admitted,path)
    if len(m['clips'])!=len(index) or len({x['sha256'] for x in m['clips']})!=len(index):
        raise ValueError('Manifest and reviewed registry differ')
    groups=defaultdict(list); train=set(); test=set(); excluded=Counter()
    for item in m['clips']:
        if item['sha256'] not in index or item!=index[item['sha256']][1]:raise ValueError('Manifest alignment changed')
        clip,admitted,path=index[item['sha256']]
        group=item['speaker_group']
        (train if item['split']=='train' else test).add(group)
        if item['split']=='train':continue
        with wave.open(str(path),'rb') as w:
            duration=w.getnframes()/w.getframerate()
        if duration>16 or len(clip['text'])>240:
            excluded['outside_render_limits']+=1;continue
        groups[group].append((clip,admitted,path))
    if train&test or len(train)<3 or len(test)<2:
        raise ValueError('Require at least three training and two separate calibration speakers')
    return groups,{'training_speakers':len(train),'calibration_speakers':len(test),
        'bounded_eligible_clips':sum(map(len,groups.values())),'excluded':dict(excluded),
        'model_sha256':sha(model),'manifest_sha256':sha(manifest),'registry_sha256':sha(registry)}

def balanced(groups,limit):
    # Stable per-speaker round robin; never select the most favorable examples.
    queues=[sorted(v,key=lambda x:x[1]['sha256']) for _,v in sorted(groups.items())]
    result=[]
    for i in range(max(map(len,queues),default=0)):
        for items in queues:
            if i<len(items):result.append(items[i])
            if len(result)>=limit:return result
    return result

def edit_distance(ref,hyp):
    row=list(range(len(hyp)+1))
    for i,label in enumerate(ref,1):
        nxt=[i]
        for j,value in enumerate(hyp,1):nxt.append(min(row[j]+1,nxt[-1]+1,row[j-1]+(label!=value)))
        row=nxt
    return row[-1]

def measure(clip,path):
    # Same native feature extractor for human recordings and generated PCM.
    phones=[p for p in clip['phones'] if p['phone']!='REST']
    rows=list(c.observations(clip,path))
    spectral=list(a.frames(clip,path))
    if not phones or len(rows)!=len(phones) or len(spectral)!=3*len(phones):
        raise ValueError('Incomplete phone measurements')
    if [p['phone'] for p in phones]!=[r[0] for r in rows] or [p['phone'] for p in phones for _ in range(3)]!=[r[0] for r in spectral]:
        raise ValueError('Misaligned acoustic measurements')
    return {'labels':[p['phone'] for p in phones],'stress':[p['stress'] for p in phones],
        'durations':[p['end_ms']-p['start_ms'] for p in phones],
        'gaps':[q['start_ms']-p['end_ms'] for p,q in zip(phones,phones[1:])],
        'prosody':[r[2] for r in rows],'spectra':np.array([r[2] for r in spectral])}

def mean_abs(x,y):
    v=np.abs(np.asarray(x,dtype=float)-np.asarray(y,dtype=float))
    return float(v.mean()) if v.size else None

def compare(ref,generated):
    n=len(ref['labels'])
    out={k:None for k in METRICS}
    out['planned_phone_error_rate']=edit_distance(ref['labels'],generated['labels'])/n
    # Do not compare unrelated phones or call the plan a speech-recognition result.
    if ref['labels']!=generated['labels']:return out
    out['duration_mae_ms']=mean_abs(ref['durations'],generated['durations'])
    out['stress_disagreement_rate']=sum(a!=b for a,b in zip(ref['stress'],generated['stress']))/n
    out['gap_mae_ms']=mean_abs(ref['gaps'],generated['gaps'])
    pitches=[abs(p[j]-q[j]) for p,q in zip(ref['prosody'],generated['prosody']) for j in (1,2) if p[j] is not None and q[j] is not None]
    out['relative_pitch_mae_st']=statistics.mean(pitches) if pitches else None
    out['relative_energy_mae_db']=mean_abs([p[3] for p in ref['prosody']],[p[3] for p in generated['prosody']])
    out['spectrum_mae_db']=mean_abs(ref['spectra'][:,:64],generated['spectra'][:,:64])
    out['periodicity_mae']=mean_abs(ref['spectra'][:,64],generated['spectra'][:,64])
    if any(v is not None and not math.isfinite(v) for v in out.values()):raise ValueError('Nonfinite metric')
    return out

def rendered_clip(receipt,path,expected_language,expected_text,model_hash,condition,family,seed):
    info=receipt['plan']['acousticGenerator'];plan=receipt['plan']
    if (receipt.get('corpus_sha256')!=model_hash or receipt.get('founder_acceptance') is not False or
        info.get('language')!=expected_language or info.get('evidence')!='reviewed_speech' or info.get('acceptance')!='research_only' or
        plan['text']!=expected_text or receipt.get('voiceIdentity',{}).get('identity',{}).get('id')!=f'original-{family}-{seed}' or
        receipt['voiceIdentity'].get('profile',{}).get('foundation')!=('lower' if family=='male' else 'higher')):
        raise ValueError('Renderer provenance mismatch')
    covers=info['immersionCoverage']
    if len(covers)!=1:raise ValueError('Unexpected mixed benchmark')
    cover=covers[0]; applied=cover['matchedTiming']+cover['learnedBoundaries']
    if (condition=='immersion' and (applied<=0 or cover['evidence']!='reviewed_speech')) or (condition=='baseline' and (applied!=0 or cover['evidence']!='no_immersion_model')):
        raise ValueError('Wrong renderer condition')
    phones=[];at=0
    for p in plan['segments']:
        if p['startMs']!=at or not isinstance(p['ms'],int) or p['ms']<=0:raise ValueError('Malformed generated plan')
        phones.append({'phone':p['phone'],'stress':p['stress'],'start_ms':at,'end_ms':at+p['ms']});at+=p['ms']
    with wave.open(str(path),'rb') as w:
        if w.getframerate()!=24000 or w.getnchannels()!=1 or w.getsampwidth()!=2 or w.getnframes()!=at*24:
            raise ValueError('Generated PCM/plan mismatch')
    # The common training extractor accepts phone durations of 15–2000 ms.
    # Ignore explicit REST annotations (timing of the surrounding phone gaps remains).
    return {'alignment':'reviewed','phones':[p for p in phones if p['phone']!='REST']}

def compare_pair(ref, before, after):
    metrics = {'baseline': compare(ref, before), 'immersion': compare(ref, after)}
    # Restrict voiced endpoint comparisons to exactly the same observations.
    if ref['labels'] == before['labels'] == after['labels']:
        endpoints = [(p[j], b[j], a[j]) for p,b,a in zip(ref['prosody'],before['prosody'],after['prosody'])
                     for j in (1,2) if p[j] is not None and b[j] is not None and a[j] is not None]
        for condition, index in (('baseline',1),('immersion',2)):
            metrics[condition]['relative_pitch_mae_st'] = statistics.mean(abs(x[0]-x[index]) for x in endpoints) if endpoints else None
    return metrics

def aggregate(rows):
    result={}
    for family in FAMILIES:
        cells={}
        for metric in METRICS:
            groups=defaultdict(list)
            for r in rows:
                if r['voice']!=family or 'metrics' not in r:continue
                b,i=(r['metrics'][cond][metric] for cond in CONDITIONS)
                if b is not None and i is not None:groups[r['speaker']].append((b,i))
            by_speaker=[(statistics.mean(x for x,_ in v),statistics.mean(y for _,y in v)) for v in groups.values()]
            if len(by_speaker)<2:
                cells[metric]={'status':'insufficient_paired_speakers','speakers':len(by_speaker),'clips':sum(map(len,groups.values()))};continue
            before,after=(statistics.mean(x[k] for x in by_speaker) for k in (0,1))
            cells[metric]={'status':'calibration_comparison','speakers':len(by_speaker),'clips':sum(map(len,groups.values())),
                           'baseline':before,'immersion':after,'delta_immersion_minus_baseline':after-before}
        result[family]=cells
    return result

def run(root,language,limit=8,*,renderer=None):
    if not 2<=limit<=12:raise ValueError('Use 2–12 held-out calibration clips')
    groups,prov=load_inputs(root,language)
    selected=balanced(groups,limit)
    if len({admitted['speaker_group'] for _,admitted,_ in selected})<2:raise ValueError('Not enough bounded clips from separate calibration speakers')
    model=root/(language+'-model.json');model_corpus=prov['manifest_sha256']
    def render(req,out):
        request=out.with_suffix('.request.json');request.write_text(json.dumps(req))
        subprocess.run(['node',str(HERE/'lmmi-render-acoustic.mjs'),str(model),str(request),str(out)],
                       check=True,capture_output=True,timeout=120)
        return json.loads(Path(str(out)+'.receipt.json').read_text())
    renderer=renderer or render
    rows=[]
    auditions=root/'auditions';auditions.mkdir(mode=0o700,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=auditions,prefix='.benchmark-work-') as tmp:
        for n,(clip,admitted,path) in enumerate(selected):
            ref=measure(admitted,path)
            lang,region=STYLE[language];speech={'text':clip['text'],'language':lang,'region':region,'delivery':'neutral','rate':1}
            for family,seed in (('male',1234),('female',5678)):
                row={'case':n+1,'speaker':admitted['speaker_group'],'voice':family}
                measures={}; receipts={}
                for condition in CONDITIONS:
                    req={'speech':speech,'voiceDesign':{'family':family,'seed':seed,'name':'Lightek original '+family},
                         'requireLearnedTransitions':True,'requireLearnedConversation':True,
                         'requireLearnedImmersion':condition=='immersion','useImmersion':condition=='immersion'}
                    out=Path(tmp)/f'{n}-{family}-{condition}.wav'
                    try:receipt=renderer(req,out)
                    except subprocess.CalledProcessError:
                        row['status']='renderer_unsupported_or_failed';row['condition']=condition;break
                    except subprocess.TimeoutExpired:
                        row['status']='renderer_timeout';row['condition']=condition;break
                    generated=rendered_clip(receipt,out,language,clip['text'],model_corpus,condition,family,seed)
                    receipts[condition]=receipt
                    measures[condition]=measure(generated,out)
                if len(measures)==2:
                    p,q=(receipts[k] for k in CONDITIONS)
                    if p['voiceIdentity']!=q['voiceIdentity'] or p['plan']['acousticGenerator']['seed']!=q['plan']['acousticGenerator']['seed']:
                        raise ValueError('Mismatched paired original identities')
                    row.update(status='paired',metrics=compare_pair(ref,measures['baseline'],measures['immersion']))
                rows.append(row)
    if (sha(root/'registry.json')!=prov['registry_sha256'] or sha(model)!=prov['model_sha256'] or
        sha(root/(language+'-manifest.json'))!=prov['manifest_sha256']):
        raise ValueError('Corpus/model changed during benchmark')
    # Recheck reference audio; no source or generated waveform is retained here.
    for _,item,path in selected:
        if sha(path)!=item['sha256']:raise ValueError('Reference audio changed during benchmark')
    summary=aggregate(rows)
    public_rows=[{k:v for k,v in r.items() if k!='speaker'} for r in rows]
    return {'version':1,'language':language,'evidence':'reviewed_speech_calibration_only',
            'independent_test':False,'founder_acceptance':False,'release_authorized':False,
            'selected_clips':len(selected),'selected_speakers':len({x[1]['speaker_group'] for x in selected}),
            'paired_cases':sum(r['status']=='paired' for r in rows),'attempted_cases':len(rows),
            'provenance':prov,'comparisons':summary,'cases':public_rows}

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('language',choices=sorted(STYLE))
    p.add_argument('--corpus',type=Path,default=Path.home()/'Library/Application Support/Lightek/VoiceCorpus')
    p.add_argument('--limit',type=int,default=8);args=p.parse_args();root=args.corpus.expanduser().resolve()
    if not (root/'registry.json').is_file():p.error('No enrolled corpus')
    with (root/'.lock').open('a') as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except OSError:p.error('Stop the local corpus server first')
        report=run(root,args.language,args.limit)
        folder=root/'auditions'/('benchmark-'+secrets.token_hex(16));folder.mkdir(mode=0o700)
        path=folder/'report.json';path.write_text(json.dumps(report,indent=2,allow_nan=False)+'\n');path.chmod(0o600)
        print('Private calibration report:',path)
        print(f"Paired cases: {report['paired_cases']}/{report['attempted_cases']}. Not a naturalness or release decision.")

if __name__=='__main__':main()
