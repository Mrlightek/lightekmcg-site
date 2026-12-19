#!/usr/bin/env python3
"""Learn pooled frame-level spectral envelopes; no waveform samples in the model."""
import argparse
import importlib.util
import json
import math
from pathlib import Path
import numpy as np
from scipy.signal import resample_poly

spec = importlib.util.spec_from_file_location("corpus", Path(__file__).with_name("lmmi-train-vocal-corpus.py"))
corpus = importlib.util.module_from_spec(spec)
spec.loader.exec_module(corpus)

RATE = 24000
NFFT = 1024
FRAME = 600
HOP = 240
BANDS = 64
FREQUENCIES = np.linspace(0, RATE/2, BANDS)
FFT_FREQ = np.fft.rfftfreq(NFFT, 1/RATE)

def analyze(frame):
    x = frame - frame.mean()
    rms = max(1e-6, float(np.sqrt(np.mean(x*x))))
    # Smooth log spectrum in the cepstral domain, suppress harmonic comb.
    log = np.log(np.maximum(np.abs(np.fft.rfft(x*np.hanning(len(x)), n=NFFT)), 1e-6))
    cep = np.fft.irfft(log)
    cep[22:-21] = 0
    smooth = np.fft.rfft(cep).real
    db = np.interp(FREQUENCIES, FFT_FREQ, smooth)*20/np.log(10)
    db -= db.max()
    f0 = corpus.pitch(x, RATE)
    periodicity = 0.
    if f0:
        lag = round(RATE/f0)
        a,b = x[:-lag], x[lag:]
        periodicity = float(np.clip(np.dot(a,b)/max(1e-12,np.linalg.norm(a)*np.linalg.norm(b)),0,1))
    return np.r_[np.clip(db,-70,0), periodicity, 20*math.log10(rms)]

def load_resampled(path):
    x,rate = corpus.read_pcm(path)
    g = math.gcd(rate,RATE)
    return resample_poly(x,RATE//g,rate//g) if rate != RATE else x

def frames(clip, path):
    x = load_resampled(path)
    entries = []
    for p in clip['phones']:
        if p['phone']=='REST':
            continue
        start,end = (round(p[k]*RATE/1000) for k in ('start_ms','end_ms'))
        # Short phones are padded with silence rather than leaking adjacent labels.
        segment=x[start:end]
        for phase in range(3):
            center=round(len(segment)*(phase+.5)/3)
            a,b=center-FRAME//2,center+FRAME//2
            frame=np.pad(segment[max(0,a):min(len(segment),b)],(max(0,-a),max(0,b-len(segment))))
            entries.append((p['phone'],phase,analyze(frame)))
    if entries:
        energy_ref = np.median([x[-1] for _,_,x in entries])
        for phone,phase,arr in entries:
            arr[-1]=np.clip(arr[-1]-energy_ref,-55,18)
            yield phone,phase,arr

def fit(manifest):
    # Reuse the versioned admission, hash verification, alignment and split checks.
    prosody = corpus.fit(manifest)
    root = manifest.resolve().parent
    m=json.loads(manifest.read_text())
    groups={}
    for clip in m['clips']:
        path=corpus.checked_file(root,clip['path'],clip['sha256'])
        for phone,phase,arr in frames(clip,path):
            key=(clip['language'],phone,phase)
            groups.setdefault(key,{}).setdefault((clip['split'],clip['speaker_group']),[]).append(arr)
    languages={}
    for (language,phone,phase),data in sorted(groups.items()):
        train=[np.mean(v,axis=0) for (split,_),v in data.items() if split=='train']
        test=[np.mean(v,axis=0) for (split,_),v in data.items() if split=='test']
        if len(train)<3 or not test: continue
        mean=np.mean(train,axis=0)
        mae=np.mean(np.abs(np.array(test)-mean),axis=0)
        result={'spectrum_db':mean[:BANDS].tolist(),'voicing':float(mean[-2]),'energy_db':float(mean[-1]),
                'train_speakers':len(train),'heldout_speakers':len(test),'heldout_spectrum_mae_db':float(mae[:BANDS].mean())}
        languages.setdefault(language,{}).setdefault(phone,{})[str(phase)] = result
    # Require all phase targets and duration model, no phone-by-phone fallback.
    languages={lang:{p:[ph[str(i)] for i in range(3)] for p,ph in phones.items()
                     if len(ph)==3 and p in prosody['models'].get(lang,{}) and 'log_duration_ms' in prosody['models'][lang][p]['coefficients']}
               for lang,phones in languages.items()}
    languages={k:v for k,v in languages.items() if v}
    if not languages: raise ValueError('No fully supported acoustic phones')
    return {'kind':'lmmi-pooled-acoustic','version':1,'sample_rate':RATE,'bands':BANDS,'evidence':prosody['evidence'],
            'acceptance':'research_only','corpus_sha256':prosody['corpus_sha256'],'source_notices':prosody['source_notices'],
            'prosody':prosody,'languages':languages}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('manifest',type=Path);p.add_argument('output',type=Path)
    args=p.parse_args()
    args.output.write_text(json.dumps(fit(args.manifest),indent=2,allow_nan=False)+'\n')
