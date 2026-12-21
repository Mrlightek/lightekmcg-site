/* Live local Blender 3.4.23 smoke. Start Studio with that add-on and FFmpeg available. */
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdtemp,readFile,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {execFileSync}=require('node:child_process');

(async()=>{
  const folder=await mkdtemp(join(tmpdir(),'lightek-character-'));
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({acceptDownloads:true,viewport:{width:1440,height:960}});
    page.setDefaultTimeout(15000);
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const native=key=>page.evaluate(command=>window.lightekNativeCommand(command),key);
    const field=name=>page.getByLabel(name,{exact:true});
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    const save=async(trigger,name)=>{
      const [download]=await Promise.all([page.waitForEvent('download'),trigger()]);
      const path=join(folder,name);
      await download.saveAs(path);
      return path;
    };
    await field('Scene length (seconds)').fill('2');
    await field('Scene length (seconds)').press('Enter');
    await native('rig');
    await click('3D Character Workshop');
    const workshop=page.getByRole('dialog',{name:'3D Character Workshop'});
    await workshop.getByLabel('Character name',{exact:true}).fill('Venture Character');
    await workshop.getByLabel('Outfit',{exact:true}).selectOption('BLAZER');
    for(const [name,value] of [['chest',.36],['waist',-.22],['hips',.48]]){
      await workshop.locator('#ct-body input[name='+name+']').evaluate((input,value)=>{
        input.value=value; input.dispatchEvent(new Event('input',{bubbles:true}));
      },value);
    }
    for(const [view,color] of [['Front','#b77750'],['Left side','#92583d'],['Back','#60352b']]){
      const png=await page.evaluate(color=>{
        const c=document.createElement('canvas');c.width=160;c.height=180;
        const p=c.getContext('2d');p.fillStyle='#363041';p.fillRect(0,0,160,180);
        p.fillStyle=color;p.beginPath();p.ellipse(80,90,62,83,0,0,Math.PI*2);p.fill();
        return c.toDataURL().split(',')[1];
      },color);
      await workshop.getByText(view+' photo',{exact:true}).click();
      await workshop.getByLabel(view+' photo',{exact:true}).setInputFiles({
        name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')
      });
    }
    const receipt=page.waitForResponse(r=>r.url().endsWith('/api/character/author'),{timeout:180000});
    await click('Bake & Add to Stage');
    const result=await receipt;
    assert.equal(result.ok(),true,await result.text());
    await page.waitForFunction(()=>document.getElementById('status').textContent.includes('ready to pose'));
    const viewport=()=>page.locator('#viewport').evaluate(el=>el.toDataURL());
    const reference=await viewport();
    await field('Pose joint').selectOption({label:'head'});
    await field('Joint yaw (°)').fill('55');
    await field('Joint yaw (°)').press('Enter');
    const posed=await viewport();
    assert.notEqual(posed,reference);
    const path=await save(()=>native('save'),'character.ltkstudio');
    const saved=JSON.parse(await readFile(path));
    const character=saved.stage3d.objects.find(object=>object.name==='Venture Character');
    assert.ok(character.rig.skins.length);
    assert.ok(character.rig.materials.some(m=>m.name.includes('Tailored Blazer')));
    assert.ok(character.rig.materials.some(m=>m.baseMap&&m.surfaceMap&&m.normalMap));
    assert.ok(Object.values(character.jointYaws).includes(55));
    await page.locator('#project-file').setInputFiles(path);
    await page.waitForFunction(()=>document.getElementById('status').textContent==='Project opened');
    assert.equal(await viewport(),posed);
    await native('rig');
    await click('3D Character Workshop');
    const blendPath=await save(()=>click('Save Editable Blender Copy'),'character.blend');
    const blend=await readFile(blendPath);
    assert.ok(blend.byteLength>0);
    const mapsPath=await save(()=>click('Save Face PBR Maps'),'character-pbr.zip');
    const names=execFileSync('python3',['-c','import sys,zipfile; print(*sorted(zipfile.ZipFile(sys.argv[1]).namelist()))',mapsPath],{encoding:'utf8'});
    assert.equal(names.trim(),'base_color.png height.png metallic.png normal.png roughness.png');
    await workshop.getByRole('button',{name:'Close',exact:true}).click();
    const mp4=await save(()=>native('export'),'character.mp4');
    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_streams','-of','json',mp4],{encoding:'utf8'}));
    assert.equal(probe.streams[0].codec_name,'h264');
    assert.equal(Number(probe.streams[0].nb_frames),48);
    console.log('Live character bake, tailored wardrobe, PBR, head pose, save, reopen and MP4 passed.');
  }finally{
    await browser.close();
    await rm(folder,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
