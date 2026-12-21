"""Repeatable lessons and typed production recipes using the Studio contracts."""
import json,re
from lom_multimedia import TYPES,apply,validate,params
from film.looks import check

CROWN=dict(seed=274,key=.91,rim=.90,curl=1,gold='#d19a48',skin='#713724',lip='#763630')
def portrait(controls):
    offsets={name+axis for name in ('nose','brows','lids','mouth','coils','braids','diadem','regalia') for axis in ('X','Y','Size')}
    check(isinstance(controls,dict) and controls.keys()<=CROWN.keys()|offsets,'Unknown portrait control')
    values={**CROWN,**controls}
    for name,default in CROWN.items():
        v=values[name]
        if isinstance(default,str):
            check(type(v) is str and re.fullmatch('#[A-Fa-f0-9]{6}',v),'Choose a six digit colour')
        elif name=='seed':
            check(type(v) is int and 0<=v<=2147483647,'Invalid seed')
        else:
            lo,hi=(.65,1.4) if name=='curl' else (0,1)
            check(type(v) in (int,float) and lo<=v<=hi,'Out of range '+name)
    for k in controls.keys() & offsets:
        lo,hi=(.8,1.2) if k.endswith('Size') else (-8,8)
        check(type(controls[k]) in (int,float) and lo<=controls[k]<=hi,'Invalid layer adjustment')
    return values

def new_plan():
    return dict(format='lightek.studio',version=1,duration=12,shots=[dict(id='picture',focal=50)],
                stage3d=dict(objects=[dict(id='actor',rig=True)]))

def compile_steps(steps):
    check(type(steps) is list and 0<len(steps)<=64,'Choose 1–64 tools')
    plan=new_plan()
    for i,step in enumerate(steps):
        check(type(step) is dict and set(step)=={'kind','values'} and type(step['kind']) is str
              and step['kind'] in TYPES and type(step['values']) is dict,'Invalid production step')
        kind=step['kind']
        p=step['values'].copy()
        if TYPES[kind]['adapter']=='rig':p['bind']='actor'
        # Training is parameter-only. Never synthesize or grant identity rights.
        if kind=='LMMI.GlottalPhonationModel':
            check(p.get('text','…')=='…','Use the voice workspace to perform dialogue')
        if kind=='LMMI.AuthorizedIdentity':
            check(p.get('consentVerified',False) is False,'Consent must come from the authorization service')
        params(kind,p)
        plan=apply(plan,kind,p,'step'+str(i+1))
    if 'lmmi' in plan:validate(plan)
    return plan

def lesson(kind):
    check(kind in TYPES,'Unknown LMMI tool')
    obj=TYPES[kind]
    for key,f in obj['props'].items():
        old=f['default']
        if key=='formantsHz':choices=[[600,*old[1:]]]
        elif f['type']=='enum':choices=[x for x in f['enum'] if x!=old]
        elif type(old) in (float,int):
            change=max(1,abs(old)*.15) if type(old) is float else max(1,int(abs(old)*.1))
            choices=[old+change,old-change,old+.1,old-.1]
        else:continue
        for v in choices:
            try:
                sample=dict(kind=kind,values={key:v})
                compile_steps([sample])
            except (ValueError,TypeError,ImportError,KeyError):continue
            return dict(field=key,start=old,end=v)
    return None

def guide():
    result=[]
    for kind,obj in TYPES.items():
        result.append(dict(kind=kind,selector=obj['selector'],domain=obj['domain'],description=obj['description'],
                           exercise=EXERCISES.get(kind[5:],obj['description']),fields=obj['props'],example=lesson(kind),adapter=obj.get('processor') or obj['adapter']))
    return result

def sample_chain(indices):
    kinds=list(TYPES)
    check(type(indices) is list and 0<len(indices)<=64 and all(type(i) is int and 1<=i<=len(kinds) for i in indices),'Select valid tool numbers')
    steps=[]
    for index in indices:
        kind=kinds[index-1]
        e=lesson(kind)
        steps.append(dict(kind=kind,values={e['field']:e['end']} if e else {}))
    return dict(steps=steps,plan=compile_steps(steps))

EXERCISES={
'Score':'Compare the time for four beats at 100 and 115 BPM. Recheck the first cut after a tempo change.',
'Lens':'Pair this with Shot. Compare a detail shot at 50 and 57.5 mm without moving the camera.',
'Lighting':'Pair the key with a grade. Check the brightest cheek for clipping before increasing the rim.',
'Performance':'Trim the lead-in by one second. Verify the clip still starts inside the 12 second practice scene.',
'Composition':'Move the tonic up one semitone. Match the harmony root before auditioning.',
'Arrangement':'Place a verse after an intro. Keep the start aligned to a bar boundary.',
'GenreModel':'Change the rhythmic style and keep the tempo constant. Listen for differences in accent placement.',
'Note':'Compare MIDI 60 and 66. Check that both fit the instrument zone.',
'Instrument':'Select steelpan. Pair with a Note and check the playable low and high keys.',
'Harmony':'Move the chord root while keeping the melody fixed. Check the interval against the tonic.',
'Sequence':'Pair with Master. Check that frame dimensions are even and verify the frame rate before encoding.',
'Edit':'Move the in point by one frame. Keep it below the exclusive out point.',
'Grade':'Match your input primaries to the source before choosing a delivery space. Recheck skin tones.',
'Shot':'Combine a detail shot with a longer lens. Confirm that the visual emphasis supports the story beat.',
'StoryBeat':'Plan an anticipation beat followed by recognition. Choose a different shot size for the reveal.',
'Caption':'Move the caption start, keep the end later and verify readability with Typography.',
'Rig':'Switch to inverse kinematics for a planted hand. Check the elbow direction at the reach limit.',
'Motion':'Use hold for a pose change. Compare with linear interpolation on the same frame interval.',
'Dynamics':'Increase the substeps and compare contact stability before spending more time per frame.',
'Scene':'Compare normal and multiply on a bright background. Watch for blocked shadows.',
'Typography':'Raise the type size. Inspect line wrapping and safe margins at delivery resolution.',
'Emitter':'Double the emission rate and halve lifetime to hold the approximate live particle count steady.',
'BroadcastGraph':'Plan a switch between protocols. Verify the receiver and a backup path before going live.',
'CreativeIntent':'Change the mood and pair it with a lighting decision. Record the intended emotional response.',
'DependencyRule':'Compare frame and sample updates. Choose sample timing for audio modulation.',
'Experiment':'Lock the seed for a baseline. Change just one input before evaluating the next run.',
'Workspace':'Move from development to preproduction. Check the shot list and owners before scheduling.',
'RenderJob':'Select CPU for compatibility. Benchmark a short frame range before scheduling the entire render.',
'Master':'Choose MP4 and confirm that the video codec, audio codec and output dimensions are compatible.',
'SignalAnalysis':'Match the rate to your recorded source. Compare frequency resolution at the same window length.',
'RoomEnvironment':'Shorten the decay for dialogue clarity. Check whether the end of a phrase masks the next line.',
'GlottalPhonationModel':'Adjust fundamental frequency with vocal tract settings fixed. Keep the practice text silent.',
'VocalTractFilter':'Move the first resonance alone. Keep frequencies ascending and one bandwidth per formant.',
'SingingPerformance':'Compare the base pitch to the melody notes. Mark held vowels before scheduling breaths.',
'AuthorizedIdentity':'Keep consent off in practice. Pitch settings alone cannot authorize an identity.',
'SeparationResult':'Compare phase coherence and inspect a summed mix for cancellation before keeping stems.',
'AudioRestoration':'Lower the declip threshold cautiously. Compare untouched transients at matched loudness.',
'AudioQualityReport':'Compare integrated loudness against a delivery target and check peaks independently.',
'VocalIntelligence':'Increase expression gradually. Compare stressed syllables and listen for abrupt phrase endings.',
'AcousticIntelligence':'Raise the high-pass cutoff and check whether rumble falls without losing vocal body.',
'MusicalIntelligence':'Adjust the bass balance under the vocal. Confirm the kick remains distinct in mono.',
'VisualIntelligence':'Pair camera push with a story beat. Keep the eyes framed through the end of the move.',
'ProductionIntelligence':'Compare the target RMS with a measured mix. Check the peak ceiling separately.'}

# Native Studio worker contracts. Availability always comes from filmInventory.
NATIVE={
    'OpenMesh':('Anatomy inspection','Use a local geometry-only OBJ. Inspect topology before subdivision.','Vertex, edge and face counts'),
    'OpenSubdiv':('Anatomy detail','Inspect the base with OpenMesh, then refine one level. Retain the base UVs and skeleton separately.','Refined vertex and face counts'),
    'Ozz Animation':('Pose blend','Blend paired local translations and unit quaternions. Both poses need the same joint order.','Local transforms'),
    'Bullet':('Contact bake','Use a bounded box, mass and Y-up ground plane. Check the resting position after the drop.','24 Hz motion keys'),
    'OpenImageIO':('Surface preparation','Use alpha-bearing character textures. Inspect edges after unpremultiplication.','Decoded scene textures and image output'),
    'MaterialX':('Surface authoring','Set base color, roughness and metallic response. Validate texture links before rendering.','materials.mtlx'),
    'Mitsuba':('CPU lighting','Set the active camera and lights. Run a still before a short clip. Requires the local LLVM variant.','preview.png and render receipt'),
    'OIDN':('CPU denoise','Filter linear RGB before display conversion. Compare fine hair and thin edges against the raw frame.','Filtered pixels when installed'),
    'OpenColorIO':('Display conversion','Keep linear values for the master. Inspect the display transform on highlight and shadow patches.','Display pixels'),
    'OpenEXR':('Linear master','Inspect the channels and preserve the high dynamic range frame for grading.','master.exr'),
    'OpenTimelineIO':('Editorial interchange','Check the shot start and duration against the picture clock. Keep referenced media beside the timeline.','timeline.otio'),
    'OpenVDB':('Volume preparation','Enable an atmosphere field in the Cycles scene. Check voxel scale and the world-space bounds.','atmosphere.vdb'),
    'Cycles Standalone':('CPU path tracing','Use the Studio standalone worker for a saved scene. Verify its provider in the receipt.','Standalone render and receipt'),
    'Cycles':('Optional hosted path tracing','Only available with a configured local host. Do not treat its presence as a standalone installation.','Hosted render and receipt')
}

def native_exercise(engines,tool,amount):
    import film_jobs,subprocess
    check(type(tool) is int and 1<=tool<=len(NATIVE),'Choose a registered film tool')
    check(type(amount) in (float,int) and 0<=amount<=1,'Use an amount from zero to one')
    name=list(NATIVE)[tool-1]
    route,method,output=NATIVE[name]
    result=dict(engine=name,route=route,method=method,output=output)
    if engines.get(name,{}).get('status')!='available':
        return dict(result,status='unavailable')
    if name in ('OpenMesh','OpenSubdiv'):
        data=dict(operation='mesh',level=int(name=='OpenSubdiv'))
    elif name=='Ozz Animation':
        data=dict(operation='blend',a=[[0,0,0,0,0,0,1]],b=[[0,1,0,0,0,0,1]],weight=amount)
    elif name=='Bullet':
        data=dict(operation='physics',object=dict(shape='cube',size=[1,1,1],position=[0,2,0],rotation=[0,0,0]),duration=2,mass=.1+amount*4)
    else:
        return dict(result,status='requiresFilmScene',operation='filmStart')
    try:
        sample=film_jobs.run_native(data)
        sample.pop('derived',None)
        return dict(result,status='evaluated',sample=sample)
    except (ValueError,OSError,subprocess.TimeoutExpired):
        return dict(result,status='runtimeError')

def scene_recipe(engine,request):
    """Evaluate against a pinned source. Only the existing receipt gate may create a copy."""
    import lom_procedure
    steps=request.get('steps')
    check(type(steps) is list and 1<=len(steps)<=62 and len(json.dumps(steps))<60000,'Choose 1–62 production steps')
    compile_steps(steps)
    with engine.connect() as db:
        row=engine.project(db,request.get('project'))
        engine.expected(row,request.get('sourceRevision'))
        check(row['kind']=='Studio.Project','Choose a Studio scene')
        nodes=[dict(id='source',type='Project.Source',inputs={},params=dict(project=row['id'],commit=row['head']))]
        for i,step in enumerate(steps):
            p=step['values'].copy()
            if TYPES[step['kind']]['adapter']=='rig':
                p['bind']=request.get('actor')
                check(type(p['bind']) is str and p['bind'],'Enter the stage rig ID for Performance')
            nodes.append(dict(id='step'+str(i+1),type=step['kind'],inputs=dict(project=nodes[-1]['id']),params=p))
        nodes.append(dict(id='result',type='Production.Output',inputs=dict(scene=nodes[-1]['id']),
                          params=dict(title=row['title'][:75]+' · Tool workflow')))
        graph=dict(name='StudioTools',version=lom_procedure.VERSION,nodes=nodes,output='result')
    op='applyGraph' if request['action']=='toolCopy' else 'previewGraph'
    reply=engine.action(dict(action=op,mode='new',project=row['id'],revision=row['revision'],graph=graph,
                             receipt=request.get('receipt')))
    return {k:reply[k] for k in ('program','receipt','project','warnings')}
