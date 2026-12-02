/**
 * Local stand-in for the Trello Power-Up client, used only by dev/harness.html
 * to render the popups outside Trello. Storage lives in localStorage.
 * Not deployed (the workflow copies only the site files).
 */
(function () {
  const params = new URLSearchParams(location.search);
  const role = params.get('role') || 'admin'; // admin | member | observer
  const noWorkspace = params.has('noworkspace');
  const KEY = 'mock-trello-storage';

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } };
  const log = (...a) => console.log('[mock-trello]', ...a);

  const lists = [
    { id: 'l1', name: 'Backlog' }, { id: 'l2', name: 'Doing' },
    { id: 'l3', name: 'Code review' }, { id: 'l4', name: 'Done' },
  ];

  const t = {
    get: async (scope, vis, key) => {
      if (scope === 'organization' && noWorkspace) throw new Error('Board is not in an organization');
      return (load()[`${scope}/${vis}`] || {})[key];
    },
    set: async (scope, vis, key, value) => {
      if (scope === 'organization' && noWorkspace) throw new Error('Board is not in an organization');
      const s = load(); s[`${scope}/${vis}`] = { ...(s[`${scope}/${vis}`] || {}), [key]: value }; save(s);
      log('set', scope, key, value);
    },
    remove: async (scope, vis, key) => {
      const s = load(); if (s[`${scope}/${vis}`]) delete s[`${scope}/${vis}`][key]; save(s); log('remove', scope, key);
    },
    memberCanWriteToModel: (model) =>
      role === 'admin' || (role === 'member' && model !== 'organization'),
    lists: async () => lists,
    board: async () => ({ id: 'b1', name: 'Payments squad', idOrganization: noWorkspace ? null : 'org1' }),
    modal: (opts) => { log('modal', opts.url); location.search = `?page=${opts.url.replace(/^\.\/|\.html$/g, '')}&role=${role}`; },
    getRestApi: () => ({
      isAuthorized: async () => !params.has('unauthorized') && localStorage.getItem('mock-token') !== 'no',
      authorize: async () => { localStorage.removeItem('mock-token'); log('authorize'); },
      getToken: async () => 'mock-token',
      clearToken: async () => localStorage.setItem('mock-token', 'no'),
    }),
    sizeTo: () => Promise.resolve(),
    closePopup: () => log('closePopup'),
    popup: (opts) => { log('popup', opts.url); location.search = `?page=${opts.url.replace(/^\.\/|\.html$/g, '')}&role=${role}`; },
    alert: async (opts) => { log('alert', opts.message); },
  };

  window.TrelloPowerUp = { iframe: () => t, initialize: () => log('initialize') };

  // --- fake REST API for the dashboard: three team boards reading the catalog in localStorage ---
  const day = 86400000;
  const ago = (n) => new Date(Date.now() - n * day).toISOString();
  const pd = (key, value) => [{ idPlugin: 'mock', access: 'shared', value: JSON.stringify({ [key]: value }) }];
  const catalogIds = () => ((load()['organization/shared'] || {}).catalog || { items: [] }).items.map((i) => i.id);
  const fakeBoards = () => {
    const [a, b, c] = catalogIds();
    const card = (id, name, idList, i, s, idle) =>
      ({ id, name, idList, url: `https://trello.com/c/${id}`, dateLastActivity: ago(idle || 1), pluginData: i ? pd('initiative', { i, s }) : [] });
    return {
      b1: { name: 'Payments squad', team: { name: 'Payments', lists: { l2: 'doing', l4: 'done' } }, cards: [
        card('p1', 'Checkout API', 'l4', a, 'L'), card('p2', 'Card tokenization', 'l2', a, 'M', 21),
        card('p3', 'Refund flow', 'l1', a, null), card('p4', 'Fraud rules', 'l2', b, 'S'), card('p5', 'Docs', 'l1', null)] },
      b2: { name: 'Mobile squad', team: { name: 'Mobile', lists: { m2: 'doing', m3: 'done' } }, cards: [
        card('m1', 'New checkout screen', 'm2', a, 'L'), card('m2', 'Push opt-in', 'm3', b, null), card('m3', 'Login revamp', 'm3', c, 'M')] },
      b3: { name: 'Platform', team: null, cards: [card('x1', 'Rate limiting', 'z1', a, null), card('x2', 'Old link', 'z1', 'gone', null)] },
      b4: { name: 'Secret board', error: true },
    };
  };
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, opts) => {
    if (!String(url).startsWith('https://api.trello.com/1')) return realFetch(url, opts);
    await new Promise((r) => setTimeout(r, 150));
    const path = new URL(url).pathname.replace('/1', '');
    const boards = fakeBoards();
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
    let m;
    if (path === '/organizations/org1/boards') {
      return json(Object.keys(boards).map((id) => ({ id, name: boards[id].name, url: `https://trello.com/b/${id}` })));
    }
    if ((m = path.match(/^\/boards\/(\w+)\/(pluginData|cards)$/))) {
      const b = boards[m[1]];
      if (b.error) return json({ message: 'unauthorized permission requested' }, 403);
      return json(m[2] === 'pluginData' ? (b.team ? pd('team', b.team) : []) : b.cards);
    }
    return json({ message: 'not mocked' }, 404);
  };
})();
