const assert = require('node:assert/strict');
const { execFile, spawn } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const { promisify } = require('node:util');
const { chromium } = require('playwright');

const fixtures = JSON.parse(process.env.NEVAEH_OBJECTIVE_FIXTURES || 'null');
if (!fixtures || !/^nevaeh_reasoning_test_[0-9a-f]{16}$/.test(process.env.NEVAEH_OBJECTIVES_SCHEMA || '')) {
  throw Error('Run through objective_http.rb with an isolated PostgreSQL schema');
}
const support = path.join(__dirname, 'support/reasoning_postgres');
const port = Number(process.env.NEVAEH_OBJECTIVE_PORT || 59173);
const baseURL = 'http://127.0.0.1:' + port;
const ruby = process.env.NEVAEH_OBJECTIVE_RUBY;
let server;

async function startServer() {
  server = spawn(ruby, [path.join(support, 'objective_http.rb'), 'serve'], {
    env: { ...process.env, NEVAEH_OBJECTIVE_PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit']
  });
  const live = server;
  const timeout = AbortSignal.timeout(25000);
  for await (const chunk of require('node:readline').createInterface({ input: live.stdout, signal: timeout })) {
    if (chunk.startsWith('READY ')) return Number(chunk.split(' ')[1]);
  }
  throw Error('Dashboard fixture did not start');
}
async function stopServer() {
  if (server?.exitCode !== null) return;
  const exited = once(server, 'exit');
  server.kill('SIGTERM');
  await exited;
}
const workerMeasurements = [];
async function dispatch(operation, ...args) {
  const { stdout } = await promisify(execFile)(ruby, [
    path.join(support, 'objective_http_worker.rb'), operation, ...args.map(String)
  ], { timeout: 30000 });
  const outcome = JSON.parse(stdout.trim().split('\n').at(-1));
  if (outcome.action) workerMeasurements.push(outcome);
  return outcome;
}

(async () => {
  let browser;
  try {
    const initialPid = await startServer();
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
    const page = await browser.newPage({ baseURL, extraHTTPHeaders: { 'X-Acceptance-Actor': String(fixtures.owner) } });
    const http = [];
    page.on('requestfinished', request => {
      const pathname = new URL(request.url()).pathname;
      if (!/^\/dashboard\/nevaeh\/(?:ask|workforce|actions\/\d+)$/.test(pathname)) return;
      const timing = request.timing();
      http.push({ path: pathname.replace(/\/actions\/\d+$/, '/actions/:id'), total_ms: timing.responseEnd });
    });
    const notice = page.locator('#at');
    async function dashboard() {
      const reply = await page.goto('/dashboard/nevaeh');
      assert.equal(reply.status(), 200, (await reply.text()).slice(0, 700));
      const tour = page.getByRole('button', { name: 'Skip tour', exact: true });
      if (await tour.isVisible()) await tour.click();
      await page.getByText('Connected', { exact: true }).waitFor();
    }
    async function ask(prompt, mode) {
      if (mode) await page.getByRole('button', { name: mode, exact: true }).click();
      await page.getByRole('textbox', { name: 'Your request to Nevaeh' }).fill(prompt);
      const response = page.waitForResponse(r => new URL(r.url()).pathname === '/dashboard/nevaeh/ask');
      await page.locator('#f button[type=submit]').click();
      return (await response).json();
    }
    async function api(url) {
      const response = await page.request.get(url, { headers: { Accept: 'application/json' } });
      assert.equal(response.status(), 200, await response.text());
      return response.json();
    }
    const goalCard = id => page.locator('.workforce-goal').filter({ has: page.getByRole('heading', { name: new RegExp('^#' + id + ' ·') }) });
    async function saved(prompt) {
      const preview = await ask(prompt, 'Decide');
      assert.equal(preview.status, 'planned');
      assert.equal(preview.steps.length, 2);
      assert.equal(preview.action_id, undefined);
      await notice.getByText(/Switch to Operate/).waitFor();
      const reply = await ask(prompt, 'Operate');
      assert.equal(reply.status, 'pending', JSON.stringify(reply));
      await dispatch('action', reply.action_id);
      const action = await api('/dashboard/nevaeh/actions/' + reply.action_id);
      assert.equal(action.downstream.status, 'draft');
      await page.getByRole('button', { name: 'Review goal', exact: true }).click();
      await page.getByRole('heading', { name: 'Your workforce', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Refresh workforce', exact: true }).click();
      const id = action.downstream.id;
      await goalCard(id).getByRole('button', { name: 'Start goal', exact: true }).waitFor();
      return { id, action: reply.action_id };
    }
    async function control(id, name) {
      const response = page.waitForResponse(r => new URL(r.url()).pathname === '/dashboard/nevaeh/ask');
      await goalCard(id).getByRole('button', { name, exact: true }).click();
      const reply = await (await response).json();
      assert.ok(reply.action_id, JSON.stringify(reply));
      await dispatch('action', reply.action_id);
      await page.getByRole('button', { name: 'Refresh workforce', exact: true }).click();
    }
    async function verify(goal, text, reuse = false) {
      const action = await api('/dashboard/nevaeh/actions/' + goal.action);
      assert.equal(action.downstream.status, 'completed', JSON.stringify(action.downstream.result));
      const evidence = action.downstream.result.steps.map(s => s.evidence.result);
      assert.deepEqual(evidence.map(x => x.mode), Array(2).fill(reuse ? 'validated_procedure' : 'reasoned'));
      if (reuse) assert.ok(evidence.every(x => x.reused_receipt_id && x.metrics.solver_ms === 0));
      await page.getByRole('button', { name: 'Refresh workforce', exact: true }).click();
      const history = page.locator('details[data-panel-key=goal-history]');
      if (!await history.evaluate(e => e.open)) await history.locator(':scope > summary').click();
      await goalCard(goal.id).locator('.workforce-outcome').filter({ hasText: text }).waitFor();
      const chat = await ask('/goal show ' + goal.id);
      assert.match(chat.text, text);
      return evidence;
    }
    async function completed(prompt, text, reuse = false) {
      const goal = await saved(prompt);
      await control(goal.id, 'Start goal');
      await dispatch('step', goal.id);
      await dispatch('step', goal.id);
      return { goal, evidence: await verify(goal, text, reuse) };
    }
    const business = ([lead, slot]) => `Review business operations for sales lead #${lead} and marketing slot #${slot} and produce an executive briefing`;
    const issue = slug => `Investigate why page /${slug} is not visible on website #${fixtures.site}`;
    const draft = (design, name) => `Create a website draft titled "${name}" using saved design #${design} on website #${fixtures.site}`;

    await dashboard();
    const first = await saved(business(fixtures.business[0]));
    await control(first.id, 'Start goal');
    await goalCard(first.id).getByRole('button', { name: 'Pause goal', exact: true }).waitFor();
    const checkpoint = await dispatch('step', first.id);
    await page.getByRole('button', { name: 'Refresh workforce', exact: true }).click();
    await goalCard(first.id).getByText(/Nevaeh · completed/).waitFor();
    await control(first.id, 'Pause goal');
    await goalCard(first.id).getByRole('button', { name: 'Resume checks', exact: true }).waitFor();
    await stopServer();
    const restartedPid = await startServer();
    assert.notEqual(restartedPid, initialPid);
    await dashboard();
    await control(first.id, 'Resume checks');
    await dispatch('step', first.id);
    const restarted = await api('/dashboard/nevaeh/actions/' + first.action);
    assert.equal(restarted.downstream.result.steps[0].evidence.id, checkpoint.action);
    await verify(first, /Executive briefing/);
    await completed(business(fixtures.business[1]), new RegExp('Sales lead #' + fixtures.business[1][0]), true);
    await completed(issue('about'), /saved CMS page is unpublished/);
    await completed(issue('services'), /saved CMS page is unpublished/, true);
    const created = await completed(draft(fixtures.designs[0], 'Browser draft'), /Created CMS draft/);
    const createdReceipt = await api('/dashboard/nevaeh/actions/' + created.goal.action);
    const draftActionId = createdReceipt.downstream.result.steps.at(-1).evidence.id;
    const variant = await completed(draft(fixtures.designs[1], 'Browser variant'), /Created CMS draft/, true);
    assert.equal(variant.evidence[1].evidence.cms_designed_draft.published, false);
    assert.equal(variant.evidence[1].evidence.cms_designed_draft.section_count, 4);
    const editable = await dispatch('edit_draft', fixtures.site, variant.evidence[1].outcome.cms_designed_draft.page_id);
    assert.deepEqual(editable, { before: 'Alternate hero', after: 'Edited heading', source: 'Alternate hero', published: false });
    await goalCard(created.goal.id).getByRole('link', { name: 'Open website pages' }).waitFor();

    const foreign = await page.request.get('/dashboard/nevaeh/actions/' + first.action, {
      headers: { 'X-Acceptance-Actor': String(fixtures.other) }
    });
    assert.equal(foreign.status(), 404);
    assert.equal((await ask(`Investigate why page /private is not visible on website #${fixtures.foreign}`)).status, 'needs_input');

    const stale = await saved(issue('stale'));
    await control(stale.id, 'Start goal');
    await dispatch('step', stale.id);
    await dispatch('publish', fixtures.site, 'stale');
    await dispatch('step', stale.id);
    assert.equal((await api('/dashboard/nevaeh/actions/' + stale.action)).downstream.status, 'blocked');

    await dispatch('publish', fixtures.site, 'browser-draft');
    const replay = await saved(draft(fixtures.designs[0], 'Browser draft'));
    await control(replay.id, 'Start goal');
    await dispatch('step', replay.id);
    await dispatch('step', replay.id);
    assert.equal((await api('/dashboard/nevaeh/actions/' + replay.action)).downstream.status, 'blocked');

    const revoked = await saved(draft(fixtures.designs[0], 'Revoked draft'));
    await control(revoked.id, 'Start goal');
    await dispatch('step', revoked.id);
    await dispatch('revoke', fixtures.site);
    await dispatch('step', revoked.id);
    assert.equal((await api('/dashboard/nevaeh/actions/' + revoked.action)).downstream.status, 'blocked');
    const previous = await api('/dashboard/nevaeh/actions/' + created.goal.action);
    assert.equal(previous.downstream.result.result, undefined);
    const deniedReceipt = await page.request.get('/dashboard/nevaeh/actions/' + draftActionId);
    assert.equal(deniedReceipt.status(), 422);
    assert.ok(!(await deniedReceipt.text()).includes('Saved hero'));
    const board = await api('/dashboard/nevaeh/workforce');
    assert.ok(board.goals.some(g => g.id === revoked.id && g.status === 'blocked'));
    assert.ok(board.tasks.some(t => t.status === 'evidence_unavailable'));
    await api('/dashboard/nevaeh/state');
    const reports = await api('/dashboard/nevaeh/worker_reports');
    assert.ok(reports.reports.length);
    await completed(issue('new-page'), /CMS has no page at this slug/, true);

    console.log(JSON.stringify({ restarted: [initialPid, restartedPid], checkpoint: checkpoint.action, http, workers: workerMeasurements }));
    console.log('PASS: three objectives through dashboard HTTP, application-fixture process restart, changed inputs, foreign access, stale evidence and revocation.');
  } finally {
    await browser?.close();
    await stopServer();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
