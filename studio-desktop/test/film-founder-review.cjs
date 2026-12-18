const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {execFileSync} = require('node:child_process');
const {join} = require('node:path');
const {chromium} = require('playwright');

async function main() {
  const out = process.env.LTK_TEST_OUTPUT;
  if (out) await fs.mkdir(out, {recursive: true});
  const browser = await chromium.launch({executablePath: process.env.LTK_CHROMIUM, args: ['--no-sandbox']});
  const viewport = {width: 1440, height: 960};
  const record = Boolean(out && process.env.LTK_RECORD_WORKFLOW);
  const context = await browser.newContext({viewport, acceptDownloads: true,
    ...(record ? {recordVideo: {dir: out, size: viewport}} : {})});
  if (record) await context.addInitScript(() => {
    // Mirror Studio's actual speaker mix to a recorder. Picture frames are
    // recorded by Playwright, with no edits to the captured interaction.
    const connect = AudioNode.prototype.connect;
    let recorder, started, chunks = [];
    AudioNode.prototype.connect = function (target, ...args) {
      const result = connect.call(this, target, ...args);
      if (!(this.context instanceof AudioContext) || target !== this.context.destination) return result;
      const clock = this.context;
      if (!recorder) {
        window.reviewAudioSink = clock.createMediaStreamDestination();
        recorder = new MediaRecorder(window.reviewAudioSink.stream, {mimeType: 'audio/webm;codecs=opus'});
        recorder.ondataavailable = event => chunks.push(event.data);
        started = Date.now();
        recorder.start();
      }
      if (recorder.state === 'recording') connect.call(this, window.reviewAudioSink, ...args);
      return result;
    };
    window.finishReviewAudio = () => new Promise(resolve => {
      if (!recorder) { resolve(null); return; }
      recorder.onstop = async () => {
        const payload = new Blob(chunks, {type: recorder.mimeType});
        resolve({started, bytes: Array.from(new Uint8Array(await payload.arrayBuffer()))});
      };
      recorder.stop();
    });
  });
  const recordingStarted = Date.now();
  const page = await context.newPage();
  const errors = [], timing = {};
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  const btn = (name, scope = page) => scope.getByRole('button', {name, exact: true});
  const click = (name, scope) => btn(name, scope).click();
  const reveal = name => page.getByText(name, {exact: true}).click();
  const shot = name => page.locator('.canvas-shot').filter({has: page.getByText(name, {exact: true})});
  const save = async (label, name, timeout = 35000) => {
    const [download] = await Promise.all([page.waitForEvent('download', {timeout}), click(label)]);
    if (out && name) await download.saveAs(join(out, name));
    return {path: await download.path(), name: download.suggestedFilename()};
  };
  const bytes = async file => fs.readFile(file.path);
  const json = async file => JSON.parse(await bytes(file));
  const contents = async file => ({name: file.name, mimeType: 'application/json', buffer: await bytes(file)});
  const snapshot = () => page.locator('#viewport').evaluate(canvas => canvas.toDataURL());
  const apply = () => click('Apply change');
  const mark = name => { timing[name] = Date.now() - recordingStarted; };
  const screen = async name => {
    if (out) await page.screenshot({path: join(out, name + '.png')});
    if (record) await page.waitForTimeout(700);
  };
  let capturedAudio;
  try {
    await page.goto(process.env.LTK_STUDIO_URL ?? 'http://127.0.0.1:18783');
    await page.getByText('Local workspace ready', {exact: true}).waitFor();
    await screen('01-Workflow-Launcher');
    await click('Film & Television');
    await page.getByText('Live template preview', {exact: true}).waitFor();
    assert.equal(await page.locator('#creative-launch-art').isVisible(), false);
    await screen('02-Interactive-Production-Gallery');
    await click('Preview The Last Lantern');
    await btn('Pause scene').waitFor();
    await click('Pause scene');
    await click('Use The Last Lantern');
    await click('Create editable production');
    await page.getByRole('heading', {name: 'Story canvas', exact: true}).waitFor();
    const initial = await json(await save('Save project'));
    assert.equal(initial.lines.length, 3);
    assert.equal(initial.actors[0].art, 'assets/production/mira.svg');
    await screen('03-Storyboard-Groups');
    mark('created');

    // Use actual card dragging and shared keyboard/inspector commands.
    await shot('Jonah hears a motor').dragTo(shot('Mira counts the crossings'));
    await page.getByText('Move shot. Attached dialogue follows it.', {exact: true}).waitFor();
    await apply();
    const changed = await json(await save('Save project'));
    assert.ok(changed.lines.find(line => line.actor === 'jonah').start < changed.lines.find(line => line.actor === 'mira').start);
    await click('Undo');
    await page.getByLabel('Card scale').selectOption('1.3');
    assert.equal((await json(await save('Save project'))).creativeCanvas.zoom, 1.3);
    await page.getByLabel('Card scale').selectOption('0.75');
    await shot('Mira counts the crossings').click();
    await click('Link selected shot to story');
    await apply();
    await shot('Jonah hears a motor').click();
    await click('Link selected shot to story');
    await apply();
    await screen('04-Storyboard-Narrative-Connections');

    await click('Edit narrative and explore alternatives');
    await reveal('Explore and compare continuities');
    await page.getByLabel('Alternate continuity name', {exact: true}).fill('Jonah hears it first');
    await click('Preview alternate continuity');
    await apply();
    await click('Move Jonah hears a motor earlier in Narrative');
    await apply();
    await click('Review a cut from Narrative order');
    let cut = await json(await save('Save editable cut', 'The-Last-Lantern-Alternate.ltkcut'));
    assert.deepEqual(cut.clips.map(clip => clip.name), ['Jonah hears a motor', 'Mira counts the crossings']);
    await click('Close cut review');
    await click('Canon');
    await apply();
    await screen('05-Universe-DNA');

    await click('Story canvas');
    await shot('Port Mercy after the storm').click();
    await click('Composition');
    const harbour = await snapshot();
    const drop = page.locator('[data-shot-drop]');
    await page.locator('[data-cast-drag="mira"]').dragTo(drop);
    await btn('Apply change').waitFor();
    assert.notEqual(await snapshot(), harbour);
    await screen('06-Cast-Connection-Affected-Stage');
    await click('Discard preview');
    assert.equal(await snapshot(), harbour);

    await click('Story canvas');
    await shot('The light stays on').click();
    await click('Composition');
    const lantern = await snapshot();
    await page.getByLabel('Lantern performer').selectOption('jonah');
    await click('Preview lantern action');
    await btn('Apply change').waitFor();
    assert.notEqual(await snapshot(), lantern);
    await screen('06a-Lantern-Connection');
    await click('Discard preview');

    await click('Story canvas');
    await shot('Mira counts the crossings').click();
    await reveal('Camera movement');
    await page.getByLabel('Movement', {exact: true}).selectOption('pull');
    await page.getByLabel('Move strength').fill('13');
    await click('Preview camera move');
    await apply();
    await click('Performance');
    await click('Review recording plan');
    await apply();
    await page.getByText('3 of 3 lines have usable takes.', {exact: true}).waitFor({timeout: 45000});
    await screen('07-Recorded-Performance');
    mark('recorded');

    await click('Production cut');
    await reveal('Starter runtime and titles');
    await page.getByLabel('Runtime target in seconds', {exact: true}).first().fill('36');
    await click('Review runtime target');
    await apply();
    await reveal('Starter runtime and titles');
    await click('Preview cut at target runtime');
    await page.getByText('Match 36 seconds by extending The light stays on', {exact: true}).waitFor();
    await click('Discard preview');
    assert.equal((await json(await save('Save project'))).duration, 34);
    await reveal('Starter runtime and titles');
    await click('Preview cut at target runtime');
    await apply();
    await click('Undo');
    assert.equal((await json(await save('Save project'))).duration, 34);
    await click('Redo');
    await reveal('Starter runtime and titles');
    const opening = await save('Save reusable opening', 'The-Last-Lantern-Opening.ltkstudio');
    await reveal('Starter runtime and titles');
    const closing = await save('Save reusable closing', 'The-Last-Lantern-Closing.ltkstudio');
    assert.equal((await json(opening)).sequenceRole.role, 'opening');
    assert.equal((await json(closing)).sequenceRole.role, 'closing');
    await reveal('Save a reusable recap excerpt');
    const recapForm = page.locator('form[data-review=recap]');
    await recapForm.getByLabel('Reviewed shot').selectOption({label: 'Jonah hears a motor'});
    await recapForm.getByRole('checkbox').check();
    const recap = await save('Save recap excerpt', 'The-Last-Lantern-Recap.ltkcut');
    const recapData = await json(recap);
    assert.equal(recapData.component.episode, 1);
    assert.equal(recapData.clips[0].scene.lines.length, 1);
    assert.equal(recapData.clips[0].scene.lines[0].takes[0].alignment, 'rhubarb');
    await reveal('Assemble production');
    const form = page.locator('form[data-review=assembly]');
    await form.getByLabel('Opening project').setInputFiles(await contents(opening));
    await form.getByLabel('Closing project').setInputFiles(await contents(closing));
    await click('Review assembled cut');
    await btn('Play assembled cut').scrollIntoViewIfNeeded();
    cut = await json(await save('Save editable cut', 'The-Last-Lantern-Assembled.ltkcut'));
    assert.deepEqual(cut.clips.map(clip => clip.name), ['Opening', 'The Last Lantern', 'Closing credits']);
    await screen('08-Assembly-and-Runtime');
    await click('Play assembled cut');
    await page.getByText('Assembled cut preview', {exact: true}).waitFor();
    await btn('Pause scene').waitFor();
    await page.waitForTimeout(6500);
    await screen('09-Live-Assembled-Cut');
    await click('Close cut review');

    const saved = await save('Save project', 'The-Last-Lantern.ltkstudio');
    const document = await json(saved);
    assert.equal(document.productionStarter.plannedSeconds, 36);
    assert.equal(document.duration, 36);
    assert.deepEqual(document.lines.map(line => line.takes[0].alignment), ['rhubarb', 'rhubarb', 'rhubarb']);
    assert.equal(document.shots.find(shot => shot.name==='Mira counts the crossings').move, 'pull');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('Open')]);
    await chooser.setFiles(await contents(saved));
    await page.getByText('Project opened', {exact: true}).waitFor();
    assert.deepEqual(await json(await save('Save project')), document);
    await screen('10-Reopened-Project');

    await click('Play scene');
    await btn('Pause scene').waitFor();
    await page.waitForFunction(() => Number(document.getElementById('creative-scrub').value)>24*16,
      undefined, {timeout: 35000});
    await click('Pause scene');
    await screen('11-Voiced-Playback');
    mark('reopenedAndPlayed');

    if (process.env.LTK_W1_RENDER !== '0') {
      const exported = await save('Export MP4', 'The-Last-Lantern.mp4', 300000);
      const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
        'format=duration:stream=codec_name,width,height,nb_frames', '-of', 'json', exported.path], {encoding:'utf8'}));
      assert.equal(Number(probe.format.duration), 36);
      assert.ok(probe.streams.some(stream => stream.codec_name==='aac'));
      assert.ok(probe.streams.some(stream => stream.codec_name==='h264'&&Number(stream.nb_frames)===864));
      execFileSync('ffmpeg', ['-v','error','-i',exported.path,'-f','null','-']);
      await screen('12-MP4-Export');
      mark('exported');
      await click('New production');
      await click('Film & Television');
      await click('Use The Last Lantern');
      await page.getByLabel('Episode', {exact: true}).fill('2');
      await click('Create editable production');
      await page.getByRole('heading', {name:'Story canvas',exact:true}).waitFor();
      await click('Production cut');
      await reveal('Assemble production');
      const assembly = page.locator('form[data-review=assembly]');
      await assembly.getByLabel('Recap project').setInputFiles(await contents(recap));
      await assembly.getByLabel('Closing project').setInputFiles(await contents(closing));
      await click('Review assembled cut');
      await btn('Save editable cut').scrollIntoViewIfNeeded();
      const episodeTwo = await json(await save('Save editable cut','The-Last-Lantern-Episode-2.ltkcut'));
      assert.match(episodeTwo.clips[0].name,/^Recap/);
      assert.equal(episodeTwo.clips[0].scene.lines[0].text,document.lines.find(line=>line.actor==='jonah').text);
      assert.notEqual(episodeTwo.clips[1].scene.lines[0].text,document.lines[0].text);
      await screen('13-Reused-Recap-in-Episode-Two');
      await click('Close cut review');
      mark('episodeTwoAssembly');
      if (out) await fs.writeFile(join(out,'W1-Founder-Review-Tests.json'),JSON.stringify({
        platform:process.platform,browser:browser.version(),timing,probe,lines:document.lines.length,
        episodicReuse:{recapSource:recapData.component.episode,episode:2,clips:episodeTwo.clips.map(clip=>clip.name)},errors
      },null,2)+'\n');
    }
    assert.deepEqual(errors,[]);
    if (record) capturedAudio = await page.evaluate(() => window.finishReviewAudio());
    console.log('W1 founder workflow passed', timing);
  } finally {
    const video = page.video();
    await context.close();
    if (record && video) {
      const picture = await video.path();
      if (capturedAudio) {
        const audio = join(out,'playback-audio.webm');
        await fs.writeFile(audio, Buffer.from(capturedAudio.bytes));
        execFileSync('ffmpeg',['-v','error','-y','-i',picture,'-itsoffset',
          String(Math.max(0,capturedAudio.started-recordingStarted)/1000),'-i',audio,'-map','0:v','-map','1:a',
          '-c','copy',join(out,'W1-Founder-Workflow.webm')]);
        await fs.unlink(audio);
        await fs.unlink(picture);
      }
    }
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
