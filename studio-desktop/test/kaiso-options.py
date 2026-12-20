"""All declared choices must resolve identically in source, graphs and the editor."""
import json
import subprocess
import lom_procedure as k

methods=k.language_help()['methods']
total=0
for name,method in methods.items():
    for field,values in method['enums'].items():
        for case,raw in values.items():
            total+=1
            decoded=k.Parser('.'+case).argument_value(name,field)
            assert type(decoded) is type(raw) and decoded==raw
            assert k.Parser(k.literal(name,field,raw)).argument_value(name,field)==raw
            assert k.Parser(json.dumps(raw)).argument_value(name,field)==raw
    for field,spec in method['fields'].items():
        if 'enum' in spec:assert method['choices'][field]==spec['enum']

source='''
func Studio() {
    let original = LOM.project(project: "test", commit: "a")
    let scene = original.scene(fps: .fps24, view_transform: .agX, working_space: .acesCg)
    let light = scene.light(kind: .areaRect, role: .rim, cast_shadow: .true)
    let grade = light.productionStyle { look in
        look.groups = [.environment, .lighting]
        look.recipes = {"environment": .garden, "lighting": .sunrise}
        look.overrides = {"environment":{"weather": .fog}, "lighting":{"shadows":.false}}
    }
    let film = grade.output(title: "Use .rim and .fog")
    return film
}'''
graph=k.Parser(source).parse()
assert k.Parser(k.source_code(graph)).parse()==graph
assert graph['nodes'][1]['params']==dict(fps=24,view_transform='AgX',working_space='ACEScg')
assert graph['nodes'][3]['params']['groups']==['environment','lighting']
assert graph['nodes'][3]['params']['overrides']['lighting']['shadows'] is False
for old,bad in [('.fps24','.bits16'),('.garden','.rim'),('.fog','.unknown'),('.environment,','.rim,'),
                ('"Use .rim and .fog"','.rim')]:
    try:k.Parser(source.replace(old,bad)).parse()
    except ValueError:pass
    else:raise AssertionError(bad)

subprocess.run(['node','--input-type=module','-e',"""
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {suggestions} from './web/kaiso-help.mjs';
const methods=JSON.parse(fs.readFileSync(0));
const choices=s=>suggestions(s,s.length,methods).items.map(i=>i.label);
for(const [method,m] of Object.entries(methods)){
  for(const [key,table] of Object.entries(m.enums)){
    const [arg,...nested]=key.split('.');
    const path=nested.map(k=>'{"'+k+'": ').join('');
    for(const s of ['x.'+method+'('+arg+': '+path+'.','x.'+method+' { v in v.'+arg+' = '+path+'.']){
      assert.deepEqual(choices(s),Object.keys(table),s);
    }
  }
}
assert.deepEqual(choices('x.productionStyle { v in v.groups = [.lighting, .mu'),['music']);
assert.deepEqual(choices('x.retarget(motion: {"channels":[{"mode":.st'),['step']);
assert.deepEqual(choices('x.productionStyle { look in look.recipes = {"lighting":.stage} look.style = .bl'),['blueHour']);
assert.deepEqual(choices('x.output(title: .'),[]);
"""],input=json.dumps(methods).encode(),check=True)
print(f'{total} case mappings verified across {sum(len(m["enums"]) for m in methods.values())} argument paths.')
