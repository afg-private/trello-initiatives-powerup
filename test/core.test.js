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

console.log(`\nall ${passed} tests passed`);
