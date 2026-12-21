// Run against the local Studio worker. LTK_TEST_OUTPUT saves the manual tracing study.
const assert=require('node:assert/strict');
const {mkdir,readFile,writeFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({acceptDownloads:true,viewport:{width:1510,height:1080}});
  const output=process.env.LTK_TEST_OUTPUT,errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    if(output)await mkdir(output,{recursive:true});
    await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18769/');
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const panel=page.locator('#mesh-workspace'),canvas=panel.locator('canvas');
    const find=selector=>panel.locator(selector),f=key=>find('[data-'+key+']');
    const wp=key=>find('[data-wp="'+key+'"]');
    const status=()=>f('mesh-status').textContent();
    const click=async key=>{await f(key).click();assert.equal(await status(),'');};
    const command=async key=>{await find('[data-mesh="'+key+'"]').click();assert.equal(await status(),'');};
    const set=async(input,value)=>{await input.fill(String(value));await input.press('Tab');assert.equal(await status(),'');};
    const layer=kind=>f('trace-layer').selectOption(kind);
    const tool=value=>f('trace-tool').selectOption(value);
    const capture=async name=>{if(output)await canvas.screenshot({path:join(output,name+'.png')});};
    const pixels=()=>canvas.evaluate(c=>c.toDataURL());
    const placeAll=async(positions)=>{
      await panel.evaluate((root,marks)=>{
        const u=root.querySelector('[data-trace-u]'),v=root.querySelector('[data-trace-v]');
        const size=root.querySelector('[data-trace-size]'),paint=root.querySelector('[data-trace-color]');
        const place=root.querySelector('[data-trace-place]');
        for(const [x,y,radius,color] of marks){
          u.value=x;v.value=y;
          if(radius)size.value=radius;
          if(color)paint.value=color;
          place.click();
          const text=root.querySelector('[data-mesh-status]').textContent;
          if(text)throw Error(text);
        }
      },positions);
    };
    const ref=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=400;canvas.height=400;
      const c=canvas.getContext('2d');c.fillStyle='#faf6ea';c.fillRect(0,0,400,400);
      c.translate(200,200);c.scale(250,-250);
      const grad=c.createLinearGradient(-.45,0,.44,0);
      grad.addColorStop(0,'#46654b');grad.addColorStop(.5,'#aac576');grad.addColorStop(1,'#638b4e');
      c.beginPath();c.moveTo(0,.6);c.bezierCurveTo(.34,.48,.47,.21,.41,.01);
      c.bezierCurveTo(.35,-.23,.12,-.48,0,-.56);c.bezierCurveTo(-.17,-.44,-.39,-.22,-.425,-.005);
      c.bezierCurveTo(-.47,.22,-.29,.46,0,.6);c.closePath();
      c.fillStyle=grad;c.fill();c.strokeStyle='#38523d';c.lineWidth=.009;c.stroke();
      c.strokeStyle='#31533f';c.lineWidth=.013;
      c.beginPath();c.moveTo(0,-.58);c.bezierCurveTo(-.03,-.28,.02,.07,0,.59);c.stroke();
      c.strokeStyle='#e0ebac';c.lineWidth=.008;
      for(const y of [-.31,-.16,.00,.15,.30]){
        c.beginPath();c.moveTo(0,y);c.quadraticCurveTo(Math.abs(y)>.2?.13:.19,y+.015,Math.abs(y)>.2?.20:.31,y+.16);c.stroke();
        c.beginPath();c.moveTo(0,y+.03);c.quadraticCurveTo(Math.abs(y)>.2?-.13:-.20,y+.05,Math.abs(y)>.2?-.23:-.33,y+.18);c.stroke();
      }
      return canvas.toDataURL().split(',')[1];
    });

    await page.evaluate(()=>window.lightekNativeCommand('mesh-new'));
    await f('workplanes-panel').evaluate(node=>{node.open=true;});
    await click('wp-add');
    await set(wp('count'),2);
    await set(wp('interval'),.24);
    await f('wp-snap').uncheck();
    await f('wp-labels').uncheck();
    await click('wp-face');
    await click('trace-add');
    await f('wp-file').setInputFiles({name:'Leaf reference.png',mimeType:'image/png',buffer:Buffer.from(ref,'base64')});
    await f('wp-image-controls').waitFor();
    await set(find('[data-wp-image="width"]'),1.6);
    await find('[data-wp-image="opacity"]').fill('.95');
    await layer('reference');
    await f('trace-lock').check();
    assert.equal(await f('wp-file').isDisabled(),true);
    await capture('01-reference');

    await f('trace-opacity').fill('.34');
    await layer('outline');await tool('bezier');
    await f('trace-size').fill('.009');
    await canvas.scrollIntoViewIfNeeded();
    const box=await canvas.boundingBox();
    await page.mouse.click(box.x+box.width*.5,box.y+(300-.60*245)*box.height/600);
    const outline=[[.26,.43],[.41,.14],[.36,-.14],[.15,-.43],[0,-.56],[-.16,-.43],[-.382,-.14],[-.425,.14],[-.26,.42]];
    await placeAll(outline);
    await click('trace-close');
    await tool('line');await placeAll([[0,-.56],[-.01,-.26],[0,.03],[.012,.32],[0,.59]]);
    await click('trace-end');
    for(const [y,length] of [[-.30,.16],[-.18,.25],[-.04,.29],[.12,.25],[.27,.19]]){
      await placeAll([[-length,y+.12],[-length*.58,y+.04],[0,y],[length*.55,y+.03],[length,y+.11]]);
      await click('trace-end');
    }
    await tool('dot');await placeAll([[.04,.10,.023],[-.06,-.12,.018]]);
    await tool('');
    await capture('02-outline');

    await layer('reference');await f('trace-visible').uncheck();
    await layer('stipple');await tool('dot');
    const dots=[
      [-.30,.13,.047],[-.33,.04,.04],[-.29,-.035,.035],[-.29,-.14,.036],[-.236,-.19,.031],[-.21,-.27,.04],
      [-.175,-.35,.028],[-.12,-.397,.028],[-.08,-.45,.026],[-.235,.13,.027],[-.23,.045,.032],[-.245,-.08,.023],
      [-.182,-.12,.033],[-.16,-.20,.029],[-.1,-.26,.031],[-.08,-.34,.029],[-.18,.07,.022],[-.144,.16,.021],
      [-.165,-.005,.032],[-.11,-.08,.019],[-.075,-.18,.016],[-.08,.02,.017],[-.075,.16,.017],[-.14,.245,.029],
      [-.23,.245,.031],[-.23,.34,.028],[-.14,.36,.02],[-.07,.415,.026],[-.04,.46,.014],[.06,-.37,.021]
    ];
    await f('trace-tone').fill('58');await placeAll(dots.slice(0,12));
    await f('trace-tone').fill('115');await placeAll(dots.slice(12,24));
    await f('trace-tone').fill('165');await placeAll(dots.slice(24));
    await tool('select');await placeAll([[-.30,.13]]);
    await f('trace-size').fill('.05');await click('trace-apply');
    await f('trace-lock').check();
    assert.equal(await f('trace-apply').isDisabled(),true);
    await tool('');
    await capture('03-stipple');

    await layer('pigment');await tool('dot');
    const spots=[
      [.06,.46,.052,'#bd913b'],[.13,.39,.052,'#d0ba45'],[.105,.33,.051,'#a7af4a'],
      [.20,.30,.059,'#88a955'],[.28,.24,.052,'#72964a'],[.172,.205,.061,'#d2bd56'],
      [.085,.248,.05,'#c8c460'],[.09,.151,.06,'#b8bc5e'],[.202,.135,.063,'#799d52'],
      [.29,.135,.064,'#97ac51'],[.347,.10,.048,'#618b4e'],[.31,.035,.056,'#6c9c68'],
      [.215,.016,.051,'#aeb754'],[.12,.045,.06,'#d4bf57'],[.065,-.027,.044,'#c4ae54'],
      [.15,-.065,.055,'#d6c666'],[.255,-.067,.065,'#79a761'],[.325,-.061,.04,'#5a8b54'],
      [.277,-.145,.043,'#5a9b5d'],[.21,-.145,.055,'#8ca95a'],[.114,-.15,.054,'#b3b75a'],
      [.076,-.218,.042,'#c5aa5f'],[.177,-.229,.052,'#83a460'],[.235,-.228,.043,'#689059'],
      [.142,-.303,.058,'#79a461'],[.08,-.306,.041,'#b9bc64'],[.076,-.379,.04,'#9eab63'],[.041,-.446,.029,'#8da66b']
    ];
    await placeAll(spots);await tool('');
    await click('trace-down');
    assert.equal(await f('trace-layer').locator('option').first().getAttribute('value'),'stipple');
    await command('undo');
    assert.equal(await f('trace-layer').locator('option').first().getAttribute('value'),'pigment');
    await capture('04-pigment');

    await f('trace-scope').selectOption('closed');
    await click('trace-geometry');
    assert.match(await f('mesh-count').textContent(),/1 contours/);
    await f('wp-layer').selectOption('1');await click('trace-add');await click('wp-face');
    await layer('outline');await tool('bezier');
    await placeAll([[0,.46],...outline.map(([x,y])=>[x*.78,y*.78])]);await click('trace-close');
    await tool('');
    await click('trace-geometry');
    assert.match(await f('mesh-count').textContent(),/2 contours/);
    await f('view').selectOption('Orbit');await command('fit');
    await capture('05-two-sheets');
    await set(f('loft-samples'),32);await command('loft');
    await command('fit');await capture('06-native-loft');
    await command('close');
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    const bytes=await readFile(await download.path()),doc=JSON.parse(bytes);
    const topology=doc.stage3d.objects[0].topology, sheets=topology.workplanes.planes[0].sheets;
    const findLayer=(index,kind)=>sheets[index].layers.find(layer=>layer.kind===kind);
    assert.equal(findLayer(0,'reference').locked,true);
    assert.equal(findLayer(0,'reference').visible,false);
    assert.equal(findLayer(0,'outline').paths.length,7);
    assert.equal(findLayer(0,'stipple').dots.length,30);
    assert.equal(findLayer(0,'pigment').dots.length,28);
    assert.equal(findLayer(1,'outline').paths.length,1);
    assert.equal(topology.curves.length,2);
    assert.equal(topology.faces.length,34);
    await page.locator('#project-file').setInputFiles({name:'Tracing Paper.ltkstudio',mimeType:'application/json',buffer:bytes});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    const [again]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    assert.deepEqual(JSON.parse(await readFile(await again.path())).stage3d.objects[0].topology,topology);
    if(output){
      doc.title='Backlit Leaf Tracing Study';
      doc.stage3d.objects[0].name='Two tracing sheets and native leaf loft';
      await writeFile(join(output,'Lightek-Backlit-Tracing-Paper.ltkstudio'),JSON.stringify(doc));
    }
    assert.deepEqual(errors,[]);
    console.log('Reference, tip tracing, grayscale stippling, pointillism, visibility, locking, ordering, native transfer and loft, save and reopen passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
