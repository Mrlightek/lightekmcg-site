const assert=require('node:assert/strict');
const {readFile,writeFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const source=JSON.parse(await readFile(process.env.LTK_MAPLE));
  const output=process.env.LTK_TEST_OUTPUT;
  const project=structuredClone(source);
  const object=project.stage3d.objects[0];
  project.title='Maple Leaf · Camera Detail';
  project.duration=8;
  const camera=(distance)=>({distance,azimuth:11,elevation:10,targetX:0,targetY:.55,targetZ:.04});
  const shots=[['Wide',16],['Medium',8],['Close-up',4],['Extreme close-up',2.15],['Dolly across detail bands',3.65]];
  project.shots=shots.map(([name,distance],i)=>({...source.shots[0],id:'maple-camera-'+i,name,start:i,
    camera3d:camera(distance),...(i===4?{move:'push',moveAmount:25}:{})}));
  project.stage3d={...project.stage3d,sky:'#242e35',floor:'#394247',light:86};
  assert.equal(project.stage3d.objects.length,1);
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,
    args:['--no-sandbox','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1510,height:1080},acceptDownloads:true});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    page.on('dialog',dialog=>dialog.accept());
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const load=async data=>{
      await page.locator('#project-file').setInputFiles({name:'Maple-camera.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    };
    await load(project);
    await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
    await page.locator('[data-mesh="close"]').click();
    const mode=page.locator('[data-field="3d-detail-mode"]');
    await mode.selectOption('camera');
    await page.waitForFunction(()=>/^Low ·/.test(document.querySelector('[data-camera-detail-status]')?.textContent));
    const go=async(frame,name)=>{
      await page.locator('#scrub').evaluate((element,frame)=>{
        element.value=frame;element.dispatchEvent(new Event('input',{bubbles:true}));
      },frame);
      await page.waitForFunction(name=>document.querySelector('[data-camera-detail-status]')?.textContent.startsWith(name+' ·'),name);
    };
    const save=async()=>{
      const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
      return JSON.parse(await readFile(await download.path()));
    };
    const saved=await save();
    assert.equal(saved.stage3d.objects[0].cameraDetail.mode,'camera');
    assert.deepEqual(saved.stage3d.objects[0].topology,object.topology);
    for(const [frame,name] of [[24,'Medium'],[48,'High'],[72,'High vein region'],[96,'High'],[189,'High vein region']])
      await go(frame,name);
    await page.locator('[data-field="3d-detail-pin"]').selectOption('region');
    await go(0,'Low');
    assert.match(await page.locator('[data-camera-detail-status]').textContent(),/region pinned/);
    await page.locator('[data-field="3d-detail-pin"]').selectOption('object');
    await go(0,'High');
    await mode.selectOption('manual');
    await page.locator('[data-field="3d-detail-manual"]').selectOption('Low');
    await page.waitForFunction(()=>document.querySelector('[data-camera-detail-status]')?.textContent==='Low');
    await load(saved);
    await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
    await page.locator('[data-mesh="close"]').click();
    await go(0,'Low');

    const checks=await page.evaluate(async project=>{
      const {cameraView}=await import('/scene.mjs');
      const {cameraDetailRequests,modelAtCameraDetail,planModelCameraDetail,prepareCameraDetail}=await import('/model-camera-detail.mjs');
      const {nativeMeshFrame}=await import('/metal-mesh.mjs');
      const {renderStage3D}=await import('/stage3d-render.mjs');
      const {traceSurfaceMapping}=await import('/mesh-trace-surface.mjs');
      const stage=structuredClone(project.stage3d),object=stage.objects[0];
      const authored=JSON.stringify(object.topology);
      const pictures=[],metrics=[];
      const copy=document.createElement('canvas');
      copy.width=1280;copy.height=720;
      const ctx=copy.getContext('2d',{willReadFrequently:true});
      const render=(stage,view)=>{
        const started=performance.now();
        const frame=renderStage3D(stage,view,1280,720);
        ctx.clearRect(0,0,1280,720);ctx.drawImage(frame,0,0);
        const data=ctx.getImageData(0,0,1280,720).data;
        return {data,ms:performance.now()-started};
      };
      for(let at=0;at<4;at++){
        const view=cameraView(project,at),plan=planModelCameraDetail(stage,object,view);
        const start=performance.now(),[request]=cameraDetailRequests(stage,view);
        if(request!==cameraDetailRequests(stage,view)[0])throw new Error('Duplicate configuration build triggered.');
        await prepareCameraDetail(stage,view);
        const buildMs=performance.now()-start;
        const topology=modelAtCameraDetail(stage,object,view).topology;
        if(topology!==modelAtCameraDetail(stage,object,view).topology||cameraDetailRequests(stage,view).length)
          throw new Error('Configuration was not reused.');
        const packet=nativeMeshFrame(stage,view),draw=packet.draws.at(-1);
        const map=traceSurfaceMapping(topology),original=traceSurfaceMapping(object.topology);
        const drawing=sheet=>sheet.layers.find(layer=>layer.kind==='outline').paths.filter(path=>!path.generated);
        if(map.sheet.layers[0].image!==original.sheet.layers[0].image||
          JSON.stringify(drawing(map.sheet))!==JSON.stringify(drawing(original.sheet))||
          topology.construction.params.width!==object.topology.construction.params.width||
          map.style.detailColor!==original.style.detailColor)throw new Error('Camera detail changed authored artwork or dimensions.');
        const names=draw.maps.filter(Boolean);
        const embedded=[...new Set(names)].reduce((sum,key)=>{
          const png=atob(packet.textures[key]),dimension=offset=>[...png.slice(offset,offset+4)].reduce((n,c)=>n*256+c.charCodeAt(0),0);
          return sum+dimension(16)*dimension(20)*4;
        },0);
        render(stage,view);
        const runs=Array.from({length:5},()=>render(stage,view).ms).sort((a,b)=>a-b);
        pictures.push(copy.toDataURL().split(',')[1]);
        metrics.push({name:plan.name,pixels:Math.round(plan.pixels),vertices:topology.points.length,triangles:draw.count/3,
          meshBytes:draw.count*32,textureBytes:embedded,atlasSize:map.size,buildMs,frameMs:runs[2],cached:true});
      }
      const extreme=cameraView(project,3);
      const automatic=render(stage,extreme).data;
      const before=object.cameraDetail;
      object.cameraDetail={...before,mode:'manual',manual:'Low'};
      await prepareCameraDetail(stage,extreme);
      const low=render(stage,extreme).data;
      pictures.push(copy.toDataURL().split(',')[1]);
      const changed=automatic.reduce((sum,n,i)=>sum+(i%4!==3&&Math.abs(n-low[i])>10?1:0),0);
      object.cameraDetail={...before,pin:'region'};
      const wide=cameraView(project,0);
      await prepareCameraDetail(stage,wide);
      const pinned=modelAtCameraDetail(stage,object,wide).topology;
      return {pictures,metrics,changed,pinned:{samples:pinned.construction.params.samples,localFaces:pinned.constructionLocalFaces},
        preserved:JSON.stringify(object.topology)===authored};
    },saved);
    assert.deepEqual(checks.metrics.map(m=>m.name),['Low','Medium','High','High vein region']);
    assert.deepEqual(checks.metrics.map(m=>m.vertices),[96,762,1018,2064]);
    assert.ok(checks.metrics.every(m=>m.cached&&m.meshBytes>0&&m.textureBytes>0));
    assert.ok(checks.changed>10000);
    assert.equal(checks.pinned.samples,24);
    assert.ok(checks.pinned.localFaces>0);
    assert.ok(checks.preserved);
    assert.deepEqual(errors,[]);
    if(output){
      await writeFile(join(output,'Lightek-Maple-Camera-Detail.ltkstudio'),JSON.stringify(saved,null,2));
      for(const [i,bytes] of checks.pictures.entries())await writeFile(join(output,'camera-'+i+'.png'),Buffer.from(bytes,'base64'));
      await writeFile(join(output,'camera-metrics.json'),JSON.stringify({metrics:checks.metrics,changed:checks.changed,pinned:checks.pinned},null,2));
    }
    console.log(JSON.stringify({metrics:checks.metrics,changed:checks.changed,pinned:checks.pinned}));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
