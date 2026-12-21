"""Extract screen-time controls from a stereo master. Center-band energy is a guide, not a transcript."""
from pathlib import Path
import sys,json,subprocess
import numpy as np
from scipy import signal,ndimage
def envelope(x):
    lo,hi=np.percentile(x,[14,95])
    return np.clip((x-lo)/max(1e-7,hi-lo),0,1)
def score(path):
    x=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-ar','12000','-ac','2','-f','f32le','-']),'<f4').reshape(-1,2)
    f,t,z=signal.stft(x.mean(axis=1),12000,nperseg=1024,noverlap=899)
    side=np.abs(signal.stft((x[:,0]-x[:,1])*.5,12000,nperseg=1024,noverlap=899)[2])
    center=np.maximum(0,np.abs(z)-side)
    a=ndimage.median_filter(center,(1,7))
    a*=a/(a+ndimage.median_filter(center,(11,1))+1e-7)
    def energy(low,high):return np.linalg.norm(a[(f>=low)&(f<high)],axis=0)
    level=energy(260,2700)
    lead=envelope(level)*.55+.45*envelope(level/(ndimage.uniform_filter1d(level,57)+.002))
    lead=ndimage.gaussian_filter1d(lead,2.1)
    jaw=np.clip((lead-.22)*1.46,0,1)
    breath=ndimage.gaussian_filter1d(lead,22)
    shine=envelope(energy(80,240))
    frames=np.arange(int(np.ceil(len(x)/500)))/24
    return np.round(np.stack([np.interp(frames,t,k) for k in (jaw,breath,shine)],axis=1)*255).astype(int).tolist()
if __name__=='__main__':
    folder=Path('web/assets/empire')
    base=Path(sys.argv[1])
    motion=score(base/'Empire_of_Grace.mp3')
    (folder/'performance.json').write_text(json.dumps(motion,separators=(',',':')))
    names=['0988','123d','3f6a','483a','4ad2','63d5','7d9f','7ecb','9278','9bc2','c4a7','ed96','d89e']
    for i,n in enumerate(names):
        (folder/f'{i}.gif').write_bytes(next(base.glob('*_'+n+'*.gif')).read_bytes())
    order=[9,8,5,1,3,2,0,10,4,6,2,5,0,11,8,3,1,7,10,2,0,4,5,9,6,3,1,2,4,7,0,10,5,3,8,1,4,2,0,5,11]
    cuts=json.loads(Path('productions/empire-grace/timeline.json').read_text())
    assert len(cuts)==len(order) and sum(c['frames'] for c in cuts)==len(motion)
    links=dict(crown='prayer',prayer='crown',listen='vault',resolve='vault',vault='resolve',solo='chorus',downbeat='solo',chorus='downbeat')
    src=['func EmpireOfGrace() {','    let film = LMMI.performance(bpm: 69.364, gesture: 1, articulation: 1, camera: 1, light: 1)']
    for i,(c,k) in enumerate(zip(cuts,order)):
        key=["crown","prayer","solo","vault","chorus","roof","listen","resolve","gate","sky","turn","garden"][k]
        if key=='solo' and 10<i+2<35:key='downbeat'
        target=', toward: .'+links[key] if key in links else ''
        src.append(f'    film.shot(rig: .{key}, frames: {c["frames"]}, push: {[.12,-.09,.055,.16][i%4]}{target})')
    for shot,actor,joint,keys in json.loads((folder/'direction.json').read_text()):
        for frame,degrees in keys:
            src.append(f'    film.key(shot: {shot}, actor: .{actor}, joint: .{joint}, frame: {frame}, degrees: {degrees})')
    for shot,clip,weight in json.loads((folder/'motions.json').read_text()):
        src.append(f'    film.motion(shot: {shot}, actor: .Lead, clip: .{clip}, weight: {weight})')
    (folder/'Empire.kaiso').write_text('\n'.join(src+['    return film','}'])+'\n')
