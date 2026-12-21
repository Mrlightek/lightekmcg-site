const assert=require('node:assert/strict');
const {readFile,writeFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const source=JSON.parse(await readFile(process.env.LTK_MAPLE)),output=process.env.LTK_TEST_OUTPUT;
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,
    args:['--no-sandbox','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1536,height:1080},acceptDownloads:true});
    page.on('dialog',dialog=>dialog.accept());
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const project=await page.evaluate(async scene=>{
      const {defaultCameraAttachment}=await import('/stage3d-cinema.mjs');
      const {newHead,buildHead}=await import('/mesh-head.mjs');
      const {newObject3D,validateStage3D}=await import('/stage3d-project.mjs');
      const {activateModelConfiguration}=await import('/mesh-configurations.mjs');
      const {rebuildConfiguredTracing}=await import('/mesh-trace-automation-editor.mjs');
      const {refreshTraceConstruction}=await import('/mesh-trace-construction.mjs');
      const maple=scene.stage3d.objects[0];
      const medium=refreshTraceConstruction(await activateModelConfiguration(maple.topology,'Medium',rebuildConfiguredTracing),maple.topology);
      const head={...newObject3D('mesh','observing-head','Featureless Head'),
        x:0,y:.17,z:0,rotation:0,width:1,height:1,depth:1,color:'#a2a7aa',
        topology:buildHead({...newHead(),subdivisions:0}),
        blocking:[
          {time:0,location:[0,.17,0],rotation:0},
          {time:2,location:[0,.17,0],rotation:0},
          {time:4,location:[.65,.24,.65],rotation:-18},
          {time:6.6,location:[.2,.25,1.1],rotation:28}
        ]};
      const leaves=[['near-maple','Near maple',-.38,.56,3.15,1],
        ['middle-maple','Middle maple',1.35,.48,6.4,1],
        ['far-maple','Far maple',-4.6,2.2,11.15,.68]].map(([id,name,x,y,z,size])=>({
          ...maple,id,name,x,y,z,width:size,height:size,depth:size,topology:medium
        }));
      scene.title='Object-relative camera · Head and three maples';
      scene.duration=8;
      scene.stage3d=validateStage3D({...scene.stage3d,objects:[head,...leaves],sky:'#303641',floor:'#404851',light:95},8);
      const attach=defaultCameraAttachment(head);
      attach.position[0]=.04;
      attach.rotation=[-1.5,0,0];
      const shot=scene.shots[0],external={distance:11.5,azimuth:122,elevation:13,targetX:0,targetY:.95,targetZ:4.4};
      scene.shots=[
        {...shot,id:'production-opening',name:'Production · head and maples',start:0,camera3d:{...external,attachment:{...attach,enabled:false}}},
        {...shot,id:'mounted-view',name:'Head camera · move and turn',start:1.5,focal:35,camera3d:{...external,attachment:attach}},
        {...shot,id:'production-return',name:'Production · return',start:7,camera3d:{...external,attachment:{...attach,enabled:false}}}
      ];
      return scene;
    },source);
    const load=async data=>{
      await page.locator('#project-file').setInputFiles({name:'Head-camera.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    };
    const go=frame=>page.locator('#scrub').evaluate((element,frame)=>{
      element.value=frame;element.dispatchEvent(new Event('input',{bubbles:true}));
    },frame);
    await load(project);
    await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
    await page.locator('[data-mesh="close"]').click();
    await go(48);
    const hierarchy=page.locator('[data-camera-hierarchy]');
    await hierarchy.locator('[data-camera-object="observing-head"]').getByText('Camera mount').waitFor();
    for(const name of ['near','middle','far']){
      const row=hierarchy.locator('[data-camera-object="'+name+'-maple"]');
      assert.match(await row.textContent(),/\d+\.\d+ m · \d+ px ·/);
    }
    await go(158);
    await page.waitForFunction(()=>document.querySelector('[data-camera-object="far-maple"]').textContent.includes('Outside camera frame'));
    await page.locator('[data-tab="Camera"]').first().click();
    await go(0);
    const mode=page.locator('[data-field="3d-camera-viewpoint"]');
    assert.equal(await mode.inputValue(),'production');
    await mode.selectOption('attached');
    assert.equal(await page.locator('[data-field="3d-camera-mountParent"]').inputValue(),'observing-head');
    const localX=page.locator('[data-field="3d-camera-mountX"]');
    await localX.fill('.12');await localX.press('Tab');
    await mode.selectOption('production');await mode.selectOption('attached');
    assert.equal(Number(await localX.inputValue()),.12);
    const fov=page.locator('[data-camera-fov]');
    await fov.getByText(/horizontal/).waitFor();
    await load(project);
    await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
    await page.locator('[data-mesh="close"]').click();
    await go(48);
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-camera-object]')).filter(row=>
      row.textContent.includes(' m · ')&&!row.textContent.includes('preparing')).length===3);
    if(output)await page.screenshot({path:join(output,'head-camera-hierarchy.png')});

    const checks=await page.evaluate(async scene=>{
      const {cameraView}=await import('/scene.mjs');
      const {cameraStageProjection}=await import('/stage3d-cinema.mjs');
      const {observeCameraStage,prepareCameraDetail}=await import('/model-camera-detail.mjs');
      const {nativeMeshFrame}=await import('/metal-mesh.mjs');
      const {renderStage3D}=await import('/stage3d-render.mjs');
      const stage=scene.stage3d,states=[];
      const copy=document.createElement('canvas');copy.width=1280;copy.height=720;
      const ctx=copy.getContext('2d');
      for(const time of [.5,2,4,6.6,7.5]){
        const view=cameraView(scene,time),projection=cameraStageProjection(view.shot.camera3d,view,stage);
        await prepareCameraDetail(stage,view);
        const observation=observeCameraStage(stage,view);
        const packet=nativeMeshFrame(stage,view);
        ctx.clearRect(0,0,1280,720);
        ctx.drawImage(renderStage3D(stage,view,1280,720),0,0);
        states.push({time,origin:projection.origin,forward:projection.forward,head:projection.attachmentObject,
          observation,drawCount:packet.draws.length,png:copy.toDataURL().split(',')[1]});
      }
      return states;
    },project);
    const opening=checks[0],before=checks[1],moved=checks[2],turned=checks[3],ending=checks[4];
    assert.equal(before.observation.observations.filter(row=>row.visible).length,3);
    assert.equal(new Set(before.observation.observations.filter(row=>row.visible).map(row=>row.active)).size,3);
    assert.ok(before.drawCount<opening.drawCount&&before.drawCount<ending.drawCount);
    assert.notDeepEqual(before.origin,moved.origin);
    assert.notDeepEqual(moved.forward,turned.forward);
    assert.equal(turned.observation.observations.find(row=>row.id==='far-maple').visible,false);
    assert.deepEqual(opening.origin,ending.origin);
    assert.equal(before.head,'observing-head');
    assert.equal(ending.head,undefined);
    assert.deepEqual(errors,[]);
    for(const [i,{png,...row}] of checks.entries()){
      if(output)await writeFile(join(output,'head-camera-'+i+'.png'),Buffer.from(png,'base64'));
      console.log(row);
    }
    if(output){
      await writeFile(join(output,'Lightek-Head-Camera.ltkstudio'),JSON.stringify(project));
      await writeFile(join(output,'observations.json'),JSON.stringify(checks.map(({png,...row})=>row),null,2));
    }
    console.log('Object-relative camera, hierarchy readout, three maple LODs, edited offset and production return passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
