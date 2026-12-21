"""Autonomous screenplay worker. The parent holds the film runtime lease for this job."""
import base64
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import wave

import numpy as np
import opentimelineio as otio
from dialogue.voice_engine import Speech, discover_system, speak_system
from film import native_ops, native_worker
from film.engine_registry import ENGINES
from film.episode_cast import performer, seed, surface
from film_scene import embedded, req

FPS=24
RATE=24000
ROOT=Path(__file__).resolve().parents[1]


def speak(cue,index,folder):
    if not cue:
        return 24,bytes(RATE*2),[]
    text=cue['text']
    script=folder/'speech.txt'
    script.write_text(text,encoding='utf8')
    source=folder/'spoken.wav'
    line=Speech(cue['speaker'],text,'system','higher' if index%2==0 else 'lower',165)
    backend,voice=speak_system(discover_system(),line,script,source)
    pcm=subprocess.check_output(['ffmpeg','-v','error','-i',source,'-ac','1','-ar',str(RATE),'-f','s16le','-'],timeout=60)
    samples=np.frombuffer(pcm,dtype='<i2').astype(float)/32768
    req(len(samples)>0 and np.max(abs(samples))>.01,'Empty speech take.')
    seconds=len(samples)/RATE
    frames=max(24,math.ceil((seconds+.3)*FPS))
    req(frames<=15*FPS,'Split the speech at line '+str(cue['line'])+' into shorter turns.')
    cues=[]
    for pos in range(0,len(samples),1200):
        rms=np.sqrt(np.mean(samples[pos:pos+1200]**2))
        cues.append(dict(start=pos/RATE,end=min(seconds,(pos+1200)/RATE),value='D' if rms>.06 else 'B' if rms>.015 else 'X'))
    with wave.open(str(folder/'audio.wav'),'wb') as fp:
        fp.setparams((1,2,RATE,0,'NONE',''));fp.writeframes(pcm)
    encoded=base64.b64encode((folder/'audio.wav').read_bytes()).decode()
    take=dict(id='speech',label=backend+' · '+voice,audio='data:audio/wav;base64,'+encoded,duration=seconds,cues=cues)
    lines=[dict(id='line',actor='role-'+str(index),start=.12,text=text,takes=[take],active=take['id'])]
    return frames,(bytes(5760)+pcm).ljust(frames*2000,b'\0'),lines


def build_set(scene,provider,folder,settled):
    import OpenImageIO as oiio
    from film.character_materials import write
    night=any(k in scene['heading'].lower() for k in ('night','dusk','evening'))
    exterior=scene['recipe']!='interior'
    rng=np.random.default_rng(seed(scene['heading']))
    sky=np.linspace([13,22,57] if night else [66,126,195],[214,119,88] if night else [253,212,165],64)
    write(oiio,folder/'sky.png',np.tile(sky[:,None,:],(1,128,1)))
    asset=embedded('sky',folder/'sky.png','image/png','Studio procedural sky','Creator generated')
    colors={'wood':[.26,.11,.04],'paint':rng.uniform(.06,.31,3).tolist(),'brass':[.69,.32,.06],
            'trim':[.71,.59,.39],'slate':[.035,.07,.13],'leaf':[.04,.19,.09]}
    mats=[dict(id=k,name=k.title(),color=v,roughness=.45,metalness=.55 if k=='brass' else 0) for k,v in colors.items()]
    objects=[]
    def box(name,mat,p,size,angle=0):
        objects.append(dict(id='prop-'+str(len(objects)),name=name,material=mat,shape='cube',
                            position=p,size=size,rotation=[0,0,angle]))
    box('Floor','wood',[0,-.055,0],[14,.11,10])
    if not exterior:
        box('Back wall','paint',[0,2,-3.5],[13,4,.15])
        box('Wainscot','slate',[0,.48,-3.38],[13,.96,.12])
        box('Chair rail','brass',[0,.97,-3.28],[13,.05,.15])
    for x in (-3,-1.6,1.6,3):
        box('Post','slate',[x,1.55,-2.3],[.17,3.1,.17])
        box('Capital','trim',[x,2.64,-2.3],[.29,.16,.29])
        box('Brace','wood',[x*.89,2.37,-2.3],[.12,1.16,.12],45 if x<0 else -45)
    box('Beam','paint',[0,2.88,-2.3],[9,.34,.3])
    if exterior:
        for i in range(-12,13):
            box('Baluster','paint',[i*.35,.39,-2.28],[.06,.78,.06])
        box('Rail','trim',[0,.80,-2.28],[9,.08,.14])
        if scene['recipe'] in ('quay','coast','castara'):
            box('Water','slate',[0,-.22,-15],[60,.12,24])
        else:
            for i in range(8):
                h=float(rng.uniform(.8,4))
                box('Skyline','leaf' if scene['recipe']=='park' else 'slate',[i*1.7-6,h/2,-6],[1.6,h,1.2])
    else:
        for x in (-2,0,2):
            box('Window','slate',[x,1.84,-3.3],[1.19,1.52,.08])
            box('Mullion','trim',[x,1.84,-3.24],[.04,1.52,.05])
            box('Transom','trim',[x,2,-3.24],[1.19,.05,.05])
    box('Brass parcel','brass',[0,.69,.25],[.23,.23,.23])
    parcel=objects[-1]
    if settled:
        parcel.update(position=settled['position'],rotation=settled['rotation'])
    else:
        result=native_ops.physics(dict(object=parcel,duration=1,mass=.5))
        parcel['filmMotion']=dict(id='gravity',**result)
    lights=[]
    for name,p,c,power,size in [('Key',[-2,3.4,3],[1,.73,.53],6,2.2),('Fill',[2,2.3,2],[.56,.78,1],3,2),
                                ('Rim',[1,4.6,-1.6],[1,.58,.26],9,1.5)]:
        lights.append(dict(id=name,name=name,position=p,target=[0,1,0],color=c,power=power,size=size))
    s=dict(schema='lightek.film-scene/1',shot='camera',renderer=provider,stageBinding=True,
           filmAssets=[asset],filmCamera=dict(id='lens',start=[0,1,5],end=[0,1,4],target=[0,1,0],fstop=5),
           filmEnvironment=dict(id='world',asset='sky',strength=.33 if night else .6,rotation=0),
           filmGrade=dict(id='grade',exposure=1.1 if provider=='cycles' else 0),filmLights=lights,filmMaterials=mats,filmObjects=objects)
    if provider=='mitsuba':
        s['filmAtmosphere']=dict(id='mist',center=[0,1,-1.65],size=[6,2,.8],color=[.68,.8,1],density=.055,
                                 anisotropy=.1,field=dict(resolution=24,seed=seed(scene['heading'])%2147483647,variation=.7))
    return s


def build_shot(scene,roles,cast,speaker,frames,lines,shape,film,opening):
    actors=[]; objects=[]
    duration=frames/FPS
    for name in roles:
        index=cast.index(name)
        x=(roles.index(name)-(len(roles)-1)/2)*1.22
        target=index==speaker
        cues=lines[0]['takes'][0]['cues'] if target and lines else []
        objects.append(performer(name,index,x,duration,cues,scene['actions'] if opening else [],shape))
        actors.append(dict(id='role-'+str(index),name=name,voiceOnly=True,mouth=[.5,.4],x=.5,depth=1,
            rig=dict(height=1.72,shoulderWidth=.42,upperArm=.31,forearm=.27,headAngle=0,
                     left=dict(wrist=[.4,.6]),right=dict(wrist=[.6,.6]))))
    focus=objects[roles.index(cast[speaker])] if speaker is not None else None
    camera=dict(azimuth=0 if not focus else -12 if focus['x']>0 else 12,elevation=3,
        distance=max(4.55,len(roles)*1.45) if not focus else 2.95,targetX=focus['x'] if focus else 0,
        targetY=focus['height']*1.39 if focus else 1,targetZ=0,travelZ=-.11,aperture=6)
    shot=dict(id='camera',name='Master' if not focus else focus['name'],start=0,
              target=lines[0]['actor'] if lines else 'both',focal=34 if not focus else 42,camera3d=camera)
    title=scene['heading'][:90]
    return dict(format='lightek.studio',version=1,title=title,show='Nevaeh',scene=title,duration=duration,
        bpm=84,music=False,musicGain=.2,scoreNotes=[],emptyStage=False,showChair=False,
        chair=dict(style='LOUNGE',finish='LEATHER',x=.71,depth=1.02,height=.85),actors=actors,shots=[shot],
        lines=lines,use3D=True,stage3d=dict(objects=objects,sky='#344564',floor='#685342',light=70,floorGrid=False),
        filmScene=film)


def write_dialogue(scene):
    from nevaeh_director import draft_exchange
    cues=scene['dialogue']
    for i,cue in enumerate(cues):
        if 'brief' not in cue:
            continue
        group=cues[i:i+3]
        req(len(group)==3 and all(c['text']==cue['text'] for c in group),'Incomplete draft cue.')
        lines=draft_exchange(scene['heading'],scene['actions'],[c['speaker'] for c in group[:2]],cue['brief'])
        for turn,line in zip(group,lines):
            turn.pop('brief')
            turn['text']=line


def produce(plan,out):
    import film_binding
    from film_scene import validate
    shape=surface()
    cast=list(dict.fromkeys(name for s in plan['scenes'] for name in s['cast']))
    req(len(cast)>0,'Name a performer in the script.')
    timeline=otio.schema.Timeline(name=plan['title'])
    track=otio.schema.Track(name='Picture');timeline.tracks.append(track)
    cut=dict(format='lightek.sequence',episode=True,version=1,title=plan['title'],clips=[])
    shots=[]; total=0; used={shape[2]['engine'],shape[2]['subdivisionEngine'].split()[0]}
    clip_bytes=0
    audio=wave.open(str(out/'mix.wav'),'wb')
    audio.setparams((1,2,RATE,0,'NONE',''))
    count=sum(max(3,len(s['dialogue'])+1) for s in plan['scenes'])
    req(count<=360,'Episode exceeds 360 clips.')
    for scene in plan['scenes']:
        write_dialogue(scene)
        roles=[n for n in cast if n in scene['cast']] or cast[:1]
        settled=None
        for local,cue in enumerate([None]+scene['dialogue']+[None]*max(0,2-len(scene['dialogue']))):
            provider='mitsuba' if local==0 else 'cycles-host' if local%2 else 'cycles'
            folder=out/('shot-%03d'%len(shots));folder.mkdir()
            print(json.dumps(dict(frame=len(shots)+1,frames=count,phase=provider)),flush=True)
            speaker=cast.index(cue['speaker']) if cue else None
            frames,pcm,lines=speak(cue,speaker,folder)
            audio.writeframesraw(pcm)
            film=build_set(scene,provider,folder,settled)
            if local==0:
                settled=film['filmObjects'][-1]['filmMotion']['keys'][-1]
                req(settled['position'][1]<.25,'Bullet parcel did not settle.')
                used.add('Bullet')
            doc=json.loads(json.dumps(build_shot(scene,roles,cast,speaker,frames,lines,shape,film,local==0)))
            validate(film,doc['shots'],doc['duration']);film_binding.validate(doc)
            clip=dict(id=folder.name,name=doc['shots'][0]['name'],scene=doc,inFrame=0,outFrame=frames)
            cut['clips'].append(clip)
            clip_bytes+=len(json.dumps(clip,separators=(',',':')))
            req(total+frames<=86400 and clip_bytes<95000000,'Split the episode into smaller productions.')
            result=native_worker.render(doc,folder,384,216,4,'clip',publish=False)
            req(result['frames']==frames and result['skinnedCharacters']==len(roles),'Incomplete character render.')
            used.add('Ozz Animation')
            if provider=='mitsuba':
                req(result.get('denoiser')=='OIDN' and result.get('openvdb',{}).get('roundTrip'),'Missing denoise or volume result.')
                used.update(['Mitsuba','OIDN','OpenVDB','OpenColorIO','OpenImageIO','OpenEXR'])
                for name in ('materials.mtlx','atmosphere.vdb','master.exr','preview.png'):
                    if not (out/name).exists():shutil.copyfile(folder/name,out/name)
            else:
                used.add('Cycles' if provider=='cycles-host' else 'Cycles Standalone')
            req((folder/'materials.mtlx').stat().st_size>0,'Missing MaterialX graph.')
            used.add('MaterialX')
            for i in range(frames):
                os.link(folder/('frame-%04d.png'%i),out/('frame-%06d.png'%(total+i)))
            item=otio.schema.Clip(name=clip['name'],source_range=otio.opentime.TimeRange(
                otio.opentime.RationalTime(total,FPS),otio.opentime.RationalTime(frames,FPS)))
            item.media_reference=otio.schema.ExternalReference(target_url='master.mp4')
            track.append(item)
            shots.append(dict(shot=folder.name,start=total,renderer=result['renderer'],frames=frames,
                speaker=cue['speaker'] if cue else None,volume=result.get('openvdb'),denoiser=result.get('denoiser')))
            total+=frames
    audio.close()
    (out/'episode.ltkcut').write_text(json.dumps(cut,allow_nan=False,separators=(',',':')))
    otio.adapters.write_to_file(timeline,str(out/'timeline.otio'))
    req(otio.adapters.read_from_file(str(out/'timeline.otio')).duration().value==total,'Timeline mismatch.')
    used.add('OpenTimelineIO')
    req(used==set(ENGINES),'Incomplete engine execution.')
    subprocess.run(['ffmpeg','-v','error','-nostdin','-framerate','24','-i',str(out/'frame-%06d.png'),
        '-i',str(out/'mix.wav'),'-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-c:a','aac',str(out/'master.mp4')],check=True)
    subprocess.run(['ffmpeg','-v','error','-xerror','-i',str(out/'master.mp4'),'-map','0:v','-map','0:a','-f','null','-'],check=True)
    # Release intermediate images and pose arrays only after decoding the master.
    for i in range(total):
        (out/('frame-%06d.png'%i)).unlink()
    for shot in shots:
        shutil.rmtree(out/shot['shot'])
    (out/'mix.wav').unlink()
    return dict(title=plan['title'],engines=sorted(used),geometry=shape[2],shots=shots,frames=total,fps=FPS)
