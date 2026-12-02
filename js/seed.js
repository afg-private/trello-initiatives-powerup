/* global TrelloPowerUp, INI, STORE, UI */
/**
 * TEMPORARY demo-data loader (remove after the demo boards are filled).
 * On the current board: adds the demo initiatives to the Workspace catalog (by name, no duplicates),
 * maps lists by name (Doing / Review → In progress, Done → Done) and links known card names.
 */
const APP = window.INI_APP || {};
const t = TrelloPowerUp.iframe({ appKey: APP.APP_KEY, appName: APP.APP_NAME });
const root = document.getElementById('content');

const INITIATIVES = [
  { n: 'Instant payments (Pix)', p: '2026-Q4', pr: 1, c: 'blue', o: 'Payments' },
  { n: 'Fraud reduction', p: '2026-Q4', pr: 1, c: 'red', o: 'Risk' },
  { n: 'LGPD compliance', p: '2026-Q4', pr: 1, c: 'orange', o: 'Legal' },
  { n: 'Mobile app redesign', p: '2026-Q4', pr: 2, c: 'purple', o: 'Product' },
  { n: 'Customer onboarding', p: '2026-Q4', pr: 2, c: 'sky', o: 'Growth' },
  { n: 'Cloud cost reduction', p: '2026-Q4', pr: 2, c: 'lime', o: 'Platform' },
  { n: 'Observability', p: '2026-Q4', pr: 3, c: 'yellow', o: 'SRE' },
  { n: 'Self-service analytics', p: '2026-Q4', pr: 3, c: 'pink', o: 'Data' },
  { n: 'Open Finance integration', p: '2027-Q1', pr: 1, c: 'green', o: 'Partnerships' },
  { n: 'API platform v2', p: '2027-Q1', pr: 2, c: 'blue', o: 'Platform' },
];

// card name → [initiative name, size]
const CARDS = {
  'Pix QR code refunds': ['Instant payments (Pix)', 'M'],
  'Chargeback alerts': ['Fraud reduction', 'S'],
  'Cost tags on payment services': ['Cloud cost reduction', 'S'],
  'Open Finance consent API': ['Open Finance integration', 'L'],
  'Pix scheduled transfers': ['Instant payments (Pix)', 'L'],
  'Device fingerprinting': ['Fraud reduction', 'L'],
  'Encrypt card data at rest': ['LGPD compliance', null],
  'Payment tracing dashboards': ['Observability', 'M'],
  'Velocity rules engine': ['Fraud reduction', 'M'],
  'Pix key registration': ['Instant payments (Pix)', 'M'],
  'Data retention policy': ['LGPD compliance', 'S'],
  'Rightsize payments database': ['Cloud cost reduction', null],
  'Public API gateway': ['API platform v2', 'L'],
  'Biometric login': ['Customer onboarding', 'M'],
  'Offline mode': ['Mobile app redesign', 'L'],
  'In-app analytics events': ['Self-service analytics', 'S'],
  'Open Finance account linking': ['Open Finance integration', 'M'],
  'New home screen': ['Mobile app redesign', 'L'],
  'Selfie ID verification': ['Customer onboarding', 'L'],
  'Pix copy and paste': ['Instant payments (Pix)', null],
  'Crash reporting': ['Observability', 'S'],
  'Consent screens': ['LGPD compliance', 'M'],
  'Design system tokens': ['Mobile app redesign', 'M'],
  'Simplified sign-up': ['Customer onboarding', 'S'],
  'Suspicious login alerts': ['Fraud reduction', null],
};

const ROLES = { doing: 'doing', review: 'doing', done: 'done' };
const log = (msg) => { root.insertAdjacentHTML('beforeend', `<div>${UI.esc(msg)}</div>`); t.sizeTo('#content'); };

async function run() {
  // 1. Catalog
  const { catalog } = await STORE.loadCatalog(t);
  let next = catalog;
  INITIATIVES.forEach((i) => {
    if (!next.items.some((x) => x.n === i.n)) next = INI.upsertInitiative(next, { ...i, a: true });
  });
  if (next !== catalog) await STORE.saveCatalog(t, next);
  log(`Catalog: ${next.items.length} initiatives`);
  const idByName = Object.fromEntries(next.items.map((i) => [i.n, i.id]));

  // 2. Board team + list roles
  const [board, lists] = await Promise.all([t.board('name'), t.lists('id', 'name')]);
  const roles = {};
  lists.forEach((l) => { const r = ROLES[l.name.trim().toLowerCase()]; if (r) roles[l.id] = r; });
  const team = INI.normalizeTeam({ name: board.name.replace(/ squad$/i, ''), lists: roles });
  await STORE.saveTeam(t, team);
  log(`Team "${team.name}", ${Object.keys(roles).length} lists mapped`);

  // 3. Card links
  const cards = await t.cards('id', 'name');
  let linked = 0;
  for (const c of cards) {
    const m = CARDS[c.name.trim()];
    if (!m || !idByName[m[0]]) continue;
    await t.set(c.id, 'shared', INI.KEYS.card, { i: idByName[m[0]], s: m[1] });
    linked += 1;
  }
  log(`Linked ${linked} of ${cards.length} cards. Done.`);
}

document.getElementById('go').addEventListener('click', (e) => {
  e.target.disabled = true;
  run().catch((err) => { console.error(err); log(`Error: ${err.message}`); });
});
t.sizeTo('#content');
