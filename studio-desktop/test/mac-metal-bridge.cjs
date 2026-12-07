/* Exercise the macOS editor bridge in Chromium. The Metal device check runs separately in the Mac bundle. */
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,
    args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1500,height:960}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    await page.addInitScript(()=>{
      window.stagePackets=[];
      window.lightekMetalProfile={width:640,height:360,title:'Metal preview',mesh:true};
      window.webkit={messageHandlers:{metalStage:{postMessage(message){
        window.stagePackets.push(message);
        if(message.id)requestAnimationFrame(()=>{
          const acknowledged=message.frame?[...new Set(message.frame.draws.flatMap(draw=>draw.maps).filter(Boolean))]:[];
          window.lightekMetalResult(message.id,true,acknowledged);
        });
      }}}};
    });
    await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18769/');
    const preview=page.locator('#metal-preview');
    await preview.click();
    await page.waitForFunction(()=>window.stagePackets.some(message=>message.type==='frame'));
    const fixture=await page.evaluate(async()=>{
      const {blankProject}=await import('/project.mjs');
      const {blankStage3D,newObject3D}=await import('/stage3d-project.mjs');
      const {reliefMesh,reliefMorph}=await import('/photo-relief.mjs');
      const project=blankProject();
      const world=blankStage3D();
      world.shadows=true;
      world.gobo='window';
      world.precipitation={kind:'snow',amount:20,wind:25,accumulation:55};
      const sign={...newObject3D('sign','sign','Notice'),lettering:'Lightek'};
      const rig={...newObject3D('character','photo','Photo relief'),rig:reliefMesh(1,null,3,3),clip:-1,
        morphWeights:{[reliefMorph]:1}};
      world.objects=[sign,rig];
      project.stage3d=world;
      project.use3D=true;
      return project;
    });
    await page.locator('#project-file').setInputFiles({
      name:'Metal-proof.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))
    });
    await page.waitForFunction(()=>window.stagePackets.some(message=>message.type==='mesh'));
    await page.waitForFunction(()=>document.getElementById('metal-preview').title==='Metal 3D mesh renderer');
    const packet=await page.evaluate(()=>window.stagePackets.find(message=>message.type==='mesh').frame);
    const mesh=Buffer.from(packet.vertices,'base64');
    assert.equal(mesh.length%32,0);
    assert.equal(packet.values.length,36);
    assert.equal(packet.values[22],1);
    assert.equal(packet.draws.length,5);
    assert.ok(packet.draws.some(draw=>draw.values[16]===1&&draw.count===600));
    assert.ok(packet.draws.every(draw=>draw.values.length===20&&draw.start+draw.count<=mesh.length/32));
    assert.equal(Object.keys(packet.textures).length,1);
    assert.equal(Buffer.from(packet.overlay,'base64').subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    await page.locator('#scrub').evaluate(element=>{
      element.value='24';
      element.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await page.waitForFunction(()=>window.stagePackets.filter(message=>message.type==='mesh').length>=2);
    const latest=await page.evaluate(()=>window.stagePackets.filter(message=>message.type==='mesh').slice(-1)[0].frame);
    assert.notEqual(latest.vertices,packet.vertices);
    assert.equal(Object.keys(latest.textures).length,0);
    assert.deepEqual(errors,[]);
    console.log('Verified mesh, camera, weather, overlays, and texture reuse through the macOS bridge contract.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
