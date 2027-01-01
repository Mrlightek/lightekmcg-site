/* Client surfaces for the Lightek network. Reads share the backend visibility
   policy; writes are capabilities dispatched through Nevaeh and Gatekeeper. */
(() => {
  const cache = new Map();
  const draft = { kind: 'post', title: '', content: '', slug: '', visibility: 'public', audience: 'everyone', starts_at: '', location: '', item_ids: '', youtube_url: '', files: [], request_key: null };
  let topDraft = null;
  let busy = false;
  let query = '';
  let searchTimer;
  const esc = value => E(String(value ?? ''));
  const route = () => location.hash.slice(2).split('/');
  const button = (label, action, attrs = '') => `<button type="button" class="btn sm" data-a="${action}" ${attrs} ${busy ? 'disabled' : ''}>${esc(label)}</button>`;
  const empty = text => `<p class="pwa-empty">${esc(text)}</p>`;
  const profileLink = p => p ? `<a class="by" href="#/space/${Number(p.id)}">${profileAvatar(p, 30)} ${esc(p.name)} <small>${esc(p.display_handle)}</small></a>` : '';
  const keyFor = (view, args) => `${view}:${JSON.stringify(args)}`;
  const after = () => route()[2] === 'after' && /^\d+$/.test(route()[3]) ? route()[3] : null;
  const argsFor = (view, id) => view === 'community' ? { slug: id } : view === 'post' ? { id, ...(after() ? { after: after() } : {}) } : view === 'profile' ? { id } : view === 'explore' ? { query } : {};
  function state(view, id) { return cache.get(keyFor(view, argsFor(view, id))); }
  async function read(view, args = {}, options = {}) {
    const response = await fetch(`/api/lightek/pwa?${new URLSearchParams({ view, ...args })}`, { credentials: 'same-origin', headers: { Accept: 'application/json' }, ...options });
    return window.nevaeh.parseResponse(response);
  }
  async function load(view, id, force = false) {
    const args = argsFor(view, id), key = keyFor(view, args);
    if (!force && cache.has(key)) return;
    const request = { loading: true };
    cache.set(key, request);
    try { request.data = await read(view, args); }
    catch (error) { request.error = error.message; }
    request.loading = false;
    // Render only if this read still belongs to the current surface. Rendering
    // uses the cache and never starts another request for the same key.
    const [r, a] = route();
    if (r === view || view === 'feed' && r === 'home' || ['communities','media'].includes(view) && r === 'create' || view === 'profile' && r === 'space' && String(id) === String(a || meProfile()?.id)) render(1);
  }
  function status(view, id) {
    const s = state(view, id);
    if (!s || s.loading) return `<p class="pwa-empty" role="status">Loading…</p>`;
    if (s.error) return `<div class="pwa-empty" role="alert">${esc(s.error)} ${button('Try again', 'pwaRefresh')}</div>`;
    return null;
  }
  function audienceSelect(value = 'everyone') {
    return `<label class="fld"><span>Who can view this?</span><select name="audience">${[['everyone','Everyone'],['women','Women only'],['men','Men only']].map(([key,label])=>`<option value="${key}" ${value===key?'selected':''}>${label}</option>`).join('')}</select></label>`;
  }
  function communityCard(c) {
    return `<a class="pwa-community" href="#/community/${esc(c.slug)}"><span class="eb">${esc(c.visibility)} community</span><h3>${esc(c.name)}</h3><p>${esc(c.description || 'A network within the network.')}</p><small>${Number(c.member_count)} members${c.joined ? ' · Joined' : ''}</small></a>`;
  }
  const readingKey = () => meProfile()?.id ? `lightek:dymond-mine:reading:${meProfile().id}` : null;
  function readingHistory(key = readingKey()) {
    if (!key) return [];
    try {
      const history = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(history) ? history.filter(entry => Number.isSafeInteger(entry?.id) && Number.isSafeInteger(entry.cursor)) : [];
    } catch { return []; }
  }
  function rememberThread(key, post, cursor = 0) {
    const history = readingHistory(key);
    const previous = history.find(entry => entry.id === post.id);
    const current = { id: post.id, room: post.community.slug, cursor: Math.max(cursor, previous?.cursor || 0) };
    try { localStorage.setItem(key, JSON.stringify([current, ...history.filter(entry => entry.id !== post.id)].slice(0, 100))); }
    catch { /* Reading remains available when the browser blocks storage. */ }
  }
  const threadHref = entry => `#/post/${entry.id}/after/${entry.cursor}`;
  function roomDirectory(groups) {
    const rooms = groups.flatMap(group => group.rooms);
    if (!rooms.length) return '';
    const history = readingHistory().find(entry => rooms.some(room => room.slug === entry.room));
    const previousRoom = rooms.find(room => room.slug === history?.room);
    return `<section class="sec" aria-labelledby="dymond-mine-heading"><header class="ah"><h2 id="dymond-mine-heading">Dymond Mine</h2>${previousRoom ? `<a class="btn p" href="${threadHref(history)}">Continue reading<span class="dymond-return-room"> · ${esc(previousRoom.name)}</span></a>` : ''}</header>
      ${groups.map(group => `<section class="pwa-dymond-group"><h3>${esc(group.name)}</h3><ul>${group.rooms.map(room => `<li><a href="#/community/${esc(room.slug)}"><strong>${esc(room.name)}</strong><span>${esc(room.description)}</span></a></li>`).join('')}</ul></section>`).join('')}</section>`;
  }
  function roomTopics(topics) {
    const history = new Map(readingHistory().map(entry => [entry.id, entry]));
    return topics.length ? `<ul class="pwa-dymond-topics">${topics.map(topic => `<li><a href="${history.has(topic.id) ? threadHref(history.get(topic.id)) : `#/post/${Number(topic.id)}`}"><strong>${esc(topic.title || String(topic.content || '').slice(0, 100) || 'Conversation')}</strong><span>${Number(topic.reply_count)} replies</span></a></li>`).join('')}</ul>` : empty('No discussions yet.');
  }
  function mediaMarkup(p) {
    if(p.metadata?.remote_content?.fetch_url)return `<section data-remote-content="${esc(p.metadata.remote_content.fetch_url)}"><p role="status">Loading from the creator's instance…</p></section>`;
    const youtube=p.metadata?.youtube_video_id;
    if(/^[A-Za-z0-9_-]{11}$/.test(youtube||''))return `<p>YouTube</p><iframe class="pwa-youtube" title="${esc(p.title||'YouTube video')}" src="https://www.youtube.com/embed/${youtube}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><p><a href="https://www.youtube.com/watch?v=${youtube}" target="_blank" rel="noopener noreferrer">Watch on YouTube</a></p>`;
    if(p.metadata?.youtube_upload_key)return '<p role="status">Preparing the YouTube version. The creator’s original is retained.</p>';
    if(p.kind==='live' && p.live_url?.startsWith('/api/lightek/pwa/live/'))return `<video class="pwa-media" data-hls="${esc(p.live_url)}" controls playsinline preload="none"></video><p>${esc(p.live_status==='live'?'Live now':p.live_status==='ended'?'Broadcast ended':'Connecting broadcast…')}</p>`;
    return (p.media || []).map(file => {
      // File URLs are generated by Active Storage; reject accidental external
      // or executable URLs even when a legacy record contains one.
      const url = String(file.url || '');
      if (!url.startsWith('/api/lightek/pwa/posts/')) return '';
      if(file.content_type==='application/vnd.lightek.show+json')return `<p><a class="btn sm" href="${esc(url)}" download>Download ${esc(file.filename||'show.ltkshow')}</a></p>`;
      if (file.content_type.startsWith('image/')) return `<img class="pwa-media" src="${esc(url)}" alt="${esc(p.title || file.filename)}" loading="lazy">`;
      if (file.content_type.startsWith('video/')) return `<video class="pwa-media" src="${esc(url)}" controls playsinline preload="metadata"></video>`;
      return `<audio class="pwa-media" src="${esc(url)}" controls preload="none"></audio>`;
    }).join('');
  }
  function postCard(p, detail = false) {
    const mine = p.engagements || [];
    return `<article class="pwa-post" id="post-${Number(p.id)}">${profileLink(p.author)}<div class="pwa-post-meta"><span>${esc(p.kind)}</span><time datetime="${esc(p.created_at)}">${esc(new Date(p.created_at).toLocaleString())}</time>${p.community ? `<a href="#/community/${esc(p.community.slug)}">${esc(p.community.name)}</a>` : ''}<span>${esc(p.visibility)}</span>${p.audience && p.audience !== 'everyone' ? `<span>${esc(p.audience)} only</span>` : ''}</div>
      ${p.title ? `<h3><a href="#/post/${Number(p.id)}">${esc(p.title)}</a></h3>` : ''}<p class="pwa-post-body">${esc(p.website_article_excerpt ?? p.content)}</p>${typeof p.website_article_url==='string'&&/^\/blog\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.website_article_url)?`<p><a class="btn sm" href="${esc(p.website_article_url)}">Read full article →</a></p>`:''}${mediaMarkup(p)}${p.metadata?.spatial?`<section data-spatial-post="${Number(p.id)}"><button class="btn sm" data-spatial-explore>Explore 3D scene</button><button class="btn sm" data-spatial-motion hidden>Enable motion view</button>${p.metadata.spatial.allow_remix?'<button class="btn sm" data-spatial-fork>Fork Scene</button>':''}<div data-spatial-stage style="position:relative;height:380px;display:none"></div><p role="status" data-spatial-feed-status></p></section>`:''}${Array.isArray(p.metadata?.sources)&&p.metadata.sources.length?`<details class="pwa-source-credits"><summary>Source credits</summary>${p.metadata.sources.filter(source=>source && typeof source==='object').map(source=>`<p>${esc(source.name)} · ${esc(source.author)} · ${esc(source.license)}${/^https:\/\//.test(source.source_page||'')?` · <a href="${esc(source.source_page)}" target="_blank" rel="noopener noreferrer">Original source</a>`:''}</p>`).join('')}</details>`:''}
      ${p.kind === 'event' ? `<p>${esc(p.metadata?.starts_at ? new Date(p.metadata.starts_at).toLocaleString() : '')} · ${esc(p.metadata?.location || 'Online')}</p>` : ''}
      ${['playlist', 'series'].includes(p.kind) ? `<div>${(p.metadata?.item_ids || []).map(id => `<a class="btn sm" href="#/post/${Number(id)}">Open media #${Number(id)}</a>`).join(' ')}</div>` : ''}
      <div class="pwa-post-actions">${button(`${mine.includes('like') ? '♥ Liked' : '♡ Like'} · ${Number(p.like_count)}`, 'pwaEngage', `data-id="${Number(p.id)}" data-kind="like" data-active="${!mine.includes('like')}" aria-pressed="${mine.includes('like')}"`)}
      <a class="btn sm" href="#/post/${Number(p.id)}">${Number(p.reply_count)} replies</a>
      ${button(mine.includes('save') ? 'Saved' : 'Save', 'pwaEngage', `data-id="${Number(p.id)}" data-kind="save" data-active="${!mine.includes('save')}" aria-pressed="${mine.includes('save')}"`)}
      ${p.kind === 'event' ? button(`${mine.includes('rsvp') ? 'Going' : 'RSVP'} · ${Number(p.rsvp_count)}`, 'pwaEngage', `data-id="${Number(p.id)}" data-kind="rsvp" data-active="${!mine.includes('rsvp')}"`) : ''}
      ${p.can_edit && ['video','clip'].includes(p.kind)?`<a class="btn sm" href="#/youtube/${Number(p.id)}">Publish to YouTube</a>`:''}${['video', 'clip'].includes(p.kind) ? button('Watch party', 'pwaWatchParty', `data-id="${p.id}"`) : ''}${p.author?.id?`<a class="btn sm" href="#/support/${Number(p.author.id)}${p.kind==='live'?'/'+Number(p.id):''}">${p.kind==='live'?'Gifts & tips':'Support creator'}</a>`:''}${button('Share', 'pwaShare', `data-id="${Number(p.id)}"`)}${p.can_delete ? button('Delete', 'pwaDelete', `data-id="${Number(p.id)}"`) : ''}</div>
      ${detail && typeof p.website_article_edit_url==='string'&&/^\/dashboard\/blog\?site_id=\d+&entry_id=\d+$/.test(p.website_article_edit_url)?`<p><a class="btn sm" href="${esc(p.website_article_edit_url)}">Edit article in Dashboard</a></p>`:''}
      ${detail && p.can_edit ? `<details><summary>Edit post</summary><form data-pwa-form="edit-post" data-id="${Number(p.id)}"><label class="fld"><span>Title</span><input name="title" value="${esc(p.title)}" maxlength="160"></label><label class="fld"><span>Content</span><textarea name="content" rows="6" maxlength="50000">${esc(p.content)}</textarea></label>${!p.parent_id?audienceSelect(p.audience):''}<button class="btn p sm">Save post</button></form></details>` : ''}
      ${detail && meProfile() ? `<form class="pwa-reply" data-pwa-form="reply" data-id="${Number(p.id)}"><label class="fld"><span>Reply</span><textarea name="content" required maxlength="50000" rows="3"></textarea></label><button class="btn p" ${busy ? 'disabled' : ''}>Send reply</button></form>` : ''}</article>`;
  }
  function posts(data) {
    return `<div class="pwa-feed">${data?.posts?.map(p => postCard(p)).join('') || empty('Nothing published here yet.')}</div>${data?.next_before ? button('Load more', 'pwaMore', `data-before="${Number(data.next_before)}"`) : ''}`;
  }
  function configuredFeed(data, fallback) {
    const surface = window.LightekStorefront?.surface(route()[0]);
    if (!surface?.configuration?.layout_configured || !data) return fallback;
    return surface.modules.map(mod => {
      let body = '';
      if (['creator_grid','world_grid'].includes(mod.type)) body = `<div class="pwa-members">${(data.people||[]).map(profileLink).join('')||empty('No people to show yet.')}</div>`;
      else if (mod.type === 'community_grid') body = `<div class="g3">${(data.communities||[]).map(communityCard).join('')||empty('No communities to show yet.')}</div>`;
      else {
        let items = data.posts||[];
        const ids = mod.configuration?.post_ids || [];
        if(ids.length){const pool=[...items,...(data.featured_posts||[])];items=ids.map(id=>pool.find(post=>post.id===Number(id))).filter(Boolean);}
        if (mod.type === 'live_grid') items = items.filter(p=>p.kind==='live');
        else if (['clip_strip','clip_player'].includes(mod.type)) items = items.filter(p=>['clip','story'].includes(p.kind));
        else if (mod.type === 'schedule') items = items.filter(p=>p.kind==='event');
        else if (mod.type === 'continue_watching') items = [];
        else if (mod.type === 'hero') items = items.slice(0,1);
        body = posts({posts:items});
      }
      return `<section class="sec" data-pwa-module="${esc(mod.key)}"><h2>${esc(mod.label)}</h2>${body}</section>`;
    }).join('') || empty('No sections are currently enabled.');
  }
  function page(title, subtitle, body, actions = '') {
    return `<div class="wrap pwa-page" data-pwa-view="${esc(route()[0])}"><header class="ah"><div><span class="eb">${esc(window.LightekStorefront?.state.bootstrap?.application?.name || "Lightek")}</span><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><div class="pwa-post-actions">${actions}${button('Refresh', 'pwaRefresh')}</div></header>${body}</div>`;
  }
  function topPeoplePanel(data, own) {
    const people = own && topDraft ? topDraft.people : data.top_people || [];
    const limit = own && topDraft ? topDraft.limit : data.top_people_limit || 8;
    if (!own && !people.length) return '';
    if (own && !topDraft) topDraft = {limit,people:[...people]};
    return `<section class="sec pwa-top-people"><header class="ah"><h2>${own?'My':'Their'} Top ${limit}</h2><p>A little MySpace energy, on Lightek.</p></header><div class="g4">${people.map((person,i)=>`<article class="pwa-post"><small>#${i+1}</small>${profileLink(person)}${own?`<div class="pwa-post-actions">${button('Move up','pwaTopMove',`data-index="${i}" data-step="-1"`)}${button('Move down','pwaTopMove',`data-index="${i}" data-step="1"`)}${button('Remove','pwaTopRemove',`data-index="${i}"`)}</div>`:''}</article>`).join('') || empty('Choose the people you want to feature.')}</div>${own?`<div class="pwa-post-actions"><label>Display <select data-top-limit><option value="5" ${limit===5?'selected':''}>Top 5</option><option value="8" ${limit===8?'selected':''}>Top 8</option></select></label>${button('Save my Top '+limit,'pwaTopSave')}</div><form data-pwa-form="top-search"><label class="fld"><span>Find friends or other people</span><input name="query" type="search" required maxlength="200" placeholder="Name or handle"></label><button class="btn sm">Find people</button><div data-top-results></div></form>`:''}</section>`;
  }
  function audiencePreferences(data) {
    const value=data.profile_preferences?.community_gender || meProfile()?.community_gender || 'unspecified';
    return `<details class="pwa-post"><summary>Private audience access</summary><form data-pwa-form="audience-preferences"><label class="fld"><span>My profile setting for women-only and men-only spaces</span><select name="community_gender">${[['unspecified','Not specified'],['woman','Woman'],['man','Man']].map(([key,label])=>`<option value="${key}" ${value===key?'selected':''}>${label}</option>`).join('')}</select></label><p>This self-declared setting is private. It controls access to gender-specific communities and posts.</p><button class="btn sm">Save setting</button></form></details>`;
  }
  function serviceLinks() {
    const services = window.LightekStorefront?.state.bootstrap?.services || [];
    return services.length ? `<section class="pwa-start"><h2>Make yourself at home</h2><p>Find your people, share your story, or build your own corner of the network.</p><div class="pwa-post-actions"><a class="btn p" href="#/create">Share something</a><a class="btn" href="#/communities">Find a community</a><a class="btn" href="#/membership">Membership & my instance</a></div></section><details class="pwa-service-menu"><summary>More Lightek services</summary><section class="pwa-services" aria-label="Your Lightek services">${services.map(s => `<a class="btn sm" href="${esc(s.href)}">${esc(s.label)}</a>`).join('')}</section></details>` : '';
  }
  for (const [r, view, title, subtitle] of [
    ['home', 'feed', 'Your network. Your stories.', 'Media, people and conversations across Lightek.'],
    ['watch', 'watch', 'Watch', 'Programs published across your network.'],
    ['clips', 'clips', 'Clips', 'Short stories and moments from your people.'],
    ['saved', 'saved', 'Saved', 'Posts and media you saved for later.']
  ]) {
    R[r] = () => page(title, subtitle, (r === 'home' ? serviceLinks() : '') + (status(view) || configuredFeed(state(view)?.data, posts(state(view)?.data))), `<a class="btn p sm" href="#/create">Create</a>`);
    AF[r] = () => load(view);
  }
  const currency = (cents, code) => new Intl.NumberFormat(undefined, {style:'currency',currency:String(code || 'usd').toUpperCase()}).format(Number(cents || 0) / 100);
  R.money = () => {
    if (!me()) return authView('Sign in to open Money', 'Your financial activity is private.', '#/money');
    const s = status('money');
    const data = state('money')?.data;
    return page('Money', 'Payments, invoices, Susu and your activity.', `<div class="pwa-services"><a class="btn" href="#/susu">Susu circles</a><a class="btn" href="/billing">Billing workspace</a></div><section class="pwa-post"><h2>Payment quote</h2><p>Review the total and fees before checkout.</p><label class="fld"><span>Amount</span><input id="money-amount" inputmode="decimal" aria-label="Payment amount" placeholder="200.00"></label>${button('Get quote','moneyQuote')}<div id="money-quote-result" hidden></div></section>` + (s || `<section class="sec"><h2>Accounts</h2><div class="g3">${data.accounts.map(a=>`<article class="pwa-post"><h3>${esc(a.display_name || 'Dymond account')}</h3><p>Balance: ${esc(currency(a.balance_cents,a.currency))}</p><p>Available: ${esc(currency(a.available_cents,a.currency))}</p><small>${esc(a.status)}</small></article>`).join('') || empty('No Dymond accounts yet.')}</div></section><section class="sec"><h2>Invoices</h2><div class="pwa-feed">${data.invoices.map(i=>`<article class="pwa-post"><b>${esc(i.number || '#'+i.id)} · ${esc(i.status)}</b><p>Total: ${esc(currency(i.total_cents,i.currency))} · Remaining: ${esc(currency(i.amount_remaining_cents,i.currency))}</p><small>Due ${esc(i.due_date || 'No date set')}</small></article>`).join('') || empty('No invoices yet.')}</div></section><section class="sec"><h2>Transactions</h2><div class="pwa-feed">${data.transactions.map(t=>`<article class="pwa-post"><b>${esc(t.transaction_type)} · ${esc(t.status)}</b><p>${esc(currency(t.amount_cents,t.currency))}</p><time>${esc(new Date(t.created_at).toLocaleString())}</time></article>`).join('') || empty('No transactions yet.')}</div></section>`));
  };
  AF.money = () => { if (me()) load('money'); };
  // Susu already has a complete Rails creation flow. Keep the same backend
  // workflow reachable while the PWA manages quotes and contributions.
  A.susuCreate = () => location.assign('/susu_groups/new');
  R.communities = () => {
    const pending = status('communities');
    const data = state('communities')?.data;
    return page('Communities', 'Networks within the network.', pending || roomDirectory(data.dymond_mine || []) +
      `<section data-pwa-module="your-communities"><h2>Your communities</h2><div class="g3">${data.communities.filter(c => c.joined).map(communityCard).join('') || empty('Join a community to find it here.')}</div></section><section data-pwa-module="discover-communities"><h2>Discover</h2><div class="g3">${data.communities.filter(c => !c.joined).map(communityCard).join('') || empty('No other communities yet.')}</div></section>`, `<a class="btn p sm" href="#/create/community">Create community</a>`);
  };
  AF.communities = () => load('communities');
  R.community = slug => {
    const pending = status('community', slug);
    if (pending) return page('Community', '', pending);
    const data = state('community', slug).data, c = data.community;
    const content = {
      featured: () => posts({ posts: data.posts.filter(p => ['video', 'photo', 'article', 'audio'].includes(p.kind)) }),
      live: () => posts({posts:data.posts.filter(p=>p.kind==='live')}),
      conversations: () => c.dymond_room ? roomTopics(data.posts) : posts({ posts: data.posts.filter(p => !['clip', 'event', 'playlist'].includes(p.kind)) }),
      clips: () => posts({ posts: data.posts.filter(p => ['clip', 'story'].includes(p.kind)) }),
      events: () => posts({ posts: data.posts.filter(p => p.kind === 'event') }),
      members: () => `<div class="pwa-members">${data.members.map(member => `<div>${profileLink(member)}<small>${esc(member.role || 'member')}</small>${c.can_manage && member.id !== c.owner?.id ? `${button(member.role === 'admin' ? 'Make member' : 'Make admin', 'pwaMemberRole', `data-slug="${esc(slug)}" data-profile="${member.id}" data-role="${member.role === 'admin' ? 'member' : 'admin'}"`)} ${button('Remove member', 'pwaMemberRole', `data-slug="${esc(slug)}" data-profile="${member.id}" data-role="remove"`)}` : ''}</div>`).join('')}</div>${c.can_manage ? `<form data-pwa-form="invite" data-slug="${esc(slug)}"><label class="fld"><span>Find a person to add</span><input type="search" name="query" placeholder="Name or handle" required maxlength="200"></label><button class="btn sm">Find people</button><div data-invite-results></div></form>` : ''}`,
      playlists: () => posts({ posts: data.posts.filter(p => ['playlist', 'series'].includes(p.kind)) }),
      about: () => `<p class="pwa-post-body">${esc(c.description)}</p>${profileLink(c.owner)}`
    };
    return page(c.name, `${c.member_count} members · ${c.visibility} · ${c.audience==='women'?'Women only':c.audience==='men'?'Men only':'Everyone'} · A network within the network.`,
      (c.cover_url?.startsWith('/api/lightek/pwa/communities/') ? `<img class="pwa-community-cover" src="${esc(c.cover_url)}" alt="">` : '') +
      (c.can_manage ? `<details class="pwa-post"><summary>Community settings</summary><form data-pwa-form="settings" data-slug="${esc(slug)}"><label class="fld"><span>Name</span><input name="name" value="${esc(c.name)}" required maxlength="120"></label><label class="fld"><span>About</span><textarea name="description" maxlength="10000">${esc(c.description)}</textarea></label><label class="fld"><span>Visibility</span><select name="visibility"><option value="public" ${c.visibility === 'public' ? 'selected' : ''}>Public</option><option value="private" ${c.visibility === 'private' ? 'selected' : ''}>Private · members only</option></select></label>${audienceSelect(c.audience)}<label class="fld"><span>Community cover · image, up to 10 MB</span><input type="file" name="cover" accept="image/jpeg,image/png,image/webp,image/gif"></label><label class="fld"><span>Section order (comma separated)</span><input name="sections" value="${esc(c.sections.join(', '))}"></label><button class="btn p" ${busy ? 'disabled' : ''}>Save settings</button></form></details>` : '') +
      c.sections.map(section => `<section class="sec"><header class="ah"><h2>${esc(section.charAt(0).toUpperCase() + section.slice(1))}</h2></header>${content[section]?.() || ''}</section>`).join('') + (data.next_before ? button('Load more posts', 'pwaMore', `data-before="${data.next_before}"`) : ''),
      `${c.dymond_room ? '<a class="btn sm" href="#/communities">All rooms</a>' : ''} ${button(c.joined ? 'Leave community' : 'Join community', 'pwaMembership', `data-slug="${esc(slug)}" data-joined="${c.joined}"`)} ${c.joined ? `${button('Community chat', 'pwaCommunityChat', `data-slug="${esc(slug)}"`)} <a class="btn p sm" href="#/create/post?community=${encodeURIComponent(slug)}">${c.dymond_room ? 'Start a discussion' : 'Post to community'}</a>` : ''}`);
  };
  AF.community = slug => load('community', slug);
  R.post = id => {
    const pending = status('post', id);
    if (pending) return page('Conversation', '', pending, '<a class="btn sm" href="#/communities">Communities</a>');
    const data = state('post', id).data;
    if (!data.dymond_thread) return page('Conversation', 'Talk around the media.', postCard(data.post, true) + posts(data));
    const resumed = after() !== null;
    const replyList = data.posts.map(reply => `<div class="pwa-dymond-reply">${postCard(reply)}<span data-dymond-read="${Number(reply.id)}" aria-hidden="true"></span></div>`).join('');
    const label = resumed && Number(after()) > 0 ? (replyList ? 'First unread reply' : 'You’re caught up') : 'Replies';
    return page(data.post.title || 'Discussion', data.post.community.name, postCard(data.post, true) +
      `<section class="sec" aria-labelledby="dymond-replies" data-dymond-replies>
        <h2 id="dymond-replies" tabindex="-1">${label}</h2><div class="pwa-feed">${replyList || empty(resumed && Number(after()) > 0 ? 'There are no new replies.' : 'No replies yet.')}</div>
        ${resumed ? `<a class="btn sm" href="#/post/${Number(id)}">Read from the beginning</a>` : ''}
        ${data.next_after ? button('Load more replies', 'pwaMore', `data-after="${Number(data.next_after)}"`) : ''}
      </section>`, `<a class="btn sm" href="#/community/${esc(data.post.community.slug)}">Back to room</a>`);
  };
  let replyObserver, focusedResume;
  addEventListener('hashchange', event => {
    replyObserver?.disconnect();
    focusedResume = null;
    const [view, id, mode, cursor] = new URL(event.oldURL).hash.slice(2).split('/');
    if (view === 'post') {
      const key = keyFor(view, mode === 'after' ? { id, after: cursor } : { id });
      if (cache.get(key)?.data?.dymond_thread || mode === 'after') cache.delete(key);
    }
  }, true);
  AF.post = id => {
    load('post', id);
    const data = state('post', id)?.data;
    if (!data?.dymond_thread) return;
    const section = app.querySelector('[data-dymond-replies]');
    const key = readingKey();
    if (key) {
      rememberThread(key, data.post);
      replyObserver?.disconnect();
      const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting || !entry.target.isConnected || readingKey() !== key) continue;
          rememberThread(key, data.post, Number(entry.target.dataset.dymondRead));
          observer.unobserve(entry.target);
        }
      });
      section.querySelectorAll('[data-dymond-read]').forEach(marker => observer.observe(marker));
      replyObserver = observer;
    }
    if (Number(after()) > 0 && focusedResume !== location.hash) {
      focusedResume = location.hash;
      requestAnimationFrame(() => {
        if (section.isConnected) section.querySelector('h2').focus();
      });
    }
  };
  R.explore = () => page('Explore', 'Find people, communities and stories.', `<form data-pwa-form="search"><label class="fld"><span>Search Lightek</span><input name="query" value="${esc(query)}" placeholder="People, communities, programs…" maxlength="200"></label><button class="btn">Search</button></form>` + (status('explore') || `<section data-pwa-module="people"><h2>People</h2><div class="pwa-members">${state('explore').data.people.map(profileLink).join('') || empty('No matching people.')}</div></section><section data-pwa-module="communities"><h2>Communities</h2><div class="g3">${state('explore').data.communities.map(communityCard).join('')}</div></section><section data-pwa-module="programs"><h2>Stories & media</h2>${posts(state('explore').data)}</section>`));
  AF.explore = () => load('explore');

  // Preserve the existing identity/relationship controls; replace every sample
  // profile section with a read of that profile's actual persisted content.
  const originalSpace = R.space, originalSpaceAfter = AF.space;
  R.space = id => {
    if (id === 'blocked') return originalSpace(id);
    const pid = id || meProfile()?.id;
    const original = originalSpace(id);
    if (!pid) return original;
    if (id && !meProfile()) {
      const pending = status('profile', pid), data = state('profile', pid)?.data;
      return page(data?.profile.name || 'Lightek Space', data?.profile.bio || '', pending || profileLink(data.profile) + topPeoplePanel(data,false) + posts(data));
    }
    if (id && Number(id) !== Number(meProfile()?.id)) return original + `<div class="wrap pwa-page">${status('profile', pid) || topPeoplePanel(state('profile',pid).data,false) + posts(state('profile', pid)?.data)}</div>`;
    const profileData=state('profile',pid)?.data;
    return original + `<div class="wrap">${profileData?(original.includes('pwa-top-people')?'':topPeoplePanel(profileData,true))+audiencePreferences(profileData):''}<form method="post" action="/session" class="pwa-post-actions"><input type="hidden" name="_method" value="delete"><input type="hidden" name="authenticity_token" value="${esc(window.nevaeh.csrfToken || '')}"><button class="btn sm">Sign out</button></form></div>`;
  };
  for (const section of ['featured', 'series', 'clips', 'playlists', 'posts', 'communities', 'events', 'friends', 'members', 'custom']) {
    B[section] = () => {
      const pid = route()[1] || meProfile()?.id;
      const pending = status('profile', pid);
      if (pending) return sec(AH('My Space', section), pending);
      const data = state('profile', pid)?.data;
      if (!data) return '';
      if (section === 'communities') return sec(AH('Communities', 'Your communities'), `<div class="g3">${data.communities.map(communityCard).join('') || empty('No communities yet.')}</div>`);
      if(section==='friends')return topPeoplePanel(data,Number(pid)===Number(meProfile()?.id));
      if (section === 'members') return sec(AH('Connections', 'People & relationships'), '<a class="btn" href="#/explore">Find people</a>');
      if (section === 'custom') return '';
      const kinds = { clips: ['clip', 'story'], playlists: ['playlist'], series: ['series'], events: ['event'], featured: ['video', 'photo', 'article', 'audio'], posts: ['post', 'article', 'photo'] }[section];
      return sec(AH('My Space', section.charAt(0).toUpperCase() + section.slice(1)), posts({ posts: data.posts.filter(p => kinds.includes(p.kind)) }));
    };
  }
  AF.space = id => { originalSpaceAfter(id); if (id !== 'blocked' && (id || meProfile()?.id)) load('profile', id || meProfile().id); };
  R.create = type => {
    const destination=window.LightekStorefront?.state.bootstrap?.publishing;
    if(destination)return page('Create on your instance', 'Your posts and media belong on your own backend.', `<section class="pwa-post"><h2>${destination.ready?'Your instance is ready':'Your instance is being prepared'}</h2><p>Lightek indexes a reference so people can discover your post here. Content loads directly from your server.</p>${destination.create_url?`<a class="btn p" href="${esc(destination.create_url)}">Create on my instance</a>`:''}<a class="btn" href="${esc(destination.manage_url)}">Instance setup & sign-in</a></section>`);
    if (!meProfile()) return authView('Sign in to create', 'Publish as your real Lightek identity.', '#/create');
    if (type) {
      const [kind, qs] = type.split('?');
      if (['post', 'article', 'photo', 'story', 'video', 'clip', 'event', 'playlist', 'series', 'audio', 'community'].includes(kind)) draft.kind = kind;
      const community = new URLSearchParams(qs || '').get('community');
      if (community) draft.slug = community;
    }
    if (draft.kind === 'community' && !['public', 'private'].includes(draft.visibility)) draft.visibility = 'public';
    const directory = state('communities')?.data;
    const communities = [...(directory?.communities || []), ...(directory?.dymond_mine || []).flatMap(group => group.rooms)].filter(c => c.joined);
    const choices = [['post', 'Post'], ['article', 'Article'], ['photo', 'Photo'], ['story', 'Story · 24 hours'], ['video', 'Video'], ['clip', 'Clip'], ['audio', 'Audio'], ['event', 'Event'], ['playlist', 'Playlist'], ['series', 'Series'], ['community', 'Community']];
    return page('Create', 'Make something for your people.', `<div class="pwa-post-actions">${choices.map(([value, label]) => `<button class="btn sm ${draft.kind === value ? 'p' : ''}" data-a="pwaKind" data-kind="${value}">${label}</button>`).join('')}<a class="btn sm" href="#/studio">Studio</a><a class="btn sm" href="/dashboard/live">Live broadcast</a></div><form data-pwa-form="create" class="pwa-editor"><label class="fld"><span>${draft.kind === 'community' ? 'Community name' : 'Title'}</span><input name="title" value="${esc(draft.title)}" maxlength="${draft.kind === 'community' ? 120 : 160}" ${draft.kind === 'community' ? 'required' : ''}></label><label class="fld"><span>${draft.kind === 'community' ? 'About' : 'Tell the story'}</span><textarea name="content" maxlength="50000" rows="7">${esc(draft.content)}</textarea></label>
      ${['photo', 'story', 'video', 'clip', 'audio'].includes(draft.kind) ? `<label class="fld"><span>Media · up to 8 files, 250 MB each</span><input type="file" name="media" multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,audio/mpeg,audio/mp4,audio/wav,audio/ogg"></label><p>${draft.files.map(f => esc(f.name)).join(', ')}</p>` : ''}
      ${draft.kind === 'video' ? `<label class="fld"><span>Or share a YouTube video</span><input type="url" name="youtube_url" value="${esc(draft.youtube_url)}" placeholder="https://www.youtube.com/watch?v=…"></label><p>YouTube videos must be public, for everyone, and published to My Space. Eligible channel ads remain controlled by YouTube.</p>` : ''}
      ${draft.kind === 'event' ? `<label class="fld"><span>Starts</span><input type="datetime-local" name="starts_at" value="${esc(draft.starts_at)}" required></label><label class="fld"><span>Location or meeting link</span><input name="location" value="${esc(draft.location)}"></label>` : ''}
      ${['playlist', 'series'].includes(draft.kind) ? `<fieldset class="pwa-post"><legend>Choose media for this collection</legend>${(state('media')?.data?.posts || []).map(p=>`<label class="studio-wave2-check"><input type="checkbox" name="collection-item" value="${Number(p.id)}" ${draft.item_ids.split(',').includes(String(p.id))?'checked':''}><span>${esc(p.title || p.content?.slice(0,80) || p.kind)} · ${esc(p.author?.name)}</span></label>`).join('') || empty('Publish media first to add it to a collection.')}${state('media')?.data?.next_before?button('More media','pwaMediaMore'):''}</fieldset>` : ''}
      ${draft.kind !== 'community' ? `<label class="fld"><span>Publish to</span><select name="slug"><option value="">My Space</option>${communities.map(c => `<option value="${esc(c.slug)}" ${draft.slug === c.slug ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : ''}
      ${audienceSelect(draft.audience)}<label class="fld"><span>Visibility</span><select name="visibility">${(draft.kind === 'community' ? ['public', 'private'] : ['public', 'followers', 'community', 'private']).map(v => `<option value="${v}" ${draft.visibility === v ? 'selected' : ''}>${v.charAt(0).toUpperCase() + v.slice(1)}</option>`).join('')}</select></label><div role="status" id="pwa-publish-status"></div><button class="btn p" ${busy ? 'disabled' : ''}>${busy ? 'Publishing…' : draft.kind === 'community' ? 'Create community' : 'Publish'}</button></form>`);
  };
  AF.create = () => { load('communities'); if (['playlist','series'].includes(draft.kind)) load('media'); };
  const currentView = () => { const [r, id] = route(); return [r === 'home' ? 'feed' : r === 'space' ? 'profile' : r, r === 'space' ? id || meProfile()?.id : id]; };
  async function refresh() {
    const [view, id] = currentView();
    cache.clear();
    await load(view, id, true);
    render(1);
  }
  async function write(capability, payload, done) {
    if (!meProfile()) { location.assign(signInHref(location.hash)); return; }
    if (busy) return;
    busy = true;
    try {
      const result = await window.nevaeh.execute({ capability, payload });
      cache.clear();
      await done?.(result.result);
      return result.result;
    } finally { busy = false; render(1); }
  }
  function run(fn) { return Promise.resolve().then(fn).catch(error => { toast(error.message); const el = document.getElementById('pwa-publish-status'); if (el) { el.textContent = error.message; el.setAttribute('role', 'alert'); } }).finally(() => document.querySelectorAll('[data-pwa-form] button').forEach(b => b.disabled = false)); }
  AF.messages = async id => { await A.messagesLoad(); if (id) await A.messageOpen(Number(id)); };
  A.pwaMemberRole = b => run(() => write('community.member', { slug: b.dataset.slug, profile_id: Number(b.dataset.profile), role: b.dataset.role }, refresh));
  A.pwaCommunityChat = b => run(() => write('community.chat', { slug: b.dataset.slug }, result => { location.hash = `#/messages/${result.conversation_id}`; }));
  A.pwaWatchParty = b => run(() => write('community.watch.party', { post_id: Number(b.dataset.id) }, result => { location.hash = `#/messages/${result.conversation_id}`; }));
  A.pwaTopMove = b => { const i=Number(b.dataset.index), j=i+Number(b.dataset.step); if(j<0||j>=topDraft.people.length)return; [topDraft.people[i],topDraft.people[j]]=[topDraft.people[j],topDraft.people[i]];render(1); };
  A.pwaTopRemove = b => {topDraft.people.splice(Number(b.dataset.index),1);render(1);};
  A.pwaTopPick = b => {const person=JSON.parse(b.dataset.person);if(topDraft.people.some(p=>p.id===person.id))return;if(topDraft.people.length>=topDraft.limit){toast('Remove a person or switch to Top 8 first.');return;}topDraft.people.push(person);render(1);};
  A.pwaTopSave = () => run(()=>write('community.top.people.save',{limit:topDraft.limit,profile_ids:topDraft.people.map(p=>p.id)},async()=>{topDraft=null;await refresh();}));
  A.pwaRefresh = () => run(async()=>{await window.LightekStorefront?.boot();await refresh();});
  A.pwaMembership = b => run(() => write(`community.${b.dataset.joined === 'true' ? 'leave' : 'join'}`, { slug: b.dataset.slug }, refresh));
  A.pwaEngage = b => run(() => write('community.engage', { post_id: Number(b.dataset.id), kind: b.dataset.kind, active: b.dataset.active === 'true' }, refresh));
  A.pwaDelete = b => run(async () => {
    if (!window.confirm('Delete this post and its replies?')) return;
    await write('community.post.delete', { post_id: Number(b.dataset.id) }, async () => {
      if (route()[0] === 'post' && route()[1] === b.dataset.id) location.hash = '#/home';
      await refresh();
    });
  });
  A.pwaShare = b => run(async () => { await navigator.clipboard.writeText(`${location.origin}/lightek/index.html#/post/${Number(b.dataset.id)}`); toast('Link copied'); });
  A.sh = () => run(async () => { await navigator.clipboard.writeText(location.href); toast('Link copied'); });
  A.pwaKind = b => { draft.kind = b.dataset.kind; location.hash = '#/create'; render(1); };
  A.pwaMediaMore = () => run(async()=>{
    const entry = state('media'); if(!entry?.data.next_before)return;
    const data = await read('media',{before:entry.data.next_before});
    entry.data.posts.push(...data.posts); entry.data.next_before=data.next_before; render(1);
  });
  A.pwaMore = b => run(async () => {
    const [view, id] = currentView(), entry = state(view, id);
    const cursor = b.dataset.after ? { after: b.dataset.after } : { before: b.dataset.before };
    const data = await read(view, { ...argsFor(view, id), ...cursor });
    if (state(view, id) !== entry) return;
    const existing = new Set(entry.data.posts.map(p => p.id));
    entry.data.posts.push(...data.posts.filter(p => !existing.has(p.id)));
    entry.data.next_before = data.next_before;
    entry.data.next_after = data.next_after;
    render(1);
  });
  app.addEventListener('input', e => {
    if (!e.target.closest('[data-pwa-form="create"]')) return;
    if (Object.hasOwn(draft, e.target.name) && e.target.name !== 'files') draft[e.target.name] = e.target.value;
    // Keep the idempotency key until the pending publish is resolved.
  });
  app.addEventListener('change', e => {
    if(e.target.matches('[data-top-limit]')){topDraft.limit=Number(e.target.value);topDraft.people=topDraft.people.slice(0,topDraft.limit);render(1);}
    if(e.target.name==='collection-item')draft.item_ids=Array.from(e.target.form.querySelectorAll('[name="collection-item"]:checked')).map(el=>el.value).join(',');
    if (e.target.name === 'media') { draft.files = Array.from(e.target.files || []); draft.request_key = null; }
  });
  app.addEventListener('submit', e => {
    const form = e.target.closest('[data-pwa-form]');
    if (!form) return;
    e.preventDefault();
    run(async () => {
      const data = Object.fromEntries(new FormData(form));
      if(form.dataset.pwaForm==='audience-preferences'){
        await write('community.profile.preferences',{community_gender:data.community_gender},async()=>{meProfile().community_gender=data.community_gender;await refresh();});return;
      }
      if(form.dataset.pwaForm==='top-search'){
        const results=await read('explore',{query:data.query});
        form.querySelector('[data-top-results]').innerHTML=results.people.filter(p=>p.id!==meProfile().id).map(person=>`<div class="pwa-post-actions">${profileLink(person)} ${button('Feature this person','pwaTopPick',`data-person="${esc(JSON.stringify(person))}"`)}</div>`).join('')||empty('No matching people.');return;
      }
      if (form.dataset.pwaForm === 'search') { query = String(data.query || '').trim(); await load('explore', null, true); render(1); return; }
      if (form.dataset.pwaForm === 'settings') {
        let cover_id;
        if (data.cover?.size) {
          if(data.cover.size>10*1024*1024)throw new Error('Choose an image smaller than 10 MB.');
          const upload = new FormData(); upload.append('file',data.cover);
          const response = await fetch('/api/lightek/pwa/uploads',{method:'POST',credentials:'same-origin',headers:window.nevaeh.csrfHeaders(),body:upload});
          cover_id=(await window.nevaeh.parseResponse(response)).signed_id;
        }
        await write('community.update', { name:data.name,description:data.description,visibility:data.visibility,audience:data.audience,cover_id,slug: form.dataset.slug, sections: String(data.sections).split(',').map(s => s.trim()).filter(Boolean) }, refresh); return;
      }
      if (form.dataset.pwaForm === 'invite') {
        const results = await read('explore',{query:data.query});
        form.querySelector('[data-invite-results]').innerHTML = results.people.map(person=>`<div class="pwa-post-actions">${profileLink(person)} ${button('Add member','pwaMemberRole',`data-slug="${esc(form.dataset.slug)}" data-profile="${person.id}" data-role="member"`)}</div>`).join('') || empty('No matching people.'); return;
      }
      if (form.dataset.pwaForm === 'edit-post') {
        await write('community.post.update', { post_id: Number(form.dataset.id), title: data.title, content: data.content, ...(data.audience?{audience:data.audience}:{}) }, refresh); return;
      }
      if (form.dataset.pwaForm === 'reply') {
        const key = form.dataset.requestKey ||= crypto.randomUUID();
        await write('community.post.create', { parent_id: Number(form.dataset.id), content: data.content, request_key: key }, refresh); return;
      }
      if (form.dataset.pwaForm !== 'create' || busy) return;
      // Keep the same key and uploaded blobs on a network timeout. Retrying the
      // form is idempotent and never claims an unfinished job has published.
      draft.request_key ||= crypto.randomUUID();
      form.querySelector('button[type="submit"], button:last-child').disabled = true;
      const notice = document.getElementById('pwa-publish-status');
      if (draft.kind === 'community') {
        await write('community.create', { name: draft.title, description: draft.content, visibility: draft.visibility, audience: draft.audience, request_key: draft.request_key }, result => { location.hash = `#/community/${result.community.slug}`; });
      } else {
        if (draft.files.length > 8 || draft.files.some(f => f.size > 250 * 1024 * 1024)) throw new Error('Choose up to 8 files smaller than 250 MB each.');
        const media_ids = [];
        for (const file of draft.files) {
          if (notice) notice.textContent = `Uploading ${file.name}…`;
          if (!file.lightekSignedId) {
            const body = new FormData(); body.append('file', file);
            const response = await fetch('/api/lightek/pwa/uploads', { method: 'POST', credentials: 'same-origin', headers: window.nevaeh.csrfHeaders(), body });
            file.lightekSignedId = (await window.nevaeh.parseResponse(response)).signed_id;
          }
          media_ids.push(file.lightekSignedId);
        }
        if (notice) notice.textContent = 'Publishing…';
        await write('community.post.create', { kind: draft.kind, title: draft.title, content: draft.content, slug: draft.slug,
          visibility: draft.visibility, audience: draft.audience, media_ids, request_key: draft.request_key,
          metadata: { youtube_url: draft.kind==='video'?draft.youtube_url:null, starts_at: draft.starts_at ? new Date(draft.starts_at).toISOString() : null, location: draft.location,
            item_ids: draft.item_ids.split(',').map(s => s.trim()).filter(Boolean).map(Number) } }, result => { location.hash = `#/post/${result.post.id}`; });
      }
      Object.assign(draft, { title: '', content: '', youtube_url: '', files: [], request_key: null, slug: '', visibility: 'public' });
      render();
    });
  });
  window.addEventListener('lightek.bootstrap.ready', () => { cache.clear(); render(); });
  window.addEventListener('online', () => toast('Connection restored. Refresh to load the latest content.'));
  window.addEventListener('offline', () => toast('You are offline. Reconnect and retry to publish your draft.'));
  const hlsPlayers=new Map();
  const hydrateLive=()=>{
    for(const [video,hls] of hlsPlayers)if(!video.isConnected){hls.destroy();hlsPlayers.delete(video);}
    app.querySelectorAll('video[data-hls]').forEach(video=>{
      if(video.dataset.hlsAttached)return;video.dataset.hlsAttached='true';
      if(video.canPlayType('application/vnd.apple.mpegurl')){video.src=video.dataset.hls;return;}
      if(window.Hls?.isSupported()){const hls=new Hls({xhrSetup:xhr=>{xhr.withCredentials=true;}});hls.loadSource(video.dataset.hls);hls.attachMedia(video);hlsPlayers.set(video,hls);}
    });
  };
  new MutationObserver(hydrateLive).observe(app,{childList:true,subtree:true});
  window.LightekCommunityApp = { read, refresh };
  window.LightekLiveReady = true;
  render();
})();
