"""Compare SQLite starters, Kaiso and storyboard-constructed graphs."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json,subprocess
from lom import Engine
from lom_procedure import Parser

def node(source,data=None):
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',source],input=json.dumps(data).encode()))

with TemporaryDirectory() as tmp:
    engine=Engine(Path(tmp)/'test.db')
    def act(action,**kw):return engine.action(dict(action=action,**kw))
    doc=node("""
import {blankProject} from './web/project.mjs';
import {blankStage3D,newObject3D} from './web/stage3d-project.mjs';
const p=blankProject();p.stage3d=blankStage3D();p.use3D=true;
p.stage3d.objects=[newObject3D('box','prop','Prop')];
console.log(JSON.stringify(p));
""")
    source=act('import',document=doc)['project']
    pin=dict(project=source['id'],commit=source['head'])
    args=dict(project=source['id'],revision=source['revision'])
    recipe=dict(style='blue_hour',groups=['lighting'])
    act('createStarter',name='harbour_evening',params=recipe)
    help=act('kaisoHelp',**args)
    assert help['methods']['productionStyle']['enums']['template']['harbourEvening']=='harbour_evening'
    graph=node("""
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {starter,insertBeforeOutput,mountBoard} from './web/kaiso-board.mjs';
import {suggestions} from './web/kaiso-help.mjs';
const {help,pin,shot}=JSON.parse(fs.readFileSync(0));
const s='original.productionStyle(template: .har';
assert(suggestions(s,s.length,help.methods,help.objects).items.some(i=>i.label==='harbourEvening'));
const g=starter(pin,help,'harbour_evening');
let selected;
globalThis.Option=class{constructor(text,value){this.text=text;this.value=value;}};
const el=(tag,text)=>({tag,text,children:[],style:{},append(...a){this.children.push(...a);},add(a){this.children.push(a);},
replaceChildren(){this.children=[];},setAttribute(){},getContext(){return {clearRect(){},beginPath(){},moveTo(){},bezierCurveTo(){},stroke(){}};}});
const host=el('main');
const board=mountBoard(host,{help,pin,fresh:true,el,btn:(text,click)=>({text,click}),read:()=>g,preview:x=>selected=x});
board.draw(g);
host.children[0].children.find(b=>b.text==='Harbour Evening').click();
assert.deepEqual(selected,g);
const next=insertBeforeOutput(g,help.methods.stageEdit.kind,{category:'shot',bind:shot,focal:72});
board.draw(next);
console.log(JSON.stringify(next));
""",dict(help=help,pin=pin,shot=doc['shots'][0]['id']))
    preview=act('previewGraph',mode='new',graph=graph,**args)
    assert preview['document']['shots'][0]['focal']==72
    assert Parser(preview['program']).parse()==preview['graph']
    code=f'''func Production() {{
      let original = LOM.project(project: "{pin['project']}", commit: "{pin['commit']}")
      let look = original.productionStyle(template: .harbourEvening)
      let step1 = look.stageEdit(category: .shot, bind: "{doc['shots'][0]['id']}", focal: 72)
      let film = step1.output(title: "harbour evening")
      return film
    }}'''
    typed=act('previewProgram',mode='new',program=code,**args)
    assert typed['receipt']==preview['receipt']
    with engine.connect(True) as db:
        db.execute('UPDATE lom_starters SET params=? WHERE name=?',(json.dumps(dict(style='mas_night',groups=['lighting'])),'harbour_evening'))
    assert act('kaisoHelp',**args)['starters']['harbour_evening']['style']=='mas_night'
    assert act('previewProgram',mode='new',program=code,**args)['receipt']!=typed['receipt']
    assert act('previewProgram',mode='new',program=typed['program'],**args)['receipt']==typed['receipt']
    print('SQLite starter, completion, board interaction, lens edit, matching receipts and pinned replay passed.')
