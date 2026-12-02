/* global INI */
/** Trello storage access shared by the iframes (browser only). */
window.STORE = (() => {
  const canWrite = (t, model) => {
    try { return t.memberCanWriteToModel(model); } catch (e) { return false; }
  };

  /**
   * Loads the workspace catalog. Boards outside a workspace cannot use organization storage,
   * so that case comes back as { catalog: empty, noWorkspace: true } instead of throwing.
   */
  async function loadCatalog(t) {
    try {
      const raw = await t.get('organization', 'shared', INI.KEYS.catalog);
      return { catalog: INI.normalizeCatalog(raw), noWorkspace: false };
    } catch (e) {
      console.warn('Could not read the workspace catalog', e);
      return { catalog: INI.normalizeCatalog(null), noWorkspace: true };
    }
  }

  async function saveCatalog(t, catalog) {
    INI.assertFits(catalog);
    await t.set('organization', 'shared', INI.KEYS.catalog, catalog);
  }

  const loadCardLink = async (t) => INI.normalizeCardLink(await t.get('card', 'shared', INI.KEYS.card));

  const saveCardLink = (t, link) =>
    link ? t.set('card', 'shared', INI.KEYS.card, link) : t.remove('card', 'shared', INI.KEYS.card);

  async function loadTeam(t) {
    const [raw, board] = await Promise.all([t.get('board', 'shared', INI.KEYS.team), t.board('name')]);
    return INI.normalizeTeam(raw, board && board.name);
  }

  const saveTeam = (t, team) => t.set('board', 'shared', INI.KEYS.team, team);

  return { canWrite, loadCatalog, saveCatalog, loadCardLink, saveCardLink, loadTeam, saveTeam };
})();
