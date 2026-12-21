"""Local label session builder. Mono estimates retain source time and sum to the downmix."""
import hashlib,json,subprocess,sys
from pathlib import Path
import numpy as np
from scipy import signal,ndimage
from scipy.io.wavfile import write
R=24000

def pcm(path,x):
    write(path,R,np.int16(np.clip(x,-1,1)*32767))
def learn(master,out):
    out.mkdir(exist_ok=True,parents=True)
    x=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(master),'-ac','1','-ar',str(R),'-f','f32le','-']),'<f4')
    f,t,z=signal.stft(x,R,nperseg=1024,noverlap=784)
    a=np.abs(z)
    flux=np.maximum(0,np.diff(np.sqrt(a),axis=1)).sum(axis=0)
    flux=np.maximum(0,flux-ndimage.uniform_filter1d(flux,45))
    ac=signal.correlate(flux,flux,method='fft')[len(flux)-1:]
    peaks=signal.find_peaks(ac[:105],distance=4)[0]
    print(sorted([(round(float(ac[i]/ac[0]),3),i) for i in peaks if i>=30],reverse=True)[:6],flush=True)
    lag=max([i for i in peaks if 36<=i<=90] or [50],key=lambda i:ac[i]+.5*ac[i*2])
    fine=np.argmax(ac[8*lag-6:8*lag+7])+8*lag-6
    beat=fine/800
    grid=np.arange(0,len(flux)-lag-3,beat*100).astype(int)
    phase=max(range(lag),key=lambda i:flux[grid+i].sum())/100
    h=ndimage.median_filter(a,(1,21))**2
    p=ndimage.median_filter(a,(17,1))**2
    perc=p/(p+h+1e-16)
    bass=(1-perc)*(1/(1+(f[:,None]/170)**6)).astype('f')
    notes=np.zeros(12)
    for i in np.where((f>75)&(f<1250))[0]:
        notes[round(69+12*np.log2(f[i]/440))%12]+=np.sum(h[i])
    model=dict(source=master.name,sha256=hashlib.sha256(master.read_bytes()).hexdigest(),seconds=len(x)/R,
               bpm=60/beat,phase=phase,pitchClass=(notes/notes.sum()).tolist(),samples=[],usage='local study',stems='estimates')
    reconstruction=x.copy()
    demo=np.zeros(round(16*beat*R))
    for name,mask in [('Drums',perc),('Bass',bass),('Harmony',1-perc-bass)]:
        v=signal.istft(z*mask,R,nperseg=1024,noverlap=784)[1][:len(x)]
        reconstruction-=v
        pcm(out/(name+'.wav'),v)
        energy=np.array([np.mean(v[i:i+480]**2) for i in range(0,len(v),480)])
        starts=np.arange(phase+4*beat,len(x)/R-4*beat,beat)
        length={'Drums':.5,'Bass':1,'Harmony':2}[name]
        n=round(beat*length*R)
        candidates=sorted(starts,key=lambda s:energy[int(s*50):int(s*50)+round(n/480)].mean(),reverse=True)
        selected=[]
        for s in candidates:
            if any(abs(s-q)<6 for q in selected):continue
            selected.append(s)
            i=round(s*R)
            sample=v[i:i+n].copy()
            sample[:96]*=np.linspace(0,1,96)
            sample[-960:]*=np.linspace(1,0,960)
            sample*=.29/max(abs(sample).max(),1e-6)
            file=name+str(len(selected))+'.wav'
            pcm(out/file,sample)
            model['samples'].append(dict(file=file,offset=s,beats=length))
            if len(selected)==4:break
        # Learn a two-bar groove from repeated source accents.
        power=np.array([energy[int(s*50):int(s*50)+4].mean() for s in starts])
        model[name]=[float(np.mean(power[j::8])**.5) if j<len(power) else 0 for j in range(8)]
    model['reconstructionRMS']=float(np.mean(reconstruction**2)**.5)
    (out/'session.json').write_text(json.dumps(model,indent=2))
    print(model['bpm'],phase,model['seconds'],model['reconstructionRMS'])
if __name__=='__main__':learn(Path(sys.argv[1]),Path(sys.argv[2]))

def bundle(master,out,folder,title,slug):
    import wave,re
    if not re.fullmatch('[a-z0-9-]{1,24}',slug):raise ValueError('Invalid release ID')
    catalog=folder/'catalog.json'
    doc=json.loads(catalog.read_text())
    model=json.loads((out/'session.json').read_text())
    if hashlib.sha256(master.read_bytes()).hexdigest()!=model['sha256']:raise ValueError('Wrong master')
    tracks=[]
    for path in [master]+[out/s['file'] for s in model['samples']]:
        raw=path.read_bytes()
        original=path==master
        key=slug if original else slug+'-'+path.stem.lower()
        dur=model['seconds']
        if not original:
            with wave.open(str(path)) as wavefile:dur=wavefile.getnframes()/R
        item=dict(id=key,title=title if original else title+' · '+path.stem+' estimate',duration=dur,
                  mime='audio/mpeg' if original else 'audio/wav',channels=2 if original else 1,
                  bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest(),kind='master' if original else 'sample',parts=[])
        if original:item['groove']={k:model[k] for k in ['bpm','Drums','Bass','Harmony']}
        else:
            cut=next(s for s in model['samples'] if s['file']==path.name)
            item['origin']=dict(title=title,method=f"Spectral estimate at {cut['offset']:.3f}s")
            item['parentDigest']=model['sha256']
        for i in range(0,len(raw),480000):
            part=f'{key}-{i//480000}.part'
            (folder/part).write_bytes(raw[i:i+480000])
            item['parts'].append(part)
        tracks.append(item)
    doc['masters']=[m for m in doc['masters'] if m['id'] not in {t['id'] for t in tracks}]+tracks
    catalog.write_text(json.dumps(doc,indent=2,ensure_ascii=False)+'\n')
