const assert=require('node:assert/strict'),{spawnSync}=require('node:child_process'),{createCanvas,Path2D}=require('@napi-rs/canvas');
global.document={createElement:()=>createCanvas(1,1)};global.Path2D=Path2D;
(async()=>{
 const {newHumanGraph,evaluateHumanGraph}=await import('../web/human-character-graph.mjs');
 const {applyCharacterSource,selectedCPUOptions}=await import('../web/chibi-library.mjs');
 const {validateChibiRig}=await import('../web/chibi-rig.mjs');
 const {compileHuman}=await import('../web/human-character-painter.mjs');
 const cat=spawnSync('python3',['-c','import json,lom_character_library as l; print(json.dumps(l.document()))'],{cwd:require('node:path').resolve(__dirname,'..'),maxBuffer:12e6});assert.equal(cat.status,0);
 const doc=JSON.parse(cat.stdout);
 if(process.env.CHIBI_SOURCE_ZIP){
   const raw=spawnSync('python3',['-c','import json,sys,lom_character_library as l; print(json.dumps(l.original_template(open(sys.argv[1],"rb").read())))',process.env.CHIBI_SOURCE_ZIP],{cwd:require('node:path').resolve(__dirname,'..'),maxBuffer:12e6});
   assert.equal(raw.status,0);assert.equal(validateChibiRig(JSON.parse(raw.stdout).data.chibiRig).parts.length,8);
 }
 const entries=doc.resources.map(r=>({...r,lomSource:{project:'test',commit:'test',object:r.id,version:'test'}}));
 const find=key=>entries.find(e=>e.data.key===key);
 const graph=newHumanGraph('adult'),first=compileHuman(graph);
 let next=applyCharacterSource(graph,find('natural_afro'));next=applyCharacterSource(next,find('evening_gown'));next=applyCharacterSource(next,find('deep_brown'));
 const rendered=compileHuman(next);
 assert.notEqual(first.art,rendered.art);assert.equal(evaluateHumanGraph(next).hair.style,'curls');assert.equal(evaluateHumanGraph(next).wardrobe.outfit,'dress');assert.equal(evaluateHumanGraph(next).skin.tone,'#50301f');
 assert.equal(rendered.rig.meta.characterComposition.librarySelections.length,3);
 const only=applyCharacterSource(next,find('silk_press'));assert.deepEqual(evaluateHumanGraph(only),evaluateHumanGraph(next));assert.equal(selectedCPUOptions(only).hair,'silk_press');assert.equal(only.librarySelections.find(r=>r.category==='hair').fidelity,'recipe-only');
 assert.equal(selectedCPUOptions(applyCharacterSource(only,find('matte_gray'))).bg,'matte_gray');
 console.log('Native graph-to-layered rig changed raster art and node values; original CPU recipe retained without false geometry.');
})().catch(e=>{console.error(e);process.exit(1)});
