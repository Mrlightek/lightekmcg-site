const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {chromium} = require('playwright');

async function main() {
  const browser = await chromium.launch({executablePath: process.env.LTK_CHROMIUM, args: ['--no-sandbox']});
  try {
    const page = await browser.newPage({acceptDownloads: true, viewport: {width: 1440, height: 960}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    const button = label => page.getByRole('button', {name: label, exact: true});
    const click = label => button(label).click();
    const download = async label => {
      try {
        const [file] = await Promise.all([page.waitForEvent('download', {timeout: 8000}), click(label)]);
        return fs.readFile(await file.path());
      } catch (error) {
        throw new Error(label + ' · ' + await page.locator('#status').textContent(), {cause: error});
      }
    };
    const project = async () => JSON.parse(await download('Save project'));
    await page.goto(process.env.LTK_STUDIO_URL ?? 'http://127.0.0.1:18783');
    await page.getByText('Local workspace ready', {exact: true}).waitFor();
    await click('Start from scratch');
    await page.getByLabel('Project name', {exact: true}).fill('Original voice placement');
    await click('Create blank project');
    await click('Studio tools');
    await click('Music workspace');
    await click('Higher foundation');
    await click('Hear voice');
    await page.getByText('Playing original synthesized vowel sketch', {exact: true}).waitFor();
    await click('Add voice at playhead');
    const placed = await project();
    assert.equal(placed.lines.length,1);
    assert.equal(placed.lines[0].takes[0].voiceSketch.foundation,'higher');
    await click('Lower foundation');
    assert.equal((await project()).lines[0].takes[0].voiceSketch.foundation,'higher');

    const mix = await download('Export full mix WAV');
    assert.equal(mix.subarray(0,4).toString(),'RIFF');
    assert.equal(mix.readUInt32LE(24),48000);
    assert.ok(mix.subarray(44,144044).some(Boolean));
    assert.ok(!mix.subarray(144044).some(Boolean));

    await click('Back to creation');
    await page.getByText('Work with Nevaeh',{exact:true}).click();
    await page.getByLabel('What would you like to change?').fill('Place original voice at the playhead');
    await click('Review suggestion');
    await click('Apply change');
    const second = await download('Save project');
    assert.deepEqual(JSON.parse(second).lines.map(line=>line.takes[0].voiceSketch.foundation),['higher','lower']);
    await click('Undo');
    assert.equal((await project()).lines.length,1);
    await click('Redo');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('Open')]);
    await chooser.setFiles({name:'Voice.ltkstudio',mimeType:'application/json',buffer:second});
    await page.getByText('Project opened',{exact:true}).waitFor();
    assert.deepEqual(await project(),JSON.parse(second));
    assert.deepEqual(errors, []);
    console.log('Original voice placement passed in Studio: audition, shared Music and Nevaeh operation, mixed WAV, pinned source, undo/redo and reopen.');
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
