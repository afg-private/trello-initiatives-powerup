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

  // ---------------------------------------------------------------------------------------------
  // Cross-board report (dashboard). Input comes from the REST API, already reduced to plain objects.
  // ---------------------------------------------------------------------------------------------

  /**
   * Reads one key of this Power-Up's shared pluginData, as returned by the REST API
   * ([{ idPlugin, access, value: '{"key": ...}' }]). When pluginId is unknown, any Power-Up
   * entry holding that key is accepted.
   */
  function readPluginValue(entries, key, pluginId) {
    for (const e of Array.isArray(entries) ? entries : []) {
      if (!e || (e.access && e.access !== 'shared')) continue;
      if (pluginId && e.idPlugin !== pluginId) continue;
      let value = e.value;
      if (typeof value === 'string') {
        try { value = JSON.parse(value); } catch (err) { continue; }
      }
      if (value && typeof value === 'object' && value[key] !== undefined) return value[key];
    }
    return undefined;
  }

  /** "done" | "doing" | "todo" for a card, from the board's list roles. */
  const cardStatus = (team, idList) => (team && team.lists && team.lists[idList]) || 'todo';

  /** Distinct periods of the catalog, newest first. */
  const periodsOf = (catalog) =>
    Array.from(new Set(catalog.items.map((i) => i.p).filter(Boolean))).sort().reverse();

  const DAY = 24 * 60 * 60 * 1000;
  const pct = (part, total) => (total > 0 ? Math.round((100 * part) / total) : 0);

  /**
   * Builds the dashboard numbers.
   *   boards: [{ id, name, url, team: {name, lists}, cards: [{ id, name, url, idList, dateLastActivity, link }] }]
   *   options: { mode: 'count' | 'weight', period: '' | '2026-Q4', includeClosed, now, staleDays }
   * Boards are grouped into teams by team name, so a team with several boards shows once.
   */
  function buildReport(catalog, boards, options) {
    const o = { mode: 'count', period: '', includeClosed: false, now: Date.now(), staleDays: 14, ...options };
    const valueOf = (link) => (o.mode === 'weight' ? weightOf(catalog, link) : 1);
    const selected = catalog.items.filter((i) => (o.includeClosed || i.a) && (!o.period || i.p === o.period));
    const rows = new Map(selected.map((i) => [i.id, {
      initiative: i, cards: 0, sized: 0, value: 0, done: 0, doing: 0, todo: 0, teams: new Map(), stale: [],
    }]));
    const known = new Set(catalog.items.map((i) => i.id));
    let unknown = 0;
    const notConfigured = [];

    boards.forEach((b) => {
      const team = normalizeTeam(b.team, b.name);
      const teamKey = team.name.toLowerCase();
      let linked = 0;
      (b.cards || []).forEach((c) => {
        const link = normalizeCardLink(c.link);
        if (!link) return;
        if (!known.has(link.i)) { unknown += 1; return; }
        const row = rows.get(link.i);
        if (!row) return; // filtered out (period / closed)
        linked += 1;
        const status = cardStatus(team, c.idList);
        const v = valueOf(link);
        row.cards += 1;
        row.value += v;
        row[status] += v;
        if (link.s) row.sized += 1;
        if (!row.teams.has(teamKey)) {
          row.teams.set(teamKey, { name: team.name, boards: [], cards: 0, value: 0, done: 0, doing: 0, todo: 0 });
        }
        const tr = row.teams.get(teamKey);
        if (!tr.boards.some((x) => x.id === b.id)) tr.boards.push({ id: b.id, name: b.name, url: b.url });
        tr.cards += 1;
        tr.value += v;
        tr[status] += v;
        const last = Date.parse(c.dateLastActivity);
        if (status === 'doing' && last && o.now - last > o.staleDays * DAY) {
          row.stale.push({ name: c.name, url: c.url, team: team.name, days: Math.floor((o.now - last) / DAY) });
        }
      });
      if (linked && !Object.keys(team.lists).length) notConfigured.push(b.name);
    });

    const initiatives = Array.from(rows.values()).map((r) => ({
      ...r,
      donePct: pct(r.done, r.value),
      doingPct: pct(r.doing, r.value),
      sizedPct: pct(r.sized, r.cards),
      stale: r.stale.sort((a, b) => b.days - a.days),
      teams: Array.from(r.teams.values())
        .map((tr) => ({ ...tr, share: pct(tr.value, r.value), donePct: pct(tr.done, tr.value) }))
        .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name)),
    }));

    const teamNames = new Set();
    initiatives.forEach((r) => r.teams.forEach((tr) => teamNames.add(tr.name.toLowerCase())));
    const value = initiatives.reduce((n, r) => n + r.value, 0);
    const done = initiatives.reduce((n, r) => n + r.done, 0);
    return {
      mode: o.mode,
      initiatives,
      totals: {
        initiatives: initiatives.length,
        cards: initiatives.reduce((n, r) => n + r.cards, 0),
        teams: teamNames.size,
        donePct: pct(done, value),
        stale: initiatives.reduce((n, r) => n + r.stale.length, 0),
      },
      unknown,
      notConfigured: notConfigured.sort(),
    };
  }

  const csvCell = (v) => {
    const s = String(v == null ? '' : v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  /** One row per initiative and team, plus an "All teams" row per initiative. */
  function reportCsv(report) {
    const unit = report.mode === 'weight' ? 'points' : 'cards';
    const header = ['Initiative', 'Period', 'Priority', 'Owner', 'Status', 'Team', 'Cards',
      `Done (${unit})`, `In progress (${unit})`, `Not started (${unit})`, '% done', '% of initiative'];
    const lines = [header];
    report.initiatives.forEach((r) => {
      const i = r.initiative;
      const base = [i.n, i.p, PRIORITIES[i.pr], i.o, i.a ? 'Active' : 'Closed'];
      lines.push([...base, 'All teams', r.cards, r.done, r.doing, r.todo, r.donePct, 100]);
      r.teams.forEach((tr) => {
        lines.push([...base, tr.name, tr.cards, tr.done, tr.doing, tr.todo, tr.donePct, tr.share]);
      });
    });
    return lines.map((l) => l.map(csvCell).join(',')).join('\r\n');
  }

  return {
    readPluginValue, cardStatus, periodsOf, buildReport, reportCsv,
    KEYS, STORAGE_LIMIT, COLORS, SIZES, PRIORITIES, LIST_ROLES, DEFAULT_WEIGHTS,
    normalizeInitiative, normalizeCatalog, sortInitiatives, upsertInitiative, setActive,
    assertFits, findInitiative, normalizeCardLink, normalizeTeam, badgeText, weightOf, newId, currentPeriod,
  };
});
