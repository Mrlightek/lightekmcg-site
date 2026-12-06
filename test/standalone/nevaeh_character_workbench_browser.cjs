const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '../..');
const partial = fs.readFileSync(path.join(root, 'app/views/dashboard/nevaeh_os/_character_workbench.html.erb'), 'utf8')
  .replace(/<% Studio::Broadcasting[\s\S]*?<% end %>/, '<option value="4">Lightek Studio</option>');
const html = '<meta name="csrf-token" content="test"><button id="open-character-workbench">Character design</button>' +
  partial + '<script src="/nevaeh/character-workbench.js" defer></script>';

(async () => {
  const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH,
    args: ['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport: {width: 390, height: 844}});
    const emptyPage = await browser.newPage();
    await emptyPage.route('https://empty.test/**', route => route.fulfill(
      route.request().url().endsWith('.js')
        ? {contentType: 'application/javascript', body: fs.readFileSync(path.join(root, 'public/nevaeh/character-workbench.js'))}
        : {contentType: 'text/html', body: html.replace('<option value="4">Lightek Studio</option>', '')}
    ));
    await emptyPage.goto('https://empty.test/dashboard/nevaeh?character_design=1');
    await emptyPage.getByText('No Studio workspace is available.', {exact: false}).waitFor();
    assert.equal(await emptyPage.getByRole('link', {name: 'Open Studio setup'}).getAttribute('href'), '/dashboard/nevaeh?studio=1');
    assert.equal(await emptyPage.getByRole('button', {name: 'Upload image'}).isDisabled(), true);
    await emptyPage.close();
    const errors = [];
    const calls = [];
    const assets = [{id: 11, name: 'Earlier illustration', kind: 'image', status: 'failed',
      error: 'Open Artwork Engine and click Setup Artwork Engine first. /private/path',
      metadata: {portrait_illustration: true, reference_asset_id: 10}},
    {id: 20, name: 'Existing body', kind: 'blend', status: 'ready', native_url: 'present',
      metadata: {face_mount_body: true}}];
    page.on('pageerror', error => errors.push(error.message));

    await page.route('https://studio.test/**', async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.pathname === '/nevaeh/character-workbench.js') {
        return route.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(root, 'public', url.pathname))});
      }
      if (url.pathname.includes('/assets/')) {
        assert.equal(url.searchParams.get('site_id'), '4');
        if (url.pathname.endsWith('/15/original')) return route.fulfill({status: 404, body: ''});
        return route.fulfill({contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="180"><rect width="160" height="180" fill="sienna"/></svg>'});
      }
      if (url.pathname === '/dashboard/studio-broadcasting/uploads') {
        assert.equal(url.searchParams.get('site_id'), '4');
        assert.equal(req.headers()['x-csrf-token'], 'test');
        assert.match(req.postData(), /studio_asset/);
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
            result = {assets: [...assets].reverse()};
            break;
          case 'studio.workspace.asset.import':
            assert.equal(payload.signed_id, 'portrait-blob');
            assets.push({id: 12, name: payload.name, kind: 'image', status: 'ready', proxy_url: 'present'});
            result = {asset_id: 12};
            break;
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
              assert.deepEqual(payload.image_ids, [14]);
              assert.equal(payload.approved_illustration_id, 14);
              assert.equal(payload.face_body_id, 20);
              assert.deepEqual(payload.portrait_toon, {strength: 45, ink_width: 3});
              assert.equal(payload.dialogue, 'Give me a minute. I have an idea.');
              assert.equal(payload.mouth_marks.length, 4);
              assert.ok(payload.mouth_marks[0][0] < payload.mouth_marks[1][0]);
              assert.ok(payload.mouth_marks[2][1] < payload.mouth_marks[3][1]);
              assets.push({id: 32, name: payload.name, kind: 'blend', status: 'ready', native_url: 'present',
                proxy_url: "present", metadata: {portrait_performance: true, portrait_preview: true, face_body_asset_id: 20}});
              result = {asset_id: 32};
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
    await page.getByRole('button', {name: 'Review failed illustration'}).click();
    await page.getByRole('dialog', {name: 'Illustration #11'}).getByText(/Finish Setup Artwork Engine/).waitFor();
    assert.equal(await page.getByText('/private/path', {exact: false}).count(), 0);
    assert.equal(await page.getByRole('button', {name: 'Approve illustration for rig'}).count(), 0);
    await page.getByRole('button', {name: 'Close illustration review'}).click();
    await page.locator('#character-file').setInputFiles({name: 'Portrait.png', mimeType: 'image/png', buffer: Buffer.from('test')});
    await page.getByRole('button', {name: 'Upload image'}).click();
    await page.waitForFunction(() => document.querySelector('#character-portrait').value === '12');
    await page.locator('#character-image-prompt').fill('Use a teal jacket.');
    await page.getByRole('button', {name: 'Revise selected image'}).click();
    await page.waitForFunction(() => document.querySelector('#character-portrait').value === '13');
    await page.getByLabel('Artwork name').fill('Maya artwork');
    await page.getByLabel('Dimension').selectOption('2_5d');
    await page.getByLabel('Add a pose control for each layer').check();
    await page.getByRole('button', {name: 'Build photo artwork'}).click();
    const photo = page.getByRole('link', {name: 'Download photo artwork'});
    await photo.waitFor();
    assert.equal(await photo.getAttribute('href'), '/dashboard/studio-broadcasting/assets/31/native?site_id=4');
    await page.getByLabel('Appearance').selectOption('trace');
    await page.getByRole('button', {name: 'Build Grease Pencil artwork'}).click();
    const artwork = page.getByRole('link', {name: 'Download Grease Pencil project'});
    await artwork.waitFor();
    assert.equal(await artwork.getAttribute('href'), '/dashboard/studio-broadcasting/assets/30/native?site_id=4');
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
    await page.getByText('Mounted on Cast #20').waitFor();
    assert.equal(await performance.getAttribute('href'), '/dashboard/studio-broadcasting/assets/32/native?site_id=4');
    assert.equal(await page.locator('video[aria-label$="rendered portrait preview"]').getAttribute('src'), '/dashboard/studio-broadcasting/assets/32/proxy?site_id=4');
    await page.locator('#character-portrait').selectOption('13');
    await page.getByLabel('Character name').fill('Maya');
    await page.getByRole('button', {name: 'Build template Cast rig'}).click();
    await page.getByRole('button', {name: 'Revise Cast'}).click();
    await page.locator('#character-wardrobe').fill('#794351');
    await page.getByRole('button', {name: 'Save new Cast revision'}).click();
    await page.getByText('Revision of Cast #21').waitFor();
    assert.equal(await page.getByRole('link', {name: 'Download Blender rig'}).count(), 2);
    assert.equal(await page.getByRole('link', {name: 'Download Blender rig'}).first().getAttribute('href'),
      '/dashboard/studio-broadcasting/assets/22/native?site_id=4');
    assert.equal(calls.filter(item => item.capability === 'studio.workspace.cast.create').length, 2);
    await page.goto('https://studio.test/dashboard/nevaeh?character_design=1');
    await page.getByRole('dialog', {name: 'Character design'}).waitFor();
    await page.getByText('Revision of Cast #21').waitFor();
    assert.deepEqual(errors, []);
    console.log('Passed dashboard upload, illustration comparison, revision, load failure, approval, rig and native downloads.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
