const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { chromium } = require('playwright');

const partial = readFileSync('app/views/dashboard/live_broadcasts/_broadcast_look.html.erb', 'utf8');
const themes = readFileSync('app/views/dashboard/live_broadcasts/_broadcast_themes.html.erb', 'utf8');
const markup = partial.replace(/<%= render "dashboard\/live_broadcasts\/broadcast_themes", kind: "(frame|background)" %>/g,
  (_, kind) => themes.replace('<%= kind %>', kind));
const preparedMarkup = markup.replace(/data-prepared-frame="<%= prepared_look&\.fetch\('frame'\) %>"/, 'data-prepared-frame="cinema"')
  .replace(/value="<%= prepared_look&\.fetch\('headline'\) %>"/, 'value="CEO update"')
  .replace(/<%= prepared_look&\.fetch\('[^']+'\) %>/g, '');
const script = readFileSync('public/lightek/live/broadcast-look.js', 'utf8');

async function verifyBroadcastLook() {
  // Keep pixel reads in the browser and run the assertions in Node.
  const checks = [];
  const record = (method, ...args) => checks.push([method, args]);
  const assert = (...args) => record('ok', ...args);
  for (const method of ['ok', 'equal', 'deepEqual', 'notDeepEqual']) {
    assert[method] = (...args) => record(method, ...args);
  }
  assert.match = (value, pattern) => assert.ok(pattern.test(value), `Expected ${JSON.stringify(value)} to match ${pattern}`);
  function createCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  function chooseFile(input, file) {
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
  }
  function waitForStatus(element, matches) {
    if (matches(element.textContent)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const observer = new MutationObserver(() => {
        if (!matches(element.textContent)) return;
        clearTimeout(timeout);
        observer.disconnect();
        resolve();
      });
      const timeout = setTimeout(() => {
        observer.disconnect();
        reject(Error(element.textContent));
      }, 4000);
      observer.observe(element, { childList: true, characterData: true, subtree: true });
    });
  }
  const root = window.document.querySelector('main');
  const look = window.LightekBroadcastLook.boot(root);
  const preview = root.querySelector('[data-look-preview]');
  const field = name => root.querySelector('[data-look="' + name + '"]');
  const apply = () => root.querySelector('[data-apply-broadcast-look]').click();
  const clear = () => root.querySelector('[data-clear-broadcast-look]').click();
  const program = createCanvas(1280, 720);
  const ctx = program.getContext('2d');
  const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);

  assert.equal(field('frame').value, 'cinema');
  assert.equal(field('headline').value, 'CEO update');
  look.drawFrame(ctx);
  assert.ok(ctx.getImageData(0, 0, 1280, 720).data.some((value, index) => index % 4 === 3 && value > 0));
  clear();

  for (const style of Array.from(field('frame').options, option => option.value).filter(style => style !== 'off')) {
    ctx.clearRect(0, 0, 1280, 720);
    field('frame').value = style;
    field('frame').dispatchEvent(new window.Event('change'));
    const scores = ['sports', 'gaming'].includes(style);
    assert.equal(root.querySelector('[data-look-score]').hidden, !scores);
    if (scores) field('score').value = 'ATL 24 · NY 17 · FINAL';
    field('frame-color').value = '#ff0000';
    field('headline').value = 'Come to Lightek!';
    apply();
    look.drawFrame(ctx);
    for (const [x, y] of [[640, 4], [640, 715], [4, 360], [1275, 360], [640, 360], [640, 100]]) {
      assert.equal(pixel(x, y)[3], 0, style + ' preserves the open program and the picture edges');
    }
    assert(pixel(40, 32)[3] > 65, style + ' draws a subtle inset bracket');
    const headlineX = style === 'sponsor' ? 1200 : ['cinema', 'entertainment'].includes(style) ? 640 : 68;
    assert(pixel(headlineX, 658)[3] > 230, style + ' draws its headline plate');
    const [red] = pixel(headlineX, 658);
    assert(red < 110, 'the chosen panel tint does not turn into an opaque red strip');
    const topX = ['studio', 'affiliate', 'sponsor'].includes(style) ? 1220 : 55;
    assert(pixel(topX, 55)[3] > 120, style + ' draws a compact identity plate');
    if (scores) assert(pixel(1190, 70)[3] > 230, 'sports score draws in the upper right');
  }
  field('frame').value = 'news';
  field('texture').value = 'scanlines';
  apply();
  ctx.clearRect(0, 0, 1280, 720);
  look.drawFrame(ctx);
  const textured = pixel(80, 648);
  assert.equal(pixel(700, 360)[3], 0, 'scanlines stay inside the graphic plates');
  field('texture').value = 'none';
  apply();
  ctx.clearRect(0, 0, 1280, 720);
  look.drawFrame(ctx);
  assert.notDeepEqual(pixel(80, 648), textured, 'the panel texture selector changes the rendered pixels');
  assert.equal(pixel(700, 360)[3], 0, 'textures are confined to the graphic plates');

  const camera = createCanvas(640, 360);
  camera.videoWidth = 640;
  camera.videoHeight = 360;
  const cameraCtx = camera.getContext('2d');
  const rect = [0, 0, 1280, 720];
  field('frame').value = 'affiliate';
  field('frame').dispatchEvent(new window.Event('change'));
  assert(preview.getContext('2d').getImageData(1220, 55, 1, 1).data[3] > 0);
  ctx.clearRect(0, 0, 1280, 720);
  look.drawFrame(ctx);
  assert.equal(pixel(1220, 55)[3], 0, 'draft station graphics stay private while the previous look is applied');

  field('backdrop').value = 'sports';
  apply();
  cameraCtx.fillStyle = '#00b500';
  cameraCtx.fillRect(0, 0, 640, 360);
  cameraCtx.fillStyle = '#d85d40';
  cameraCtx.fillRect(160, 90, 320, 180);
  assert.equal(look.drawKeyedCamera(ctx, camera, rect, 0), true);
  assert.deepEqual(pixel(640, 360), [216, 93, 64, 255], 'keep the presenter');
  assert.notDeepEqual(pixel(20, 50), [0, 181, 0, 255], 'replace green pixels with studio backdrop');
  const still = pixel(205, 180);
  look.drawKeyedCamera(ctx, camera, rect, 3000);
  assert.deepEqual(pixel(205, 180), still, 'motion off holds the backdrop steady');
  field('motion').checked = true;
  apply();
  look.drawKeyedCamera(ctx, camera, rect, 3000);
  assert.notDeepEqual(pixel(205, 180), still, 'motion on animates the background');

  field('key').value = 'blue';
  apply();
  cameraCtx.fillStyle = '#0044ff';
  cameraCtx.fillRect(0, 0, 640, 360);
  look.drawKeyedCamera(ctx, camera, rect, 3000);
  assert.notDeepEqual(pixel(640, 360), [0, 68, 255, 255], 'blue screen also keys out');

  clear();
  assert.equal(look.drawKeyedCamera(ctx, camera, rect, 0), false);
  ctx.clearRect(0, 0, 1280, 720);
  look.drawFrame(ctx);
  assert.equal(pixel(0, 0)[3], 0, 'clear removes the frame');
  const themeField = (kind, key) => root.querySelector('[data-look-themes="' + kind + '"] [data-theme-' + key + ']');
  field('frame').value = 'news';
  field('frame-color').value = '#32689e';
  field('texture').value = 'brushed';
  field('brand').value = 'Evening Desk';
  themeField('frame', 'name').value = 'Evening';
  themeField('frame', 'save').click();
  field('backdrop').value = 'minimal';
  field('speed').value = '1200';
  field('motion').checked = true;
  themeField('background', 'name').value = 'Evening';
  themeField('background', 'save').click();

  clear();
  field('frame-color').value = '#111111';
  field('speed').value = '2300';
  field('motion').checked = false;
  themeField('frame', 'load').click();
  assert.equal(field('frame-color').value, '#32689e', 'load restores the saved palette');
  assert.equal(field('brand').value, 'Evening Desk');
  assert.equal(field('texture').value, 'brushed', 'theme restores the panel texture');
  assert.equal(field('backdrop').value, 'off', 'loading the frame leaves the background draft alone');
  look.drawFrame(ctx);
  assert.equal(pixel(0, 0)[3], 0, 'loading a theme does not put it on air');
  themeField('background', 'load').click();
  assert.equal(field('backdrop').value, 'minimal');
  assert.equal(field('speed').value, '1200');
  assert.equal(field('motion').checked, true);
  assert.equal(field('key').value, 'blue', 'loading a background retains the current camera calibration');
  const key = 'lightek:broadcast-themes:v1:' + root.querySelector('[data-broadcast-look]').dataset.themeScope + ':frame';
  const stored = JSON.parse(window.localStorage.getItem(key));
  delete stored[0].values.texture;
  window.localStorage.setItem(key, JSON.stringify(stored));
  const reopened = root.cloneNode(true);
  window.LightekBroadcastLook.boot(reopened);
  const legacyList = reopened.querySelector('[data-look-themes="frame"] [data-theme-list]');
  assert.equal(legacyList.options[1].value, 'Evening');
  legacyList.value = 'Evening';
  reopened.querySelector('[data-look="texture"]').value = 'none';
  reopened.querySelector('[data-look-themes="frame"] [data-theme-load]').click();
  assert.equal(reopened.querySelector('[data-look="texture"]').value, 'auto', 'older themes use the style texture');
  themeField('frame', 'delete').click();
  assert.equal(themeField('frame', 'list').options.length, 1, 'delete removes the frame theme');
  assert.equal(themeField('background', 'list').options.length, 2, 'background theme remains available');
  clear();

  // Feed an actual PNG through the browser's file input and image decoder.
  const backdrop = createCanvas(12, 12);
  const backdropCtx = backdrop.getContext('2d');
  backdropCtx.fillStyle = '#aa33bb';
  backdropCtx.fillRect(0, 0, 12, 12);
  const png = await new Promise(resolve => backdrop.toBlob(resolve, 'image/png'));
  chooseFile(field('image'), new File([png], 'set.png', { type: 'image/png' }));
  field('backdrop').value = 'image';
  const notice = root.querySelector('[data-broadcast-look-status]');
  apply();
  await waitForStatus(notice, message => message.startsWith('Applied.'));
  assert.equal(look.drawKeyedCamera(ctx, camera, rect, 0), true);
  assert.deepEqual(pixel(640, 360), [170, 51, 187, 255], 'uploaded image fills the keyed background');
  const importer = themeField('frame', 'import');
  const imported = {
    version: 1, name: 'Affiliate 12', values: {
      frame: 'affiliate', brand: 'Station 12', badge: '', accent: '#ffffff', 'frame-color': '#ececec', markers: false,
      headline: 'Do not import show copy'
    }
  };
  chooseFile(importer, new File([JSON.stringify(imported)], 'look.json', { type: 'application/json' }));
  importer.dispatchEvent(new Event('change'));
  await waitForStatus(themeField('frame', 'status'), message => message.includes('private preview'));
  assert.equal(field('brand').value, 'Station 12');
  assert.equal(field('headline').value, '');
  assert.equal(field('markers').checked, false);
  assert.match(themeField('frame', 'status').textContent, /private preview/);
  ctx.clearRect(0, 0, 1280, 720);
  look.drawFrame(ctx);
  assert.equal(pixel(1220, 55)[3], 0, 'import does not change the on-air overlay');
  themeField('frame', 'save').click();
  assert.equal(themeField('frame', 'list').value, 'Affiliate 12');
  let exported;
  window.URL.createObjectURL = blob => { exported = blob; return 'blob:fixture'; };
  window.HTMLAnchorElement.prototype.click = () => {};
  field('headline').value = 'Tonight’s live headline';
  themeField('frame', 'save').click();
  themeField('frame', 'export').click();
  const shared = JSON.parse(await exported.text());
  assert.equal(shared.version, 1);
  assert.equal(shared.name, 'Affiliate 12');
  assert.equal(shared.values['frame-color'], '#ececec');
  assert.equal(shared.values.markers, false);
  for (const key of ['headline', 'subtitle', 'score']) assert.equal(Object.hasOwn(shared.values, key), false);
  return checks;
}

(async () => {
  const executablePath = process.env.STUDIO_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--no-zygote', '--single-process']
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://studio.test/', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><main>' + preparedMarkup + '</main>'
    }));
    await page.goto('https://studio.test/');
    await page.addScriptTag({ content: script });
    for (const [method, args] of await page.evaluate(verifyBroadcastLook)) assert[method](...args);
    assert.deepEqual(errors, []);
    console.log('STUDIO_LIVE_BROADCAST_LOOK_PASS browser canvas, inset frames, open picture, textures, private draft, green and blue key, animated backdrops, image and theme files');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
