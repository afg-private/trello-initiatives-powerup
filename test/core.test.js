// Run: node test/core.test.js
const assert = require('assert');
const INI = require('../js/core.js');

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };

test('empty catalog gets default weights', () => {
  const c = INI.normalizeCatalog(null);
  assert.deepStrictEqual(c, { sizes: { S: 1, M: 2, L: 4 }, items: [] });
});

test('invalid initiative fields are cleaned up', () => {
  const i = INI.normalizeInitiative({ id: 'x', n: '  New checkout ', pr: 9, c: 'black', a: undefined });
  assert.strictEqual(i.n, 'New checkout');
  assert.strictEqual(i.pr, 2);
  assert.strictEqual(i.c, 'blue');
  assert.strictEqual(i.a, true);
});

test('items without id or name are dropped', () => {
  const c = INI.normalizeCatalog({ items: [{ id: 'a', n: '' }, { n: 'x' }, { id: 'b', n: 'ok' }] });
  assert.deepStrictEqual(c.items.map((x) => x.id), ['b']);
});

test('upsert adds with a new id and updates by id', () => {
  let c = INI.normalizeCatalog({});
  c = INI.upsertInitiative(c, { n: 'Mobile app', p: '2026-Q1', pr: 1 });
  assert.strictEqual(c.items.length, 1);
  const id = c.items[0].id;
  assert.ok(id);
  c = INI.upsertInitiative(c, { id, n: 'Mobile app v2', p: '2026-Q1', pr: 1 });
  assert.strictEqual(c.items.length, 1);
  assert.strictEqual(c.items[0].n, 'Mobile app v2');
});

test('upsert without a name fails', () => {
  assert.throws(() => INI.upsertInitiative(INI.normalizeCatalog({}), { n: '  ' }), /name/);
});

test('sorting: active first, then priority, period, name', () => {
  const items = [
    { id: '1', n: 'B', p: '2026-Q2', pr: 2, a: true },
    { id: '2', n: 'A', p: '2026-Q1', pr: 2, a: true },
    { id: '3', n: 'Z', p: '2026-Q1', pr: 1, a: true },
    { id: '4', n: 'Old', p: '2025-Q4', pr: 1, a: false },
  ].map(INI.normalizeInitiative);
  assert.deepStrictEqual(INI.sortInitiatives(items).map((x) => x.id), ['3', '2', '1', '4']);
});

test('archiving keeps the item but marks it inactive', () => {
  let c = INI.upsertInitiative(INI.normalizeCatalog({}), { id: 'a1', n: 'X' });
  c = INI.setActive(c, 'a1', false);
  assert.strictEqual(c.items[0].a, false);
});

test('catalog larger than Trello storage is rejected', () => {
  let c = INI.normalizeCatalog({});
  assert.throws(() => {
    for (let i = 0; i < 500; i++) c = INI.upsertInitiative(c, { n: `Initiative number ${i} with a long name`, o: 'Someone Responsible' });
  }, /catalog is full/);
});

test('card link normalization', () => {
  assert.strictEqual(INI.normalizeCardLink(null), null);
  assert.strictEqual(INI.normalizeCardLink({ s: 'M' }), null);
  assert.deepStrictEqual(INI.normalizeCardLink({ i: 'a1', s: 'XL' }), { i: 'a1', s: null });
  assert.deepStrictEqual(INI.normalizeCardLink({ i: 'a1', s: 'L' }), { i: 'a1', s: 'L' });
});

test('team settings keep only valid list roles and fall back to board name', () => {
  const t = INI.normalizeTeam({ lists: { a: 'doing', b: 'done', c: 'other' } }, 'Payments board');
  assert.deepStrictEqual(t, { name: 'Payments board', lists: { a: 'doing', b: 'done' } });
});

test('badge text and weights', () => {
  const ini = INI.normalizeInitiative({ id: 'a', n: 'New checkout' });
  assert.strictEqual(INI.badgeText(ini, { i: 'a', s: 'M' }), '🎯 New checkout · M');
  assert.strictEqual(INI.badgeText({ ...ini, a: false }, { i: 'a' }), '🎯 New checkout (closed)');
  assert.strictEqual(INI.badgeText(null, { i: 'zz' }), '🎯 Unknown initiative');
  const c = INI.normalizeCatalog({ sizes: { S: 1, M: 3, L: 8 } });
  assert.strictEqual(INI.weightOf(c, { i: 'a', s: 'L' }), 8);
  assert.strictEqual(INI.weightOf(c, { i: 'a', s: null }), 3); // unsized counts as M
});

test('current period is the calendar quarter', () => {
  assert.strictEqual(INI.currentPeriod(new Date(2026, 0, 15)), '2026-Q1');
  assert.strictEqual(INI.currentPeriod(new Date(2026, 5, 30)), '2026-Q2');
  assert.strictEqual(INI.currentPeriod(new Date(2026, 11, 2)), '2026-Q4');
});

// --- dashboard report -------------------------------------------------------------------------
const NOW = Date.parse('2026-12-02T12:00:00Z');
const daysAgo = (n) => new Date(NOW - n * 86400000).toISOString();
const reportCatalog = INI.normalizeCatalog({
  sizes: { S: 1, M: 2, L: 4 },
  items: [
    { id: 'chk', n: 'New checkout', p: '2026-Q4', pr: 1, c: 'green', o: 'Product' },
    { id: 'mob', n: 'Mobile app', p: '2026-Q4', pr: 2 },
    { id: 'old', n: 'Legacy cleanup', p: '2026-Q3', pr: 3, a: false },
  ],
});
const reportBoards = [
  {
    id: 'b1', name: 'Payments board', url: 'u1',
    team: { name: 'Payments', lists: { d1: 'doing', x1: 'done' } },
    cards: [
      { id: 'c1', name: 'API', idList: 'x1', link: { i: 'chk', s: 'L' }, dateLastActivity: daysAgo(1) },
      { id: 'c2', name: 'UI', idList: 'd1', link: { i: 'chk', s: null }, dateLastActivity: daysAgo(30) },
      { id: 'c3', name: 'Nope', idList: 'd1', link: null },
      { id: 'c4', name: 'Ghost', idList: 'd1', link: { i: 'deleted' } },
    ],
  },
  {
    id: 'b2', name: 'Payments ops', url: 'u2',
    team: { name: 'payments', lists: { x2: 'done' } },
    cards: [{ id: 'c5', name: 'Ops', idList: 'x2', link: { i: 'chk', s: 'S' } }],
  },
  {
    id: 'b3', name: 'Mobile', url: 'u3', team: null,
    cards: [
      { id: 'c6', name: 'Login', idList: 'any', link: { i: 'chk', s: 'M' } },
      { id: 'c7', name: 'Push', idList: 'any', link: { i: 'mob' } },
      { id: 'c8', name: 'Old', idList: 'any', link: { i: 'old' } },
    ],
  },
];

test('pluginData values are read from the shared JSON of this Power-Up', () => {
  const entries = [
    { idPlugin: 'other', access: 'shared', value: '{"initiative":{"i":"x"}}' },
    { idPlugin: 'me', access: 'private', value: '{"initiative":{"i":"p"}}' },
    { idPlugin: 'me', access: 'shared', value: '{"initiative":{"i":"chk","s":"L"}}' },
  ];
  assert.deepStrictEqual(INI.readPluginValue(entries, 'initiative', 'me'), { i: 'chk', s: 'L' });
  assert.deepStrictEqual(INI.readPluginValue(entries, 'initiative'), { i: 'x' });
  assert.strictEqual(INI.readPluginValue([{ value: 'not json' }], 'initiative'), undefined);
  assert.strictEqual(INI.readPluginValue(null, 'team'), undefined);
});

test('report by count: progress, teams merged by name, stale and unknown links', () => {
  const r = INI.buildReport(reportCatalog, reportBoards, { now: NOW });
  assert.deepStrictEqual(r.initiatives.map((x) => x.initiative.id), ['chk', 'mob']); // closed hidden
  const chk = r.initiatives[0];
  assert.strictEqual(chk.cards, 4);
  assert.deepStrictEqual([chk.done, chk.doing, chk.todo], [2, 1, 1]);
  assert.strictEqual(chk.donePct, 50);
  assert.strictEqual(chk.sized, 3);
  assert.strictEqual(chk.sizedPct, 75);
  assert.deepStrictEqual(chk.teams.map((x) => [x.name, x.cards, x.share, x.boards.length]),
    [['Payments', 3, 75, 2], ['Mobile', 1, 25, 1]]);
  assert.deepStrictEqual(chk.stale.map((x) => [x.name, x.days]), [['UI', 30]]);
  assert.strictEqual(r.unknown, 1);
  assert.deepStrictEqual(r.notConfigured, ['Mobile']);
  assert.deepStrictEqual(r.totals, { initiatives: 2, cards: 5, teams: 2, donePct: 40, stale: 1 });
});

test('report by weight uses sizes, unsized cards count as M', () => {
  const r = INI.buildReport(reportCatalog, reportBoards, { now: NOW, mode: 'weight' });
  const chk = r.initiatives[0];
  // API L=4 done, UI unsized=M=2 doing, Ops S=1 done, Login M=2 todo
  assert.deepStrictEqual([chk.value, chk.done, chk.doing, chk.todo], [9, 5, 2, 2]);
  assert.strictEqual(chk.donePct, 56);
  assert.deepStrictEqual(chk.teams.map((x) => [x.name, x.value, x.share]), [['Payments', 7, 78], ['Mobile', 2, 22]]);
});

test('report filters by period and can include closed initiatives', () => {
  const q3 = INI.buildReport(reportCatalog, reportBoards, { now: NOW, period: '2026-Q3', includeClosed: true });
  assert.deepStrictEqual(q3.initiatives.map((x) => [x.initiative.id, x.cards]), [['old', 1]]);
  assert.deepStrictEqual(INI.periodsOf(reportCatalog), ['2026-Q4', '2026-Q3']);
});

test('CSV has an all-teams row and one row per team, with quoting', () => {
  const cat = INI.normalizeCatalog({ items: [{ id: 'a', n: 'Pay, "fast"', p: '2026-Q4', pr: 1 }] });
  const boards = [{ id: 'b', name: 'T', team: { name: 'T', lists: {} }, cards: [{ idList: 'l', link: { i: 'a' } }] }];
  const lines = INI.reportCsv(INI.buildReport(cat, boards, { now: NOW })).split('\r\n');
  assert.strictEqual(lines.length, 3);
  assert.ok(lines[0].startsWith('Initiative,Period,Priority'));
  assert.strictEqual(lines[1], '"Pay, ""fast""",2026-Q4,High,,Active,All teams,1,0,0,1,0,100');
  assert.strictEqual(lines[2], '"Pay, ""fast""",2026-Q4,High,,Active,T,1,0,0,1,0,100');
});

console.log(`\nall ${passed} tests passed`);
