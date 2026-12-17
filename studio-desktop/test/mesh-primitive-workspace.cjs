// Run against the local Studio worker. Set LTK_TEST_OUTPUT to capture the viewport proof.
const assert = require('node:assert/strict');
const {mkdir, readFile} = require('node:fs/promises');
const {join} = require('node:path');
const {chromium} = require('playwright');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.LTK_CHROMIUM,
    args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page = await browser.newPage({acceptDownloads:true, viewport:{width:1480,height:990}});
  const errors = [], output = process.env.LTK_TEST_OUTPUT;
  page.on('pageerror', error => errors.push(error.message));
  try {
    if (output) await mkdir(output,{recursive:true});
    await page.goto(process.env.LTK_STUDIO_URL ?? 'http://127.0.0.1:18769/');
    await page.waitForFunction(() => typeof window.lightekNativeCommand === 'function');
    const native = key => page.evaluate(command => window.lightekNativeCommand(command), key);
    const panel = page.locator('#mesh-workspace'), canvas = panel.locator('canvas');
    const field = name => panel.locator('[data-' + name + ']');
    const command = async key => {
      await panel.locator('[data-mesh="' + key + '"]').click();
      assert.equal(await field('mesh-status').textContent(),'');
    };
    const pixels = () => canvas.evaluate(view => view.toDataURL());
    const capture = async name => {
      if (output) await canvas.screenshot({path:join(output,name + '.png')});
    };
    const count = () => field('mesh-count').textContent();
    const settings = [
      ['triangle', 'Front', 3], ['square', 'Front', 4], ['circle', 'Front', 24], ['cube', 'Orbit', 8],
      ['cylinder', 'Orbit', 48], ['cone', 'Orbit', 25], ['sphere', 'Orbit', 266]
    ];
    for (const [i,[shape, view, vertices]] of settings.entries()) {
      await native('mesh-new');
      await panel.waitFor({state:'visible'});
      await field('primitive').selectOption(shape);
      if (shape === 'cylinder' || shape === 'cone') await field('height').fill('1.35');
      await command('primitive');
      assert.match(await count(),new RegExp('^' + vertices + ' vertices'));
      await field('view').selectOption(view);
      await field('mode').selectOption('face');
      const solid = await pixels();
      await capture(String(i+1).padStart(2,'0') + '-' + shape);
      await field('shading').selectOption('Wireframe');
      assert.notEqual(await pixels(),solid,shape + ' wireframe');
      if (shape === 'cube') {
        for (const angle of ['Front','Side','Top','Orbit']) {
          await field('view').selectOption(angle);
          await capture('view-' + angle.toLowerCase());
        }
        await field('view').selectOption('Front');
        await field('shading').selectOption('Solid');
        await field('mode').selectOption('vertex');
        await field('constraint').selectOption('X');
        await field('snap').check();
        await field('spacing').fill('.25');
        const rect = await canvas.boundingBox(), zoom = 420/Math.sqrt(3);
        const x = rect.x + (500 + .5 * zoom) * rect.width / 1000;
        const y = rect.y + (300 - .5 * zoom) * rect.height / 600;
        await page.mouse.move(x,y); await page.mouse.down();
        await page.mouse.move(x + 43 * rect.width / 1000,y + 34 * rect.height / 600,{steps:4});
        await page.mouse.up();
        assert.match(await count(),/XYZ 0.75, 0.5, 0.5/);
        await field('constraint').selectOption('Free');
        for (const [axis,value] of ['.8','.21','.49'].entries()) {
          await panel.locator('[data-axis="' + axis + '"]').fill(value);
        }
        await command('set-vertex');
        assert.match(await count(),/XYZ 0.75, 0.25, 0.5/);
        const moved = await pixels();
        await command('undo'); await command('redo');
        await page.mouse.click(rect.x + rect.width * (500 + .75 * zoom) / 1000,
          rect.y + rect.height * (300 - .25 * zoom) / 600);
        assert.match(await count(),/XYZ 0.75, 0.25, 0.5/);
        assert.equal(await pixels(),moved);
      }
      await command('close');
    }
    await native('mesh-new');
    await field('primitive').selectOption('circle');
    await field('segments').fill('8');
    await field('subdivisions').fill('1');
    await command('primitive');
    assert.match(await count(),/^17 vertices · 24 edges · 8 faces/);
    await native('undo');
    assert.match(await count(),/^0 vertices/);
    await canvas.focus();
    await page.keyboard.press('Meta+Shift+z');
    assert.match(await count(),/^17 vertices · 24 edges · 8 faces/);
    await command('close');
    const [download] = await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    const bytes = await readFile(await download.path());
    const model = JSON.parse(bytes).stage3d.objects.map(object => object.topology);
    assert.deepEqual(model.map(mesh => mesh.points.length),[3,4,24,8,48,25,266,17]);
    assert.deepEqual(model[3].points[2],[.75,.25,.5]);
    await page.locator('#project-file').setInputFiles({name:'Primitives.ltkstudio',mimeType:'application/json',buffer:bytes});
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Project opened'));
    const [again] = await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    assert.deepEqual(JSON.parse(await readFile(await again.path())).stage3d.objects.map(object => object.topology),model);
    assert.deepEqual(errors,[]);
    console.log('Primitive UI, four views, wireframe, constrained snapped drag, absolute XYZ, undo/redo, and project reopen passed.');
  } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode=1;});
