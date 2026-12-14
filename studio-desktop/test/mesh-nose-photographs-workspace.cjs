const assert=require('node:assert/strict');
const {readFile,writeFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const source=JSON.parse(await readFile(process.env.LTK_NOSE_STUDY));
  const photograph='data:image/jpeg;base64,'+(await readFile(process.env.LTK_NOSE_PHOTOGRAPH)).toString('base64');
  const output=process.env.LTK_TEST_OUTPUT;
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1510,height:1080},acceptDownloads:true});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  page.on('dialog',dialog=>dialog.accept());
  try{
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const {project,references}=await page.evaluate(async({source,photograph})=>{
      const {contourKnot,smoothContour,sampleContour}=await import('/mesh-contours.mjs');
      const {newTracingSheet,changeTracingLayer}=await import('/mesh-tracing.mjs');
      const {newWorkplane,validateWorkplanes}=await import('/mesh-workplanes.mjs');
      const {traceRaster,stippleTrace,automationDefaults}=await import('/mesh-trace-automation.mjs');
      const {buildNose,fitNoseToTracing}=await import('/mesh-nose.mjs');
      const {activateModelConfiguration,modelParameters,resolveModelConfiguration,storeModelConfiguration}=await import('/mesh-configurations.mjs');
      // Figure 1 right column, rows 1, 2 and 4. Pixel landmarks are measured
      // in the published 786 × 797 plate prior to crop or view registration.
      const panels=[
        {name:'front',axes:'XY',rotation:[0,0,0],origin:[0,0,-.48],crop:[550,86,58,50],center:[577,108],scale:.0156,
          exterior:[[566,88],[586,88],[588,97],[589,106],[596,111],[600,116],[599,121],[593,124],[586,124],[579,128],
            [575,128],[570,125],[561,125],[555,122],[553,117],[556,113],[562,110],[565,102]],
          details:[
            ['alar',[[569,94],[569,105],[566,111],[565,115],[563,118]]],
            ['alar',[[583,94],[586,103],[589,110],[590,114],[592,117]]],
            ['detail',[[566,120],[572,122],[577,123],[584,121],[590,119]]],
            ['detail',[[577,122],[577,126],[577,129]]]]},
        {name:'profile',axes:'YZ',rotation:[-90,0,0],origin:[-.55,0,0],crop:[510,247,52,76],center:[551,286],scale:.0104,
          exterior:[[541,253],[549,252],[550,260],[552,273],[555,284],[559,302],[557,312],[551,318],[544,319],
            [538,316],[529,313],[520,309],[517,304],[519,297],[526,287],[533,277],[538,268],[542,260]],
          details:[
            ['dorsum',[[541,253],[542,260],[539,267],[534,276],[528,285],[521,295],[517,303]]],
            ['detail',[[520,309],[526,312],[534,315],[541,317]]],
            ['detail',[[528,311],[535,309],[543,311],[547,315]]]]},
        {name:'underside',axes:'XZ',rotation:[180,0,0],origin:[0,-.50,0],crop:[582,672,49,33],center:[606,710],scale:.0155,verticalScale:.60,
          exterior:[[591,680],[596,676],[605,674],[613,675],[621,679],[626,688],[625,695],[619,699],[613,695],[605,694],
            [598,695],[592,699],[586,696],[584,690],[586,684]],
          details:[
            ['hole',[[591,686],[594,680],[598,678],[601,681],[600,686],[597,690],[594,693],[591,691]]],
            ['hole',[[611,679],[615,679],[620,683],[623,688],[621,692],[617,692],[613,689],[610,684]]],
            ['detail',[[602,682],[604,686],[605,691],[608,693]]]]}
      ];
      const image=new Image();image.src=photograph;await image.decode();
      if(image.width!==786||image.height!==797)throw new Error('Use the cited 786 × 797 photographic plate.');
      const credit={author:'Pawel Szychta',year:2024,figure:'Figure 1, right column, rows 1, 2 and 4',
        source:'https://pmc.ncbi.nlm.nih.gov/articles/PMC10963707/#Fig1',
        license:'https://creativecommons.org/licenses/by/4.0/',
        changes:'Nose-area crops hand registered to Studio workplanes, with basal depth compressed to account for perspective'};
      const references={};
      const planes=panels.map(({name,axes,rotation,origin,crop,center,scale,verticalScale=1,exterior,details},index)=>{
        const [x,y,w,h]=crop,zoom=6;
        const canvas=document.createElement('canvas');canvas.width=w*zoom;canvas.height=h*zoom;
        const context=canvas.getContext('2d');
        context.drawImage(image,x,y,w,h,0,0,canvas.width,canvas.height);
        const src=canvas.toDataURL('image/jpeg',.94);
        const ref={src,width:w*scale,aspect:w/(h*verticalScale),u:(x+w/2-center[0])*scale,v:(center[1]-y-h/2)*scale*verticalScale,opacity:1};
        references[name]=src;
        const path=(feature,closed,landmarks)=>({...smoothContour({closed,knots:landmarks.map(([a,b])=>
          contourKnot([(a-center[0])*scale,(center[1]-b)*scale*verticalScale,0]))},.68),kind:'bezier',feature,width:.002});
        const outer=path('boundary',true,exterior);
        let sheet=newTracingSheet(ref);
        sheet=changeTracingLayer(sheet,'reference',{opacity:.60});
        sheet=changeTracingLayer(sheet,'outline',{paths:[outer,...details.map(([feature,points])=>path(feature,feature==='hole',points))]});
        // Stipple samples the original photograph inside the hand-traced outline.
        const pixels=context.getImageData(0,0,canvas.width,canvas.height);
        const raster=traceRaster(pixels.width,pixels.height,pixels.data);
        const mask=new Uint8Array(pixels.width*pixels.height);
        context.clearRect(0,0,canvas.width,canvas.height);
        context.beginPath();
        for(let i=0;i<256;i++){
          const [u,v]=sampleContour(outer,i/256);
          const point=[(u/scale+center[0]-x)*zoom,(center[1]-v/(scale*verticalScale)-y)*zoom];
          if(i)context.lineTo(...point);else context.moveTo(...point);
        }
        context.closePath();context.fill();
        const alpha=context.getImageData(0,0,canvas.width,canvas.height).data;
        mask.forEach((_,i)=>{mask[i]=Number(alpha[i*4+3]>127);});
        const settings={...automationDefaults,density:1.45,focusSize:36,focusY:name==='underside'?49:70};
        sheet=changeTracingLayer(sheet,'stipple',{dots:stippleTrace(raster,ref,mask,settings.density,settings)});
        sheet=changeTracingLayer(sheet,'pigment',{visible:false});
        return {...newWorkplane(index+1),axes,rotation,origin,spacing:.05,sheets:{0:sheet}};
      });
      const workplanes={units:'cm',nextId:4,planes};
      validateWorkplanes(workplanes);
      const original=source.stage3d.objects[0];
      let topology=fitNoseToTracing({...original.topology,workplanes});
      const configs=original.topology.configurations;
      const fitted=modelParameters(topology);
      const calibrated=['nose.width','nose.height','nose.tip','nose.bridge','nose.nostrilSweep','nose.nostrilWidth','nose.nostrilHeight','nose.leftWidth','nose.rightWidth','nose.leftHeight','nose.rightHeight'];
      for(const entry of configs.entries){
        const values={...resolveModelConfiguration(configs,entry.name)};
        for(const key of calibrated)values[key]=fitted[key];
        topology=storeModelConfiguration(topology,entry.name,entry.parent,values);
      }
      topology=buildNose(topology.nose,topology);
      // Edits to the basal outline and frontal outline must affect geometry at
      // the same face density. Preserve the two user-editable source sheets.
      const editedTrace=(axes,edit)=>{
        const changed=structuredClone(topology);
        const plane=changed.workplanes.planes.find(p=>p.axes===axes);
        edit(plane.sheets[0].layers.find(l=>l.kind==='outline').paths);
        return fitNoseToTracing(changed);
      };
      const alteredRim=editedTrace('XZ',paths=>{
        const knot=paths.find(p=>p.feature==='hole').knots[2];
        for(const point of [knot.p,knot.in,knot.out])point[1]+=.013;
      });
      const alteredSection=editedTrace('XY',paths=>{
        const {knots}=paths.find(p=>p.feature==='boundary');
        for(const knot of knots.slice(1,4))for(const point of [knot.p,knot.in,knot.out])point[0]+=.028;
      });
      for(const rebuilt of [alteredRim,alteredSection]){
        if(rebuilt.nose.samples!==topology.nose.samples||rebuilt.nose.subdivisions!==topology.nose.subdivisions||
          rebuilt.nose.local!==topology.nose.local||rebuilt.curves.length!==12||rebuilt.noseInlets.length!==2)
          throw new Error('Edited traces must retain the native loft, cavity count, and detail settings.');
      }
      if(alteredRim.nose.profile.rims[0].outline.every((n,i)=>n===topology.nose.profile.rims[0].outline[i]))
        throw new Error('Basal trace edits must change the aperture profile.');
      if(JSON.stringify(alteredSection.curves)===JSON.stringify(topology.curves))
        throw new Error('Frontal trace edits must change the loft sections.');
      const {add,scale,meshTriangles}=await import('/mesh-topology.mjs');
      const {triangleFraction}=await import('/stage3d-contacts.mjs');
      for(const {name} of topology.configurations.entries){
        const current=await activateModelConfiguration(topology,name,async sheet=>sheet);
        for(const inlet of current.noseInlets){
          if(!inlet.rim?.every(id=>current.points[id]))throw new Error('A fitted nostril lost its editable rim.');
          const a=add(inlet.center,scale(inlet.inward,-.12)),b=add(inlet.center,scale(inlet.inward,.18));
          const hit=Math.min(...meshTriangles(current).map(({ids})=>triangleFraction(a,b,ids.map(id=>current.points[id]))??1));
          if(Math.abs(hit*.30-.12-inlet.depth)>.005)throw new Error('A fitted nostril is obstructed in '+name+'.');
        }
      }
      return {project:{...source,title:'Lightek · Nose tracing alignment',referenceAttribution:credit,
        stage3d:{...source.stage3d,objects:[{...original,topology}]}},references};
    },{source,photograph});

    const nose=project.stage3d.objects[0];
    assert.equal(nose.id,source.stage3d.objects[0].id);
    assert.equal(nose.topology.curves.length,12);
    assert.equal(nose.topology.noseInlets.length,2);
    assert.ok(nose.topology.nose.profile.dorsum.some(n=>Math.abs(n)>.02));
    assert.ok(Math.abs(nose.topology.nose.nostrilSweep)>.08);
    assert.equal(nose.topology.nose.profile.landmarks.length,12);
    assert.equal(nose.topology.nose.profile.wings.length,2);
    const [left,right]=nose.topology.nose.profile.rims;
    assert.notDeepEqual(left.outline,right.outline);
    assert.ok(left.outline.some(value=>value<.8)&&left.outline.some(value=>value>1.1));
    assert.equal(nose.topology.workplanes.planes.length,3);
    assert.deepEqual(nose.topology.configurations.entries.map(x=>x.name),source.stage3d.objects[0].topology.configurations.entries.map(x=>x.name));
    for(const plane of nose.topology.workplanes.planes){
      const layers=plane.sheets[0].layers;
      assert.ok(layers.find(l=>l.kind==='stipple').dots.length>90);
      assert.equal(layers.find(l=>l.kind==='pigment').dots.length,0);
    }


    const panel=page.locator('#mesh-workspace'),canvas=panel.locator('canvas');
    const field=name=>panel.locator('[data-'+name+']');
    const load=async bundle=>{
      await page.locator('#project-file').setInputFiles({name:'Photographic nose.ltkstudio',mimeType:'application/json',buffer:bundle});
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
      await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
      await panel.waitFor();
    };
    const save=async()=>{
      const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
      return readFile(await download.path());
    };
    await load(Buffer.from(JSON.stringify(project)));
    await field('shading').selectOption('Matte');
    for(const [view,name] of [['Front','front'],['Side','profile'],['Basal','underside']]){
      await field('view').selectOption(view);
      await panel.locator('[data-mesh="fit"]').click();
      if(output){
        await canvas.screenshot({path:join(output,'matte-'+name+'.png')});
        await writeFile(join(output,'photo-'+name+'.jpg'),Buffer.from(references[name].split(',')[1],'base64'));
      }
    }
    for(const [view,name] of [['XY','front'],['YZ','profile'],['XZ','underside']]){
      await field('view').selectOption(view);
      assert.ok(await field('overlay-opacity').isVisible());
      await page.waitForFunction(name=>{
        const canvas=document.querySelector('canvas[aria-label="Mesh modeling viewport"]');
        const pixels=canvas.getContext('2d').getImageData(0,40,canvas.width,canvas.height-40).data;
        let amber=false,cyan=false;
        for(let i=0;i<pixels.length;i+=4){
          const [r,g,b]=[pixels[i],pixels[i+1],pixels[i+2]];
          amber||=r>240&&g>190&&g<220&&b>130&&b<160;
          cyan||=r>125&&r<160&&g>228&&b>222;
          if(amber&&(name!=='underside'||cyan))return true;
        }
        return false;
      },name);
      if(output)await canvas.screenshot({path:join(output,'overlay-'+name+'.png')});
    }
    await field('view').selectOption('Orbit');
    await field('shading').selectOption('Wireframe');
    await field('mode').selectOption('curve');
    if(output)await canvas.screenshot({path:join(output,'construction.png')});
    await panel.locator('[data-mesh="nose-fit-tracing"]').click();
    assert.match(await field('mesh-status').textContent(),/fitted from/);
    await panel.locator('[data-mesh="close"]').click();
    const saved=await save();
    await load(saved);
    if(output)await writeFile(join(output,'Lightek-Nose-Tracing-Alignment.ltkstudio'),saved);
    assert.equal((await field('nose-panel').isVisible()),true);
    assert.deepEqual(errors,[]);
    console.log('Matched photographs, three tracing planes, grayscale stipples, profile calibration, open nostrils, preserved configurations and reopening passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
