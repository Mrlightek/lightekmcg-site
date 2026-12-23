"""A real offline native LMMI take with its own generated-phone timing.

Do not relabel source timing as Rhubarb alignment. Recorded/external audio keeps
the existing independent alignment path. The same provider serves LS and WDD.
"""
import base64
import io
import math
import wave
import uuid

from film.lpi_audio import synthesize_dialogue

SHAPES={
    'pau':'X','sil':'X','sp':'X','m':'A','p':'A','b':'A',
    'f':'G','v':'G','uw':'F','uh':'F','w':'F','ow':'E','oy':'E',
    'ah':'D','aa':'D','ao':'D','eh':'C','ae':'C','ey':'C','ay':'C',
    'ih':'B','iy':'B','s':'B','z':'B','l':'H','th':'H','dh':'H',
}

def native_dialogue_take(text,frames):
    """Return actual WAV and matching local timing suitable for a scene take."""
    if not isinstance(text,str) or not 1<=len(text.strip())<=160:
        raise ValueError('Enter native dialogue of 1–160 characters.')
    if isinstance(frames,bool) or not isinstance(frames,int) or not 24<=frames<=720:
        raise ValueError('Allow 1–30 seconds for the native take.')
    # An explicitly synthetic, original voice, not voice cloning or a
    # likeness extracted from the supplied portrait.
    rendered=synthesize_dialogue({'portraitBrief':{'text':text.strip(),'voice':{'accent':'trinidadEnglish','emotion':'warm','pace':145,'f0Hz':205}}},frames)
    pcm=base64.b64decode(rendered['pcm'],validate=True);rate=rendered['rate'];duration=len(pcm)/(2*rate)
    if not pcm or len(pcm)%2 or not 0<duration<=frames/24:
        raise ValueError('The native take is longer than the available dialogue window.')
    phones=rendered.get('phones') or []
    if not phones or len(phones)>1500:raise ValueError('The native voice did not provide bounded phoneme timing.')
    cues=[];before=0
    for phone,end in phones:
        if not isinstance(end,(int,float)) or not math.isfinite(end) or end<=before:continue
        start=before/rate;stop=min(duration,end/rate);before=end
        if stop>start:cues.append(dict(start=start,end=stop,value=SHAPES.get(str(phone).lower().rstrip('012'),'B')))
    if not cues or not any(c['value']!='X' for c in cues):raise ValueError('Native phoneme timing has no speech.')
    wav=io.BytesIO()
    with wave.open(wav,'wb') as f:
        f.setparams((1,2,rate,0,'NONE',''));f.writeframes(pcm)
    return dict(id=str(uuid.uuid4()),label='Native LMMI synthetic take',
                audio='data:audio/wav;base64,'+base64.b64encode(wav.getvalue()).decode('ascii'),
                duration=duration,cues=cues,alignment='local-phoneme-timing',
                source='lmmi-native-phoneme',provider=rendered['provider'])
