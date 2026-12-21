"""Offline rough timing from the center of the mix. Prefer a dry vocal when available."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path
import numpy as np
from scipy import signal,ndimage
from scipy.io.wavfile import write

def align(master, executable, solo=False):
    x=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(master),'-ar','16000','-ac','2','-f','f32le','-']),'<f4').reshape(-1,2)
    v=x.mean(axis=1)
    if not solo:
        f,_,z=signal.stft(v,16000,nperseg=1024,noverlap=768)
        side=np.abs(signal.stft((x[:,0]-x[:,1])*.5,16000,nperseg=1024,noverlap=768)[2])
        center=np.maximum(0,np.abs(z)-side)
        a=ndimage.median_filter(center,(1,7))
        a*=a/(a+ndimage.median_filter(center,(11,1))+1e-7)
        mask=np.minimum(1,a/(np.abs(z)+1e-7))
        mask[f<130]=0
        _,v=signal.istft(z*mask,16000,nperseg=1024,noverlap=768)
    with tempfile.TemporaryDirectory() as folder:
        wav=Path(folder)/'center.wav'
        write(wav,16000,(v/max(1e-8,max(abs(v)))*31500).astype('int16'))
        result=json.loads(subprocess.check_output([executable,'-q','-r','phonetic','-f','json','--threads','2',str(wav)]))
    return dict(alignment='rhubarb',source='vocal' if solo else 'center estimate',duration=result['metadata']['duration'],cues=result['mouthCues'])

if __name__=='__main__':
    dest=Path('web/assets/empire/singing.json')
    dest.write_text(json.dumps(align(sys.argv[1],sys.argv[2],'--solo' in sys.argv),separators=(',',':'))+'\n')
