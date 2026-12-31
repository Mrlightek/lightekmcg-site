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
from film.production_admission import admit, episode_scratch
from film.episode_cast import seed, surface
from film.episode_performance import perform
from film_scene import embedded, req

FPS=24
RATE=24000
ROOT=Path(__file__).resolve().parents[1]


def speak(cue,index,folder,profile=None):
    if not cue:
        return 24,bytes(RATE*2),[]
    text=cue['text']
    script=folder/'speech.txt'
    script.write_text(text,encoding='utf8')
    source=folder/'spoken.wav'
    # The current anatomy library contains adult female performers. Preserve
    # a consistent local voice across shots and choose delivery from the role.
    age=(profile or {}).get('age',.25)
    pace=round(174-28*age)
    line=Speech(cue['speaker'],text,'system','higher',pace)
    system=discover_system()
    backend,voice=speak_system(system,line,script,source)
    filters=['aresample=24000']
    if backend=='FFmpeg Flite' and age>.55:
        filters.extend(['asetrate=22200','aresample=24000','atempo=1.08108'])
    filters.extend(['highpass=f=78','lowpass=f=9200','acompressor=threshold=0.12:ratio=2:attack=10:release=120'])
    pcm=subprocess.check_output(['ffmpeg','-v','error','-i',source,'-af',','.join(filters),
                                 '-ac','1','-ar',str(RATE),'-f','s16le','-'],timeout=60)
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


def build_set(scene,provider,folder,settled,*,bench=True):
    import OpenImageIO as oiio
    from film.character_materials import write
    night=any(k in scene['heading'].lower() for k in ('night','dusk','evening'))
    exterior=scene['recipe']!='interior'
    rng=np.random.default_rng(seed(scene['heading']))
    if exterior and not night:
        sky_file=ROOT/'assets/film/lenong-sunrise.hdr'
        provenance=json.loads((ROOT/'film/asset-provenance.json').read_text())['assets'][sky_file.name]
        asset=embedded('sky',sky_file,'application/x-radiance',provenance['source'],provenance['license'])
    else:
        sky=np.linspace([13,22,57],[214,119,88],64)
        write(oiio,folder/'sky.png',np.tile(sky[:,None,:],(1,128,1)))
        asset=embedded('sky',folder/'sky.png','image/png','Studio procedural sky','Creator generated')
    colors={'wood':[.26,.11,.04],'paint':rng.uniform(.06,.31,3).tolist(),'brass':[.69,.32,.06],
            'trim':[.71,.59,.39],'slate':[.035,.07,.13],'leaf':[.04,.19,.09]}
    mats=[dict(id=k,name=k.title(),color=v,roughness=.45,metalness=.55 if k=='brass' else 0) for k,v in colors.items()]
    objects=[]
    def box(name,mat,p,size,angle=0):
        objects.append(dict(id='prop-'+str(len(objects)),name=name,material=mat,shape='cube',
                            position=p,size=size,rotation=[0,0,angle]))
    for i in range(15):
        box('Floorboard','wood',[(i-7)*.44,-.055,0],[.437,.11,7])
    if not exterior:
        box('Back wall','paint',[0,2,-3.5],[13,4,.15])
        box('Wainscot','slate',[0,.48,-3.38],[13,.96,.12])
        box('Chair rail','brass',[0,.97,-3.28],[13,.05,.15])
    for x in (-3,-1.6,1.6,3):
        box('Post','slate',[x,1.55,-2.3],[.17,3.1,.17])
        box('Capital','trim',[x,2.64,-2.3],[.29,.16,.29])
        box('Brace','wood',[x+(.26 if x<0 else -.26),2.46,-2.3],[.12,.77,.12],-45 if x<0 else 45)
    box('Beam','paint',[0,2.88,-2.3],[9,.34,.3])
    if exterior:
        for i in range(-9,10):
            box('Baluster','paint',[i*.46,.39,-2.28],[.06,.78,.06])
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
    if bench:
        # Settle the heavy bench on the deck before the first camera roll.
        box('Bench plinth','slate',[-1.28,.56,-1.32],[1.7,.4,.48])
        parcel=objects[-1]
        if settled is None:
            settled=native_ops.physics(dict(object=parcel,duration=1,mass=12))['keys'][-1]
        parcel.update(position=settled['position'],rotation=settled['rotation'])
        box('Bench seat','wood',[-1.28,settled['position'][1]+.23,-1.32],[1.84,.06,.58])
        for i in range(3):
            box('Back slat','wood',[-1.28,.56+i*.14,-1.56],[1.84,.12,.05])
        for x in (-2,-.56):
            box('Support','brass',[x,.62,-1.61],[.045,.6,.045])
    lights=[]
    for name,p,c,power,size in [('Key',[-1.85,2.35,1.1],[1,.72,.47],3.8,1.5),('Fill',[2,2.1,1.3],[.45,.71,1],1.2,1.5),
                                ('Rim',[1.4,3.6,-1.6],[1,.55,.23],8,1.4)]:
        lights.append(dict(id=name,name=name,position=p,target=[0,1.5,0],color=c,power=power,size=size))
    s=dict(schema='lightek.film-scene/1',shot='camera',renderer=provider,stageBinding=True,
           filmAssets=[asset],filmCamera=dict(id='lens',start=[0,1,5],end=[0,1,4],target=[0,1,0],fstop=5),
           filmEnvironment=dict(id='world',asset='sky',strength=.12 if night else .55,rotation=125),
           filmGrade=dict(id='grade',exposure=1.25 if provider=='cycles' else 1.1 if provider=='mitsuba' else .1),filmLights=lights,filmMaterials=mats,filmObjects=objects)
    if provider=='mitsuba':
        s['filmAtmosphere']=dict(id='mist',center=[0,1,-1.65],size=[6,2,.8],color=[.68,.8,1],density=.055,
                                 anisotropy=.1,field=dict(resolution=24,seed=seed(scene['heading'])%2147483647,variation=.7))
    return s,settled


def build_shot(scene,roles,cast,speaker,frames,lines,shape,film,opening):
    actors=[]; objects=[]
    duration=frames/FPS
    for name in roles:
        index=cast.index(name)
        x=(roles.index(name)-(len(roles)-1)/2)*.95
        target=index==speaker
        cues=lines[0]['takes'][0]['cues'] if target and lines else []
        actor=perform(name,index,x,duration,cues,(scene['actions'] if opening else [a for a in scene['actions'] if not any(v in a.lower() for v in ('step','walk','cross','enter'))]),scene.get('designs',{}).get(name,{}))
        points,indices,_=shape
        rig=actor['rig']
        # Subdivided brass studs fitted to the head joint in anatomical space.
        slot=len(rig['materials'])
        rig['materials'].append(dict(name='Hammered gold',base=[.97,.52,.13,1],metallic=.83,roughness=.24))
        head=next(i for i,n in enumerate(rig['nodes']) if n['name']=='head')
        for side in [-1,1]:
            ear=max((p for p in rig['parts'][1]['points'] if .688<p[1]<.70 and .02<p[2]<.08),key=lambda p:side*p[0])
            vertices=points*[.007,.009,.006]+np.array(ear)+[0,-.002,.002]
            rig['parts'].append(dict(name='Stud',node=0,skin=0,material=slot,points=vertices.tolist(),indices=indices,
                joints=[[head-1,0,0,0]]*len(points),weights=[[1,0,0,0]]*len(points)))
        objects.append(actor)
        actors.append(dict(id='role-'+str(index),name=name,voiceOnly=True,mouth=[.5,.4],x=.5,depth=1,
            rig=dict(height=1.72,shoulderWidth=.42,upperArm=.31,forearm=.27,headAngle=0,
                     left=dict(wrist=[.4,.6]),right=dict(wrist=[.6,.6]))))
    focus=objects[roles.index(cast[speaker])] if speaker is not None else None
    side=1 if focus and focus['x']<0 else -1
    camera=dict(azimuth=side*14 if focus else 0,elevation=1,
        distance=1.58 if focus else max(3.25,len(roles)*1.45),
        targetX=focus['x']+.092*side if focus else 0,
        targetY=1.50 if focus else 1.421,targetZ=.12 if focus else 0,travelZ=-.06,aperture=4)
    shot=dict(id='camera',name='Master' if not focus else focus['name'],start=0,
              target=lines[0]['actor'] if lines else 'both',focal=58 if not focus else 68,camera3d=camera)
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


def coverage(roles,dialogue):
    """Keep pairs under the native triangle budget and give every speaker coverage."""
    for i in range(0,len(roles),2):
        yield roles[i:i+2],None
    for cue in dialogue:
        yield roles if len(roles)<=2 else [cue['speaker']],cue
    for _ in range(max(0,3-math.ceil(len(roles)/2)-len(dialogue))):
        yield roles[:2],None


def produce(plan,out):
    import film_binding
    from film_scene import validate
    shape=surface()
    cadence=plan.get('animationFPS',24)
    samples=plan.get('samples',16)
    req(cadence in (4,6,8,12,24) and samples in (4,8,16,32,64),'Invalid episode quality settings.')
    step=24//cadence
    selected=plan.get('renderer','cycles')
    req(selected in ('cycles','cycles-core','cycles-host'),'Invalid episode renderer.')
    cast=list(dict.fromkeys(name for s in plan['scenes'] for name in s['cast']))
    req(len(cast)>0,'Name a performer in the script.')
    timeline=otio.schema.Timeline(name=plan['title'])
    track=otio.schema.Track(name='Picture');timeline.tracks.append(track)
    cut=dict(format='lightek.sequence',episode=True,version=1,title=plan['title'],clips=[])
    shots=[]; total=0; used={shape[2]['engine'],shape[2]['subdivisionEngine'].split()[0]}
    clip_bytes=0
    prepared=[]
    count=sum(max(3,len(s['dialogue'])+math.ceil(max(1,len(s['cast']))/2)) for s in plan['scenes'])
    req(count+len(plan.get('bookends') or {})<=360,'Episode exceeds 360 clips.')
    # Compile every editable shot, local voice take, pose source and set before
    # a single expensive render. Persist the exact shot source instead of
    # keeping multiple complete character rigs resident in memory.
    with wave.open(str(out/'mix.wav'),'wb') as audio:
        audio.setparams((1,2,RATE,0,'NONE',''))
        for scene in plan['scenes']:
            write_dialogue(scene)
            ensemble=[n for n in cast if n in scene['cast']] or cast[:1]
            settled=None
            for local,(roles,cue) in enumerate(coverage(ensemble,scene['dialogue'])):
                provider='mitsuba' if local==0 else selected
                folder=out/('shot-%03d'%len(prepared));folder.mkdir()
                speaker=cast.index(cue['speaker']) if cue else None
                frames,pcm,lines=speak(cue,speaker,folder,scene.get("designs",{}).get(cue["speaker"]) if cue else None)
                audio.writeframesraw(pcm)
                film,settled=build_set(scene,provider,folder,settled)
                if local==0:
                    req(settled['position'][1]<.25,'Bullet bench did not settle.')
                    used.add('Bullet')
                doc=json.loads(json.dumps(build_shot(scene,roles,cast,speaker,frames,lines,shape,film,local<math.ceil(len(ensemble)/2))))
                validate(film,doc['shots'],doc['duration']);film_binding.validate(doc)
                clip=dict(id=folder.name,name=doc['shots'][0]['name'],scene=doc,inFrame=0,outFrame=frames)
                encoded=json.dumps(clip,allow_nan=False,separators=(',',':'))
                (folder/'source.json').write_text(encoded)
                clip_bytes+=len(encoded)
                req(total+frames<=86400 and clip_bytes<95000000,'Split the episode into smaller productions.')
                prepared.append(dict(folder=folder,frames=frames,provider=provider,roles=len(roles),
                                     speaker=cue['speaker'] if cue else None,start=total))
                total+=frames
                print(json.dumps(dict(frame=len(prepared),frames=count,phase='prepared')),flush=True)
    from film.episode_finish import prepare_bookends
    bookends=prepare_bookends(plan,out)
    req(total+sum(b['frames'] for b in bookends.values())<=86400,'Episode exceeds one hour including credits.')
    admission=admit(out,episode_scratch([(item['frames'],step) for item in prepared],selected)+len(bookends)*128*1024**2)
    total=0
    for entry in prepared:
        folder=entry['folder'];frames=entry['frames'];provider=entry['provider']
        clip=json.loads((folder/'source.json').read_text());doc=clip['scene']
        cut['clips'].append(clip)
        print(json.dumps(dict(frame=len(shots)+1,frames=count,phase=provider,
                              poses=math.ceil(frames/step),samples=samples)),flush=True)
        result=native_worker.render(doc,folder,1920,1080,samples,'clip',publish=False,step=step)
        req((result['width'],result['height'])==(1920,1080) and result['frames']==math.ceil(frames/step) and result['skinnedCharacters']==entry['roles'],'Incomplete character render.')
        used.add('Ozz Animation')
        if provider=='mitsuba':
            req(result.get('denoiser')=='OIDN' and result.get('openvdb',{}).get('roundTrip'),'Missing denoise or volume result.')
            used.update(['Mitsuba','OIDN','OpenVDB','OpenColorIO','OpenImageIO','OpenEXR'])
            for name in ('materials.mtlx','atmosphere.vdb','master.exr','preview.png'):
                if not (out/name).exists():shutil.copyfile(folder/name,out/name)
        else:
            req(result.get('denoiser')=='OIDN','Missing Cycles denoise result.')
            used.add('Cycles' if provider in ('cycles-host','cycles-core') else 'Cycles Standalone')
        req((folder/'materials.mtlx').stat().st_size>0,'Missing MaterialX graph.')
        used.add('MaterialX')
        for i in range(frames):
            os.link(folder/('frame-%04d.png'%(i//step)),out/('frame-%06d.png'%(total+i)))
        item=otio.schema.Clip(name=clip['name'],source_range=otio.opentime.TimeRange(
            otio.opentime.RationalTime(total,FPS),otio.opentime.RationalTime(frames,FPS)))
        item.media_reference=otio.schema.ExternalReference(target_url='master.mp4')
        track.append(item)
        shots.append(dict(shot=folder.name,start=total,renderer=result['renderer'],frames=frames,
            speaker=entry['speaker'],volume=result.get('openvdb'),denoiser=result.get('denoiser')))
        total+=frames
    if plan.get('bookends') or samples<=4:
        from film.episode_finish import finish
        total=finish(plan,cut,shots,out,timeline,total,prepared=bookends)
    (out/'episode.ltkcut').write_text(json.dumps(cut,allow_nan=False,separators=(',',':')))
    otio.adapters.write_to_file(timeline,str(out/'timeline.otio'))
    req(otio.adapters.read_from_file(str(out/'timeline.otio')).duration().value==total,'Timeline mismatch.')
    used.add('OpenTimelineIO')
    required=set(ENGINES)-({'Cycles'} if selected=='cycles' else {'Cycles Standalone'})
    req(used==required,'Incomplete selected engine execution.')
    subprocess.run(['ffmpeg','-v','error','-nostdin','-framerate','24','-i',str(out/'frame-%06d.png'),
        '-i',str(out/'mix.wav'),'-vf','hqdn3d=3:2:3:2','-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-c:a','aac','-ar','48000','-ac','2','-movflags','+faststart',str(out/'master.mp4')],check=True)
    subprocess.run(['ffmpeg','-v','error','-xerror','-i',str(out/'master.mp4'),'-map','0:v','-map','0:a','-f','null','-'],check=True)
    from film.lpi_media import inspect_media
    delivery=inspect_media(out/'master.mp4',total,1920,1080,True)
    # Release intermediate images and pose arrays only after decoding the master.
    for i in range(total):
        (out/('frame-%06d.png'%i)).unlink()
    for shot in shots:
        shutil.rmtree(out/shot['shot'])
    (out/'mix.wav').unlink()
    return dict(title=plan['title'],renderer=selected,admission=admission,delivery=delivery,engines=sorted(used),width=1920,height=1080,samples=samples,animationFPS=24//step,geometry=shape[2],shots=shots,frames=total,fps=FPS)
