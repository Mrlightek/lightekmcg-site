const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {execFileSync} = require('node:child_process');
const {join} = require('node:path');
const {chromium} = require('playwright');

async function main() {
  const directory = process.env.LTK_TEST_OUTPUT;
  if (directory) await fs.mkdir(directory, {recursive: true});
  const viewport = {width: 1440, height: 960};
  const browser = await chromium.launch({executablePath: process.env.LTK_CHROMIUM, args: ['--no-sandbox']});
  const context = await browser.newContext({acceptDownloads: true, viewport,
    ...(directory && process.env.LTK_RECORD_WORKFLOW ? {recordVideo: {dir: directory, size: viewport}} : {})});
  const page = await context.newPage();
  const errors = [], timings = {};
  const start = performance.now();
  page.on('pageerror', error => errors.push(error.message));
  const button = (name, scope = page) => scope.getByRole('button', {name, exact: true});
  const click = (name, scope) => button(name, scope).click();
  const section = name => page.getByText(name, {exact: true}).click();
  const capture = async name => {
    if (directory) await page.screenshot({path: join(directory, name + '.png')});
    if (process.env.LTK_RECORD_WORKFLOW) await page.waitForTimeout(650);
  };
  const shot = name => page.locator('.canvas-shot').filter({has: page.getByText(name, {exact: true})});
  const pixels = () => page.locator('#viewport').evaluate(canvas => canvas.toDataURL());
  const slider = page.getByRole('slider', {name: 'Scene position'});
  const download = async (control, name, timeout = 30000) => {
    const [file] = await Promise.all([page.waitForEvent('download', {timeout}), click(control)]);
    if (directory && name) await file.saveAs(join(directory, name));
    return {file, name: file.suggestedFilename()};
  };
  const save = async name => {
    const result = await download('Save project', name);
    const bytes = await fs.readFile(await result.file.path());
    return {...result, bytes, project: JSON.parse(bytes)};
  };
  const open = async saved => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('Open')]);
    await chooser.setFiles({name: saved.name, mimeType: 'application/json', buffer: saved.bytes});
    await page.getByText('Project opened', {exact: true}).waitFor();
  };
  const mark = label => { timings[label] = Math.round(performance.now() - start); };
  const launch = async () => {
    await page.goto(process.env.LTK_STUDIO_URL ?? 'http://127.0.0.1:18783');
    await page.getByText('Local workspace ready', {exact: true}).waitFor();
  };
  const create = async episode => {
    await click('Use Harbour Light');
    await page.getByLabel('Project name', {exact: true}).fill('The Spare Key');
    await page.getByLabel('Episode', {exact: true}).fill(String(episode));
    if (episode === 1) await capture('04-Production-Setup');
    await click('Create editable production');
    await page.getByRole('heading', {name: 'Story canvas', exact: true}).waitFor();
  };
  const title = async (shotName, headline, detail, review) => {
    await shot(shotName).click();
    const form = page.locator('[data-decision="canvas-title"]');
    if (!await form.isVisible()) await section('On-screen titles');
    await form.getByLabel('On-screen title').fill(headline);
    await form.getByLabel('Second line').fill(detail);
    const original = await pixels();
    await click('Preview title', form);
    await page.getByText('Preview of proposed change', {exact: true}).waitFor();
    assert.notEqual(await pixels(), original);
    if (review) {
      await capture(review);
      await click('Discard preview');
      assert.equal(await pixels(), original);
      await form.getByLabel('On-screen title').fill(headline);
      await form.getByLabel('Second line').fill(detail);
      await click('Preview title', form);
    }
    await click('Apply change');
  };

  try {
    await launch();
    assert.equal(await page.locator('.starter-workflows button').count(), 8);
    await capture('01-Launcher');
    await click('Film & Television');
    await page.getByRole('region', {name: 'Production packs'}).waitFor();
    await capture('02-Film-Gallery');
    const samples = [];
    for (const pack of ['The Last Mile', 'Look Up', 'Harbour Light']) {
      await click('Preview ' + pack);
      await button('Pause scene').waitFor();
      await slider.focus();
      await slider.press('Home');
      for (let press = 0; press < 4; press++) await slider.press('PageUp');
      const at = Number(await slider.inputValue());
      assert.ok(at > 0);
      samples.push(await pixels());
      if (pack === 'Harbour Light') await capture('03-Live-Pack-Preview');
    }
    assert.equal(new Set(samples).size, 3);
    mark('packPreviews');
    await create(1);
    await capture('05-Story-Canvas');
    const base = (await save()).project;
    assert.equal(base.productionStarter.key, 'harbour-light');

    await title('Opening title', 'The Spare Key', 'Episode 1 · Before the ferry', '06-Opening-Title-Preview');
    await title('The office at closing', 'The last ferry leaves in ten minutes.', '');
    await title('Mara stays', 'My key only locks it from the outside.', 'Mara');
    await title('Ellis listens', 'Then take mine. I work the first ferry.', 'Ellis');
    await title('A shared watch', 'By dawn, each would have the other’s key.', '');
    await title('Closing credits', 'The End', 'Illustrated cut · Lightek Studio');

    await shot('Mara stays').click();
    await section('Framing and beat');
    await page.getByLabel('Shot name').fill('Mara offers her key');
    await page.getByLabel('Camera framing').selectOption('close');
    await page.getByLabel('Story beat').fill('Mara explains why she cannot lock up after Ellis leaves.');
    await click('Preview framing');
    await click('Apply change');
    const setCast = async (shotName, person) => {
      await shot(shotName).click();
      const form = page.locator('[data-decision="canvas-link"]');
      if (!await form.isVisible()) await section('Cast and place');
      await form.getByLabel('Keep the whole cast connected').uncheck();
      await form.getByLabel(person, {exact: true}).check();
      await click('Preview connections');
      await click('Apply change');
    };
    await setCast('Mara offers her key', 'Mara');
    await setCast('Ellis listens', 'Ellis');
    await click('Performance');
    await capture('07a-Performance');
    await click('People');
    await capture('07-Cast');
    await click('Places');
    await capture('08-Setting');
    await click('Composition');
    await click('Cool');
    await capture('09-Shared-Composition');
    await click('Apply change');
    await click('Undo');
    const afterUndo = (await save()).project;
    assert.deepEqual(afterUndo.shots[0].lighting, base.shots[0].lighting);
    await click('Redo');
    await click('Production cut');

    await section('Work with Nevaeh');
    await page.getByLabel('What would you like to change?').fill('Set the score level to 24%');
    await click('Review suggestion');
    await click('Apply change');
    await capture('10-Production-and-Score');
    await section('Assemble production');
    await click('Review assembled cut');
    assert.equal(await page.getByRole('region', {name: 'Cut review'}).locator('li').count(), 1);
    await button('Save editable cut').scrollIntoViewIfNeeded();
    await capture('11-Assembly-Review');
    await download('Save editable cut', 'The-Spare-Key.ltkcut');
    await click('Close cut review');
    await section('Starter runtime and titles');
    const opener = await download('Save reusable opening', 'The-Spare-Key-Opening.ltkstudio');
    const originalTitle = JSON.parse(await fs.readFile(await opener.file.path()));
    assert.equal(originalTitle.titles[0].detail, 'Episode 1 · Before the ferry');

    const final = await save('The-Spare-Key-Episode-1.ltkstudio');
    assert.equal(final.project.musicGain, .24);
    assert.deepEqual(final.project.scoreNotes, base.scoreNotes);
    assert.equal(final.project.shots[2].focal, 63);
    assert.deepEqual(final.project.shots[3].canvasLinks.cast, ['ellis']);
    assert.equal(final.project.duration, 30);
    assert.equal(final.project.titles[5].text, 'The End');
    mark('episodeOneSaved');
    await launch();
    await click('Film & Television');
    await create(2);
    const second = await save('The-Spare-Key-Episode-2-Template.ltkstudio');
    assert.equal(second.project.productionStarter.recap, 'awaiting-reviewed-source');
    assert.notEqual(second.project.shots[1].id, final.project.shots[1].id);
    assert.equal(second.project.titles[0].detail, 'Episode 2');
    await page.getByText('Recap unavailable until you have an authorized, reviewed episode-one source.',
      {exact: true}).scrollIntoViewIfNeeded();
    await capture('12-Independent-Episode');

    await open(final);
    assert.deepEqual((await save()).project, final.project);
    await capture('13-Reopened-Episode');
    await click('Play scene');
    await button('Pause scene').waitFor();
    await page.waitForFunction(() => Number(document.getElementById('creative-scrub').value) >= 99);
    await click('Pause scene');
    await capture('14-Playback');
    if (process.env.LTK_W1_RENDER !== '0') {
      await click('Export MP4');
      await button('Cancel export').waitFor();
      await click('Cancel export');
      await page.getByText('Export canceled.', {exact: true}).waitFor();
      assert.deepEqual((await save()).project, final.project);

      mark('exportStarted');
      const [file] = await Promise.all([
        page.waitForEvent('download', {timeout: 240000}),
        (async () => {
          await click('Export MP4');
          await page.waitForFunction(() => /^Rendering locally/.test(document.getElementById('status').textContent));
          await capture('15-Local-Export');
        })()
      ]);
      if (directory) await file.saveAs(join(directory, 'The-Spare-Key.mp4'));
      const movie = await file.path();
      const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
        'stream=codec_name,nb_frames,width,height:format=duration', '-of', 'json', movie], {encoding: 'utf8'}));
      const video = probe.streams.find(stream => stream.codec_name === 'h264');
      assert.equal(Number(video.nb_frames), 720);
      assert.equal(Number(probe.format.duration), 30);
      assert.ok(probe.streams.some(stream => stream.codec_name === 'aac'));
      execFileSync('ffmpeg', ['-v', 'error', '-i', movie, '-f', 'null', '-']);
      await page.getByText('MP4 export ready', {exact: true}).waitFor();
      await capture('16-Export-Complete');
      mark('exportFinished');
      if (directory) await fs.writeFile(join(directory, 'W1-Test-Results.json'), JSON.stringify({
        platform: process.platform, browser: browser.version(), timings, probe, errors,
        checks: ['three live pack previews', 'discard and history', 'opening, credits and intertitle edits',
          'storyboard framing and cast links', 'shared lighting', 'score level through Nevaeh', 'runtime without duplicate titles',
          'independent episode and opening', 'exact saved project round trip', 'playhead advancement',
          'cancel and retry export', 'complete picture and audio decode']
      }, null, 2) + '\n');
    }
    assert.deepEqual(errors, []);
    console.log('Film workflow passed', timings);
  } finally {
    const video = page.video();
    await context.close();
    if (directory && video) {
      const raw = await video.path();
      await video.saveAs(join(directory, 'W1-Film-Workflow.webm'));
      await fs.unlink(raw);
    }
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
