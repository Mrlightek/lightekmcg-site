const assert=require('node:assert/strict');
const {readFile,writeFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1510,height:1080},acceptDownloads:true});
  const output=process.env.LTK_TEST_OUTPUT,errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('dialog',dialog=>dialog.accept());
  try{
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    await page.evaluate(()=>window.lightekNativeCommand('nose-new'));
    const editor=page.locator('#mesh-workspace'),canvas=editor.locator('canvas');
    const field=name=>editor.locator('[data-'+name+']');
    const close=()=>editor.locator('[data-mesh="close"]').click();
    await field('nose-panel').waitFor();
    const number=key=>editor.locator('[data-nose-number][data-nose-key="'+key+'"]');
    await number('bridge').fill('.21');await number('bridge').press('Tab');
    assert.equal(Number(await number('bridge').inputValue()),.21);
    await editor.locator('[data-mesh="undo"]').click();
    assert.equal(Number(await number('bridge').inputValue()),.18);
    await close();

    const {project,references}=await page.evaluate(async()=>{
      const {blankProject}=await import('/project.mjs');
      const {blankStage3D,newObject3D,validateStage3D}=await import('/stage3d-project.mjs');
      const {newWorkplane}=await import('/mesh-workplanes.mjs');
      const {newTracingSheet,changeTracingLayer}=await import('/mesh-tracing.mjs');
      const {automationDefaults,traceRaster,foregroundPixels,stippleTrace}=await import('/mesh-trace-automation.mjs');
      const {smoothContour,contourKnot}=await import('/mesh-contours.mjs');
      const {buildNose,newNose,fitNoseToTracing}=await import('/mesh-nose.mjs');
      const {storeModelConfiguration,presetModelParameters,activateModelConfiguration}=await import('/mesh-configurations.mjs');
      const outline=[
        [[-.105,.35],[-.115,.16],[-.15,-.088],[-.21,-.185],[-.266,-.27],[-.237,-.336],[-.14,-.335],
          [-.07,-.366],[0,-.382],[.07,-.366],[.14,-.335],[.237,-.336],[.266,-.27],[.21,-.185],[.15,-.088],[.115,.16],[.105,.35]],
        [[.064,.346],[-.103,.346],[-.17,.27],[-.20,.15],[-.237,.01],[-.288,-.14],[-.351,-.236],
          [-.327,-.287],[-.241,-.337],[-.118,-.378],[.013,-.365],[.068,-.30],[.074,-.075],[.068,.13]]
      ];
      const marks=[
        [
          [[-.075,.302],[-.059,.12],[-.101,-.063],[-.138,-.174]],
          [[.075,.302],[.059,.12],[.101,-.063],[.138,-.174]],
          [[-.221,-.303],[-.173,-.273],[-.115,-.28],[-.081,-.317]],
          [[.221,-.303],[.173,-.273],[.115,-.28],[.081,-.317]],
          [[-.145,-.232],[-.067,-.19],[0,-.181],[.067,-.19],[.145,-.232]],
          [[0,-.258],[0,-.325],[0,-.372]]
        ],
        [
          [[-.245,-.272],[-.18,-.254],[-.123,-.259],[-.078,-.288],[-.098,-.319]],
          [[-.054,-.202],[-.116,-.18],[-.182,-.213]],
          [[-.181,.14],[-.212,-.02],[-.271,-.172],[-.296,-.221]]
        ]
      ];
      const curve=(points,closed,feature)=>({...smoothContour({knots:points.map(([u,v])=>contourKnot([u,v,0])),closed},.85),
        kind:'bezier',feature,width:feature==='boundary'?.003:.0025});
      const refs=[],planes=outline.map((points,i)=>{
        const paths=[curve(points,true,'boundary'),...marks[i].map(points=>curve(points,false,'detail'))];
        const raster=document.createElement('canvas');raster.width=raster.height=520;
        const ctx=raster.getContext('2d'),px=x=>260+480*x,py=y=>260-480*y;
        function trace(path){
          const knots=path.knots,at=p=>[px(p[0]),py(p[1])];
          ctx.beginPath();ctx.moveTo(...at(knots[0].p));
          const limit=path.closed?knots.length:knots.length-1;
          for(let k=0;k<limit;k++){
            const a=knots[k],b=knots[(k+1)%knots.length];
            ctx.bezierCurveTo(...at(a.out),...at(b.in),...at(b.p));
          }
          if(path.closed)ctx.closePath();
        }
        ctx.save();trace(paths[0]);ctx.clip();
        const gradient=ctx.createLinearGradient(i?88:140,200,i?328:380,420);
        for(const [p,v] of [[0,108],[.19,179],[.5,222],[.75,165],[1,88]])gradient.addColorStop(p,'rgb('+v+','+v+','+v+')');
        ctx.fillStyle=gradient;ctx.fillRect(0,0,520,520);
        const glow=ctx.createRadialGradient(i?px(-.272):px(-.023),py(-.187),7,i?px(-.272):px(-.023),py(-.187),94);
        glow.addColorStop(0,'#ffffffb5');glow.addColorStop(1,'#ffffff00');
        ctx.fillStyle=glow;ctx.fillRect(0,0,520,520);
        paths.slice(1).forEach((path,k)=>{
          trace(path);ctx.lineCap='round';ctx.lineWidth=(i===0&&[2,3].includes(k))||(i===1&&k===0)?8:2;
          ctx.strokeStyle=ctx.lineWidth===8?'#393939':'#5757579a';ctx.stroke();
        });
        ctx.restore();trace(paths[0]);ctx.strokeStyle='#444';ctx.lineWidth=2;ctx.stroke();
        const src=raster.toDataURL(),ref={src,width:520/480,aspect:1,u:0,v:0,opacity:1};
        refs.push(src);
        const pixels=traceRaster(520,520,ctx.getImageData(0,0,520,520).data);
        const options={...automationDefaults,density:1.75,focusY:73,focusSize:32};
        let sheet=newTracingSheet(ref);
        sheet=changeTracingLayer(sheet,'reference',{opacity:.48});
        sheet=changeTracingLayer(sheet,'outline',{paths});
        sheet=changeTracingLayer(sheet,'stipple',{dots:stippleTrace(pixels,ref,foregroundPixels(pixels),options.density,options)});
        sheet=changeTracingLayer(sheet,'pigment',{visible:false});
        return {...newWorkplane(i+1),axes:i?'YZ':'XY',rotation:i?[-90,0,0]:[0,0,0],
          origin:i?[-.55,0,0]:[0,0,-.45],spacing:.05,sheets:{0:sheet}};
      });
      let mesh=fitNoseToTracing(buildNose(newNose(),{workplanes:{units:'cm',nextId:3,planes}}));
      for(const name of ['Low','Medium','High'])mesh=storeModelConfiguration(mesh,name,null,presetModelParameters(mesh,name));
      mesh=storeModelConfiguration(mesh,'Localized nostril detail','High',{...presetModelParameters(mesh,'High'),'nose.local':true});
      mesh=await activateModelConfiguration(mesh,'Localized nostril detail',async sheet=>sheet);
      const object={...newObject3D('mesh','nose-study','Nose study'),x:0,y:.34,z:0,topology:mesh,
        width:1,height:1,depth:1,roughness:1,color:'#a6a6a6'};
      const project=blankProject();
      project.title='Lightek · Human nose study';
      project.duration=3;
      project.use3D=true;
      project.stage3d=validateStage3D({...blankStage3D(),floor:'#24282c',sky:'#24282c',light:93,objects:[object]},3);
      project.shots=[{id:'front',name:'Frontal',start:0,focal:35,target:'both',
        camera3d:{distance:1.75,azimuth:0,elevation:1,targetX:0,targetY:.70,targetZ:.13}},
        {id:'side',name:'Side profile',start:1,focal:35,target:'both',
        camera3d:{distance:1.7,azimuth:-90,elevation:1,targetX:0,targetY:.70,targetZ:.11}},
        {id:'three-quarter',name:'Three-quarter',start:2,focal:35,target:'both',
        camera3d:{distance:1.75,azimuth:-32,elevation:-14,targetX:0,targetY:.69,targetZ:.12}}];
      return {project,references:refs};
    });
    const mesh=project.stage3d.objects[0].topology;
    if(output)await writeFile(join(output,'Lightek-Nose-Study.ltkstudio'),JSON.stringify(project));
    assert.equal(mesh.curves.length,12);
    for(const plane of mesh.workplanes.planes){
      const layers=plane.sheets[0].layers;
      assert.ok(layers.find(layer=>layer.kind==='outline').paths.length>=4);
      assert.ok(layers.find(layer=>layer.kind==='stipple').dots.length>80);
      assert.deepEqual(layers.find(layer=>layer.kind==='pigment').dots,[]);
    }
    const load=async data=>{
      await page.locator('#project-file').setInputFiles({name:'Nose Study.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    };
    // Show the two drafting planes without a mesh covering the original art.
    const paper=structuredClone(project);
    const obj=paper.stage3d.objects[0];
    obj.topology={points:[[-.4,-.4,0],[.4,.4,0]],faces:[],edges:[],workplanes:obj.topology.workplanes};
    await load(paper);
    await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
    await field('workplanes-panel').evaluate(input=>{input.open=true;});
    const take=async name=>{if(output)await canvas.screenshot({path:join(output,name+'.png')});};
    for(const [index,name] of ['front','side'].entries()){
      await field('wp-active').selectOption(String(index));
      await field('wp-face').click();
      await page.waitForFunction(()=>document.querySelector('#mesh-workspace canvas').getContext('2d')!==null);
      if(output)await writeFile(join(output,'reference-'+name+'.png'),Buffer.from(references[index].split(',')[1],'base64'));
      await field('mode').selectOption('face');
      await take('trace-'+name);
    }
    await close();
    await load(project);
    await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
    await field('view').selectOption('Orbit');
    await field('shading').selectOption('Wireframe');
    await field('mode').selectOption('curve');
    await take('contours');
    await field('mode').selectOption('face');
    await take('wire');
    const localCount=await field('mesh-count').textContent();
    await field('model-config').evaluate(input=>{input.open=true;});
    const activate=async name=>{
      await field('config-selected').selectOption(name);
      await field('config-apply').click();
      await page.waitForFunction(name=>document.querySelector('[data-config-status]').textContent.includes(name),name);
    };
    await activate('Low');
    assert.notEqual(await field('mesh-count').textContent(),localCount);
    await activate('Localized nostril detail');
    assert.equal(await field('mesh-count').textContent(),localCount);
    await editor.locator('[data-mesh="nose-fit-tracing"]').click();
    assert.match(await field('mesh-status').textContent(),/measured from/);
    await close();
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    const saved=JSON.parse(await readFile(await download.path()));
    assert.ok(saved.stage3d.objects[0].topology.nose.local);
    assert.equal(saved.stage3d.objects[0].topology.workplanes.planes.length,2);
    const mattes=await page.evaluate(async data=>{
      const {readProject}=await import('/project.mjs');
      const {stage}=await import('/scene.mjs');
      const scene=readProject(data),canvas=document.createElement('canvas');canvas.width=880;canvas.height=540;
      return [.5,1.5,2.5].map(time=>{
        stage(canvas,scene,time);
        const rgba=canvas.getContext('2d').getImageData(280,105,320,330).data;
        let lit=0;
        for(let i=0;i<rgba.length;i+=4)if(rgba[i]>102&&Math.abs(rgba[i]-rgba[i+2])<3)lit++;
        return {lit,png:canvas.toDataURL().split(',')[1]};
      });
    },saved);
    assert.ok(mattes.every(frame=>frame.lit>1000),'Every Stage angle must show the lit grayscale nose.');
    if(output){
      for(const [index,name] of ['front','side','three-quarter'].entries())await writeFile(join(output,'matte-'+name+'.png'),Buffer.from(mattes[index].png,'base64'));
      await writeFile(join(output,'Lightek-Nose-Study.ltkstudio'),JSON.stringify(saved));
    }
    assert.deepEqual(errors,[]);
    console.log('Native creation, dimensions, drawing sheets, Béziers, stipple, loft, local detail, fit, save and grayscale Stage views passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
