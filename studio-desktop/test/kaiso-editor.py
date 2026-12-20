"""Exercise completions and source editing with the live LOM registry."""
import json
import subprocess
import lom
from lom_procedure import Parser, source_code, MESSAGES
from nevaeh_director import veranda_programs

methods=lom.act(dict(action='kaisoHelp'))['methods']
assert methods.keys()==MESSAGES.keys()
for name,source in veranda_programs(dict(id='study',head='revision')):
    graph=Parser(source).parse()
    assert source_code(graph)==source and 'func ' in source and 'look in' in source
    assert graph['nodes'][2]['params']=={'style':name}
    case=next(k for k,v in methods['productionStyle']['enums']['style'].items() if v==name)
    assignment="look.style = ."+case
    assert assignment in source
    assert Parser(source.replace("."+case,json.dumps(name))).parse()==graph
    for invalid in ['look.style = .dance','look.style = .unknown','look.style = "a" look.style = "b"', 'other.style = "a"', 'look.style = run()']:
        try:Parser(source.replace(assignment,invalid)).parse()
        except ValueError:pass
        else:raise AssertionError(invalid)

subprocess.run(['node','--input-type=module','-e',"""
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {suggestions} from './web/kaiso-help.mjs';
const methods=JSON.parse(fs.readFileSync(0));
const suggest=s=>suggestions(s,s.length,methods).items.map(x=>x.label);
assert.deepEqual(suggest('LOM.pr'),['project']);
assert.deepEqual(suggest('original.productionS'),['productionStyle']);
assert.deepEqual(suggest('original.camera(focal'),['focal_length']);
assert(!suggest('original.camera(focal_length: 85, ').includes('focal_length'));
assert.deepEqual(suggest('scene.productionStyle { look in look.st'),['style']);
assert.deepEqual(suggest('scene.productionStyle { look in look.style = "ma'),['mas_night']);
assert.deepEqual(suggest('scene.veranda(arrangement: "at'),['atmospheric']);
assert.deepEqual(suggest('let scene = original.camera()\\nreturn sc'),['scene']);
assert.deepEqual(suggest('scene.productionStyle { look in look.style = .is'),['islandDawn']);
assert.deepEqual(suggest('scene.productionStyle(style: .bl'),['blueHour']);
assert.deepEqual(suggest('scene.musicStyle(style: .da'),['dance']);
assert.equal(methods.camera.fields.focal_length.unit,'mm');
"""],input=json.dumps(methods).encode(),check=True)
print('Kaiso method signatures, closures, completion, help and invalid source checks passed.')
