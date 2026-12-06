const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '../..');
const partial = fs.readFileSync(path.join(root, 'app/views/dashboard/nevaeh_os/_character_workbench.html.erb'), 'utf8')
  .replace(/<% Studio::Broadcasting[\s\S]*?<% end %>/, '<option value="4">Lightek Studio</option>');
const html = '<meta name="csrf-token" content="test"><link rel="stylesheet" href="/nevaeh/character-workbench.css"><button id="open-character-workbench">Character design</button>' +
  partial + '<script src="/nevaeh/head-cutout.js" defer></script><script src="/nevaeh/character-workbench.js" defer></script>';

(async () => {
  const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH,
    args: ['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport: {width: 390, height: 844}});
    const emptyPage = await browser.newPage();
    await emptyPage.route('https://empty.test/**', route => route.fulfill(
      route.request().url().endsWith('.js')
        ? {contentType: 'application/javascript', body: fs.readFileSync(path.join(root, 'public', new URL(route.request().url()).pathname))}
        : {contentType: 'text/html', body: html.replace('<option value="4">Lightek Studio</option>', '')}
    ));
    await emptyPage.goto('https://empty.test/dashboard/nevaeh?character_design=1');
    await emptyPage.getByText('No Studio workspace is available.', {exact: false}).waitFor();
    assert.equal(await emptyPage.getByRole('link', {name: 'Open Studio setup'}).getAttribute('href'), '/dashboard/nevaeh?studio=1');
    await emptyPage.getByRole('button', {name: 'Portraits', exact: true}).click();
    assert.equal(await emptyPage.getByRole('button', {name: 'Upload image'}).isDisabled(), true);
    await emptyPage.close();
    const errors = [];
    const calls = [];
    let cutoutUploads = 0;
    const sourceRequests = [];
    const savedCutouts = new Map();
    const sampleImage = mime => page.evaluate(type => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 180;
      const context = canvas.getContext('2d');
      context.fillStyle = '#bd7251';
      context.fillRect(0, 0, 160, 180);
      return canvas.toDataURL(type).split(',')[1];
    }, mime).then(data => Buffer.from(data, 'base64'));
    const png = await sampleImage('image/png');
    const assets = [{id: 11, name: 'Earlier illustration', kind: 'image', status: 'failed',
      error: 'Open Artwork Engine and click Setup Artwork Engine first. /private/path',
      metadata: {portrait_illustration: true, reference_asset_id: 10, can_organize: true}},
    {id: 10, name: 'Earlier rig attempt', kind: 'blend', status: 'failed',
      metadata: {can_organize: true}},
    {id: 20, name: 'Existing body', kind: 'blend', status: 'ready', native_url: 'present',
      metadata: {face_mount_body: true}}];
    const archived = new Set();
    page.on('pageerror', error => errors.push(error.message));

    await page.route('https://studio.test/**', async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (['/nevaeh/character-workbench.js', '/nevaeh/head-cutout.js'].includes(url.pathname)) {
        return route.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(root, 'public', url.pathname))});
      }
      if (url.pathname === '/nevaeh/character-workbench.css') {
        return route.fulfill({contentType: 'text/css', body: fs.readFileSync(path.join(root, 'public', url.pathname))});
      }
      if (url.pathname.includes('/assets/')) {
        assert.equal(url.searchParams.get('site_id'), '4');
        if (url.pathname.endsWith('/cutout-source')) {
          sourceRequests.push(url.pathname);
          return route.fulfill({contentType: 'image/png', body: png});
        }
        const savedCutout = savedCutouts.get(url.pathname);
        if (savedCutout) return route.fulfill({contentType: 'image/png', body: savedCutout});
        if (url.pathname.endsWith('/15/original')) return route.fulfill({status: 404, body: ''});
        return route.fulfill({contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="180"><rect width="160" height="180" fill="sienna"/></svg>'});
      }
      if (url.pathname === '/dashboard/studio-broadcasting/uploads') {
        assert.equal(url.searchParams.get('site_id'), '4');
        assert.equal(req.headers()['x-csrf-token'], 'test');
        assert.match(req.postData(), /studio_asset/);
        if (req.postData().includes('head cutout.png')) {
          const multipart = req.postDataBuffer();
          const start = multipart.indexOf(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
          const end = multipart.indexOf(Buffer.from([73, 69, 78, 68, 174, 66, 96, 130]), start);
          assert.ok(start >= 0 && end > start);
          cutoutUploads++;
          savedCutouts.set('/dashboard/studio-broadcasting/assets/' + (15 + cutoutUploads) + '/proxy',
            multipart.subarray(start, end + 8));
          return route.fulfill({json: {signed_id: 'cutout-' + cutoutUploads, content_type: 'image/png'}});
        }
        return route.fulfill({json: {signed_id: 'portrait-blob', content_type: 'image/png'}});
      }
      if (url.pathname === '/dashboard/studio-broadcasting/execute') {
        assert.equal(url.searchParams.get('site_id'), '4');
        assert.equal(req.headers()['x-csrf-token'], 'test');
        const {capability, payload} = req.postDataJSON();
        calls.push({capability, payload});
        let result;
        switch (capability) {
          case 'studio.workspace.assets.list':
            assert.equal(payload.surface, 'character_design');
            result = {assets: assets.filter(asset => archived.has(asset.id) === !!payload.archived).reverse()};
            break;
          case 'studio.workspace.assets.archive':
            assert.ok(payload.asset_ids.length);
            for (const id of payload.asset_ids) {
              assert.ok(assets.find(asset => asset.id === id)?.metadata.can_organize);
              if (payload.archived) archived.add(id);
              else archived.delete(id);
            }
            result = {asset_ids: payload.asset_ids, archived: payload.archived};
            break;
          case 'studio.workspace.asset.import': {
            const id = { 'portrait-blob': 12, 'cutout-1': 16, 'cutout-2': 17 }[payload.signed_id];
            assert.ok(id);
            assets.push({id, name: payload.name, kind: 'image', status: 'ready', proxy_url: 'present'});
            result = {asset_id: id};
            break;
          }
          case 'studio.workspace.project.create':
            result = {scene_id: 90};
            break;
          case 'studio.workspace.ai.status':
            result = {genesis_workers: [{id: 'local', image: true}], recipes: [{id: 'image_revision', ready: true}]};
            break;
          case 'studio.workspace.ai.generate':
            assert.equal(payload.recipe, 'image_revision');
            assert.equal(payload.input_asset_id, 12);
            assert.equal(payload.scene_id, 90);
            assert.equal(payload.prompt, 'Use a teal jacket.');
            assets.push({id: 13, name: 'Portrait revision', kind: 'image', status: 'ready', proxy_url: 'present'});
            result = {asset_id: 13};
            break;
          case 'studio.workspace.artwork.illustrate': {
            const revision = payload.revision_of_illustration_id;
            const id = revision ? 15 : 14;
            assert.equal(payload.style, 'closer');
            if (revision) {
              assert.equal(revision, 14);
              assert.equal(payload.image_id, undefined);
              assert.equal(payload.direction, 'Keep her skin tone and hair close to the source.');
            } else {
              assert.equal(payload.image_id, 13);
            }
            assets.push({id, name: 'Maya illustrated', kind: 'image', status: 'ready', url: 'present',
              metadata: {portrait_illustration: true, reference_asset_id: 13, illustration_revision_of_id: revision}});
            result = {asset_id: id};
            break;
          }
          case 'studio.workspace.artwork.create':
            assert.equal(payload.mode, '2_5d');
            assert.equal(payload.role, 'character');
            assert.equal(payload.rig, true);
            assert.ok(['photo', 'trace', 'portrait'].includes(payload.look));
            if (payload.look === 'portrait') {
              const cutout = payload.image_ids[0] === 16;
              assert.deepEqual(payload.image_ids, [cutout ? 16 : 14]);
              assert.equal(payload.approved_illustration_id, cutout ? undefined : 14);
              assert.equal(payload.face_body_id, 20);
              assert.deepEqual(payload.portrait_toon, cutout ? undefined : {strength: 45, ink_width: 3});
              assert.equal(payload.dialogue, 'Give me a minute. I have an idea.');
              assert.equal(payload.mouth_marks.length, 4);
              assert.ok(payload.mouth_marks[0][0] < payload.mouth_marks[1][0]);
              assert.ok(payload.mouth_marks[2][1] < payload.mouth_marks[3][1]);
              const id = cutout ? 33 : 32;
              assets.push({id, name: payload.name, kind: 'blend', status: 'ready', native_url: 'present',
                proxy_url: "present", metadata: {portrait_performance: true, portrait_preview: true, face_body_asset_id: 20}});
              result = {asset_id: id};
              break;
            }
            assert.deepEqual(payload.image_ids, [13]);
            const photo = payload.look === 'photo';
            assets.push({id: photo ? 31 : 30, name: payload.name, kind: 'blend', status: 'ready', native_url: 'present',
              metadata: {grease_pencil: !photo, photo_artwork: photo}});
            result = {asset_id: photo ? 31 : 30};
            break;
          case 'studio.workspace.cast.create': {
            const id = payload.revision_of_asset_id ? 22 : 21;
            if (id === 21) {
              assert.equal(payload.portrait_asset_id, 13);
              assert.equal(payload.style, 'illustrated');
            } else {
              assert.equal(payload.revision_of_asset_id, 21);
              assert.equal(payload.wardrobe, '#794351');
              assert.equal(payload.portrait_asset_id, undefined);
            }
            assets.push({id, name: payload.name, kind: 'blend', status: 'ready', native_url: 'present',
              metadata: {can_revise: true, registered_cast: true, revision_of_asset_id: payload.revision_of_asset_id,
                performer_build: payload}});
            result = {asset_id: id};
            break;
          }
          default:
            throw Error('Unexpected capability ' + capability);
        }
        return route.fulfill({json: {status: 'completed', result}});
      }
      return route.fulfill({contentType: 'text/html', body: html});
    });

    await page.goto('https://studio.test/dashboard/nevaeh');
    await page.getByRole('button', {name: 'Character design'}).click();
    await page.getByRole('dialog', {name: 'Character design'}).waitFor();
    const view = name => page.getByRole('button', {name, exact: true}).click();
    assert.equal(await page.getByRole('button', {name: 'Library', exact: true}).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByRole('button', {name: 'Upload image'}).count(), 0);
    await page.getByRole('button', {name: 'Review failed illustration'}).click();
    await page.getByRole('dialog', {name: 'Illustration #11'}).getByText(/Finish Setup Artwork Engine/).waitFor();
    assert.equal(await page.getByText('/private/path', {exact: false}).count(), 0);
    assert.equal(await page.getByRole('button', {name: 'Approve illustration for rig'}).count(), 0);
    await page.getByRole('button', {name: 'Close illustration review'}).click();
    await page.getByLabel('Show', {exact: true}).selectOption('failed');
    await view('Organize');
    await view('Select visible');
    await page.getByText('2 selected', {exact: true}).waitFor();
    await view('Archive selected');
    await page.getByText('2 assets archived. Restore from Archived.').waitFor();
    assert.equal(await page.getByText('Earlier illustration', {exact: true}).count(), 0);
    await page.goto('https://studio.test/dashboard/nevaeh?character_design=1');
    await page.getByText('Existing body', {exact: true}).waitFor();
    assert.equal(await page.getByText('Earlier illustration', {exact: true}).count(), 0);
    await page.getByLabel('Show', {exact: true}).selectOption('archived');
    await view('Organize');
    await page.getByRole('checkbox', {name: 'Select Earlier illustration #11'}).check();
    await view('Restore selected');
    await page.getByText('1 asset restored to the active library.').waitFor();
    await page.getByText('Earlier rig attempt', {exact: true}).waitFor();
    await page.getByLabel('Show', {exact: true}).selectOption('active');
    await view('Organize');
    await page.getByLabel('Search library').fill('#11');
    await page.getByText('Earlier illustration', {exact: true}).waitFor();
    assert.equal(await page.getByText('Existing body', {exact: true}).count(), 0);
    await page.getByLabel('Search library').clear();
    await view('Portraits');
    await page.locator('#character-file').setInputFiles({name: 'Portrait.png', mimeType: 'image/png', buffer: Buffer.from('test')});
    await page.getByRole('button', {name: 'Upload image'}).click();
    await page.waitForFunction(() => document.querySelector('#character-portrait').value === '12');
    await page.locator('#character-image-prompt').fill('Use a teal jacket.');
    await page.getByRole('button', {name: 'Revise selected image'}).click();
    await page.waitForFunction(() => document.querySelector('#character-portrait').value === '13');
    await view('Build');
    await page.getByLabel('Artwork name').fill('Maya artwork');
    await page.getByLabel('Dimension').selectOption('2_5d');
    await page.getByLabel('Add a pose control for each layer').check();
    await page.getByRole('button', {name: 'Build photo artwork'}).click();
    const photo = page.getByRole('link', {name: 'Download photo artwork'});
    await photo.waitFor();
    assert.equal(await photo.getAttribute('href'), '/dashboard/studio-broadcasting/assets/31/native?site_id=4');
    await view('Build');
    await page.getByLabel('Appearance').selectOption('trace');
    await page.getByRole('button', {name: 'Build Grease Pencil artwork'}).click();
    const artwork = page.getByRole('link', {name: 'Download Grease Pencil project'});
    await artwork.waitFor();
    assert.equal(await artwork.getAttribute('href'), '/dashboard/studio-broadcasting/assets/30/native?site_id=4');
    await view('Portraits');
    await page.getByRole('button', {name: 'Generate illustrated portrait locally'}).click();
    const originalCard = page.locator('article').filter({hasText: 'Image #14'});
    await originalCard.getByRole('button', {name: 'Preview illustration'}).click();
    const illustration = page.getByRole('dialog', {name: 'Illustration #14'});
    const sourceImage = illustration.getByRole('img', {name: 'Source photo'});
    await sourceImage.waitFor();
    assert.equal(await sourceImage.getAttribute('src'), '/dashboard/studio-broadcasting/assets/14/illustration-reference?site_id=4');
    assert.equal(await illustration.getByRole('link', {name: 'Open full-size generated illustration'}).getAttribute('href'),
      '/dashboard/studio-broadcasting/assets/14/original?site_id=4');
    await illustration.getByLabel('Revision direction (optional)').fill('Keep her skin tone and hair close to the source.');
    await illustration.getByRole('button', {name: 'Generate new version from source'}).click();
    await page.locator('article').filter({hasText: 'Image #15'}).getByRole('button', {name: 'Preview illustration'}).click();
    const brokenPreview = page.getByRole('dialog', {name: 'Illustration #15'});
    await brokenPreview.getByText('Generated illustration could not be loaded.', {exact: false}).waitFor();
    assert.equal(await brokenPreview.getByRole('button', {name: 'Approve illustration for rig'}).isDisabled(), true);
    await page.keyboard.press('Escape');
    await originalCard.getByRole('button', {name: 'Preview illustration'}).click();
    await illustration.getByRole('button', {name: 'Approve illustration for rig'}).click();
    const buildPerformance = page.getByRole('button', {name: 'Build portrait performance rig'});
    assert.equal(await buildPerformance.isDisabled(), true);
    await page.getByLabel('Mount face on Cast body').selectOption('20');
    await page.getByLabel('Face shading').selectOption('toon');
    await page.getByLabel('Outline width (pixels)').fill('3');
    const markImage = page.getByRole('img', {name: /place lip marks/});
    for (const [x, y] of [[65, 107], [95, 107], [80, 104], [80, 111]]) {
      await markImage.click({position: {x, y}});
    }
    await buildPerformance.click();
    const performance = page.getByRole('link', {name: 'Download portrait performance rig'});
    await performance.waitFor();
    await page.locator('article').filter({hasText: 'Portrait performance #32'}).locator('summary').click();
    await page.getByText('Mounted on Cast #20').waitFor();
    assert.equal(await performance.getAttribute('href'), '/dashboard/studio-broadcasting/assets/32/native?site_id=4');
    assert.equal(await page.locator('video[aria-label$="rendered portrait preview"]').getAttribute('src'), '/dashboard/studio-broadcasting/assets/32/proxy?site_id=4');
    await view('Build');
    await page.getByText('Template Cast rigs', {exact: true}).click();
    await page.locator('#character-portrait').selectOption('13');
    await page.getByLabel('Character name').fill('Maya');
    await page.getByRole('button', {name: 'Build template Cast rig'}).click();
    await page.getByRole('button', {name: 'Revise Cast'}).click();
    await page.locator('#character-wardrobe').fill('#794351');
    await page.getByRole('button', {name: 'Save new Cast revision'}).click();
    await page.locator('article').filter({hasText: 'Cast #22'}).locator('summary').click();
    await page.getByText('Revision of Cast #21').waitFor();
    assert.equal(await page.getByRole('link', {name: 'Download Blender rig'}).count(), 2);
    assert.equal(await page.getByRole('link', {name: 'Download Blender rig'}).first().getAttribute('href'),
      '/dashboard/studio-broadcasting/assets/22/native?site_id=4');
    assert.equal(calls.filter(item => item.capability === 'studio.workspace.cast.create').length, 2);
    await page.goto('https://studio.test/dashboard/nevaeh?character_design=1');
    await page.getByRole('dialog', {name: 'Character design'}).waitFor();
    await page.locator('article').filter({hasText: 'Cast #22'}).waitFor();
    await view('Portraits');
    await page.locator('#character-portrait').selectOption('13');
    await page.getByRole('button', {name: 'Create head cutout'}).click();
    const cutout = page.getByRole('dialog', {name: 'Create head cutout'});
    const source = cutout.locator('#character-cutout-source');
    const preview = cutout.locator('#character-cutout-preview');
    async function traceHead() {
      for (const [x, y] of [[40, 35], [110, 35], [115, 110], [50, 130]]) {
        await source.click({position: {x, y}});
      }
      await cutout.getByRole('button', {name: 'Undo point'}).click();
      await source.click({position: {x: 50, y: 130}});
      const alpha = await preview.evaluate(canvas => {
        const context = canvas.getContext('2d');
        return [
          context.getImageData(0, 0, 1, 1).data[3],
          context.getImageData(canvas.width - 1, canvas.height - 1, 1, 1).data[3],
          context.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data[3]
        ];
      });
      assert.deepEqual(alpha, [0, 0, 255]);
    }
    await source.waitFor();
    assert.deepEqual(sourceRequests, ['/dashboard/studio-broadcasting/assets/13/cutout-source']);
    await traceHead();
    await cutout.getByRole('button', {name: 'Save transparent PNG'}).click();
    await page.waitForFunction(() => document.querySelector('#character-portrait').value === '16');
    await page.getByText('Head cutout #16 is ready and selected.').waitFor();
    assert.equal(await page.getByLabel('Appearance').inputValue(), 'portrait');
    const decoded = await page.getByRole('img', {name: /place lip marks/}).evaluate(async image => {
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      return {width: canvas.width, height: canvas.height, border: context.getImageData(0, 0, 1, 1).data[3]};
    });
    assert.ok(decoded.width < 160 && decoded.height < 180);
    assert.equal(decoded.border, 0);
    await page.getByLabel('Mount face on Cast body').selectOption('20');
    await page.getByLabel('Face shading').selectOption('source');
    await page.getByLabel('Artwork name').fill('Mount the saved cutout');
    const cutoutMarks = page.getByRole('img', {name: /place lip marks/});
    for (const [x, y] of [[35, 70], [65, 70], [50, 67], [50, 73]]) {
      await cutoutMarks.click({position: {x, y}});
    }
    const [mountRequest] = await Promise.all([
      page.waitForRequest(req => req.url().includes('/execute') && req.postDataJSON()?.capability === 'studio.workspace.artwork.create'),
      page.getByRole('button', {name: 'Build portrait performance rig'}).click()
    ]);
    assert.deepEqual(mountRequest.postDataJSON().payload.image_ids, [16]);
    await page.locator('#character-assets article').filter({hasText: 'Mount the saved cutout'}).waitFor({state: 'attached'});
    await view('Portraits');
    await page.getByRole('button', {name: 'Create head cutout'}).click();
    const jpeg = await sampleImage('image/jpeg');
    await cutout.getByLabel('Choose a front-facing JPG or PNG').setInputFiles(
      {name: 'Local.jpg', mimeType: 'image/jpeg', buffer: jpeg});
    await traceHead();
    await cutout.getByRole('button', {name: 'Save transparent PNG'}).click();
    await page.waitForFunction(() => document.querySelector('#character-portrait').value === '17');
    assert.equal(cutoutUploads, 2);
    assert.deepEqual(errors, []);
    console.log('Passed Character Design navigation, archive and restore, illustration review, rigging, and JPG/PNG cutouts.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
