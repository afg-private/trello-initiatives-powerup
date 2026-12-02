/**
 * Initiatives core logic (shared by every iframe). Works in the browser (window.INI)
 * and in Node (require) for tests.
 *
 * Storage (Trello Power-Up storage, all "shared" so every member sees the same data):
 *   organization / "catalog"   -> { sizes: {S,M,L}, items: [initiative] }   (one per workspace)
 *   board        / "team"      -> { name, lists: { [listId]: "doing" | "done" } }
 *   card         / "initiative"-> { i: initiativeId, s: "S" | "M" | "L" | null }
 *
 * Initiative (short keys: the organization scope holds at most 8192 characters):
 *   { id, n: name, p: period ("2026-Q1"), pr: priority 1..3, c: badge color, o: owner, a: active }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.INI = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEYS = { catalog: 'catalog', team: 'team', card: 'initiative' };
  const STORAGE_LIMIT = 8192; // Trello limit per scope/visibility, in characters of JSON
  const COLORS = ['blue', 'green', 'orange', 'red', 'purple', 'pink', 'sky', 'lime', 'yellow'];
  const SIZES = ['S', 'M', 'L'];
  const DEFAULT_WEIGHTS = { S: 1, M: 2, L: 4 };
  const PRIORITIES = { 1: 'High', 2: 'Medium', 3: 'Low' };
  const LIST_ROLES = ['doing', 'done'];

  const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

  function normalizeInitiative(raw) {
    raw = raw || {};
    const pr = parseInt(raw.pr, 10);
    return {
      id: str(raw.id, 12),
      n: str(raw.n, 60),
      p: str(raw.p, 12),
      pr: pr >= 1 && pr <= 3 ? pr : 2,
      c: COLORS.includes(raw.c) ? raw.c : 'blue',
      o: str(raw.o, 40),
      a: raw.a !== false,
    };
  }

  function normalizeCatalog(raw) {
    raw = raw || {};
    const sizes = {};
    SIZES.forEach((k) => {
      const v = parseFloat((raw.sizes || {})[k]);
      sizes[k] = v > 0 ? v : DEFAULT_WEIGHTS[k];
    });
    const items = (Array.isArray(raw.items) ? raw.items : [])
      .map(normalizeInitiative)
      .filter((x) => x.id && x.n);
    return { sizes, items: sortInitiatives(items) };
  }

  /** Active first, then by priority, period and name. */
  function sortInitiatives(items) {
    return items.slice().sort(
      (a, b) =>
        (b.a ? 1 : 0) - (a.a ? 1 : 0) ||
        a.pr - b.pr ||
        a.p.localeCompare(b.p) ||
        a.n.localeCompare(b.n)
    );
  }

  const newId = () => Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6);

  /** Adds or updates an initiative; returns a new catalog. Throws if it no longer fits Trello storage. */
  function upsertInitiative(catalog, initiative) {
    const item = normalizeInitiative({ ...initiative, id: initiative.id || newId() });
    if (!item.n) throw new Error('Give the initiative a name.');
    const items = catalog.items.filter((x) => x.id !== item.id).concat(item);
    const next = { sizes: catalog.sizes, items: sortInitiatives(items) };
    assertFits(next);
    return next;
  }

  const setActive = (catalog, id, active) => ({
    sizes: catalog.sizes,
    items: sortInitiatives(catalog.items.map((x) => (x.id === id ? { ...x, a: !!active } : x))),
  });

  function assertFits(value) {
    const size = JSON.stringify(value).length;
    if (size > STORAGE_LIMIT) {
      throw new Error(
        `The catalog is full (${size}/${STORAGE_LIMIT} characters). Delete or shorten old initiatives.`
      );
    }
    return size;
  }

  const findInitiative = (catalog, id) => catalog.items.find((x) => x.id === id) || null;

  function normalizeCardLink(raw) {
    if (!raw || !raw.i) return null;
    return { i: str(raw.i, 12), s: SIZES.includes(raw.s) ? raw.s : null };
  }

  function normalizeTeam(raw, fallbackName) {
    raw = raw || {};
    const lists = {};
    Object.keys(raw.lists || {}).forEach((id) => {
      if (LIST_ROLES.includes(raw.lists[id])) lists[id] = raw.lists[id];
    });
    return { name: str(raw.name, 40) || str(fallbackName, 40), lists };
  }

  /** Text shown in the card badge, e.g. "🎯 New checkout · M". */
  function badgeText(initiative, link) {
    if (!initiative) return '🎯 Unknown initiative';
    return `🎯 ${initiative.n}${link && link.s ? ` · ${link.s}` : ''}${initiative.a ? '' : ' (closed)'}`;
  }

  /** Period of a date as "YYYY-Qn", used as the default for new initiatives. */
  const currentPeriod = (date) => {
    const d = date || new Date();
    return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
  };

  /** Weight of a card for reporting: its size, or M when the team didn't size it. */
  const weightOf = (catalog, link) => catalog.sizes[(link && link.s) || 'M'];

  return {
    KEYS, STORAGE_LIMIT, COLORS, SIZES, PRIORITIES, LIST_ROLES, DEFAULT_WEIGHTS,
    normalizeInitiative, normalizeCatalog, sortInitiatives, upsertInitiative, setActive,
    assertFits, findInitiative, normalizeCardLink, normalizeTeam, badgeText, weightOf, newId, currentPeriod,
  };
});
