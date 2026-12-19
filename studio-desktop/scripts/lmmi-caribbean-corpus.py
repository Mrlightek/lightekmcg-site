#!/usr/bin/env python3
"""Private local corpus intake and research training coordinator."""
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
import subprocess
import uuid
import wave

import numpy as np

HERE = Path(__file__).resolve().parent
LANGS = {'en-TT', 'en-JM', 'en-DM', 'ht-native', 'jam-native', 'kweyol-dm-native'}
NOTICE = ('Lightek opt-in voice corpus. Contributors authorize pooled original commercial voice '
          'generation, not imitation or redistribution of recordings. Individual consent '
          'attestations retained privately; software does not independently verify authority.\n')
MAX_BYTES = 12_000_000

def module(filename):
    spec = importlib.util.spec_from_file_location(filename, HERE / filename)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m

def sha(data):
    return hashlib.sha256(data).hexdigest()

def audition_diagnosis(folder, family):
    """Verify the locally produced signal candidate before displaying it."""
    if family not in ('male','female'):raise ValueError('Invalid audition family')
    source=folder/(family+'.wav')
    report=json.loads((folder/(family+'.wav.self-diagnosis.json')).read_text())
    if not isinstance(report,dict):raise ValueError('Invalid signal diagnosis receipt')
    state=report.get('status')
    if (state not in ('no_supported_repair','retain_original','signal_repair_candidate')
        or report.get('evidence')!='signal_measurement_only'
        or report.get('rendererEvidence')!='reviewed_speech'
        or report.get('sourceSha256')!=sha(source.read_bytes())
        or report.get('releaseAuthorized') is not False or report.get('founderAcceptance') is not False):
        raise ValueError('Invalid signal diagnosis receipt')
    candidate=folder/(family+'.wav.candidate.wav')
    if state=='signal_repair_candidate':
        if not candidate.is_file() or report.get('candidateSha256')!=sha(candidate.read_bytes()):
            raise ValueError('Signal candidate integrity check failed')
    elif candidate.exists() or report.get('candidateSha256') is not None:
        raise ValueError('Unexpected signal candidate')
    return {'status':state,'candidate':state=='signal_repair_candidate'}

def write(path, value):
    tmp = path.with_name(path.name + '.tmp')
    tmp.write_text(json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False)+'\n')
    os.chmod(tmp, 0o600)
    tmp.replace(path)

def safe_id(v):
    if not isinstance(v, str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', v):
        raise ValueError('Use a stable anonymous speaker code (letters, numbers, hyphens).')
    return v

def required(v, label, limit=1000):
    if not isinstance(v, str) or not v.strip() or len(v) > limit:
        raise ValueError('Provide '+label)
    return v.strip()

def decode_upload(audio, suffix):
    if suffix not in ('.wav','.m4a','.mp3','.aiff','.aif','.flac','.ogg'):
        raise ValueError('Unsupported recording format')
    if suffix=='.wav':
        return normalize(audio)
    if not 0 < len(audio) <= MAX_BYTES:
        raise ValueError('Recording exceeds 12 MB')
    ffmpeg=shutil.which('ffmpeg')
    if not ffmpeg:
        raise ValueError('For non-WAV files install local FFmpeg or export PCM16 WAV.')
    with tempfile.TemporaryDirectory() as d:
        source=Path(d)/('input'+suffix);target=Path(d)/'decoded.wav'
        source.write_bytes(audio)
        # Bound decode; anything longer than 60 seconds is rejected, never silently trimmed.
        formats={'.m4a':'mov','.mp3':'mp3','.aiff':'aiff','.aif':'aiff','.flac':'flac','.ogg':'ogg'}
        subprocess.run([ffmpeg,'-nostdin','-v','error','-protocol_whitelist','file,pipe',
                        '-f',formats[suffix],'-i',str(source),'-map','0:a:0','-vn','-t','61','-ac','1','-ar','24000',
                        '-c:a','pcm_s16le',str(target)],check=True,capture_output=True,timeout=45)
        return normalize(target.read_bytes())

def normalize(audio):
    if not 0 < len(audio) <= MAX_BYTES:
        raise ValueError('Choose a WAV up to 12 MB.')
    with wave.open(io.BytesIO(audio)) as w:
        rate, channels, count = w.getframerate(), w.getnchannels(), w.getnframes()
        if not 8000 <= rate <= 48000 or channels not in (1, 2) or w.getsampwidth()!=2 or not rate*.25 <= count <= rate*60:
            raise ValueError('Use PCM16 WAV, mono or stereo, 8–48 kHz, 0.25–60 seconds.')
        raw = w.readframes(count)
    if len(raw)!=count*channels*2:
        raise ValueError('Truncated audio')
    frames = np.frombuffer(raw, dtype='<i2').reshape(-1,channels).astype(np.float64)/32768
    mono = frames.mean(axis=1)
    rms = float(np.sqrt(np.mean(mono**2)))
    clipping = float(np.mean(np.abs(frames)>=.999))
    if rms < .003 or clipping > .02:
        raise ValueError('Recording is nearly silent or heavily clipped; record a clean take.')
    out = io.BytesIO()
    with wave.open(out,'wb') as w:
        w.setparams((1,2,rate,0,'NONE','not compressed'))
        w.writeframes(np.round(mono*32768).astype('<i2').tobytes())
    return out.getvalue(), {'seconds':count/rate,'sample_rate':rate,'rms':rms,'clipping_fraction':clipping}

class Corpus:
    def __init__(self, root, *, evidence="reviewed_speech"):
        self.evidence = evidence
        if evidence not in ("reviewed_speech", "synthetic_fixture"):raise ValueError("Unknown evidence type")
        self.root = Path(root).expanduser().resolve()
        self.root.mkdir(mode=0o700,parents=True,exist_ok=True)
        os.chmod(self.root,0o700)
        self.state_path = self.root/'registry.json'
        if not self.state_path.exists():
            write(self.state_path, {'version':1,'evidence':evidence,'speakers':{},'clips':{},'training':{}})
        self.state = json.loads(self.state_path.read_text())
        if self.state.get('version')!=1 or self.state.get('evidence')!=evidence:
            raise ValueError('Unknown corpus registry')
        self.audio = self.root/'audio'
        self.audio.mkdir(mode=0o700,exist_ok=True)
        self.notice = self.root/'notice.txt'
        self.notice.write_text(NOTICE)
        self.aligner = None
        self.reviewer = None
        self.recognition = module('lmmi-native-recognition.py')
        self.state.setdefault('recognition',{})
        self.sequence=module('lmmi-native-sequence.py')
        self.state.setdefault('sequence_recognition',{})
        self.conversation=module('lmmi-native-conversation.py')
        self.state.setdefault('conversations',{})
        # Existing full human reviews also verify the original transcript.
        for clip in self.state['clips'].values():
            if clip.get('status')=='reviewed' and 'transcript_review' not in clip:
                clip['transcript_review']={'reviewer':'previous full alignment review','text_sha256':sha(clip['text'].encode())}

    def save(self):
        write(self.state_path,self.state)

    def invalidate(self, language):
        shutil.rmtree(self.root/'auditions', ignore_errors=True)
        self.state['training'][language]={'status':'stale','message':'Corpus changed; train from current reviewed recordings.'}

    def enroll(self, code, language, consent, reviewer, consent_reference):
        code = safe_id(code)
        if language not in LANGS:
            raise ValueError('Select a supported language or regional variety.')
        reviewer = required(reviewer,'consent reviewer',100)
        ref = required(consent_reference,'a private consent record reference',300)
        if consent is not True:
            raise ValueError('Explicit adult speaker permission for pooled commercial generation required.')
        prior = self.state['speakers'].get(code)
        if prior:
            if prior['consent_reference']!=ref:
                raise ValueError('Existing speaker code has different metadata; use the original enrollment.')
            profiles=prior.setdefault('profiles',[prior['language']])
            if language not in profiles:
                profiles.append(language);self.invalidate(language);self.save()
            return prior
        if len(self.state['speakers'])>=1000:
            raise ValueError('Corpus speaker limit reached')
        # First contributor per language is permanently held out; subsequent three train.
        # Later speakers use a deterministic 1-in-4 holdout cadence.
        existing=[s for s in self.state['speakers'].values() if language in s.get('profiles',[s['language']])]
        n=len(existing)
        holdout=not any(s['split']=='test' for s in existing) or n%4==0
        s={'language':language,'profiles':[language],'split':'test' if holdout else 'train','consent_reference':ref,'reviewer':reviewer}
        self.state['speakers'][code]=s
        self.invalidate(language);self.save()
        return s

    def upload(self, speaker, audio, transcript="", suffix=".wav", language=None, conversation_turn=None):
        speaker=safe_id(speaker)
        if speaker not in self.state['speakers']:
            raise ValueError('Enroll the contributor first.')
        participant=self.state['speakers'][speaker]
        language=language or participant['language']
        if language not in participant.get('profiles',[participant['language']]):
            raise ValueError('Enroll this contributor for the selected speech profile first.')
        if len(self.state['clips'])>=2000:
            raise ValueError('Corpus clip limit reached')
        if not isinstance(transcript,str) or len(transcript)>2000:raise ValueError('Invalid optional transcript')
        transcript=transcript.strip()
        data,quality=decode_upload(audio,suffix)
        digest=sha(data)
        if any(c['sha256']==digest for c in self.state['clips'].values()) or (not conversation_turn and any(c['sha256']==digest for c in self.state['conversations'].values())):
            raise ValueError('Duplicate normalized recording')
        id=uuid.uuid4().hex
        path=self.audio/(id+'.wav')
        path.write_bytes(data);os.chmod(path,0o600)
        clip={'id':id,'speaker':speaker,'path':str(path.relative_to(self.root)),
              'sha256':digest,'language':language,
              'text':transcript,'quality':quality,'status':'pending'}
        if conversation_turn:
            parent,interval=conversation_turn
            clip['conversation_id']=parent['id']
            parent['turns'].append({'clip_id':id,'speaker':speaker,'language':language,**interval})
        self.state['clips'][id]=clip;self.invalidate(clip['language']);self.save()
        clip['recognition']=self.recognize_clip(clip)
        if transcript:
            clip['transcript_origin']='contributor_supplied'
            self.save()
            return self.align(id)
        return self.apply_recognition(clip)

    def current_sequence_models(self,profiles):
        models={};receipts={}
        for language in sorted(set(profiles)):
            record=self.state['sequence_recognition'].get(language,{})
            path=self.root/(language+'-sequence.json')
            if record.get('status')!='research_model' or record.get('snapshot')!=self.sequence_snapshot(language) or not path.is_file():continue
            data=path.read_bytes()
            if sha(data)!=record.get('model_sha256'):continue
            candidate=json.loads(data)
            if candidate.get('evidence')==self.evidence and candidate.get('language')==language and candidate.get('snapshot')==record['snapshot']:
                models[language]=candidate;receipts[language]=record['model_sha256']
        return models,receipts

    def upload_conversation(self,participants,audio,suffix,confirmed):
        if confirmed is not True or not isinstance(participants,list) or not 1<=len(participants)<=12 or len(set(participants))!=len(participants):
            raise ValueError('Confirm authorization from every enrolled adult participant.')
        participants=[safe_id(p) for p in participants]
        if any(p not in self.state['speakers'] for p in participants):raise ValueError('Enroll all participants first.')
        if len(self.state['conversations'])>=200:raise ValueError('Conversation limit reached')
        data,quality=decode_upload(audio,suffix);digest=sha(data)
        if any(c['sha256']==digest for c in [*self.state['clips'].values(),*self.state['conversations'].values()]):
            raise ValueError('Duplicate normalized recording')
        id=uuid.uuid4().hex;path=self.audio/(id+'.wav')
        path.write_bytes(data);os.chmod(path,0o600)
        profiles=sorted({l for p in participants for l in self.state['speakers'][p].get('profiles',[self.state['speakers'][p]['language']])})
        c={'id':id,'participants':participants,'profiles':profiles,'path':str(path.relative_to(self.root)),
           'sha256':digest,'quality':quality,'turns':[]}
        self.state['conversations'][id]=c;self.save()
        return self.analyze_conversation(id)

    def analyze_conversation(self,id):
        c=self.state['conversations'][safe_id(id)]
        models,receipts=self.current_sequence_models(c['profiles'])
        x=self.recognition.read_audio(self.root/c['path'],c['sha256'])
        c['analysis']=self.conversation.analyze(x,models,self.recognition,self.sequence)
        c['analysis']['profile_coverage_complete']=set(models)==set(c['profiles'])
        if not c['analysis']['profile_coverage_complete']:
            c['analysis'].update(status='needs_review',text='',reason='Not all enrolled varieties have current acoustic models.')
        c['model_receipts']=receipts
        self.save()
        return c

    def conversation_view(self,c):
        view={k:v for k,v in c.items() if k not in ('path','model_receipts')}
        # Never display obsolete machine suggestions as fresh after source changes.
        _,receipts=self.current_sequence_models(c['profiles'])
        if receipts!=c.get('model_receipts'):
            view['analysis']={'status':'stale','segments':[],'reason':'Speech knowledge changed; analyze again.'}
        return view

    def admit_turn(self,id,speaker,language,start_ms,end_ms,text,reviewer,confirmed):
        c=self.state['conversations'][safe_id(id)];speaker=safe_id(speaker)
        if confirmed is not True or speaker not in c['participants']:
            raise ValueError('Confirm the exact speaker, permission, language, boundaries and spoken words.')
        if language not in c['profiles'] or language not in self.state['speakers'][speaker].get('profiles',[self.state['speakers'][speaker]['language']]):
            raise ValueError('Contributor is not enrolled for this profile.')
        text=required(text,'the exact spoken words',2000);reviewer=required(reviewer,'transcript reviewer',100)
        if any(isinstance(t,bool) or not isinstance(t,(int,float)) or not np.isfinite(t) for t in (start_ms,end_ms)):
            raise ValueError('Invalid turn boundaries')
        if not 0<=start_ms<end_ms<=c['quality']['seconds']*1000+1 or end_ms-start_ms<250:
            raise ValueError('Use a non-overlapping 0.25 second or longer interval within the recording.')
        if any(start_ms<t['end_ms'] and end_ms>t['start_ms'] for t in c['turns']):
            raise ValueError('Turn overlaps an existing reviewed interval.')
        data=(self.root/c['path']).read_bytes()
        if sha(data)!=c['sha256']:raise ValueError('Conversation audio integrity check failed')
        with wave.open(io.BytesIO(data)) as w:
            rate=w.getframerate();lo=round(start_ms*rate/1000);hi=min(w.getnframes(),round(end_ms*rate/1000))
            w.setpos(lo);raw=w.readframes(hi-lo)
            out=io.BytesIO()
            with wave.open(out,'wb') as target:
                target.setparams((1,2,rate,0,'NONE','not compressed'));target.writeframes(raw)
        clip=self.upload(speaker,out.getvalue(),text,language=language,
                         conversation_turn=(c,{'start_ms':start_ms,'end_ms':end_ms}))
        self.confirm_transcript(clip['id'],text,reviewer,True)
        return {'clip_id':clip['id'],'status':'transcript_confirmed','phoneme_review_required':True}

    def conversation_learning(self):
        """Derived aggregate of reviewed, same-speaker language boundaries.
        Speaker-balanced support only; observations are not a decoder prior."""
        from collections import defaultdict
        groups=defaultdict(lambda:defaultdict(set));pauses=defaultdict(list)
        n=duration=0
        for c in self.state['conversations'].values():
            turns=sorted(c['turns'],key=lambda t:t['start_ms'])
            previous=None
            for t in turns:
                clip=self.state['clips'].get(t['clip_id'])
                if not clip or not self.confirmed(clip):
                    previous=None;continue
                n+=1;duration+=t['end_ms']-t['start_ms']
                if previous and previous['speaker']==t['speaker'] and previous['language']!=t['language']:
                    gap=t['start_ms']-previous['end_ms']
                    if 0<=gap<=2000:
                        k=(previous['language'],t['language']);speaker=t['speaker']
                        split=self.state['speakers'][speaker]['split']
                        groups[k][split].add(speaker);pauses[k,speaker].append(gap)
                previous=t
        transitions=[]
        for (a,b),g in sorted(groups.items()):
            tr=len(g['train']);te=len(g['test'])
            transitions.append({'from':a,'to':b,'train_speakers':tr,'heldout_speakers':te,
              'repeated_evidence':tr>=3 and te>=2,
              'median_gap_ms':float(np.median([np.median(v) for (pair,_),v in pauses.items() if pair==(a,b)]))})
        return {'reviewed_turns':n,'reviewed_ms':duration,'switch_observations':transitions,
                'used_for_decoding':False,'evidence':self.evidence}

    def confirmed(self,clip):
        return clip.get('transcript_review',{}).get('text_sha256')==sha(clip.get('text','').encode()) and bool(clip.get('text'))

    def recognition_inputs(self,language):
        return [c for c in self.state['clips'].values() if c['language']==language and self.confirmed(c)]

    def recognition_snapshot(self,language):
        rows=[(c['id'],c['sha256'],c['transcript_review']['text_sha256'],
               c['speaker'],self.state['speakers'][c['speaker']]['split'])
              for c in self.recognition_inputs(language)]
        return sha(json.dumps(sorted(rows),ensure_ascii=False).encode())

    def sequence_inputs(self,language):
        return [c for c in self.recognition_inputs(language) if c.get('status')=='reviewed' and c.get('admitted')]

    def sequence_snapshot(self,language):
        rows=[(c['id'],c['sha256'],c['transcript_review']['text_sha256'],c['speaker'],
               self.state['speakers'][c['speaker']]['split'],c['admitted']['phones'])
              for c in self.sequence_inputs(language)]
        return sha(json.dumps([sorted(rows),self.recognition_snapshot(language)],ensure_ascii=False,sort_keys=True).encode())

    def train_sequence(self,language):
        path=self.root/(language+'-sequence.json')
        path.unlink(missing_ok=True)
        record={'status':'waiting'}
        self.state['sequence_recognition'][language]=record
        self.save()
        try:
            clips=self.sequence_inputs(language)
            phone_examples=[];word_examples=[];heldout=[];text_examples=[]
            normalize=self.recognition.normalized_text
            for clip in self.recognition_inputs(language):
                self.recognition.read_audio(self.root/clip['path'],clip['sha256'])
                text_examples.append((normalize(clip['text']).split(),self.state['speakers'][clip['speaker']]['split'],clip['speaker']))
            for batch_start in range(0,len(clips),64):
                batch=clips[batch_start:batch_start+64]
                requests=[{k:c[k] for k in ('id','text','language')} for c in batch]
                planned=json.loads(subprocess.run(['node',str(HERE/'lmmi-alignment-phones.mjs')],
                    input=json.dumps(requests),text=True,capture_output=True,check=True,timeout=60).stdout)
                plans={p['id']:p for p in planned}
                for clip in batch:
                    speaker=clip['speaker'];split=self.state['speakers'][speaker]['split']
                    phones=clip['admitted']['phones']
                    x=self.recognition.read_audio(self.root/clip['path'],clip['sha256'])
                    phone_examples.extend((p,split,speaker,f,d) for p,f,d in self.sequence.examples(x,phones))
                    words=plans.get(clip['id'],{}).get('words',[])
                    tokens=normalize(clip['text']).split()
                    labels=[p['phone'] for p in phones if p['phone']!='REST']
                    planned=[w['phones'] for w in words] if [normalize(w['text']) for w in words]==tokens else []
                    learned=self.sequence.reviewed_pronunciations(tokens,labels,planned)
                    word_examples.extend((w,p,split,speaker) for w,p in learned)
                    if split=='test':heldout.append((tokens,labels,speaker))
            model=self.sequence.fit(phone_examples,word_examples)
            if model['status']=='research_model':
                # Vocabulary-only expansion: use reviewed acoustic classes and verified
                # words, never bootstrap acoustic features from predicted labels.
                vocabulary={w['text'] for w in model['words']}
                pending=[c for c in self.recognition_inputs(language) if c.get('status')!='reviewed'
                    and len([w for w in normalize(c['text']).split() if w not in vocabulary])==1
                    and c['quality']['seconds']<=12]
                observations=[]
                for clip in pending[:64]:
                    x=self.recognition.read_audio(self.root/clip['path'],clip['sha256'])
                    regions=self.recognition.segment(x)
                    if len(regions)!=1:continue
                    lo,hi=regions[0]
                    try:labels=[p['phone'] for p in self.sequence.decode_phones(x[lo:hi],model)]
                    except ValueError:continue
                    candidate=self.sequence.discover_word(normalize(clip['text']).split(),labels,model['words'])
                    if candidate:
                        speaker=clip['speaker']
                        observations.append((*candidate,self.state['speakers'][speaker]['split'],speaker))
                expanded=self.sequence.expand_vocabulary(model,observations)
                model['words'].extend(expanded)
                model['provisional_words']=len(expanded)
                model['learned_words']=len({w['text'] for w in model['words']})
                model['vocabulary_observations']=len(observations)
                model['vocabulary_candidates_deferred']=max(0,len(pending)-64)
                model['context']=self.sequence.fit_context(text_examples,heldout,model['words'])
            record.update({k:v for k,v in model.items() if k not in ('phones','words','context')})
            if 'context' in model:record['context']={k:v for k,v in model['context'].items() if k!='pairs'}
            record['reviewed_clips']=len(clips)
            if model['status']=='research_model':
                model.update(language=language,evidence=self.evidence,snapshot=self.sequence_snapshot(language),version=2)
                write(path,model)
                record.update(model_sha256=sha(path.read_bytes()),snapshot=model['snapshot'])
        except (ValueError,OSError,wave.Error,subprocess.SubprocessError) as e:
            record.update(status='blocked',message=str(e)[:300])
        self.save()
        return record

    def train_recognition(self,language):
        if language not in LANGS:raise ValueError('Unknown speech variety')
        record={'status':'waiting','message':'Collect confirmed short phrases from independent speakers.'}
        self.state['recognition'][language]=record;self.save()
        model_path=self.root/(language+'-recognition.json')
        # Remove old model before attempting a refit; never use a stale classifier.
        model_path.unlink(missing_ok=True)
        examples=[];excluded=0
        try:
            for clip in self.recognition_inputs(language):
                x=self.recognition.read_audio(self.root/clip['path'],clip['sha256'])
                try:f=self.recognition.signature(x)
                except ValueError:excluded+=1;continue
                examples.append((clip['text'],self.state['speakers'][clip['speaker']]['split'],clip['speaker'],f))
            model=self.recognition.fit(examples)
            record.update({k:v for k,v in model.items() if k!='labels'})
            record.update(confirmed_examples=len(examples),excluded_examples=excluded)
            if model['status']=='research_model':
                model.update(language=language,evidence=self.evidence,snapshot=self.recognition_snapshot(language))
                write(model_path,model)
                record.update(model_sha256=sha(model_path.read_bytes()),snapshot=model['snapshot'])
        except (ValueError,OSError,wave.Error) as e:record.update(status='blocked',message=str(e)[:300])
        sequence=self.train_sequence(language)
        available=record['status']=='research_model' or sequence['status']=='research_model'
        self.save()
        # Machine suggestions depend on the fitted corpus. Revisit a bounded batch
        # of unconfirmed recordings automatically after every refit.
        waiting=[c for c in self.state['clips'].values() if c['language']==language
                 and not self.confirmed(c) and (not c['text'] or c.get('transcript_origin')=='machine_candidate')]
        for clip in waiting:
            if clip.get('transcript_origin')=='machine_candidate':
                clip['recognition']={'status':'needs_transcript','segments':[],
                                     'reason':'Previous recognition suggestion is being reevaluated.'}
                self.apply_recognition(clip)
        refreshed=0
        if available:
            for clip in waiting[:32]:
                try:
                    clip['recognition']=self.recognize_clip(clip)
                    self.apply_recognition(clip)
                    refreshed+=1
                except (ValueError,OSError,wave.Error) as e:
                    clip['status']='needs_transcript';clip['recognition']={'status':'needs_transcript','reason':str(e)[:300],'segments':[]}
                    clip['text']='';clip['proposal']={'reason':str(e)[:300]}
        record['recordings_reprocessed']=refreshed
        record['remaining_to_reprocess']=max(0,len(waiting)-refreshed) if available else 0
        self.save()
        return record

    def recognize_clip(self,clip):
        language=clip['language'];model=None
        x=self.recognition.read_audio(self.root/clip['path'],clip['sha256'])
        seq=self.state['sequence_recognition'].get(language,{})
        seqpath=self.root/(language+'-sequence.json')
        if seq.get('status')=='research_model':
            if seq.get('snapshot')==self.sequence_snapshot(language) and seqpath.is_file():
                data=seqpath.read_bytes()
                if sha(data)==seq.get('model_sha256'):
                    candidate=json.loads(data)
                    if candidate.get('evidence')==self.evidence and candidate.get('language')==language and candidate.get('snapshot')==seq['snapshot']:
                        return self.sequence.recognize(x,candidate,self.recognition.segment)
            return self.recognition.recognize(x,None)
        record=self.state['recognition'].get(language,{})
        path=self.root/(language+'-recognition.json')
        if record.get('status')=='research_model' and record.get('snapshot')==self.recognition_snapshot(language) and path.is_file():
            data=path.read_bytes()
            if sha(data)==record.get('model_sha256'):
                candidate=json.loads(data)
                if candidate.get('evidence')==self.evidence and candidate.get('language')==language and candidate.get('snapshot')==record['snapshot']:
                    model=candidate
        return self.recognition.recognize(x,model)

    def apply_recognition(self,clip):
        result=clip['recognition']
        if result['status']=='candidate':
            clip['text']=result['text'];clip['transcript_origin']='machine_candidate'
            self.save()
            return self.align(clip['id'])
        clip['status']='needs_transcript';clip['text']=''
        for suffix in ('input','proposal','review'):(self.root/(clip['id']+'-'+suffix+'.json')).unlink(missing_ok=True)
        clip['proposal']={'reason':result['reason']};self.save()
        return clip

    def retry_recognition(self,id):
        clip=self.state['clips'][safe_id(id)]
        if clip.get('status')=='reviewed' or self.confirmed(clip):
            raise ValueError('Confirmed recordings cannot be overwritten by recognition.')
        if clip.get('text') and clip.get('transcript_origin')!='machine_candidate':
            raise ValueError('A supplied transcript already exists; correct it instead.')
        clip['recognition']=self.recognize_clip(clip)
        return self.apply_recognition(clip)

    def confirm_transcript(self,id,text,reviewer,confirmed):
        clip=self.state['clips'][safe_id(id)]
        if confirmed is not True:raise ValueError('Confirm that the transcript matches the actual recording.')
        reviewer=required(reviewer,'transcript reviewer',100);text=required(text,'the exact spoken words',2000)
        if clip.get('status')=='reviewed' and text!=clip['text']:
            raise ValueError('Re-align to correct a fully admitted clip.')
        if text!=clip['text'] or clip.get('status') in ('needs_transcript','pending','blocked'):
            self.align(id,text)
        clip['transcript_review']={'reviewer':reviewer,'text_sha256':sha(text.encode())}
        self.save()
        return self.train_recognition(clip['language'])

    def invalidate_recognition(self,language):
        self.state['sequence_recognition'][language]={'status':'stale','message':'Reviewed source changed.'}
        (self.root/(language+'-sequence.json')).unlink(missing_ok=True)
        self.state['recognition'][language]={'status':'stale','message':'Transcript changed; refit after confirmation.'}
        (self.root/(language+'-recognition.json')).unlink(missing_ok=True)
        for c in self.state['clips'].values():
            if c['language']==language and c.get('transcript_origin')=='machine_candidate' and not self.confirmed(c):
                c['recognition']={'status':'needs_transcript','segments':[],
                                  'reason':'Previous recognition model is stale.'}
                self.apply_recognition(c)

    def align(self,id,transcript=None):
        clip=self.state['clips'][safe_id(id)]
        if transcript is not None:
            newtext=required(transcript,'the exact spoken words',2000)
            if newtext!=clip['text']:
                was_confirmed=self.confirmed(clip)
                clip['text']=newtext;clip['transcript_origin']='contributor_supplied'
                clip.pop('transcript_review',None)
                if was_confirmed:self.invalidate_recognition(clip['language'])
        if clip.get('status')=='reviewed' and clip.get('admitted'):
            self.invalidate_recognition(clip['language'])
        clip.pop('review',None);clip.pop('admitted',None);clip['status']='pending'
        self.invalidate(clip['language']);self.save()
        input_path=self.root/(id+'-input.json')
        write(input_path,{'version':1,'clips':[{k:clip[k] for k in ('id','path','sha256','language','text')}]})
        try:
            if self.aligner is None:self.aligner=module('lmmi-align-corpus.py')
            proposal=self.aligner.propose(input_path)
            write(self.root/(id+'-proposal.json'),proposal)
            clip['status']=proposal['clips'][0]['status']
            clip['proposal']=proposal['clips'][0]
        except (ValueError, OSError, subprocess.SubprocessError) as e:
            clip['status']='blocked';clip['proposal']={'reason':str(e)[:300]}
        self.save()
        return clip

    def approve(self,id,reviewer,phones,confirmed):
        clip=self.state['clips'][safe_id(id)]
        if clip['status']!='candidate' or confirmed is not True:
            raise ValueError('Confirm speaker permission, exact transcript and reviewed phone timing first.')
        reviewer=required(reviewer,'alignment reviewer',100)
        if not isinstance(phones,list) or not 1<=len(phones)<=500 or any(not isinstance(p,dict) for p in phones):
            raise ValueError('Supply a bounded reviewed phoneme list.')
        speaker=self.state['speakers'][clip['speaker']]
        input_path=self.root/(id+'-input.json');proposal_path=self.root/(id+'-proposal.json')
        proposal=json.loads(proposal_path.read_text())['clips'][0]
        source={'id':'lightek-opt-in','url':'local:lightek-opt-in','license':'Contributor opt-in pooled commercial training',
                'reviewer':'Lightek corpus intake','notice_path':self.notice.name,'notice_sha256':sha(self.notice.read_bytes()),
                'commercial_training_reviewed':True,'identity_policy':'pooled_no_imitation'}
        r={'id':id,'decision':'approved','speaker_metadata_verified':True,
           'speaker_metadata_reference':'private registry '+clip['speaker'],'reviewer':reviewer,'audio_sha256':clip['sha256'],
           'transcript_sha256':proposal['transcript_sha256'],'source':source['id'],'split':speaker['split'],
           'speaker_group':clip['speaker'],'phones':phones}
        review_path=self.root/(id+'-review.json')
        write(review_path,{'version':1,'proposal_sha256':sha(proposal_path.read_bytes()),
                           'evidence':self.evidence,'sources':[source],'clips':[r]})
        if self.reviewer is None:self.reviewer=module('lmmi-review-alignment.py')
        result=self.reviewer.reviewed_manifest(input_path,proposal_path,review_path)
        clip['admitted']=result['clips'][0];clip['status']='reviewed'
        clip['transcript_review']={'reviewer':reviewer,'text_sha256':sha(clip['text'].encode())}
        self.invalidate(clip['language']);self.save()
        self.train_recognition(clip['language'])
        return self.train(clip['language'])

    def train(self,language):
        if language not in LANGS:raise ValueError('Unknown language')
        admitted=[c['admitted'] for c in self.state['clips'].values() if c['language']==language and c['status']=='reviewed']
        train={c['speaker_group'] for c in admitted if c['split']=='train'}
        test={c['speaker_group'] for c in admitted if c['split']=='test'}
        record={'status':'waiting','train_speakers':len(train),'heldout_speakers':len(test),'reviewed_clips':len(admitted)}
        self.state['training'][language]=record;self.save()
        if len(train)<3 or not test:return record
        source={'id':'lightek-opt-in','url':'local:lightek-opt-in','license':'Contributor opt-in pooled commercial training',
                'reviewer':'Lightek corpus intake','notice_path':self.notice.name,'notice_sha256':sha(self.notice.read_bytes()),
                'commercial_training_reviewed':True,'identity_policy':'pooled_no_imitation'}
        manifest=self.root/(language+'-manifest.json')
        write(manifest,{'version':1,'evidence':self.evidence,'sources':[source],'clips':admitted})
        out=self.root/(language+'-model.json')
        try:
            model=module('lmmi-train-conversation.py').fit(manifest)
            model['immersion']=module('lmmi-train-immersion.py').fit(model,self.root,self.state)
            write(out,model)
            record.update(status='research_model',model_sha256=sha(out.read_bytes()),corpus_sha256=model['corpus_sha256'],
                          founder_acceptance=False,immersion_timing=len(model['immersion']['languages'].get(language,{}).get('timing',{})),
                          immersion_boundaries=len(model['immersion']['languages'].get(language,{}).get('boundaries',{})),
                          message='Numeric browser-independent research fit; listening acceptance required.')
        except (ValueError, OSError) as e:
            record.update(status='blocked',message=str(e)[:300])
        self.save()
        return record

    def revoke(self, speaker, confirmed):
        speaker=safe_id(speaker)
        if confirmed is not True or speaker not in self.state['speakers']:
            raise ValueError('Confirm contributor removal.')
        participant=self.state['speakers'][speaker]
        languages=set(participant.get('profiles',[participant['language']]))
        removed_conversations={id for id,c in self.state['conversations'].items() if speaker in c['participants']}
        for id in removed_conversations:
            c=self.state['conversations'].pop(id)
            (self.root/c['path']).unlink(missing_ok=True)
        for id,c in list(self.state['clips'].items()):
            if c['speaker']!=speaker and c.get('conversation_id') not in removed_conversations:continue
            languages.add(c['language'])
            for path in [self.root/c['path'],*(self.root/(id+'-'+suffix+'.json') for suffix in ('input','proposal','review'))]:
                path.unlink(missing_ok=True)
            del self.state['clips'][id]
        del self.state['speakers'][speaker]
        for language in sorted(languages):
            for suffix in ('manifest','model'):(self.root/(language+'-'+suffix+'.json')).unlink(missing_ok=True)
            self.invalidate(language)
            self.invalidate_recognition(language)
        self.save()
        for language in sorted(languages):self.train_recognition(language)
        return {'status':'removed','language':participant['language'],'affected_profiles':sorted(languages),
                'removed_conversations':len(removed_conversations)}

    def audition(self,language,text,second_language=None,second_text=None):
        if self.evidence!='reviewed_speech':raise ValueError('Synthetic fixtures cannot produce human voice auditions.')
        texts=[(language,required(text,'new audition text',240))]
        mixed=second_language is not None or second_text is not None
        if mixed:
            if second_language==language:raise ValueError('Choose two different speech varieties.')
            texts.append((second_language,required(second_text,'second audition line',240)))
        style={'en-TT':('en-tt','trinidad'),'en-JM':('en','jamaica'),'en-DM':('en','dominica'),
               'ht-native':('ht-native','haiti'),'jam-native':('jam-native','jamaica'),
               'kweyol-dm-native':('kweyol-dm-native','dominica')}
        clean=lambda s:re.sub(r'[^\w]+',' ',s.casefold()).strip()
        for lang,words in texts:
            if lang not in LANGS:raise ValueError('Unknown language')
            if any(c['language']==lang and clean(c['text'])==clean(words) for c in self.state['clips'].values()):
                raise ValueError('Use new audition words, not a corpus transcript.')
        folder=self.root/'auditions'/uuid.uuid4().hex;folder.mkdir(mode=0o700,parents=True)
        try:
            if mixed:
                # Fit both profiles together from the current authorized registry. No cached cross-profile model.
                admitted=[c['admitted'] for c in self.state['clips'].values() if c['language'] in (language,second_language) and c['status']=='reviewed' and self.confirmed(c)]
                source={'id':'lightek-opt-in','url':'local:lightek-opt-in','license':'Contributor opt-in pooled commercial training',
                        'reviewer':'Lightek corpus intake','notice_path':self.notice.name,'notice_sha256':sha(self.notice.read_bytes()),
                        'commercial_training_reviewed':True,'identity_policy':'pooled_no_imitation'}
                # Manifest must be relative to the corpus root. Remove the temporary manifest after fitting.
                manifest=self.root/('mixed-'+folder.name+'.json')
                try:
                    write(manifest,{'version':1,'evidence':self.evidence,'sources':[source],'clips':admitted})
                    fitted=module('lmmi-train-conversation.py').fit(manifest)
                    fitted['immersion']=module('lmmi-train-immersion.py').fit(fitted,self.root,self.state)
                finally:manifest.unlink(missing_ok=True)
                model=folder/'mixed-model.json';write(model,fitted)
            else:
                record=self.state['training'].get(language,{})
                model=self.root/(language+'-model.json')
                if record.get('status')!='research_model' or not model.is_file() or sha(model.read_bytes())!=record.get('model_sha256'):
                    raise ValueError('No current trained research model for this variety.')
            speech=[{'text':words,'language':style[lang][0],'region':style[lang][1],'delivery':'neutral','rate':1} for lang,words in texts]
            for family,seed in [('male',1234),('female',5678)]:
                request=folder/(family+'.json')
                write(request,{'speech':speech if mixed else speech[0],
                               'voiceDesign':{'family':family,'seed':seed,'name':'Lightek original '+family},
                               'requireLearnedTransitions':True,'requireLearnedConversation':True,'requireLearnedImmersion':True})
                subprocess.run(['node',str(HERE/'lmmi-render-acoustic.mjs'),str(model),str(request),str(folder/(family+'.wav')),'--self-diagnose'],
                               check=True,capture_output=True,timeout=120)
            return {'folder':folder.name,'files':['male.wav','female.wav'],
                    'diagnosis':{family:audition_diagnosis(folder,family) for family in ('male','female')},
                    'founder_acceptance':False}
        except subprocess.CalledProcessError as e:
            shutil.rmtree(folder,ignore_errors=True)
            # Surface the missing coverage error, not a fabricated voice or raw stack.
            lines=e.stderr.decode(errors='replace').splitlines()
            reason=next((x[7:] for x in lines if x.startswith('Error: ')),'Local synthesis failed.')
            raise ValueError(reason[:300]) from e
        except Exception:
            shutil.rmtree(folder,ignore_errors=True);raise

