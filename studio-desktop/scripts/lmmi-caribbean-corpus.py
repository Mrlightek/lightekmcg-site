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
            if (prior['language'],prior['consent_reference'])!=(language,ref):
                raise ValueError('Existing speaker code has different metadata; use the original enrollment.')
            return prior
        if len(self.state['speakers'])>=1000:
            raise ValueError('Corpus speaker limit reached')
        # First contributor per language is permanently held out; subsequent three train.
        # Later speakers use a deterministic 1-in-4 holdout cadence.
        existing=[s for s in self.state['speakers'].values() if s['language']==language]
        n=len(existing)
        holdout=not any(s['split']=='test' for s in existing) or n%4==0
        s={'language':language,'split':'test' if holdout else 'train','consent_reference':ref,'reviewer':reviewer}
        self.state['speakers'][code]=s
        self.invalidate(language);self.save()
        return s

    def upload(self, speaker, audio, transcript, suffix=".wav"):
        speaker=safe_id(speaker)
        if speaker not in self.state['speakers']:
            raise ValueError('Enroll the contributor first.')
        if len(self.state['clips'])>=2000:
            raise ValueError('Corpus clip limit reached')
        transcript=required(transcript,'the exact words spoken',2000)
        data,quality=decode_upload(audio,suffix)
        digest=sha(data)
        if any(c['sha256']==digest for c in self.state['clips'].values()):
            raise ValueError('Duplicate normalized recording')
        id=uuid.uuid4().hex
        path=self.audio/(id+'.wav')
        path.write_bytes(data);os.chmod(path,0o600)
        clip={'id':id,'speaker':speaker,'path':str(path.relative_to(self.root)),
              'sha256':digest,'language':self.state['speakers'][speaker]['language'],
              'text':transcript,'quality':quality,'status':'pending'}
        self.state['clips'][id]=clip;self.invalidate(clip['language']);self.save()
        return self.align(id)

    def align(self,id,transcript=None):
        clip=self.state['clips'][safe_id(id)]
        if transcript is not None:
            clip['text']=required(transcript,'the exact spoken words',2000)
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
        clip['admitted']=result['clips'][0];clip['status']='reviewed';self.invalidate(clip['language']);self.save()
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
            write(out,model)
            record.update(status='research_model',model_sha256=sha(out.read_bytes()),corpus_sha256=model['corpus_sha256'],
                          founder_acceptance=False,message='Numeric browser-independent research fit; listening acceptance required.')
        except (ValueError, OSError) as e:
            record.update(status='blocked',message=str(e)[:300])
        self.save()
        return record

    def revoke(self, speaker, confirmed):
        speaker=safe_id(speaker)
        if confirmed is not True or speaker not in self.state['speakers']:
            raise ValueError('Confirm contributor removal.')
        language=self.state['speakers'][speaker]['language']
        for id,c in list(self.state['clips'].items()):
            if c['speaker']!=speaker:continue
            for path in [self.root/c['path'],*(self.root/(id+'-'+suffix+'.json') for suffix in ('input','proposal','review'))]:
                path.unlink(missing_ok=True)
            del self.state['clips'][id]
        del self.state['speakers'][speaker]
        # Invalidate and remove generated models and all local auditions: no stale reuse.
        for suffix in ('manifest','model'):(self.root/(language+'-'+suffix+'.json')).unlink(missing_ok=True)
        shutil.rmtree(self.root/'auditions',ignore_errors=True)
        self.invalidate(language);self.save()
        return {'status':'removed','language':language}

    def audition(self,language,text):
        if self.evidence!='reviewed_speech':raise ValueError('Synthetic fixtures cannot produce human voice auditions.')
        text=required(text,'new audition text',500)
        if language not in LANGS:raise ValueError('Unknown language')
        record=self.state['training'].get(language,{})
        model=self.root/(language+'-model.json')
        if record.get('status')!='research_model' or sha(model.read_bytes())!=record.get('model_sha256'):
            raise ValueError('No current trained research model for this variety.')
        clean=lambda s:re.sub(r'[^\w]+',' ',s.casefold()).strip()
        if any(c['language']==language and clean(c['text'])==clean(text) for c in self.state['clips'].values()):
            raise ValueError('Use new audition words, not a corpus transcript.')
        style={'en-TT':('en-tt','trinidad'),'en-JM':('en','jamaica'),'en-DM':('en','dominica'),
               'ht-native':('ht-native','haiti'),'jam-native':('jam-native','jamaica'),
               'kweyol-dm-native':('kweyol-dm-native','dominica')}[language]
        folder=self.root/'auditions'/uuid.uuid4().hex;folder.mkdir(mode=0o700,parents=True)
        for family,seed in [('male',1234),('female',5678)]:
            request=folder/(family+'.json')
            write(request,{'speech':{'text':text,'language':style[0],'region':style[1],'delivery':'neutral','rate':1},
                           'voiceDesign':{'family':family,'seed':seed,'name':'Lightek original '+family},
                           'requireLearnedTransitions':True,'requireLearnedConversation':True})
            subprocess.run(['node',str(HERE/'lmmi-render-acoustic.mjs'),str(model),str(request),str(folder/(family+'.wav'))],
                           check=True,capture_output=True,timeout=120)
        return {'folder':folder.name,'files':['male.wav','female.wav'],'founder_acceptance':False}
