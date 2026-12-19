#!/usr/bin/env python3
"""The Gate — Dread. Original low-register cinematic hip-hop score.
Deterministic local synthesis; no MIDI, external samples, or remote generation.
48 kHz stereo PCM, exact eight-second Guardian strike choreography.
"""
import argparse, json, pathlib, wave
import numpy as np
from scipy import signal, ndimage
p=argparse.ArgumentParser();p.add_argument("output");p.add_argument("--stems");p.add_argument("--events");a=p.parse_args()
SR=48000;N=8*SR;T=np.arange(N)/SR;R=np.random.default_rng(71428)
CUES={"pressure":[.612,1.206,1.737],"material":1.8,"kneeling":4.10,"strike":4.55,"title_hold":6.25}
BEAT=CUES["strike"]/6;BPM=60/BEAT;SWING=.54
tracks={k:np.zeros((N,2)) for k in ("drums","bass","low_strings","low_brass","pressure","lightning","chamber")}
events=[];harmony=[];kicks=[]
def t(d):return np.arange(round(d*SR))/SR
def hz(n):return 440*2**((n-69)/12)
def hp(x,f,order=2):return signal.sosfilt(signal.butter(order,f,fs=SR,btype="highpass",output="sos"),x)
def lp(x,f,order=2):return signal.sosfilt(signal.butter(order,f,fs=SR,btype="lowpass",output="sos"),x)
def bp(x,l,h,order=2):return signal.sosfilt(signal.butter(order,[l,h],fs=SR,btype="bandpass",output="sos"),x)
def norm(x):return x/max(1e-8,np.max(np.abs(x)))
def sat(x,d):return np.tanh(x*d)/np.tanh(d)
def ramp(x):return .5-.5*np.cos(np.pi*np.clip(x,0,1))
def env(q,attack,release):return ramp(q/attack)*ramp((q[-1]+1/SR-q)/release)
def noise(q,l,h):return norm(bp(R.standard_normal(len(q)),l,h))
def add(track,x,at,level=1,pan=0):
 i=round(at*SR);n=min(N-i,len(x))
 if n<=0:return
 if x.ndim==1:x=x[:,None]*np.array([np.cos((pan+1)*np.pi/4),np.sin((pan+1)*np.pi/4)])
 tracks[track][i:i+n]+=x[:n]*level
def grid(b):
 i=int(b);return (i+(SWING if abs(b-i-.5)<1e-8 else b-i))*BEAT
# Acoustic-style membrane, beater and shell; a close, heavy kick with little click.
def kick(at,level):
 q=t(.46);ph=2*np.pi*(43*q+76*.028*(1-np.exp(-q/.028)))
 skin=np.sin(ph)*np.exp(-q/.135)
 shell=.30*np.sin(2*np.pi*(87*q+36*.017*(1-np.exp(-q/.017)))+.6)*np.exp(-q/.046)
 hit=.12*noise(q,180,1800)*np.exp(-q/.012)
 add("drums",norm(sat((skin+shell+hit)*(1-np.exp(-q/.002)),1.6)),at,level);kicks.append(at)
def snare(at,level):
 q=t(.35)
 shell=(np.sin(2*np.pi*(132*q+33*.021*(1-np.exp(-q/.021))))+.37*np.sin(2*np.pi*211*q+.31))*np.exp(-q/.087)
 wire=noise(q,470,6100)*np.exp(-q/.079)
 clack=noise(q,740,4300)*np.exp(-q/.021)
 x=norm(sat((.71*shell+.61*wire+.32*clack)*(1-np.exp(-q/.0018)),1.45))
 add("drums",x,at,level)
 for dt,g,pan in [(.011,.12,-.48),(.024,.09,.53),(.046,.054,-.3)]:
  add("chamber",lp(x,2900),at+dt,g*level,pan)
def schedule(kind,b,level):
 at=grid(b)
 if at>=7.72:return
 events.append({"kind":kind,"beat":b,"seconds":round(at,8),"level":level})
 if kind=="kick":kick(at,level)
 else:snare(at,level)
# Same deliberate pocket throughout. No hats, rolls, or accelerated ending.
for bar in range(3):
 for b,v in ((0,.69),(2,.63),(3.5,.23)):schedule("kick",bar*4+b,v)
 for b,v in ((1,.38),(3,.41)):schedule("snare",bar*4+b,v)
# A steady pedal tone: NOT a high melody pitched down. Sustain as the dark
# chords move around it. The saturated second and third harmonics make it
# translate to speakers that cannot reproduce the 36.7-Hz fundamental.
q=t(8);f=hz(26);phi=2*np.pi*f*q
pedal=sat(np.sin(phi)+.36*np.sin(2*phi+.27)+.20*np.sin(3*phi+.64)+.07*np.sin(4*phi+.41),1.45)
curve=np.interp(q,[0,.62,1.8,3.03,4.1,4.55,5.05,6.25,7.85],[.54,.77,.80,.83,.71,1.,.88,.84,.64])
add("bass",lp(pedal,490)*env(q,.16,.37)*curve,0,.63)
# Expressive low bowed resonators, independent irregular pressure and body
# filters. No keyboard patch, high melodic lead, or uniform synth envelope.
# All musical pitches are D1..Ab2; upper harmonics supply only timbral body.
def long_voice(track,n,at,d,level,pan,variant):
 q=t(d);f=hz(n)
 # Aperiodic pitch/pressure variation is slow and tiny, not wobbling pitch FX.
 variation=lp(R.standard_normal(len(q)),3.1);variation=variation/(np.std(variation)+1e-8)
 phi=2*np.pi*np.cumsum(f*(1+np.clip(variation,-3,3)*.0016)/SR)+R.uniform(0,2*np.pi)
 v=np.zeros(len(q))
 if variant=="bow":
  for k in range(1,15):
   # One fundamental and a spectrally DARK bridge resonance.
   body=(.53+1.2*np.exp(-((k*f-245)/150)**2)+.25*np.exp(-((k*f-510)/180)**2))
   amp=body/k**1.25*np.exp(-(k*f/840)**2)
   v+=amp*np.sin(k*phi+R.uniform(0,.8))
  v=sat(v*.58,1.4)
  v=norm(bp(v,44,885,2))
  bow=noise(q,105,720)
  # low-passed scrape follows slow, uneven bow pressure.
  pressure=.83+.12*np.sin(2*np.pi*.38*q+R.uniform(0,6.28))+.05*variation
  x=(v+.075*bow)*pressure
  e=env(q,min(.48,d*.39),min(.56,d*.42))
 else:
  # Breath-driven contrabass horn/reed: broad low-body resonances and dynamic
  # saturation rather than stacks of synchronized high-pitched oscillators.
  for k in range(1,12):
   amp=(.72+.9*np.exp(-((k*f-180)/125)**2)+.44*np.exp(-((k*f-380)/185)**2))/k**1.19*np.exp(-(k*f/690)**2)
   v+=amp*np.sin(k*phi+R.uniform(0,.46))
  breath=noise(q,65,485)
  drive=.85+.60*ramp(q/min(.8,d*.45))
  x=norm(bp(np.tanh(v*drive),43,740))+.062*breath
  e=env(q,min(.63,d*.42),min(.78,d*.47))
 add(track,x*e,at,level,pan)
def cluster(at,d,notes,level):
 harmony.append({"seconds":at,"duration":d,"notes":notes,"fundamentalsHz":[round(hz(n),4) for n in notes]})
 for j,n in enumerate(notes):
  # Spread individual resonators, but keep the heavy foundation near center.
  pan=[-.58,.56,-.27,.29][j]
  for k in range(2):
   long_voice("low_strings",n,at,d,level*(.54 if k==0 else .38)/np.sqrt(len(notes)),pan*(.9 if k==0 else -.52),"bow")
  long_voice("low_brass",n,at,d,level*.53/np.sqrt(len(notes)),pan*.43,"horn")
# The harmony is re-composed around a D pedal. Semitone-clashes + tritone;
# chromatic motion without a higher melody or a major/heroic resolution.
# D2/Eb2/Ab2 -> Db2/D2/G2 -> D2/Eb2/Ab2. Overlapping voicings sustain
# across beats rather than a MIDI-style series of stabs.
cluster(0,2.30,[38,39,44],.43)
cluster(1.76,2.95,[37,38,43],.47)
cluster(4.06,3.94,[38,39,44],.57)
# One additional low brass entrance under the materialization and strike;
# the strike itself is a dark reinforcement, never a triumphant major chord.
long_voice("low_brass",33,1.80,2.61,.19,-.15,"horn")
long_voice("low_brass",32,4.55,3.45,.30,.13,"horn")
# Very dark atmospheric chamber floor. Both atmosphere and pressure are
# unpitched, independently aligned to visual events.
add("chamber",noise(q,51,330)*env(q,.28,.48),0,.12,-.42)
add("chamber",noise(q,76,410)*env(q,.40,.52),0,.085,.45)
for i,(at,level) in enumerate(zip(CUES["pressure"],[.21,.26,.33])):
 s=t(.68);f=34+i*3
 ph=2*np.pi*(f*s+15*.1*(1-np.exp(-s/.1)))
 x=(.8*np.sin(ph)*np.exp(-s/.19)+.4*noise(s,40,180)*np.exp(-s/.25))*ramp(s/.058)
 add("pressure",sat(x,1.5),at,level)
# Lightning marks only the title's actual strike. No shrill musical riser.
s=CUES["strike"];q=t(.18)
add("lightning",noise(q,170,1900)*ramp(q/.16)*env(q,.02,.008),s-.18,.034,-.1)
q=t(1.72)
crack=.72*noise(q,290,5100)*np.exp(-q/.035)+.52*noise(q,110,1300)*np.exp(-q/.12)
rum=.67*noise(q,25,155)*np.exp(-q/.39)
thunder=np.sin(2*np.pi*(32*q+18*.061*(1-np.exp(-q/.061))))*np.exp(-q/.41)
x=norm(sat((crack+rum+.55*thunder)*(1-np.exp(-q/.0021)),1.5))
add("lightning",x,s,.72)
for dt,g,pan in [(.023,.13,-.62),(.051,.11,.64),(.096,.075,-.5),(.163,.045,.56)]:
 add("chamber",lp(x,950),s+dt,g,pan)
# Focus the sub on the center and let the drums breathe.
duck=np.ones(N)
for at in kicks:
 i=round(at*SR);j=min(N,i+round(.19*SR));dt=t((j-i)/SR)
 duck[i:j]*=1-.30*np.exp(-dt/.053)
tracks["bass"]*=duck[:,None]
# Dense non-periodic stereo chamber impulse response rather than obvious
# repeats; strictly low-passed tail leaves the sound heavy and close.
ir_t=t(1.3)
for name,amount in [("low_strings",.32),("low_brass",.28),("drums",.13),("pressure",.12)]:
 dry=tracks[name].copy()
 for ch in range(2):
  ir=bp(R.standard_normal(len(ir_t)),95,1050)*np.exp(-ir_t/.275)*ramp(ir_t/.036)
  ir=ir/(np.sqrt(np.sum(ir**2))+1e-8)
  wet=signal.fftconvolve(.76*dry[:,ch]+.24*dry[:,1-ch],ir)[:N]
  tracks[name][:,ch]+=amount*wet
fade=env(T,.035,.34)
mix=sum(tracks.values())*fade[:,None]
mix=np.column_stack([hp(mix[:,ch],23) for ch in range(2)])
mix=np.tanh(mix*.86)*1.18
peak=ndimage.maximum_filter1d(np.max(np.abs(mix),axis=1),size=481,mode="nearest")
gain=np.minimum(1,.87/(peak+1e-8));gain=ndimage.gaussian_filter1d(gain,48,mode="nearest")
mix*=gain[:,None];mix*=.875/max(np.max(np.abs(mix)),1e-8)
def save(path,x):
 with wave.open(str(path),"wb") as w:
  w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR)
  w.writeframes(np.int16(np.clip(x,-.999,.999)*32767).tobytes())
save(a.output,mix)
if a.events:
 pathlib.Path(a.events).write_text(json.dumps({"bpm":BPM,"beatSeconds":BEAT,"swing":SWING,"visualCues":CUES,"events":sorted(events,key=lambda e:e["seconds"]),"harmony":harmony,"pedalNote":26,"maxPitchedNote":44,"percussion":"kick/snare only"},indent=2))
if a.stems:
 d=pathlib.Path(a.stems);d.mkdir(parents=True,exist_ok=True)
 for n,x in tracks.items():save(d/(n+".wav"),x*fade[:,None]*.55)
