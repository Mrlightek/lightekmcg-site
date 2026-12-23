"""Optional narrated opening and coda, editable takes and a scored episode mix."""
import base64
import io
import os
import wave

import numpy as np
import opentimelineio as otio

from film.episode_cast import seed
from film_scene import req


def title_frame(title,detail,path,water):
    from PIL import Image, ImageFont, ImageDraw
    def font(size,serif=False):
        names=(['/System/Library/Fonts/Supplemental/Georgia.ttf','DejaVuSerif.ttf'] if serif else
               ['/System/Library/Fonts/Helvetica.ttc','DejaVuSans.ttf'])
        for filename in names:
            try:
                return ImageFont.truetype(filename,size)
            except OSError:
                continue
        raise ValueError('Install a local title font (Georgia or DejaVu).')
    y,x=np.mgrid[:1080,:1920].astype(np.float32)
    rr=np.hypot(x-960,(y-500)*2)
    rng=np.random.default_rng(seed(title))
    halo=np.exp(-(rr/810)**2)
    glow=np.exp(-((x-960)/410)**2-((y-464)/170)**2)
    rgb=np.array([2,7,14])+halo[...,None]*[6,25,36]+glow[...,None]*[9,17,16]
    if water:
        ripple=np.sin(.14*rr+.045*x+2*np.sin(.02*x))
        rgb+=((ripple+1)*np.exp(-((y-770)/116)**2)*halo)[...,None]*[4,12,16]
    rgb+=rng.normal(0,1.2,rr.shape)[...,None]
    im=Image.fromarray(np.clip(rgb,0,255).astype(np.uint8))
    draw=ImageDraw.Draw(im)
    gold='#DAB77C'
    for side in (-1,1):
        draw.line((960+side*45,413,960+side*202,413),fill=gold,width=2)
    draw.ellipse((946,399,974,427),outline=gold,width=3)
    draw.ellipse((956,409,964,417),fill=gold)
    label=title.upper()
    size=100
    while draw.textlength(label,font=font(size,True))>1650 and size>20:
        size-=4
    draw.text((960,540),label,anchor='mm',fill='#FFF1D6',font=font(size,True))
    draw.text((960,662),'  '.join(detail.upper()),anchor='mm',fill=gold,font=font(24))
    im.save(path)


def score(t,water,rng):
    # Continuous low strings and shore wash. Adjacent clips share the same phase.
    phase=2*np.pi*t
    bed=.024*np.sin(phase*55)+.018*np.sin(phase*82.41+.19*np.sin(phase*.25))
    bed+=.012*np.sin(phase*110.07)+.008*np.sin(phase*164.81+.06*np.sin(phase*.12))
    swell=(.5+.5*np.cos(phase*.195))**2
    if water:
        noise=rng.normal(0,.065,len(t))
        wash=np.convolve(noise,np.ones(10)/10,mode='same')
        bed+=wash*(.32+.85*swell)
    return bed*(.6+.4*swell)


def sound_take(scene,pcm,rate):
    buf=io.BytesIO()
    with wave.open(buf,'wb') as wav:
        wav.setparams((1,2,rate,0,'NONE',''));wav.writeframes(pcm)
    data='data:audio/wav;base64,'+base64.b64encode(buf.getvalue()).decode()
    scene['actors'].append(dict(scene['actors'][0],id='soundtrack',name='Atmosphere and score'))
    scene['lines'].append(dict(id='bed',actor='soundtrack',text='Atmosphere and score',start=0,active='mix',
        takes=[dict(id='mix',label='Score stem',audio=data,duration=scene['duration'],cues=[])]))


def reduce_grain(image):
    """Edge-aware cleanup of low-sample display frames. Preserve the linear master."""
    from scipy.ndimage import uniform_filter
    import OpenImageIO as oiio
    from film.character_materials import write
    pixels=oiio.ImageBuf(str(image)).get_pixels(oiio.FLOAT)[:,:,:3]
    def average(data):
        return uniform_filter(data,(5,5,1),mode='reflect')
    mean=average(pixels)
    variance=np.maximum(average(pixels*pixels)-mean*mean,0)
    gain=variance/(variance+.012)
    result=average(gain)*pixels+average((1-gain)*mean)
    temp=image.with_suffix('.filtered.png')
    write(oiio,temp,np.clip(result*255+.5,0,255))
    # Held exposures are hard links. Preserve the inode of the original.
    image.write_bytes(temp.read_bytes())
    temp.unlink()


def prepare_bookends(plan,out):
    """Resolve narration and title assets before the scene renderer is invoked."""
    from film.production3d import speak
    water=any(s['recipe'] in ('quay','coast','castara') for s in plan['scenes'])
    prepared={}
    for part,text in (plan.get('bookends') or {}).items():
        folder=out/part;folder.mkdir(exist_ok=True)
        frames,pcm,lines=speak(dict(text=text,speaker='Narration',line=part),0,folder)
        frames+=36
        lines[0]['start']+=.75
        heading=plan['title'][:64] if part=='prologue' else 'Lightek Studio'
        detail='Lightek presents' if part=='prologue' else 'End credits'
        title_frame(heading,detail,folder/'title.png',water)
        prepared[part]=dict(frames=frames,pcm=(bytes(36000)+pcm).ljust(frames*2000,b'\0'),lines=lines)
    return prepared


def finish(plan,cut,shots,out,timeline,total,prepared=None):
    from film.production3d import speak, RATE, FPS
    water=any(s['recipe'] in ('quay','coast','castara') for s in plan['scenes'])
    if plan.get('samples',16)<=4:
        for shot in shots:
            if shot['renderer'].startswith('Mitsuba'):
                for frame in sorted((out/shot['shot']).glob('frame-*.png')):
                    reduce_grain(frame)
    cards=plan.get('bookends')
    if not cards:
        return total
    req(len(shots)+len(cards)<=360,'Leave room for the title clips.')
    title=plan['title'][:64]
    track=timeline.tracks[0]
    narrator=dict(cut['clips'][0]['scene']['actors'][0],id='role-0',name='Narration')
    audio={}
    if prepared is None:prepared=prepare_bookends(plan,out)
    req(set(prepared)==set(cards),'Missing prepared narration.')
    for part,text in sorted(cards.items(),key=lambda pair:pair[0]!='prologue'):
        first=part=='prologue'
        folder=out/part
        folder.mkdir(exist_ok=True)
        frames=prepared[part]['frames'];lines=prepared[part]['lines']
        audio[part]=prepared[part]['pcm']
        heading=title if first else 'Lightek Studio'
        detail='Lightek presents' if first else 'End credits'
        graphic=folder/'title.png'
        if first:
            for i in reversed(range(total)):
                (out/('frame-%06d.png'%i)).rename(out/('frame-%06d.png'%(i+frames)))
            for item in track:
                r=item.source_range
                item.source_range=otio.opentime.TimeRange(otio.opentime.RationalTime(r.start_time.value+frames,FPS),r.duration)
            for shot in shots:shot['start']+=frames
        start=0 if first else total

        duration=frames/FPS
        scene=dict(format='lightek.studio',version=1,title=heading,show=title,scene=part,duration=duration,
            bpm=84,music=False,musicGain=.2,scoreNotes=[],emptyStage=True,showChair=False,
            chair=cut['clips'][0]['scene']['chair'],actors=[narrator],lines=lines,
            shots=[dict(id=part,name=heading,target='both',start=0,focal=35)],
            sequenceRole=dict(role='opening' if first else 'closing',revision='1'),
            titles=[dict(id=part,text=heading,detail=detail,start=0,duration=duration)])
        renderer='Studio titles'
        hold=min(48,frames//3)
        if water:
            from film.episode_insert import insert
            source=next(c['scene'] for c in cut['clips'] if c['scene'].get('use3D'))
            still,renderer=insert(scene,source,folder,first,text)
            reduce_grain(still)
            scene['titles'][0].update(start=0 if first else (frames-hold)/FPS,duration=hold/FPS)
        for i in range(frames):
            card=not water or (i<hold if first else i>=frames-hold)
            os.link(graphic if card else still,out/('frame-%06d.png'%(start+i)))
        clip=dict(id=part,name=heading,scene=scene,inFrame=0,outFrame=frames)
        item=otio.schema.Clip(name=heading,source_range=otio.opentime.TimeRange(
            otio.opentime.RationalTime(start,FPS),otio.opentime.RationalTime(frames,FPS)))
        item.media_reference=otio.schema.ExternalReference(target_url='master.mp4')
        index=0 if first else len(shots)
        cut['clips'].insert(index,clip)
        track.insert(index,item)
        shots.insert(index,dict(shot=part,start=start,renderer=renderer,frames=frames,speaker='Narration'))
        total+=frames
    req(total<=86400,'Episode exceeds one hour including credits.')
    path=out/'mix.wav'
    rng=np.random.default_rng(seed(title))
    path.rename(out/'dialogue.wav')
    with wave.open(str(out/'dialogue.wav'),'rb') as speech,wave.open(str(path),'wb') as mix:
        mix.setparams((1,2,RATE,0,'NONE',''))
        for clip,shot in zip(cut['clips'],shots):
            n=shot['frames']*1000
            word=audio[clip['id']] if clip['id'] in audio else speech.readframes(n)
            t=(np.arange(n)+shot['start']*1000)/RATE
            envelope=np.clip(np.minimum(t,total/FPS-t)/.65,0,1)
            bed=np.round(score(t,water,rng)*envelope*32767).astype('<i2')
            sound_take(clip['scene'],bed.tobytes(),RATE)
            mixed=np.frombuffer(word,dtype='<i2').astype(float)+bed
            mix.writeframesraw(np.clip(mixed,-32768,32767).astype('<i2').tobytes())
    (out/'dialogue.wav').unlink()
    return total
