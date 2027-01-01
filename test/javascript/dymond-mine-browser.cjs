const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const catalog = require('../../config/dymond_mine.json');

const root = path.resolve(__dirname, '../../public');
const groups = catalog.map(group => ({
  name: group.name,
  rooms: group.rooms.map(([key, name, description]) => ({
    slug: 'dymond-mine-1-' + key, name, description, member_count: 2, joined: true,
    visibility: 'public', sections: ['conversations'], dymond_room: true
  }))
}));
const room = groups[0].rooms[0];
const profile = { id: 1, name: 'Reader', display_handle: '@reader', sections: [] };
const thread = { id: 100, title: 'Pull up a chair', content: 'Welcome to 411.', author: profile,
  community: room, kind: 'post', visibility: 'public', created_at: '2026-12-24T12:00:00Z',
  reply_count: 1, like_count: 0, rsvp_count: 0, media: [] };
const reply = (id, content) => ({ ...thread, id, content, title: null, parent_id: thread.id, reply_count: 0 });
let replies = [reply(101, 'The reply I already read.')];
let currentProfile = profile;
const requests = [];
const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const file = path.join(root, pathname);
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  const contentType = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' }[path.extname(file)];
  fs.readFile(file, (error, data) => {
    if (error) return res.writeHead(404).end();
    res.setHeader('Content-Type', contentType || 'application/octet-stream');
    res.end(data);
  });
});

async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    await page.route('**/api/**', async route => {
      const url = new URL(route.request().url());
      const view = url.searchParams.get('view');
      let json = {};
      if (url.pathname.endsWith('/bootstrap')) {
        json = { identity: { id: currentProfile.id, authenticated: true, profile: currentProfile },
          surfaces: [{ key: 'communities' }], navigation: [], capabilities: [], services: [] };
      } else if (view === 'communities') {
        json = { communities: [{ slug: 'independent', name: 'Independent Creators' }], dymond_mine: groups };
      } else if (view === 'community') {
        json = { community: room, posts: [thread], members: [] };
      } else if (view === 'post') {
        const cursor = Number(url.searchParams.get('after'));
        requests.push(cursor);
        const unread = replies.filter(entry => entry.id > cursor);
        json = { post: thread, posts: unread.slice(0, 30), dymond_thread: true, next_after: unread.length > 30 ? unread[29].id : null };
      }
      await route.fulfill({ json });
    });
    const communitiesUrl = `http://127.0.0.1:${server.address().port}/lightek/index.html#/communities`;
    page.setDefaultTimeout(10000);
    await page.clock.install({ time: new Date('2026-12-24T12:00:00Z') });
    await page.goto(communitiesUrl);
    await page.getByRole('button', { name: 'Skip tour' }).click();
    await page.getByRole('heading', { name: 'Dymond Mine', exact: true }).waitFor();
    const listedRooms = page.locator('.pwa-dymond-group li a strong');
    assert.deepEqual(await listedRooms.allTextContents(), [
      '411', 'Visuals', 'How ya like me now?', 'Announcements', 'Sex', 'Bitch about it', 'Deep Discussions', 'On the couch',
      'Barber Shop', 'Best of both worlds', 'Nail Salon', 'Poetry', 'Graphics', 'FTP', 'This Just in....', 'TV & Movies', 'Music',
      'The Net', 'Suggestions', 'Help!', 'Quizzes', 'Etc.', 'Crystal Shells Book Club'
    ]);
    await page.getByRole('heading', { name: 'Independent Creators' }).waitFor();
    await page.getByRole('link', { name: /^411 / }).tap();
    await page.getByRole('link', { name: /^Pull up a chair/ }).tap();
    const firstRead = page.locator('[data-dymond-read="101"]');
    await firstRead.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('lightek:dymond-mine:reading:1'))[0].cursor === 101);

    await page.goto(communitiesUrl);
    await page.reload();
    await page.clock.fastForward(7 * 24 * 60 * 60 * 1000);
    replies = [...replies, ...Array.from({ length: 34 }, (_, i) => reply(102 + i, `Unread reply ${i + 1}`))];
    await page.getByRole('link', { name: /^Continue reading/ }).tap();
    const unreadHeading = page.getByRole('heading', { name: 'First unread reply' });
    await unreadHeading.waitFor();
    await page.waitForFunction(() => document.activeElement?.id === 'dymond-replies');
    assert.equal(requests.at(-1), 101);
    assert.equal(await page.getByText('The reply I already read.', { exact: true }).count(), 0);
    assert.equal(await page.locator('.pwa-dymond-reply').first().locator('.pwa-post-body').textContent(), 'Unread reply 1');
    assert.equal(await page.locator('.pwa-dymond-reply').count(), 30);
    await page.getByRole('button', { name: 'Load more replies' }).tap();
    await page.getByText('Unread reply 34', { exact: true }).waitFor();
    assert.equal(requests.at(-1), 131);
    assert.equal(await page.locator('.pwa-dymond-reply').count(), 34);

    currentProfile = { ...profile, id: 2 };
    await page.goto(communitiesUrl);
    await page.reload();
    await page.getByRole('heading', { name: 'Dymond Mine', exact: true }).waitFor();
    assert.equal(await page.getByRole('link', { name: /^Continue reading/ }).count(), 0);
    console.log('Dymond Mine browser check passed: all 23 rooms, one-tap return after seven days, ordered pagination, and account isolation.');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.close());
