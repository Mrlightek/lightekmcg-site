#!/usr/bin/env python3
"""Render and audit the repeatable score grid and audio contract."""
import json, pathlib, subprocess, sys, tempfile, wave, struct
ROOT=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as directory:
 p=pathlib.Path(directory)
 subprocess.run([sys.executable,str(ROOT/'scripts/lmmi-guardian-strike-score.py'),str(p/'cue.wav'),'--events',str(p/'events.json')],check=True)
 m=json.loads((p/'events.json').read_text())
 beat=m['beatSeconds'];assert abs(m['bpm']-60/beat)<1e-8
 assert 78<m["bpm"]<80
 assert abs(6*beat-m['visualCues']['strike'])<1e-9
 for e in m['events']:
  b=e['beat'];i=int(b);offset=m['swing'] if b-i==.5 else b-i
  assert abs(e['seconds']-(i+offset)*beat)<1e-7
 def bar(i):
  return sorted((e['kind'],e['beat']-i*4,e['level']) for e in m['events'] if i*4<=e['beat']<(i+1)*4)
 assert bar(0)==bar(1)
 assert all(x in bar(0) for x in bar(2))
 snares=[e['seconds'] for e in m['events'] if e['kind']=='snare']
 assert all(abs((b-a)-2*beat)<1e-7 for a,b in zip(snares,snares[1:]))
 with wave.open(str(p/'cue.wav'),'rb') as w:
  assert w.getnchannels()==2 and w.getsampwidth()==2 and w.getframerate()==48000 and w.getnframes()==384000
  samples=struct.unpack('<'+'h'*(w.getnframes()*2),w.readframes(w.getnframes()))
 assert 8000<max(abs(v) for v in samples)<32000
 print('Fixed tempo, identical complete bars, unchanged snare spacing, exact title on-grid impact and bounded 8-second stereo PCM passed.')
