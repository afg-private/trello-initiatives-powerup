/* global INI */
/**
 * Read-only access to the Trello REST API for the dashboard (browser only).
 * Uses the member's token from t.getRestApi(); the API key comes from js/config.js.
 */
window.REST = (() => {
  const APP = window.INI_APP || {};
  const keyMissing = () => !APP.APP_KEY || String(APP.APP_KEY).startsWith('YOUR_');

  async function isAuthorized(t) {
    if (keyMissing()) return false;
    try { return await t.getRestApi().isAuthorized(); } catch (e) { console.warn(e); return false; }
  }

  const authorize = (t) => t.getRestApi().authorize({ scope: 'read', expiration: 'never' });

  async function get(t, path, params) {
    const token = await t.getRestApi().getToken();
    const qs = new URLSearchParams(params || {}).toString();
    const res = await fetch(`https://api.trello.com/1${path}${qs ? `?${qs}` : ''}`, {
      headers: { Authorization: `OAuth oauth_consumer_key="${APP.APP_KEY}", oauth_token="${token}"` },
    });
    if (!res.ok) {
      const err = new Error(`Trello API ${res.status}: ${(await res.text()).slice(0, 120)}`);
      err.status = res.status;
      if (res.status === 401) {
        // Token revoked or issued for another key: drop it so the dashboard asks to authorize again.
        try { await t.getRestApi().clearToken(); } catch (e) { console.warn(e); }
      }
      throw err;
    }
    return res.json();
  }

  /** Runs fn over items with at most `limit` requests in flight (Trello allows ~100 per 10 s per token). */
  async function pool(items, limit, fn) {
    const out = new Array(items.length);
    let next = 0;
    const worker = async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return out;
  }

  /**
   * Every open board of the Workspace the member can see, with its team settings and the
   * initiative link of each open card. onProgress(done, total) is called as boards load.
   */
  async function loadWorkspace(t, idOrganization, onProgress) {
    const pluginId = APP.POWERUP_ID || '';
    const boards = await get(t, `/organizations/${idOrganization}/boards`, { filter: 'open', fields: 'name,url' });
    let done = 0;
    const loaded = await pool(boards, 4, async (b) => {
      try {
        const [boardData, cards] = await Promise.all([
          get(t, `/boards/${b.id}/pluginData`),
          get(t, `/boards/${b.id}/cards`, { filter: 'open', fields: 'name,idList,url,dateLastActivity', pluginData: 'true' }),
        ]);
        return {
          id: b.id,
          name: b.name,
          url: b.url,
          team: INI.readPluginValue(boardData, INI.KEYS.team, pluginId) || null,
          cards: cards.map((c) => ({
            id: c.id, name: c.name, url: c.url, idList: c.idList, dateLastActivity: c.dateLastActivity,
            link: INI.readPluginValue(c.pluginData, INI.KEYS.card, pluginId) || null,
          })),
        };
      } catch (err) {
        console.warn('Could not read board', b.name, err);
        return { id: b.id, name: b.name, url: b.url, error: err.message || String(err), cards: [] };
      } finally {
        done += 1;
        if (onProgress) onProgress(done, boards.length);
      }
    });
    return loaded;
  }

  return { keyMissing, isAuthorized, authorize, get, loadWorkspace };
})();
