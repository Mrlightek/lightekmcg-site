"""Original silent story beat through the existing LOM scene and native render job."""
from pathlib import Path
from copy import deepcopy
import json,sys,time,numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom,film_scene
from film.human_author import build
from film.contact_ik import planted
from film.rig_runtime import world_poses,joint_position,axq

def produce(source,out):
    d=json.loads(Path(source).read_text());out=Path(out);out.mkdir(exist_ok=True,parents=True)
    d['title']='The Island That Dreamed — Morning Promise';d['scene']='Morning Promise';d['duration']=4
    o,cloth=build(1);o['name']='Granny · Morning Promise';o['filmCloth']=cloth
    d['stage3d']['objects']=[o]
    rig=o['rig'];names={n['name']:i for i,n in enumerate(rig['nodes'])}
    ts=[0,.6,1.25,2.0,2.8,3.4,4.]
    def channel(n,values,axis):return {'node':names[n],'path':'rotation','mode':'LINEAR','times':ts,'values':[list(map(float,axq(axis,a))) for a in values]}
    rig['clips'].append({'name':'Morning Promise · source acting','channels':[
      channel('head',[-16,-15,-8,1,8,11,12],[0,1,0]),
      channel('neck03',[4,3,1,-1,-2,-2,-1],[1,0,0]),
      channel('spine01',[0,-3,-2,0,3,3,2],[0,1,0]),
      channel('upperarm01.L',[32]*7,[0,0,-1]),channel('upperarm01.R',[32]*7,[0,0,1]),
      channel('lowerarm01.L',[0,0,-15,-30,-18,-8,0],[1,0,0]),
      channel('lowerarm01.R',[0]*7,[1,0,0]),
      channel('root',[0,0,-.4,0,.4,.4,.4],[0,0,1]) ]})
    o['clip']=len(rig['clips'])-1
    o['filmExpressions']={'eye-left-closure':[{'time':t,'value':v} for t,v in [(0,0),(.58,0),(.74,.96),(.94,0),(2.1,0),(2.28,.8),(2.43,0),(4,0)]],
      'eye-right-closure':[{'time':t,'value':v} for t,v in [(0,0),(.58,0),(.74,.96),(.94,0),(2.1,0),(2.28,.8),(2.43,0),(4,0)]],
      'mouth-corner-puller':[{'time':t,'value':v} for t,v in [(0,.07),(1.2,.05),(2.2,.38),(3,.55),(4,.44)]],
      'eyebrows-left-inner-up':[{'time':t,'value':v} for t,v in [(0,.08),(.9,.25),(2.3,.15),(4,.02)]],
      'eyebrows-right-inner-up':[{'time':t,'value':v} for t,v in [(0,.08),(.9,.20),(2.3,.15),(4,.02)]]}
    _,contact=planted(o,d['duration']);contact['name']='One steady breath';contact['maxRootShift']=.09;contact['maxCorrection']=85;contact['joints']=[n for n in contact['joints'] if not n.startswith(('spine','clavicle'))]
    w=world_poses(o,0)
    left=joint_position(o,w,names['wrist.L'],0).tolist();right=joint_position(o,w,names['wrist.R'],0).tolist()
    contact['targets'] += [{'joint':'wrist.L','weight':2,'keys':[{'time':t,'position':p} for t,p in [(0,left),(.65,left),(1.5,[.16,1.10,.28]),(2.1,[.13,1.17,.245]),(2.9,[.13,1.17,.245]),(4,[.18,1.04,.25])]]},
    {'joint':'wrist.R','weight':2,'keys':[{'time':t,'position':p} for t,p in [(0,right),(1.4,[-.22,.95,.27]),(2.8,[-.22,.95,.27]),(4,right)]]}]
    s=d['filmScene'];s.pop('score',None);s['filmAssets']=[x for x in s['filmAssets'] if x['id']!='score']
    s['filmAtmosphere']={'id':'atmosphere','center':[0,1.6,-2.0],'size':[12,3.2,5.5],'color':[1,.88,.7],'density':.028,'anisotropy':.3,'field':{'seed':37,'resolution':48,'variation':.72}}
    s['filmMaterials']=[{'id':'floor','name':'Weathered veranda boards','color':[.24,.14,.075],'roughness':.72,'metalness':0,'texture':'stone','repeat':4},{'id':'trim','name':'Weathered painted cedar','color':[.16,.26,.22],'roughness':.72,'metalness':0},{'id':'rail','name':'Warm timber','color':[.29,.16,.075],'roughness':.65,'metalness':0}]
    s['filmObjects']=[]
    def box(id,mat,position,size):s['filmObjects'].append({'id':id,'name':id.replace('-',' '),'shape':'cube','material':mat,'position':position,'size':size,'rotation':[0,0,0]})
    for i in range(15):box('floorboard-'+str(i),'floor',[(i-7)*.255,-.055,-.8],[.248,.105,5.1])
    for x in [-1.6,1.6]:box('post-'+str(x).replace('-','m').replace('.','p'),'trim',[x,1.35,-.75],[.17,2.7,.17])
    box('lintel','trim',[0,2.48,-.75],[3.4,.24,.23]);box('toprail','rail',[0,.89,-.82],[3.3,.1,.14]);box('bottomrail','trim',[0,.16,-.82],[3.3,.1,.14])
    for i in range(13):box('baluster-'+str(i),'trim',[(i-6)*.25,.52,-.82],[.055,.65,.075])
    s['filmLights']=[{'id':'key','name':'Warm sunrise','position':[2.4,2.9,1.8],'target':[0,1.15,0],'color':[1,.78,.58],'power':7.5,'size':1.4},
      {'id':'fill','name':'Soft veranda bounce','position':[-1.5,1.8,2.3],'target':[0,1.4,0],'color':[.69,.82,1],'power':3.2,'size':2},
      {'id':'rim','name':'Morning edge','position':[-2.2,2.6,-1.5],'target':[0,1.45,0],'color':[1,.68,.32],'power':7,'size':.6}]
    s['filmGrade']['exposure']=.25;s['filmEnvironment']['strength']=.66
    shot=d['shots'][0];shot['name']='Veranda · morning promise';shot['focal']=54;shot['camera3d']={'azimuth':13,'distance':2.75,'elevation':0,'targetX':.01,'targetY':1.22,'targetZ':.03,'travelX':-.17,'travelZ':-.12,'aperture':5.6}
    d['lines']=[];d['music']=False;d['scoreClips']=[];d['scoreNotes']=[]
    e=lom.Engine(out/'Granny-Morning-Promise.sqlite3');record=e.action({'action':'import','document':d})['project']
    j=lambda v:json.dumps(v,separators=(',',':'))
    program='workflow MorningPromise {\n let source = [LOM project: '+j({'project':record['id'],'commit':record['head']})+'];\n let scene = [source film: {"shot":"master"}];\n let motion = [scene contact: '+j({'object':'granny','contact':contact})+'];\n let output = [motion output: {"title":"The Island That Dreamed — Morning Promise"}];\n return output;\n}'
    request={'project':record['id'],'revision':record['revision'],'mode':'new','program':program}
    preview=e.action({'action':'previewProgram',**request})
    result=e.action({'action':'applyProgram',**request,'receipt':preview['receipt']})
    (out/'Granny-Morning-Promise.ltkstudio').write_text(json.dumps(result['document']));(out/'Granny-Morning-Promise.ltk').write_text(result['program'])
    rec=result['project'];r=result['document']['stage3d']['objects'][0]['filmContact']['receipt'];print('CONTACT',r,flush=True)
    (out/'source-receipt.json').write_text(json.dumps({'project':rec,'trace':result['trace'],'contact':r},indent=2))
    return e,rec
if __name__=='__main__':
    e,rec=produce(sys.argv[1],sys.argv[2])
    mode=sys.argv[3] if len(sys.argv)>3 else 'clip'
    r=e.action({'action':'filmStart','project':rec['id'],'revision':rec['revision'],'mode':mode,'quality':sys.argv[4] if len(sys.argv)>4 else 'review'});print(r,flush=True)
    while r['status']=='rendering':
        time.sleep(4);r=e.action({'action':'filmJob','job':r['job']});print(r.get('progress',r['status']),flush=True)
    (Path(sys.argv[2])/'completion.json').write_text(json.dumps(r,indent=2));print(r,flush=True)
