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
    board: async () => ({ name: 'Payments squad' }),
    sizeTo: () => Promise.resolve(),
    closePopup: () => log('closePopup'),
    popup: (opts) => { log('popup', opts.url); location.search = `?page=${opts.url.replace(/^\.\/|\.html$/g, '')}&role=${role}`; },
    alert: async (opts) => { log('alert', opts.message); },
  };

  window.TrelloPowerUp = { iframe: () => t, initialize: () => log('initialize') };
})();
