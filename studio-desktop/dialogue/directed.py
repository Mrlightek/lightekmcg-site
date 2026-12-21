"""Isolated Flite 2.x worker. Extract timing from the same utterance as the PCM."""
import base64
import ctypes as C
import json
from pathlib import Path
import re
import sys
import wave


def bind(lib,name,result,*types):
    fn=getattr(lib,name)
    fn.restype=result
    fn.argtypes=types
    return fn


def render(cue):
    p,s,num=C.c_void_p,C.c_char_p,C.c_float
    core=C.CDLL('libflite.so.1',mode=C.RTLD_GLOBAL)
    core.flite_init()
    for lib in ['usenglish','cmulex','cmu_us_slt']:
        speaker=C.CDLL('libflite_'+lib+'.so.1',mode=C.RTLD_GLOBAL)
    voice=bind(speaker,'register_cmu_us_slt',p,s)(None)
    # cst_voice starts with name and features. Limit this ABI to this worker.
    features=C.cast(voice,C.POINTER(p))[1]
    set_number=bind(core,'flite_feat_set_float',None,p,s,num)
    profile=None
    if cue['accent']=='trinidadElder':
        profile=json.loads(Path(__file__).with_name('tt-cadence.json').read_text())
    if profile or cue['accent']=='trinidadEnglish':
        lex=Path(__file__).with_name('en_tt_elder.lex' if profile else 'en_tt.lex')
        bind(core,'flite_voice_add_lex_addenda',C.c_int,p,s)(voice,bytes(lex))
    phrases=re.findall(r'[^.!?]+[.!?]*',cue['text'])
    pcm=bytearray()
    phones=[]
    for i,phrase in enumerate(phrases):
        if not phrase.strip():continue
        # Recognition, affectionate address, invitation.
        performance={'warm':[(1.04,1.09,1.2),(.97,1.07,.9),(1.01,1.03,1.08)],
                     'quiet':[(.96,1.12,.72)],'neutral':[(1,1,1)]}[cue['emotion']]
        pitch,length,span=performance[min(i,len(performance)-1)]
        center,variation=cue['f0Hz'],23
        if profile:
            # Use phrase-level register changes, never pitch-shift rendered samples.
            center=profile["registerHz"]*(cue["f0Hz"]/154)
            contour=profile['contourSt']
            movement=contour[round(i*(len(contour)-1)/max(1,len(phrases)-1))]
            pitch*=2**(movement/12)
            variation=profile["spanHz"]*.64
            length*=profile['cadenceMs']/270
        set_number(features,b'duration_stretch',length*165/cue['pace'])
        set_number(features,b'int_f0_target_mean',pitch*center)
        set_number(features,b'int_f0_target_stddev',variation*span)
        utt=bind(core,'flite_synth_text',p,s,p)(phrase.strip().encode(),voice)
        if not utt:raise ValueError('Speech synthesis failed')
        rel=bind(core,'utt_relation',p,p,s)(utt,b'Segment')
        it=bind(core,'relation_head',p,p)(rel)
        marks=[]
        while it:
            phone=bind(core,'item_feat_string',s,p,s)(it,b'name').decode()
            end=bind(core,'item_feat_float',num,p,s)(it,b'end')
            marks.append((phone,end))
            it=bind(core,'item_next',p,p)(it)
        wav=bind(core,'utt_wave',p,p)(utt)
        bind(core,'cst_wave_save_riff',C.c_int,p,s)(wav,b'phrase.wav')
        bind(core,'delete_utterance',None,p)(utt)
        with wave.open('phrase.wav','rb') as f:
            rate=f.getframerate()
            assert f.getsampwidth()==2 and f.getnchannels()==1
            raw=f.readframes(f.getnframes())
        left=round(max(0,marks[0][1]-.08)*rate) if marks[0][0]=='pau' else 0
        right=len(raw)//2
        if len(marks)>1 and marks[-1][0]=='pau':
            right=min(right,round((marks[-2][1]+(.16 if i==0 else .11))*rate))
        if profile and i and phones and marks[0][0]=='pau':
            rest=round(rate*profile['pauseMs']/1000*(1 if i==1 else .78))
            prior=phones[-1][1]-phones[-2][1] if phones[-1][0]=='pau' else 0
            extra=max(0,rest-prior-round(.08*rate))
            pcm.extend(bytes(2*extra))
            if extra:phones.append(['pau',len(pcm)//2])
        offset=len(pcm)//2-left
        pcm.extend(raw[2*left:2*right])
        for phone,end in marks:
            tick=offset+min(right,round(end*rate))
            if tick>(phones[-1][1] if phones else 0):phones.append([phone,tick])
    if profile:cue=dict(cue,cadence=profile)
    return dict(**cue,provider='Flite · directed',voice='slt',rate=rate,phones=phones,
                pcm=base64.b64encode(pcm).decode('ascii'))


if __name__=='__main__':
    print(json.dumps(render(json.load(sys.stdin))))
