"""Bind existing Studio mono WAV takes and their authored Rhubarb timing."""
import base64
import io
import wave

SHAPES = dict(A='m', B='s', C='eh', D='aa', E='ow', F='uw', G='f', H='l', X='pau')


def recorded(doc, cue):
    lines = [line for line in doc['lines'] if line['id'] == cue['recordedLine']]
    if len(lines) != 1 or lines[0]['text'] != cue['text']:
        raise ValueError('Choose one project dialogue line with matching text.')
    line = lines[0]
    selected = [t for t in line['takes'] if t['id'] == line['active']]
    if len(selected) != 1 or selected[0].get('lmmi', {}).get('reviewOnly'):
        raise ValueError('Choose a cleared active dialogue take.')
    take = selected[0]
    prefix, _, data = take['audio'].partition(',')
    if prefix not in ('data:audio/wav;base64', 'data:audio/wave;base64', 'data:audio/x-wav;base64') or len(data)>31000000:
        raise ValueError('Use a mono PCM16 WAV take up to one minute.')
    try:
        with wave.open(io.BytesIO(base64.b64decode(data, validate=True))) as audio:
            rate, count = audio.getframerate(), audio.getnframes()
            if (audio.getsampwidth()!=2 or audio.getnchannels()!=1 or
                    not 8000<=rate<=192000 or not 0<count<=60*rate):
                raise ValueError('Use a mono PCM16 WAV take up to one minute.')
            pcm = audio.readframes(count)
    except (wave.Error, EOFError) as exc:
        raise ValueError('Unreadable dialogue take.') from exc
    if len(pcm)!=2*count or abs(count/rate-take['duration'])>.02:
        raise ValueError('Dialogue take duration mismatch.')
    if not take['cues'] or len(take['cues'])>12000:
        raise ValueError('Align the recording in Dialogue first.')
    phones = []
    last = 0
    for mark in take['cues']:
        start, end = [round(mark[k]*rate) for k in ('start','end')]
        if mark['value'] not in SHAPES or not last<=start<end<=count:
            raise ValueError('Use ordered nonoverlapping mouth cues within the recording.')
        if start>last:
            phones.append(['pau', start])
        phones.append([SHAPES[mark['value']], end])
        last = end
    if last<count:
        phones.append(['pau', count])
    return dict(provider='Studio recording',voice=take['id'],lineId=line['id'],
                pcm=base64.b64encode(pcm).decode('ascii'),rate=rate,phones=phones,
                **{k:cue[k] for k in ('text','accent','pace','emotion','f0Hz')})
