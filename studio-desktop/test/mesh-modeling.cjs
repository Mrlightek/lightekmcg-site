/* Run against the local Studio worker with Playwright and Chromium. */
const assert = require('node:assert/strict');
const {mkdir, readFile} = require('node:fs/promises');
const {join} = require('node:path');
const {chromium} = require('playwright');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.LTK_CHROMIUM,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader']});
  const page = await browser.newPage({acceptDownloads: true, viewport: {width: 1500, height: 960}});
  const output = process.env.LTK_TEST_OUTPUT;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    if (output) await mkdir(output, {recursive:true});
    await page.goto(process.env.LTK_STUDIO_URL ?? 'http://127.0.0.1:18769/');
    await page.waitForFunction(() => typeof window.lightekNativeCommand === 'function');
    const native = key => page.evaluate(command => window.lightekNativeCommand(command), key);
    const editor = page.locator('#mesh-workspace');
    const field = selector => editor.locator(selector);
    const canvas = field('canvas');
    const button = key => field('[data-mesh="' + key + '"]');
    const check = async expected => {
      assert.match(await field('[data-mesh-count]').textContent(), expected, await field('[data-mesh-status]').textContent());
    };
    const capture = path => output ? canvas.screenshot({path:join(output,path+'.png')}) : Promise.resolve();
    const coords = async point => {
      for (const [axis,value] of point.entries()) await field('[data-axis="' + axis + '"]').fill(String(value));
    };
    const point = async xyz => { await coords(xyz); await button('point').click(); };
    const clickAt = async ([x,y], shift = false) => {
      const box = await canvas.boundingBox();
      await canvas.click({position:{x:x*box.width/1000, y:y*box.height/600},modifiers:shift?['Shift']:[]});
    };
    const project = ([x,y]) => [500+x*245,300-y*245];
    const connect = async (ids, vertices, operation) => {
      for (const [index,id] of ids.entries()) await clickAt(project(vertices[id]),index>0);
      await button(operation).click();
      assert.equal(await field('[data-mesh-status]').textContent(),'');
    };
    const duration = page.getByLabel('Scene length (seconds)',{exact:true});
    await duration.fill('1');
    await duration.press('Enter');
    await native('mesh-new');
    await editor.waitFor({state:'visible'});
    const render = () => page.locator('#viewport').evaluate(canvas => canvas.toDataURL());
    const emptyFrame = await render();
    const square = [[-.52,-.46,0],[.52,-.46,0],[.52,.46,0],[-.52,.46,0]];
    await point(square[0]); await check(/^1 vertices · 0 edges · 0 faces/); await capture('01-point');
    await point(square[1]); await connect([0,1],square,'connect');
    await check(/^2 vertices · 1 edges · 0 faces/); await capture('02-edge');
    await point(square[2]); await point(square[3]); await connect([0,1,2,3],square,'face');
    await check(/^4 vertices · 4 edges · 1 faces/); await capture('03-polygon');
    await field('[data-mode]').selectOption('face'); await clickAt([500,300]); await coords([0,0,.54]); await button('extrude').click();
    await check(/^8 vertices · 12 edges · 6 faces/);
    await field('[data-view]').selectOption('Orbit'); await button('fit').click(); await capture('04-form');
    await field('[data-view]').selectOption('Front');
    await button('subdivide-all').click(); await check(/^26 vertices · 48 edges · 24 faces/);
    await field('[data-mode]').selectOption('edge');
    const box = await canvas.boundingBox();
    const scale = 420 / Math.hypot(1.04,.92,.54);
    const p = [500 + .26 * scale,300 - .46 * scale];
    await clickAt(p); await check(/1 selected/);
    await coords([.03,.13,0]); await button('move').click();
    assert.equal(await field('[data-mesh-status]').textContent(),'');
    await field('[data-mode]').selectOption('vertex');
    await field('[data-view]').selectOption('Orbit'); await capture('05-contour');
    await field('[data-view]').selectOption('Front'); await field('[data-brush]').selectOption('raise');
    // A stroke near the exposed center edits the cap and retains the back.
    await page.mouse.move(box.x + box.width * .49,box.y + box.height * .5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .51,box.y + box.height * .5,{steps:3});
    await page.mouse.up();
    assert.equal(await field('[data-mesh-status]').textContent(),'');
    await field('[data-brush]').selectOption('');
    await field('[data-view]').selectOption('Orbit'); await capture('06-sculpt');
    await button('undo').click(); await button('redo').click();
    await button('close').click();
    await editor.waitFor({state:'hidden'});
    const [download] = await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    const saved = await download.path();
    const document = JSON.parse(await readFile(saved,'utf8'));
    const topology = document.stage3d.objects[0].topology;
    assert.equal(topology.faces.length,24);
    assert.ok(topology.points.some(p=>p[2]>.54));
    assert.equal(topology.points.filter(p=>p[2]===0).length,9);
    assert.ok(topology.points.some(p=>p[1]>.46));
    assert.equal(document.duration,1);
    const before = await render();
    assert.notEqual(before,emptyFrame);
    await page.locator('#project-file').setInputFiles({name:'Mesh.ltkstudio',mimeType:'application/json',buffer:await readFile(saved)});
    await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('opened'));
    assert.equal(await render(),before);
    await native('mesh-edit');
    await check(/^26 vertices · 48 edges · 24 faces/);
    await button('close').click();
    const [movie] = await Promise.all([page.waitForEvent('download',{timeout:60000}),page.locator('#export').click()]);
    const video = await readFile(await movie.path());
    assert.equal(video.subarray(4,8).toString(),'ftyp');
    // Hand-placed cheek and jaw control points. The last view shows their depth.
    await native('mesh-new');
    const anatomy = [
      [-.65,.60,.02],[-.28,.68,.27],[.28,.68,.27],[.65,.60,.02],
      [-.64,.16,.04],[-.28,.18,.47],[.28,.18,.47],[.64,.16,.04],
      [-.51,-.28,.02],[-.23,-.32,.37],[.23,-.32,.37],[.51,-.28,.02],
      [-.28,-.58,.05],[-.13,-.68,.29],[.13,-.68,.29],[.28,-.58,.05]
    ];
    for (const xyz of anatomy) await point(xyz);
    for (const start of [0,4,8]) {
      for (let column=0;column<3;column++) {
        const i = start + column;
        await connect([i+4,i+5,i+1,i],anatomy,'face');
      }
    }
    await check(/^16 vertices · 24 edges · 9 faces/);
    await button('subdivide-all').click();
    await check(/^49 vertices · 84 edges · 36 faces/);
    await field('[data-view]').selectOption('Orbit'); await button('fit').click(); await capture('07-anatomy');
    await button('close').click();
    assert.deepEqual(errors,[]);
    console.log('Studio modeling, ordered visual checks, persisted topology, and Stage round-trip passed.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
