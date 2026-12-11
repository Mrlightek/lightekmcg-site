// Run against Studio's local worker. Set LTK_TEST_OUTPUT to save the progression.
const assert = require('node:assert/strict');
const {mkdir, readFile} = require('node:fs/promises');
const {join} = require('node:path');
const {chromium} = require('playwright');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.LTK_CHROMIUM,
    args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page = await browser.newPage({acceptDownloads:true, viewport:{width:1500,height:1080}});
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
    const detail = async key => field(key).evaluate(element => { element.open = true; });
    const count = () => field('mesh-count').textContent();
    const capture = async name => {
      if (output) await canvas.screenshot({path:join(output,name + '.png')});
    };
    const coords = async (point, name = 'axis') => {
      for (const [axis,value] of point.entries()) await panel.locator('[data-' + name + '="' + axis + '"]').fill(String(value));
    };
    const clickAt = async (x,y) => {
      const box = await canvas.boundingBox();
      await page.mouse.click(box.x + x / 1000 * box.width, box.y + y / 600 * box.height);
    };
    const sphere = async () => {
      await native('mesh-new');
      await field('primitive').selectOption('sphere');
      await command('primitive');
      assert.match(await count(),/^266 vertices/);
    };
    await sphere();
    await field('mode').selectOption('face');
    await field('view').selectOption('Orbit');
    await capture('01-sphere');
    await command('close');

    await sphere();
    await detail('organic');
    await coords([.82,1.38,.94],'factor');
    await command('scale-all');
    await command('fit');
    await field('mode').selectOption('face');
    await field('view').selectOption('Orbit');
    await capture('02-ellipsoid');
    await command('close');

    await sphere();
    await detail('organic');
    await coords([.82,1.38,.94],'factor');
    await command('scale-all');
    // The camera retains the original sphere framing until fitted.
    const zoom = 420 / Math.sqrt(3);
    await clickAt(500 + .41 * zoom,300);
    assert.match(await count(),/XYZ 0.41, 0, 0/);
    await field('proportional').check();
    await field('influence').fill('.50');
    await field('mirror').selectOption('X');
    await coords([.06,.1,0]);
    await command('move');
    await command('undo');
    await clickAt(500 + .41 * zoom,300);
    await field('mirror').selectOption('Off');
    await coords([.14,.12,.02]);
    await command('move');
    await field('smoothing').fill('.55');
    await command('smooth');
    await command('fit');
    await field('mode').selectOption('face');
    await field('view').selectOption('Orbit');
    await capture('03-asymmetric');
    await command('close');

    await native('mesh-new');
    await detail('contours');
    const rings = [
      [-.70,.08,.11,.10],[-.63,.23,.26,.10],[-.48,.35,.38,.07],
      [-.23,.43,.43,.01],[.05,.46,.47,0],[.30,.45,.45,-.02],
      [.51,.36,.36,-.03],[.64,.23,.25,-.04],[.69,.09,.11,-.045]
    ];
    for (const [y,x,z,offset] of rings) {
      await coords([0,y,offset]);
      await field('ring-x').fill(String(x));
      await field('ring-z').fill(String(z));
      await command('curve-ring');
    }
    assert.match(await count(),/9 contours/);
    await field('curve-active').selectOption('3');
    await field('curve-knot').selectOption('0');
    await field('curve-part').selectOption('out');
    await command('curve-read');
    assert.equal(await panel.locator('[data-axis="0"]').inputValue(),'0.43');
    await command('curve-smooth');
    assert.match(await count(),/9 contours/);
    await coords([.43,-.23,.24]);
    await command('curve-set');
    await command('curve-read');
    assert.equal(await panel.locator('[data-axis="2"]').inputValue(),'0.24');
    await field('view').selectOption('Top');
    await canvas.scrollIntoViewIfNeeded();
    const canvasBox = await canvas.boundingBox(), contourZoom = 420 / Math.hypot(.92,1.39,.94);
    const hx = canvasBox.x + (500 + .43 * contourZoom) * canvasBox.width / 1000;
    const hy = canvasBox.y + (300 + .24 * contourZoom) * canvasBox.height / 600;
    await page.mouse.move(hx,hy); await page.mouse.down();
    await page.mouse.move(hx + .04 * contourZoom * canvasBox.width / 1000,hy,{steps:3});
    await page.mouse.up();
    await command('curve-read');
    assert.ok(Number(await panel.locator('[data-axis="0"]').inputValue())>.45);
    await command('undo');
    await command('curve-read');
    assert.equal(await panel.locator('[data-axis="0"]').inputValue(),'0.43');
    await field('view').selectOption('Orbit');
    await capture('04-contours');
    await command('loft');
    assert.match(await count(),/^216 vertices · 408 edges · 194 faces/);
    await command('subdivide-all');
    await detail('organic');
    await field('mode').selectOption('vertex');
    await command('select-all');
    await field('smoothing').fill('.65');
    await command('smooth');
    await field('mode').selectOption('face');
    await field('view').selectOption('Front');
    await capture('05-head-front');
    await field('view').selectOption('Side');
    await capture('06-head-side');
    await field('view').selectOption('Orbit');
    await capture('07-head-perspective');
    await command('close');

    const save = () => Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    const [download] = await save();
    const bytes = await readFile(await download.path());
    const model = JSON.parse(bytes).stage3d.objects.map(object => object.topology);
    assert.equal(model.length,4);
    assert.deepEqual(model.slice(0,3).map(mesh=>mesh.points.length),[266,266,266]);
    assert.equal(model[1].points[0][1],-.69);
    assert.ok(model[2].points.some((point,i)=>point[0]!==model[1].points[i][0] && point[0]>.47));
    assert.equal(model[3].curves.length,9);
    assert.equal(model[3].curves[3].knots[0].out[2],.24);
    assert.ok(model[3].faces.length > 194);
    await page.locator('#project-file').setInputFiles({name:'Organic.ltkstudio',mimeType:'application/json',buffer:bytes});
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Project opened'));
    const [roundTrip] = await save();
    assert.deepEqual(JSON.parse(await readFile(await roundTrip.path())).stage3d.objects.map(object=>object.topology),model);
    assert.deepEqual(errors,[]);
    console.log('Sphere to ellipsoid, proportional asymmetry, Bézier edits, loft, smoothing, undo/redo, and project reopening passed.');
  } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode=1;});
