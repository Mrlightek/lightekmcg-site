#!/usr/bin/env python3
"""The Gate — Strike: original dark, hard-hitting hip-hop cinematic cue.
48 kHz stereo PCM. No sample packs, MIDI, copyrighted references or remote AI.
Generate: python lmmi-guardian-strike-score.py OUT.wav [--stems DIR]
The eight-second scene cue points are identical to Guardian's default timeline.
"""
import argparse, pathlib, wave
import numpy as np
from scipy import signal, ndimage
p=argparse.ArgumentParser();p.add_argument("output");p.add_argument("--stems");a=p.parse_args()
SR=48000;N=8*SR;R=np.random.default_rng(43188);T=np.arange(N)/SR
CUES={"pressure":[.612,1.206,1.737],"material":1.8,"kneeling":4.10,"strike":4.55,"title_hold":6.25}
tracks={k:np.zeros((N,2),dtype=np.float64) for k in ["drums","bass","orchestral_texture","pressure","lightning","room"]}
def t(d):return np.arange(round(SR*d))/SR
def hz(note):return 440*2**((note-69)/12)
def bp(x,lo,hi,order=2):return signal.sosfilt(signal.butter(order,[lo,hi],fs=SR,btype="bandpass",output="sos"),x)
def lp(x,f,order=2):return signal.sosfilt(signal.butter(order,f,fs=SR,btype="lowpass",output="sos"),x)
def hp(x,f,order=2):return signal.sosfilt(signal.butter(order,f,fs=SR,btype="highpass",output="sos"),x)
def norm(x):return x/max(np.max(np.abs(x)),1e-8)
def env(x,attack,release,end=None):
 end=x[-1]+1/SR if end is None else end
 return np.minimum(1,x/max(attack,1/SR))*np.minimum(1,np.maximum(0,end-x)/max(release,1/SR))
def add(track,src,at,level=1,pan=0):
 start=max(0,round(at*SR));l=min(len(src),N-start)
 if l<=0:return
 if src.ndim==1:
  v=np.array([np.cos((pan+1)*np.pi/4),np.sin((pan+1)*np.pi/4)]) # equal power
  tracks[track][start:start+l]+=src[:l,None]*v*level
 else:tracks[track][start:start+l]+=src[:l]*level
def shaped_noise(t0,lo,hi):return norm(bp(R.standard_normal(len(t0)),lo,hi))
def sat(x,drive):return np.tanh(drive*x)/np.tanh(drive)
# Realistic short transient layers: broad-noise beater, shell and low membrane.
# The sub tail is separate and mono-compatible; no pitched cartoon bounces.
kicks=[]
def kick(at,level,deep=1):
 q=t(.43)
 f=46+7*deep
 phase=2*np.pi*(f*q+83*.031*(1-np.exp(-q/.031))+28*.006*(1-np.exp(-q/.006)))
 membrane=np.sin(phase)*np.exp(-q/.103)
 thud=.38*np.sin(2*np.pi*(111*q+62*.012*(1-np.exp(-q/.012)))+.25)*np.exp(-q/.040)
 click=.13*shaped_noise(q,820,3550)*np.exp(-q/.009)
 x=sat((membrane+thud+click)*(1-np.exp(-q/.0012)),1.8)
 add("drums",norm(x),at,level);kicks.append(at)
def snare(at,level):
 q=t(.38)
 shell=(np.sin(2*np.pi*(177*q+38*.021*(1-np.exp(-q/.021))))+.26*np.sin(2*np.pi*289*q+.43))*np.exp(-q/.056)
 wire=shaped_noise(q,1180,8700)*np.exp(-q/.066)
 crack=shaped_noise(q,2300,11800)*np.exp(-q/.009)
 x=sat((.53*shell+.95*wire+.30*crack)*(1-np.exp(-q/.0013)),1.65)
 add("drums",norm(x),at,level,-.015)
 # Dense early reflections on the snare, not a cheap repeating echo.
 for dt,g,pan in [(.012,.10,-.44),(.019,.09,.47),(.036,.07,.25),(.071,.045,-.30)]:
  add("room",lp(x,3500),at+dt,level*g,pan)
def hat(at,level,pan,open_=False):
 q=t(.21 if open_ else .085)
 n=shaped_noise(q,5500,13500);partials=sum(np.sin(2*np.pi*f*q+R.uniform(0,6.28)) for f in [6931,8236,9127,11333,12801])/5
 x=(.77*n+.23*partials)*np.exp(-q/(.070 if open_ else .023))*(1-np.exp(-q/.0012))
 add("drums",norm(x),at,level,pan)
def bass(at,note,d,level):
 q=t(d);f=hz(note)
 ph=2*np.pi*(f*q+3.5*.023*(1-np.exp(-q/.023)))
 # Saturated upper harmonics make the note felt on speakers without a sub.
 sub=np.sin(ph)
 grit=np.sin(ph*2+.25)*.26+np.sin(ph*3+.76)*.15+np.sin(ph*4+.1)*.06
 x=sat(sub+grit,1.55)*env(q,.010,.095)*(.69+.31*np.exp(-q/.44))
 add("bass",x,at,level)
# Dense sampled-score-like low brass texture, intentionally non-MIDI and
# non-melodic. Six simulated resonant layers are independently detuned and
# filtered. Chops and short tails leave room for the kick and sub.
def dark_stab(at,notes,d,level,spread=.50):
 q=t(d);voices=[]
 for j,n in enumerate(notes):
  f=hz(n);v=np.zeros(len(q))
  for k,det in enumerate([-.006,-.001,.0038,.007]):
   phase=2*np.pi*f*(1+det)*q+(.14+.04*k)*np.sin(2*np.pi*(4.7+.19*k)*q+R.uniform(0,6.28))+R.uniform(0,6.28)
   for h in range(1,17):
    # Broad resonant radiation around lower mids, no whistle/bright melody.
    amp=(.95*np.exp(-((f*h-260)/220)**2)+.56*np.exp(-((f*h-670)/440)**2)+.19)/h**.83
    v+=amp*np.sin(phase*h)
  v=norm(bp(sat(v/4.0,1.8),85,1740))
  breath=.08*shaped_noise(q,190,1300)*(1-np.exp(-q/.056))
  swell=(1-np.exp(-q/.028))*np.exp(-q/(d*.73))*env(q,.003,min(.16,d*.3))
  add("orchestral_texture",(v+breath)*swell,at,level/np.sqrt(len(notes)),(-1+2*j/max(1,len(notes)-1))*spread)
def pressure(at,level,idx):
 q=t(.63);f=38+idx*2
 phase=2*np.pi*(f*q+24*.065*(1-np.exp(-q/.065)))
 deep=(np.sin(phase)+.20*np.sin(phase*2+.5))*np.exp(-q/.16)
 # Air compressed through the chamber's low resonances, felt more than heard.
 air=shaped_noise(q,42,220)*np.exp(-q/.21)
 attack=(1-np.exp(-q/.009))
 add("pressure",sat((deep*.89+air*.41)*attack,1.45),at,level)
 wide=shaped_noise(q,185,920)*np.exp(-q/.145)*attack
 add("room",wide,at,.075*level,-.48);add("room",wide[::-1]*np.exp(-q/.08),at+.022,.030*level,.48)
# Restrained, dark ambience rather than synthetic tune.
q=t(8);slow=.5+.5*np.sin(2*np.pi*.125*q+.7);drone=(np.sin(2*np.pi*hz(27)*q)+.19*np.sin(2*np.pi*hz(27)*2*q+.7))
add("bass",drone*env(q,.25,.52)*(.48+.22*slow),0,.085)
air=norm(bp(R.normal(0,1,len(q)),65,420))
add("room",air*env(q,.14,.58)*(.75+.25*slow),0,.05,-.28)
# Three accent releases at the exact animation pulse markers.
for i,(at,v) in enumerate(zip(CUES["pressure"],[.39,.50,.67])):
 pressure(at,v*.56,i);kick(at,v*.83,1)
 dark_stab(at+.008,[39,46,54,58] if i==2 else [39,46,54],.53,.21+i*.045)
 bass(at,27,.48,.20+i*.045)
# The hard 104-BPM-ish pocket pulls the silhouette into material.
for at,level in [(2.88,.72),(3.18,.49),(4.10,.71),(4.55,.87),(5.69,.66),(5.98,.49),(6.83,.63),(7.40,.48)]:
 kick(at,level,0 if at<4.5 else 1)
for at,level in [(2.32,.60),(3.46,.63),(5.12,.62),(6.27,.68),(7.42,.34)]:snare(at,level)
for i,at in enumerate([1.94,2.22,2.61,2.95,3.38,3.73,4.00,5.00,5.42,5.84,6.12,6.54,6.96,7.26]):
 hat(at,.071+(.027 if i%3==0 else 0),-.28 if i%2==0 else .31,i in [3,9])
# Short harmonic cuts—not a nursery melody. Bass progression drops down and
# resolves on the title. Final score stab aligns with wordmark hold.
for at,notes,d,v in [(2.88,[37,44,49,56],.48,.36),(3.47,[38,45,50,57],.57,.31),(4.10,[39,46,54,58],.51,.41),(4.55,[39,46,54,58,63],1.12,.47),(5.69,[37,44,49,56],.49,.34),(6.25,[39,46,54,58],1.71,.37)]:
 dark_stab(at,notes,d,v)
for at,n,d,v in [(1.80,27,.96,.31),(2.88,25,.55,.37),(3.46,26,.60,.36),(4.10,27,.42,.40),(4.55,27,1.10,.58),(5.69,25,.55,.41),(6.25,27,1.61,.40)]:
 bass(at,n,d,v)
# A lightning leader's rising electricity, then an original short crack and
# wide thunder chamber response at the EXACT title strike.
s=CUES["strike"]
q=t(.22);rise=(q/.22)**2*env(q,.03,.015)
add("lightning",shaped_noise(q,350,4700)*rise,s-.22,.055,-.14)
q=t(1.65)
crack=shaped_noise(q,650,13800)*np.exp(-q/.022)+.48*shaped_noise(q,270,2700)*np.exp(-q/.087)
rum=shaped_noise(q,26,145)*np.exp(-q/.41)
ph=2*np.pi*(35*q+19*.078*(1-np.exp(-q/.078)))
thunder=(np.sin(ph)+.21*np.sin(ph*2+.3))*np.exp(-q/.40)
strike=sat((.73*crack+.76*rum+.48*thunder)*(1-np.exp(-q/.0017)),1.48)
add("lightning",norm(strike),s,.77)
for dt,g,pan in [(.021,.13,-.6),(.037,.11,.54),(.068,.075,.29),(.116,.05,-.65),(.171,.035,.6)]:
 add("room",lp(strike,1650),s+dt,g,pan)
# Sidechain the bass against the kicks for controlled impact; keep its low
# end mono, add width only in the textured high-pass part of the score.
duck=np.ones(N)
for at in kicks:
 i=round(at*SR);j=min(N,i+round(.19*SR));dt=np.arange(j-i)/SR
 duck[i:j]*=1-.27*np.exp(-dt/.055)
tracks["bass"]*=duck[:,None]
# Rich, diffuse chamber tails, decorrelated stereo, with a stable mono sub.
for name,amount in [("orchestral_texture",.47),("drums",.12),("pressure",.13)]:
 dry=tracks[name].copy();wet=np.zeros_like(dry)
 for ii,(dt,g) in enumerate([(.023,.14),(.037,.115),(.058,.096),(.083,.08),(.127,.056),(.169,.047),(.229,.035),(.293,.027),(.373,.018),(.461,.014)]):
  k=round(dt*SR);u=dry[:-k,::-1] if ii%2 else dry[:-k]
  wet[k:]+=u*g
 tracks[name]+=wet*amount
fade=env(T,.045,.29,8)
mix=sum(tracks.values())*fade[:,None]
# Gentle bus saturation and a look-ahead peak control. No clipping or bass
# phase cancellation; major low-frequency accents remain centered.
mix=np.column_stack([hp(mix[:,i],22,2) for i in range(2)])
mix=np.tanh(mix*.94)*1.16
lim=.87; peak=ndimage.maximum_filter1d(np.max(np.abs(mix),axis=1),size=481,mode="nearest")
gain=np.minimum(1,lim/(peak+1e-8))
gain=ndimage.gaussian_filter1d(gain,48,mode="nearest")
mix*=gain[:,None];mix*=.875/max(np.max(np.abs(mix)),1e-8)
def save(path,x):
 with wave.open(str(path),"wb") as w:
  w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR)
  w.writeframes(np.int16(np.clip(x,-.999,.999)*32767).tobytes())
save(a.output,mix)
if a.stems:
 d=pathlib.Path(a.stems);d.mkdir(parents=True,exist_ok=True)
 for n,x in tracks.items():save(d/(n+".wav"),x*fade[:,None]*.55)
