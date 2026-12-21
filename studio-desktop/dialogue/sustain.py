"""Lengthen stable voiced sections without changing consonants or the clock."""
from array import array
from base64 import b64encode,b64decode
from math import cos,pi
from sys import byteorder

VOWELS=set('aa ae ah ao aw ay eh er ey ih iy ow oy uh uw'.split())


def extend(samples, extra, rate):
    if not extra:
        return samples
    # Find a repeat spanning multiple pitch periods at a high-correlation seam.
    mid=len(samples)//2
    width=min(mid//3,round(rate*.012))
    lo=max(width,round(rate*.006))
    hi=min(mid-width,round(rate*.024))
    if hi<lo:
        raise ValueError('Vowel too short for a stable sustain.')
    a=mid-width//2
    def mismatch(lag):
        x=samples[a:a+width]
        y=samples[a-lag:a-lag+width]
        return sum((u-v)**2 for u,v in zip(x,y))/(1+sum(u*u+v*v for u,v in zip(x,y)))
    period=min(range(lo,hi+1),key=mismatch)
    error=mismatch(period)
    if error>.55:
        raise ValueError('Choose a more periodic vowel to sustain.')
    # Blend adjacent cycles, leaving the onset and release intact.
    # Move between phase-aligned grains during a hold. Both boundaries
    # retain the original join, even on a very short source vowel.
    copies=max(1,round(extra/period))
    loop=array('h')
    for i in range(copies*period):
        k=i%period
        progress=i/max(1,copies*period-1)
        drift=.5-.5*cos(2*pi*progress)
        weight=.5-.5*cos(pi*k/period)
        left=samples[a+k]
        right=samples[a-period+k]
        if a+2*period<len(samples) and error<.18:
            left+=drift*.28*(samples[a+period+k]-left)
        gain=1-.055*drift+.018*drift*cos(2*pi*i*4.9/rate)
        loop.append(round(gain*((1-weight)*left+weight*right)))
    return samples[:a]+loop+samples[a:]


def sustain(take, holds):
    if not holds:
        return take
    rate=take['rate']
    source=array('h')
    source.frombytes(b64decode(take['pcm'],validate=True))
    if byteorder=='big':
        source.byteswap()
    marks=take.get('phones',[])
    if len(holds)!=sum(phone in VOWELS for phone,_ in marks):
        raise ValueError('Provide one extension in milliseconds per vowel.')
    if len(source)+sum(holds)*rate/1000>60*rate:
        raise ValueError('Sustained take exceeds one minute.')
    result=array('h')
    clock=[]
    start=0
    durations=iter(holds)
    for phone,end in marks:
        segment=source[start:end]
        if phone in VOWELS:
            segment=extend(segment,round(next(durations)*rate/1000),rate)
        result.extend(segment)
        clock.append([phone,len(result)])
        start=end
    if byteorder=='big':
        result.byteswap()
    return dict(take,phones=clock,pcm=b64encode(result.tobytes()).decode(),holdMs=holds)
