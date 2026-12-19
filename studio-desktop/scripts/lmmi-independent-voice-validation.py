#!/usr/bin/env python3
"""Freeze a native voice model, perform an offline independent listening pilot."""
import argparse
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import tempfile
import time
from contextlib import ExitStack
import numpy as np

HERE = Path(__file__).resolve().parent
def module(name):
    spec = importlib.util.spec_from_file_location(name, HERE/name)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m
b = module('lmmi-human-benchmark.py')
blind = module('lmmi-blind-audition.py')
scorer = module('lmmi-listening-review.py')
def read(path): return json.loads(path.read_text(encoding='utf-8'))
def digest(path): return b.sha(path)
def nonempty(x): return isinstance(x,str) and bool(x.strip()) and len(x)<=500
def identifier(x): return isinstance(x,str) and bool(re.fullmatch(r'[A-Za-z0-9_-]{1,64}',x))
def write(path,data): blind.write_json(path,data)

def runtime_hash():
    # Pin all the native renderer modules and lexicon shards, and evaluation programs.
    paths = sorted([*HERE.parent.joinpath('web').glob('lmmi-*.mjs'),
                    *HERE.parent.joinpath('web/lmmi-lexicon').glob('*.mjs'),
                    *HERE.glob('lmmi-*.py'), HERE/'lmmi-render-acoustic.mjs'])
    if not (HERE.parent/'web/lmmi-acoustic-generator.mjs').is_file():
        raise ValueError('Native renderer not installed')
    h = hashlib.sha256()
    for path in paths:
        h.update(str(path.relative_to(HERE.parent)).encode()+b'\0'+bytes.fromhex(digest(path)))
    # Include versions, not just source hashes.
    h.update(subprocess.check_output(['node','--version']))
    import sys, scipy
    h.update((sys.version+'|'+np.__version__+'|'+scipy.__version__).encode())
    return h.hexdigest()

def snapshot(root,lang):
    _, provenance=b.load_inputs(root,lang)
    return {**provenance, 'language':lang,'runtime_sha256':runtime_hash()}

def freeze(root,lang,attested):
    if attested is not True:
        raise ValueError('Confirm the evaluator references are not exposed to the model developer or training process')
    current=snapshot(root,lang)
    folder=root/'auditions'/('independent-'+lang+'-'+current['model_sha256'][:24])
    folder.mkdir(mode=0o700,parents=True,exist_ok=False)
    write(folder/'freeze.json',{'version':1,'frozen_at':time.time(),'snapshot':current,
         'unseen_reference_attestation':True,'founder_acceptance':False,'release_authorized':False})
    return folder

def check_freeze(root,folder):
    folder=folder.resolve()
    if folder.parent!=root/'auditions' or not re.fullmatch(r'independent-[A-Za-z0-9-]+-[a-f0-9]{24}',folder.name):
        raise ValueError('Choose a retained local independent freeze')
    f=read(folder/'freeze.json')
    if f.get('version')!=1 or f.get('unseen_reference_attestation') is not True or f['snapshot']!=snapshot(root,f['snapshot']['language']):
        raise ValueError('Frozen model, corpus or runtime changed')
    if folder.name!='independent-'+f['snapshot']['language']+'-'+f['snapshot']['model_sha256'][:24]:
        raise ValueError('Freeze identity differs')
    return f

def inputs(root,vault,frozen):
    """Evaluator-only directory. Never imported into the training corpus."""
    vault=vault.resolve()
    if vault==root or vault.is_relative_to(root) or root.is_relative_to(vault):
        raise ValueError('Independent reference vault must be physically separate from training storage')
    manifest=vault/'evaluation.json'
    if not manifest.is_file() or manifest.resolve().parent!=vault:
        raise ValueError('Missing independent evaluation manifest')
    m=read(manifest); lang=frozen['snapshot']['language']
    if (m.get('version')!=1 or m.get('evidence')!='reviewed_speech' or m.get('language')!=lang or
        m.get('freeze_sha256')!=frozen['freeze_sha256'] or m.get('never_used_in_training_or_tuning') is not True or
        not nonempty(m.get('evaluator'))):
        raise ValueError('Need attested human-only evaluation references tied to the freeze')
    training=read(root/'registry.json')
    existing_speakers=set(training['speakers'])
    existing_consent={s.get('consent_reference') for s in training['speakers'].values()}
    existing_audio={c['sha256'] for c in training['clips'].values()}|{c['sha256'] for c in training.get('conversations',{}).values()}
    existing_text={blind.normal_text(c.get('text','')) for c in training['clips'].values()}
    clips=m.get('clips')
    if not isinstance(clips,list) or not 3<=len(clips)<=12:
        raise ValueError('Use 3–12 reviewed independent conversation excerpts')
    speakers=set(); consents=set(); ids=set(); audio=set(); texts=set(); conversations=set(); rows=[]
    for c in clips:
        if not isinstance(c,dict):raise ValueError('Invalid independent clip')
        code=c.get('speaker_code'); ref=c.get('consent_reference'); cid=c.get('conversation_id')
        prompt=c.get('id'); words=c.get('text'); variants=c.get('variants',[])
        h=c.get('sha256'); ch=c.get('conversation_sha256')
        if (not all(map(identifier,(code,cid,prompt))) or not all(map(nonempty,(ref,c.get('reviewer')))) or
            c.get('adult_consent_for_private_listening') is not True or c.get('transcript_reviewed') is not True or
            c.get('source_kind')!='natural_conversation' or not isinstance(words,str) or not 0<len(words)<=240 or
            not blind.normal_text(words) or not isinstance(variants,list) or len(variants)>8 or
            not all(isinstance(v,str) and 0<len(v)<=240 and blind.normal_text(v) for v in variants) or
            not isinstance(ch,str) or not re.fullmatch(r'[a-f0-9]{64}',ch)):
            raise ValueError('Missing permission, provenance or reviewed transcript')
        if code in existing_speakers or ref in existing_consent or h in existing_audio or ch in existing_audio:
            raise ValueError('Evaluation overlaps training or calibration evidence')
        # One distinct speaker and conversation per prompt, to limit repeated-speaker dominance.
        if code in speakers or ref in consents or cid in conversations or ch in audio or h in audio or prompt in ids:
            raise ValueError('Use distinct speakers, conversations and references')
        words_set={blind.normal_text(v) for v in [words,*variants]}
        if words_set & (existing_text|texts):raise ValueError('Repeated or previously seen evaluation words')
        path=b.c.checked_file(vault,c['path'],h)
        x=b.a.load_resampled(path)
        if not 6000<=len(x)<=384000 or np.max(abs(x))>=.999 or np.sqrt(np.mean(x*x))<.003:
            raise ValueError('Human reference must be clean mono PCM16, 0.25–16 seconds')
        speakers.add(code);consents.add(ref);conversations.add(cid);ids.add(prompt);audio.update((ch,h));texts.update(words_set)
        rows.append((c,x))
    return rows, digest(manifest)

def prepare(root,folder,vault,render=None):
    f=check_freeze(root,folder)
    f['freeze_sha256']=digest(folder/'freeze.json')
    rows, manifest_sha=inputs(root,vault,f)
    lang=f['snapshot']['language']; model=root/(lang+'-model.json')
    if (folder/'packet').exists():raise ValueError('Frozen pilot already prepared; do not select another test after seeing results')
    def cli(req,out):
        request=out.with_suffix('.json');write(request,req)
        subprocess.run(['node',str(HERE/'lmmi-render-acoustic.mjs'),str(model),str(request),str(out)],check=True,capture_output=True,timeout=120)
        return read(Path(str(out)+'.receipt.json'))
    renderer=render or cli
    with tempfile.TemporaryDirectory(dir=folder,prefix='.independent-') as tmp:
        stage=Path(tmp)/'packet';stage.mkdir(mode=0o700)
        listener=stage/'listener';listener.mkdir(mode=0o700)
        private=stage/'private';private.mkdir(mode=0o700)
        entries=[]; records=[]; signals=[]
        def trial(c,voice,condition,x,receipt=None):
            tid='t'+secrets.token_hex(12)
            entries.append({'trial_id':tid,'variety':lang,'voice':voice,'condition':condition,'prompt_id':c['id'],
                            'references':[c['text'],*c.get('variants',[])]})
            records.append({'trial_id':tid,'receipt':receipt});signals.append(x)
        for index,(c,x) in enumerate(rows):
            trial(c,'human','reference',x)
            language,region=b.STYLE[lang]
            for family,seed in [('male',1234),('female',5678)]:
                req={'speech':{'text':c['text'],'language':language,'region':region,'delivery':'neutral','rate':1},
                      'voiceDesign':{'family':family,'seed':seed,'name':'Lightek original '+family},
                      'requireLearnedTransitions':True,'requireLearnedConversation':True,
                      'requireLearnedImmersion':True,'useImmersion':True}
                out=Path(tmp)/f'{index}-{family}.wav'
                r=renderer(req,out)
                b.rendered_clip(r,out,lang,c['text'],f['snapshot']['manifest_sha256'],'immersion',family,seed)
                trial(c,family,'generated',blind.read_pcm(out),r)
        # Revalidate the corpus, all reference PCM and frozen model before publishing.
        check_freeze(root,folder)
        if inputs(root,vault,f)[1]!=manifest_sha:raise ValueError('Independent evidence changed')
        target,normalized=blind.match_gain(signals)
        for e,r,x in zip(entries,records,normalized):
            path=listener/(e['trial_id']+'.wav');blind.write_pcm(path,x);path.chmod(0o600)
            r['listener_sha256']=digest(path)
        order=[e['trial_id'] for e in entries];secrets.SystemRandom().shuffle(order)
        page=listener/'index.html';page.write_text(blind.make_html(order),encoding='utf-8');page.chmod(0o600)
        write(private/'manifest.json',entries)
        write(private/'receipt.json',{'version':1,'freeze_sha256':f['freeze_sha256'],'evaluation_sha256':manifest_sha,
            'manifest_sha256':digest(private/'manifest.json'),'trials':records,'rms_target':target,
            'independent_status':'evaluator_attested_no_detected_overlap','founder_acceptance':False,'release_authorized':False})
        stage.rename(folder/'packet')
    return folder/'packet'

def score(root,folder,vault,responses):
    f=check_freeze(root,folder);f['freeze_sha256']=digest(folder/'freeze.json')
    _,h=inputs(root,vault,f)
    packet=folder/'packet'; private=packet/'private';r=read(private/'receipt.json')
    mpath=private/'manifest.json'; entries=read(mpath)
    if r.get('freeze_sha256')!=f['freeze_sha256'] or r.get('evaluation_sha256')!=h or r.get('manifest_sha256')!=digest(mpath):
        raise ValueError('Stale or altered pilot')
    files={x['trial_id']:x['listener_sha256'] for x in r['trials']}
    if len(files)!=len(entries) or set(files)!={e['trial_id'] for e in entries}:raise ValueError('Trial receipt mismatch')
    for tid,h in files.items():
        if not re.fullmatch(r't[a-f0-9]{24}',tid) or digest(packet/'listener'/(tid+'.wav'))!=h:
            raise ValueError('Trial PCM changed')
    collected=[]
    for p in responses:
        data=read(p)
        if not isinstance(data,list):raise ValueError('Expected listener response list')
        collected.extend(data)
    # Only whole-packet listeners contribute; paired across generated and reference groups.
    complete={x['listener_id'] for x in collected}
    for tid in files:
        complete&={x['listener_id'] for x in collected if x['trial_id']==tid}
    # Validate even incomplete responses before excluding them.
    scorer.score(entries,collected)
    report=scorer.score(entries,[x for x in collected if x['listener_id'] in complete])
    report.update(independent_status='evaluator_attested_no_detected_overlap',complete_packet_listeners=len(complete),
                  pilot_only=True,repeated_prompt_exposure=True,release_authorized=False)
    return report

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--corpus',type=Path,default=Path.home()/'Library/Application Support/Lightek/VoiceCorpus')
    subs=p.add_subparsers(dest='action',required=True)
    z=subs.add_parser('freeze');z.add_argument('language',choices=sorted(b.STYLE));z.add_argument('--unseen-references',action='store_true')
    for action in ('prepare','score'):
        q=subs.add_parser(action);q.add_argument('folder',type=Path);q.add_argument('vault',type=Path)
        if action=='score':q.add_argument('responses',type=Path,nargs='+')
    a=p.parse_args();root=a.corpus.expanduser().resolve()
    if not (root/'registry.json').is_file():p.error('No reviewed training corpus; enroll actual speech first')
    with ExitStack() as stack:
        folders=[root]
        if a.action!='freeze':
            a.vault=a.vault.expanduser().resolve()
            if a.vault==root or a.vault.is_relative_to(root) or root.is_relative_to(a.vault) or not a.vault.is_dir():p.error('Use separate evaluator vault')
            folders.append(a.vault)
        for folder in sorted(folders):
            lock=stack.enter_context((folder/'.lock').open('a'))
            try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except OSError:p.error('Stop local corpus/evaluation activity first')
        if a.action=='freeze':
            result=freeze(root,a.language,a.unseen_references)
            print('Frozen pilot:',result,'\nFreeze sha256:',digest(result/'freeze.json'))
        elif a.action=='prepare':
            result=prepare(root,a.folder.expanduser().resolve(),a.vault)
            print('Open private listening pilot:',result/'listener/index.html')
        else:
            print(json.dumps(score(root,a.folder.expanduser().resolve(),a.vault,a.responses),indent=2,allow_nan=False))

if __name__=='__main__':main()
