"""Granny through all LMMI processors via public Kaiso, inspector and SQLite paths."""
import json,sys,tempfile,subprocess
from pathlib import Path
from lom import Engine
from lom_multimedia import TYPES
from production_shelf import VERANDA

def run(folder):
    engine=Engine(folder/'review.sqlite')
    original=engine.action(dict(action='openOriginal',id=next(k for k,v in VERANDA.items() if v=='motion_links')))['project']
    def call(action,**kwargs):
        return engine.action(dict(action=action,project=original['id'],revision=original['revision'],**kwargs))
    spec={
        'Score':dict(music='enabled',bpm=92,musicGain=.34),
        'Lighting':dict(keyAzimuth=-45,rimGain=38),
        'Performance':dict(bind='granny',clipRate=.9),
        'Lens':dict(),
        'GenreModel':dict(genre='calypso',humanize=9),
        'Composition':dict(genreModelId='genreModel',tonic='C',swing=.57),
        'Instrument':dict(engine='steelpan'),
        'Arrangement':dict(section='verse',bars=3,compositionId='composition',energy=.72),
        'Harmony':dict(quality='major7',compositionId='composition',root=48),
        'Note':dict(instrumentId='instrument',compositionId='composition',pitch=79,velocity=108,durationTicks=830,startTick=960),
        'Sequence':dict(width=960,height=540),
        'Edit':dict(inFrame=6,outFrame=126,startFrame=6,speed=1,sequenceId='sequence'),
        'CreativeIntent':dict(mood='joyful',confidence=.9),
        'StoryBeat':dict(start=1,duration=4,intent='recognition',creativeIntentId='creativeIntent'),
        'Shot':dict(movement='dolly',storyBeatId='storyBeat',aperture=8,focusDistance=11),
        'Grade':dict(exposure=-.08,saturation=.96,contrast=1.04),
        'Rig':dict(joint='Head',yaw=8,influence=.7),
        'Motion':dict(duration=5,easeIn=2,easeOut=2,rigId='rig',interpolation='cubic'),
        'DependencyRule':dict(source='beat',destination='rimGain',scale=15,smoothing=60),
        'Scene':dict(opacity=.08,color='teal',blend='screen',alpha='opaque'),
        'Caption':dict(text='Oh, I know that tune. Come nah, darling. Dance with me.',start=.4,end=5.35,sequenceId='sequence'),
        'Typography':dict(text='A Familiar Tune',sceneId='scene',size=34,weight=700),
        'Dynamics':dict(gravity=1.5,friction=.4,restitution=.68),
        'Emitter':dict(shape='box',rate=6,speed=4,lifetime=2.5,sceneId='scene'),
        'BroadcastGraph':dict(latency=40,buffer=50,outageStart=5.5,outageDuration=.24,failover='hotStandby'),
        'Experiment':dict(metric='rmse',reference=.45),
        'Workspace':dict(budget=600,currency='TTD',priority=7,review='draft'),
        'RenderJob':dict(workers=2,memory=1024,tile=128),
        'SignalAnalysis':dict(rmsDbfs=-18),
        'RoomEnvironment':dict(rt60S=.24,drrDb=19,freqResponseCurve=[0,-1,0]),
        'GlottalPhonationModel':dict(accent='trinidadElder',actorId='granny',emotion='warm',text='Oh, I know that tune. Come nah, darling. Dance with me.',start=.32,pace=154,f0Hz=154,roughnessNorm=.12,vocalWeightNorm=.68),
        'VocalTractFilter':dict(formantsHz=[520,1470,2490,3550]),
        'SingingPerformance':dict(vibratoDepthCents=32),
        'AuthorizedIdentity':dict(),
        'SeparationResult':dict(timeFreqMask=[1,1,.92,.8]),
        'AudioRestoration':dict(declipThreshold=.94),
        'AudioQualityReport':dict(loudnessLufs=-18),
        'VocalIntelligence':dict(expression=0.45,melody=[55,52,55,57,55,52,55,52,50,52,50,48]),
        'AcousticIntelligence':dict(highPass=75,noiseReduction=.3),
        'MusicalIntelligence':dict(bass=0.48,percussion=.42),
        'VisualIntelligence':dict(push=0.07,followThrough=.7),
        'ProductionIntelligence':dict(targetRms=-19,levelMode='loudness',targetLufs=-18),
        'Master':dict(sequenceId='sequence',bitrate=3200)}
    assert set(TYPES)=={'LMMI.'+name for name in spec}
    nodes=[dict(id='base',type='Project.Source',params=dict(project=original['id'],commit=original['head']),inputs={})]
    for kind,params in spec.items():
        nodes.append(dict(id=kind[0].lower()+kind[1:],type='LMMI.'+kind,params=params,inputs=dict(project=nodes[-1]['id'])))
    nodes.append(dict(id='film',type='Production.Output',params=dict(title='A Familiar Tune · Veranda performance'),inputs=dict(scene=nodes[-1]['id'])))
    graph=dict(version=1,name='GrannyProduction',nodes=nodes,output='film')
    help=call('kaisoHelp')
    subprocess.run(['node','test/board-parity.mjs'],input=json.dumps(dict(help=help,graph=graph,graphs=[graph])).encode(),check=True)
    source=call('syncKaiso',graph=graph)['program']
    assert call('syncKaiso',program=source)['graph']==graph
    assert source==Path('schemas/granny-veranda-mix.kaiso').read_text().replace('@revision@',original['head'])
    (folder/'Granny.kaiso').write_text(source)
    preview=call('previewProgram',mode='new',program=source)
    saved=call('applyProgram',mode='new',program=source,receipt=preview['receipt'])['project']
    doc=engine.action(dict(action='open',project=saved['id']))['document']
    assert len(doc['lmmi']['specifications'])==39 and saved['id']!=original['id']
    (folder/'input.json').write_text(json.dumps(doc))
    (folder/'job.json').write_text(json.dumps(dict(mode='clip',time=2)))
    print('All 43 operations round-tripped and reopened',flush=True)

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as temp:
        run(Path(sys.argv[1] if len(sys.argv)>1 else temp))
