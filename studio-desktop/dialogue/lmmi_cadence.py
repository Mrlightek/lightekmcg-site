"""Aggregate direction measurements for speech research. No audio or embeddings saved."""
import json
import sys
import wave
import numpy as np
from scipy.signal import find_peaks
from scipy.ndimage import gaussian_filter1d


def measure(path):
    with wave.open(str(path)) as w:
        if (w.getnchannels(),w.getsampwidth(),w.getframerate())!=(1,2,16000):
            raise ValueError('Expected 16 kHz mono PCM16')
        samples=np.frombuffer(w.readframes(16000*300),'<i2').astype(float)
    if len(samples)<16000:raise ValueError('Need at least one second')
    # 40 ms analysis frames every 10 ms. Normalized autocorrelation of voiced spans.
    frames=np.lib.stride_tricks.sliding_window_view(samples,640)[::160]
    energy=np.sqrt((frames**2).mean(axis=1))
    gate=np.percentile(energy,90)*.09
    pitches=np.zeros(len(frames))
    for off in range(0,len(frames),512):
        chunk=frames[off:off+512]
        chunk=chunk-chunk.mean(axis=1,keepdims=True)
        ac=np.fft.irfft(abs(np.fft.rfft(chunk,2048))**2)[:, :202]
        for i,row in enumerate(ac):
            if energy[off+i]<gate:continue
            peaks=find_peaks(row)[0]
            peaks=peaks[(peaks>=46)&(peaks<=171)]
            if len(peaks):
                lag=peaks[row[peaks].argmax()]
                if row[lag]>.39*row[0]:pitches[off+i]=16000/lag
    idx=np.flatnonzero(gaussian_filter1d(energy,2)>gate)
    spans=np.split(idx,np.flatnonzero(np.diff(idx)>15)+1)
    spans=[s for s in spans if len(s)>30]
    pauses=[(b[0]-a[-1])*.01 for a,b in zip(spans,spans[1:]) if b[0]-a[-1]<95]
    intervals=[]
    contours=[]
    for span in spans:
        peaks=find_peaks(gaussian_filter1d(energy[span[0]:span[-1]],3),distance=12,prominence=gate*1.6)[0]
        intervals.extend(d*.01 for d in np.diff(peaks) if d<48)
        voiced=pitches[span]
        voiced=voiced[voiced>0]
        if len(voiced)<35:continue
        semitones=12*np.log2(voiced/np.median(voiced))
        contours.append([np.median(part) for part in np.array_split(semitones,5)])
    if not contours or not intervals:raise ValueError('Insufficient voiced speech')
    hz=pitches[pitches>0]
    return dict(seconds=round(len(samples)/16000,2),phrases=len(contours),
                registerHz=np.round(np.percentile(hz,[15,50,85]),1).tolist(),
                cadenceMs=round(np.median(intervals)*1000),
                pauseMs=round(np.median(pauses)*1000) if pauses else None,
                contourSt=np.round(np.median(contours,axis=0),2).tolist())


def pool(rows):
    """Equal recordings per rhythm estimate. Bias pitch direction toward the older reading."""
    if len(rows)!=3:raise ValueError('Expected Trinidad 3, 4, 9 in that order')
    hz=np.array([r['registerHz'] for r in rows])
    register=.6*hz[1]+.4*hz.mean(axis=0)
    return dict(registerHz=round(register[1]),spanHz=round((register[2]-register[0])/2),
                cadenceMs=int(np.median([r['cadenceMs'] for r in rows])),
                pauseMs=int(np.median([r['pauseMs'] for r in rows])),
                contourSt=np.mean([r['contourSt'] for r in rows],axis=0).round(2).tolist(),
                analyzedSeconds=round(sum(r['seconds'] for r in rows),2),
                phrases=sum(r['phrases'] for r in rows),
                credit='Special thanks to IDEA (International Dialects of English Archive)',
                research=['https://www.dialectsarchive.com/trinidad-'+str(i) for i in (3,4,9)])


if __name__=='__main__':
    rows=[measure(p) for p in sys.argv[1:]]
    print(json.dumps(rows,indent=2))
