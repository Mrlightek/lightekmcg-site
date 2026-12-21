"""Store local dry PCM in the revision so playback never calls a speech service."""
import base64
from functools import lru_cache
from pathlib import Path
from tempfile import TemporaryDirectory
import wave
from .voice_engine import Speech, discover_system, speak_system


@lru_cache(maxsize=16)
def dry_take(text, pace):
    with TemporaryDirectory() as folder:
        transcript = Path(folder)/'line.txt'
        audio = Path(folder)/'take.wav'
        transcript.write_text(text, encoding='utf8')
        line = Speech('Character', text, 'system', 'higher', pace)
        provider, voice = speak_system(discover_system(), line, transcript, audio)
        with wave.open(str(audio)) as wav:
            if (wav.getsampwidth()!=2 or wav.getnchannels()!=1 or
                    wav.getnframes()>wav.getframerate()*60):
                raise ValueError('Use mono PCM16 dialogue up to one minute per cue.')
            return dict(provider=provider, voice=voice, text=text, pace=pace,
                        rate=wav.getframerate(), pcm=base64.b64encode(
                            wav.readframes(wav.getnframes())).decode('ascii'))


@lru_cache(maxsize=16)
def performance(text,pace,f0,accent,emotion):
    import json, subprocess, sys
    request=dict(text=text,pace=pace,f0Hz=f0,accent=accent,emotion=emotion)
    for name in ('granny-refrain.json','granny-take.json'):
        saved=Path(__file__).with_name(name)
        if not saved.exists():continue
        for recording in json.loads(saved.read_text()):
            if all(recording.get(k)==v for k,v in request.items()):
                return recording
    with TemporaryDirectory() as folder:
        worker=Path(__file__).with_name('directed.py').resolve()
        result=subprocess.run([sys.executable,str(worker)],input=json.dumps(request),
                              cwd=folder,capture_output=True,text=True,timeout=45)
        if result.returncode:
            raise ValueError('Directed speech needs local Flite with SLT. For system speech choose system accent, neutral emotion and unbound actor.')
        return json.loads(result.stdout)
