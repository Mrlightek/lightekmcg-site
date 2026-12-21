#!/usr/bin/env python3
"""The Gate: original 8-second threat-arrival cue. Local procedural PCM; no samples or MIDI.
Render: python lmmi-guardian-score.py OUT.wav [--stems DIR]
All notes, dynamics, sound design, arrangement and stereo mixing are in this source.
"""
import argparse, pathlib, wave
import numpy as np
from scipy import signal
P=argparse.ArgumentParser();P.add_argument('output');P.add_argument('--stems');a=P.parse_args()
R=48000;N=8*R;rng=np.random.default_rng(55122)
tracks={name:np.zeros((N,2)) for name in ('low_strings','keys','sub','drums','air')}
def hz(n):return 440*2**((n-69)/12)
def filt(x,lo=None,hi=None):
 if lo and hi: sos=signal.butter(2,[lo,hi],fs=R,btype='bandpass',output='sos')
 elif lo: sos=signal.butter(2,lo,fs=R,btype='highpass',output='sos')
 else: sos=signal.butter(2,hi,fs=R,btype='lowpass',output='sos')
 return signal.sosfilt(sos,x)
def put(track,x,at,level=1,pan=0):
 i=round(at*R);l=min(len(x),N-i)
 if l<=0:return
 tracks[track][i:i+l]+=level*x[:l,None]*np.array([np.cos((pan+1)*np.pi/4),np.sin((pan+1)*np.pi/4)])
def time(d):return np.arange(round(d*R))/R
def bow(note,at,d,vol,pan,seed):
 t=time(d);f=hz(note);g=np.random.default_rng(seed)
 # Slight bow-pressure changes, separate vibrato, and harmonics from
 # seven subtly detuned virtual players, not periodic chord-wave stacks.
 for j in range(5):
  det=g.uniform(-.003,.003);vib=g.uniform(4.0,5.9);depth=g.uniform(.0015,.005)
  phase=2*np.pi*f*(1+det)*t+f*depth/vib*np.sin(2*np.pi*vib*t+g.uniform(0,6))
  x=np.zeros(len(t))
  for k in range(1,21):
   # Body resonance / rolled-off bridge harmonics
   resp=(.38+1.7*np.exp(-((k*f-380)/265)**2)+.8*np.exp(-((k*f-820)/540)**2))/(k**.85)
   x+=resp*np.sin(k*phase+g.uniform(0,6))
  pressure=.88+.10*np.sin(2*np.pi*.61*t+j)+.03*np.sin(2*np.pi*3.9*t+j)
  env=(1-np.exp(-t/(.23+j*.021)))*np.minimum(1,np.maximum(0,(d-t)/.33))**1.5
  x=filt(x,lo=32,hi=2450)*.22
  put('low_strings',x*pressure*env,at,vol/np.sqrt(5),np.clip(pan+(j-2)*.12,-.85,.85))
def key(note,at,vol,pan):
 t=time(min(3.5,8-at));f=hz(note);x=np.zeros(len(t))
 for i in range(1,13):
  # Stretched partials and damped hammer-struck string pairs
  fr=f*i*np.sqrt(1+.00021*i*i);decay=2.05/(1+i*.29)
  amp=1/(i**1.26)*(1+.26*np.sin(i*1.1))
  x+=amp*np.exp(-t/decay)*(np.sin(2*np.pi*fr*t)+.31*np.sin(2*np.pi*fr*1.0016*t+.22))
 env=np.minimum(1,t/.004)*np.minimum(1,(len(t)/R-t)/.095)
 hammer=filt(rng.normal(0,1,len(t)),lo=800,hi=4400)*np.exp(-t/.018)*.022
 put('keys',filt(x*.26+hammer,lo=55,hi=3800)*env,at,vol,pan)
def bass(note,at,d,vol):
 t=time(d);f=hz(note);phase=2*np.pi*(f*t+12*.018*(1-np.exp(-t/.018)))
 x=np.sin(phase)+.29*np.sin(phase*2+.4)+.11*np.sin(phase*3+.8)
 env=(1-np.exp(-t/.018))*np.exp(-t/1.3)*np.minimum(1,(d-t)/.12)
 put('sub',np.tanh(x*1.35)*env,at,vol)
def kick(at,vol):
 t=time(.48);phase=2*np.pi*(49*t+108*.023*(1-np.exp(-t/.023)))
 x=np.sin(phase)*np.exp(-t/.106);click=filt(rng.normal(0,1,len(t)),lo=700,hi=3500)*np.exp(-t/.009)
 put('drums',np.tanh((x+.095*click)*2.2)*(1-np.exp(-t/.0014)),at,vol)
def snare(at,vol):
 t=time(.51);n=rng.normal(0,1,len(t));body=np.sin(2*np.pi*(173*t+18*.022*(1-np.exp(-t/.022))))*np.exp(-t/.054)
 wire=filt(n,lo=1150,hi=7400)*np.exp(-t/.083)
 x=(body*.50+wire*.58)*(1-np.exp(-t/.0018))
 put('drums',np.tanh(x*1.4),at,vol,.04)
def tom(at,vol,pan):
 t=time(.69);x=np.sin(2*np.pi*(84*t+49*.055*(1-np.exp(-t/.055))))+ .22*np.sin(2*np.pi*157*t)
 put('drums',x*np.exp(-t/.17)*(1-np.exp(-t/.003)),at,vol,pan)
def hat(at,vol,pan):
 t=time(.18);x=filt(rng.normal(0,1,len(t)),lo=6800,hi=11300)
 put('drums',x*np.exp(-t/.032)*(1-np.exp(-t/.001)),at,vol,pan)
# F minor: long suspended power, Db major / C altered dominant tension,
# then Fm9. A restrained 78 BPM half-time pocket enters with the morph.
for n,p,v in [(29,-.32,.21),(36,.2,.14),(48,-.45,.105),(56,.38,.09),(63,.63,.048)]:
 bow(n,0,2.6,v,p,80+n)
for n,p,v in [(25,-.32,.21),(37,.28,.13),(48,-.5,.09),(53,.25,.085),(60,.6,.056)]:
 bow(n,1.78,1.63,v,p,180+n)
for n,p,v in [(24,-.3,.25),(36,.25,.11),(46,-.45,.095),(52,.47,.095),(61,.65,.07)]:
 bow(n,3.0,1.42,v,p,280+n)
for n,p,v in [(29,-.26,.29),(36,.25,.14),(44,-.54,.12),(48,.48,.10),(55,-.18,.075),(63,.65,.059),(67,.3,.052)]:
 bow(n,4.0,4.0,v,p,380+n)
for t,n,v,p in [(0.05,41,.34,-.16),(.77,60,.18,-.3),(1.53,56,.21,.28),(1.93,49,.26,-.22),(2.69,60,.19,.26),(3.45,52,.25,-.24),(3.72,61,.20,.20),(4.14,41,.46,-.15),(4.16,53,.31,-.25),(4.18,56,.23,.32),(4.2,63,.23,.44),(4.24,67,.17,.25),(5.67,60,.25,-.16),(6.24,53,.32,-.24),(6.27,56,.16,.25),(6.32,67,.19,.35)]:
 key(n,t,v,p)
bass(29,.08,1.67,.22);bass(25,1.90,1.09,.21);bass(24,3.08,.99,.23)
bass(29,4.10,1.53,.48);bass(29,6.2,1.79,.34)
for t,v in [(1.91,.32),(3.06,.39),(4.10,.79),(5.64,.45),(6.26,.63)]:kick(t,v)
for t,v in [(2.66,.27),(4.87,.34),(6.95,.30)]:snare(t,v)
for t,v,p in [(3.48,.12,-.36),(3.73,.18,.38),(4.10,.19,-.2),(6.26,.18,.18)]:tom(t,v,p)
for t,p in [(2.27,-.2),(3.02,.3),(4.50,-.35),(5.25,.35),(5.99,-.2),(6.63,.2),(7.21,-.3)]:hat(t,.076,p)
# Diffuse bow air and room tone, with a restrained reverse breath into resolve.
t=time(4.18);air=filt(rng.normal(0,1,len(t)),lo=170,hi=1600)
put('air',air*(t/4.18)**2.5*np.minimum(1,(4.18-t)/.12),0,.075,-.24)
for name in ('low_strings','keys','drums','air'):
 v=tracks[name];wet=np.zeros_like(v)
 # Diffuse stereo room; no long novelty echo.
 for i,(dt,g) in enumerate([(0.023,.07),(.039,.08),(.061,.055),(.089,.065),(.117,.052),(.169,.036),(.231,.027),(.311,.018),(.43,.013)]):
  j=round(dt*R);w=v[:-j,::-1] if i%2 else v[:-j]
  wet[j:]+=w*g
 tracks[name]+=wet*.86
fade=np.minimum(np.arange(N)/(.035*R),1)*np.minimum((N-np.arange(N))/(.32*R),1)
mix=sum(tracks.values());mix*=fade[:,None]
# Glue, maintain kick/sub polarity and low-frequency mono compatibility.
mix=np.tanh(mix*1.10);mix*=.85/max(np.max(np.abs(mix)),1e-9)
def save(path,x):
 with wave.open(str(path),'wb') as w:
  w.setnchannels(2);w.setsampwidth(2);w.setframerate(R)
  w.writeframes(np.int16(np.clip(x,-.999,.999)*32767).tobytes())
save(a.output,mix)
if a.stems:
 d=pathlib.Path(a.stems);d.mkdir(parents=True,exist_ok=True)
 for n,x in tracks.items():save(d/(n+'.wav'),x*fade[:,None])
