/* global TrelloPowerUp, INI, STORE, REST, UI */
/**
 * Cross-board dashboard: every open board of the Workspace, grouped by initiative and team.
 * Reads boards and cards with the REST API (read-only token of the member who opens it).
 */
const APP = window.INI_APP || {};
const t = TrelloPowerUp.iframe({ appKey: APP.APP_KEY, appName: APP.APP_NAME, appAuthor: APP.APP_AUTHOR });
const root = document.getElementById('content');
const esc = UI.esc;

const state = {
  catalog: null,
  boards: null,
  loadedAt: null,
  progress: '',
  opts: { mode: 'count', period: '', includeClosed: false },
  showCsv: false,
};

const LABELS = { done: 'Done', doing: 'In progress', todo: 'Not started' };
const unit = () => (state.opts.mode === 'weight' ? 'points' : 'cards');
const fmt = (n) => (Math.round(n * 10) / 10).toLocaleString('en-US');

function screen(html) {
  root.innerHTML = html;
}

// --- loading ---------------------------------------------------------------------------------

async function start() {
  if (REST.keyMissing()) {
    return screen(UI.banner('yellow', `<strong>The dashboard is not set up yet.</strong><br>
      It reads every board of the Workspace through the Trello REST API, which needs the Power-Up's
      API key. Ask whoever manages the Power-Up to add it (see the README, "Deploy").`));
  }
  if (!(await REST.isAuthorized(t))) {
    return screen(`<div class="dash-empty">
      <h2>Initiatives dashboard</h2>
      <p>To add up cards from every board of the Workspace, the Power-Up needs read access to Trello on
      your behalf. You only do this once; it can only <strong>read</strong> and you can revoke it any time
      in your Trello account settings.</p>
      <button id="authorize" class="mod-primary">Authorize read access</button>
    </div>`);
  }
  return load();
}

async function load() {
  state.progress = 'Reading the Workspace…';
  renderLoading();
  const board = await t.board('id', 'name', 'idOrganization');
  if (!board.idOrganization) {
    return screen(UI.banner('yellow', 'This board is not in a Workspace, so there are no other boards to add up.'));
  }
  const [{ catalog }, boards] = await Promise.all([
    STORE.loadCatalog(t),
    REST.loadWorkspace(t, board.idOrganization, (done, total) => {
      state.progress = `Reading boards… ${done} of ${total}`;
      renderLoading();
    }),
  ]);
  state.catalog = catalog;
  state.boards = boards;
  state.loadedAt = new Date();
  if (!state.opts.period) {
    const current = INI.currentPeriod();
    if (INI.periodsOf(catalog).includes(current)) state.opts.period = current;
  }
  render();
}

function renderLoading() {
  screen(`<div class="dash-empty"><div class="spinner"></div><p class="muted">${esc(state.progress)}</p></div>`);
}

// --- rendering -------------------------------------------------------------------------------

function toolbar() {
  const { mode, period, includeClosed } = state.opts;
  const periods = INI.periodsOf(state.catalog);
  return `<div class="dash-toolbar">
    <h2>Initiatives</h2>
    <label class="inline-field">Period
      <select id="o-period">
        <option value="">All periods</option>
        ${periods.map((p) => `<option value="${esc(p)}" ${p === period ? 'selected' : ''}>${esc(p)}</option>`).join('')}
      </select>
    </label>
    <div class="segmented compact" role="radiogroup" aria-label="Contribution by">
      ${[['count', 'Count'], ['weight', 'Weight']].map(([v, l]) => `<label title="${v === 'count'
        ? 'Each card counts 1'
        : 'S / M / L points; unsized cards count as M'}"><input type="radio" name="o-mode" value="${v}" ${mode === v ? 'checked' : ''}/><span>${l}</span></label>`).join('')}
    </div>
    <label class="check"><input type="checkbox" id="o-closed" ${includeClosed ? 'checked' : ''}/> Closed</label>
    <span class="spacer"></span>
    <button id="refresh" class="small">Refresh</button>
    <button id="csv" class="small mod-primary">Export CSV</button>
  </div>`;
}

const tile = (value, label, hint) =>
  `<div class="tile"><div class="tile-value">${value}</div><div class="tile-label">${esc(label)}</div>${hint ? `<div class="muted">${hint}</div>` : ''}</div>`;

function bar(r) {
  if (!r.value) return '<div class="bar empty"></div>';
  return `<div class="bar" role="img" aria-label="${r.donePct}% done">
    ${['done', 'doing', 'todo'].map((s) => (r[s] ? `<span class="seg seg-${s}" style="width:${(100 * r[s]) / r.value}%"
      title="${LABELS[s]}: ${fmt(r[s])} ${unit()}"></span>` : '')).join('')}
  </div>`;
}

function legend(r) {
  return ['done', 'doing', 'todo']
    .map((s) => `<span class="legend"><span class="swatch seg-${s}"></span>${fmt(r[s])} ${LABELS[s].toLowerCase()}</span>`)
    .join('');
}

function teamsTable(r) {
  if (!r.teams.length) return '';
  return `<table class="teams">
    <thead><tr><th>Team</th><th class="share-col">Share of the initiative</th><th class="num">${unit() === 'points' ? 'Points' : 'Cards'}</th><th class="num">Done</th></tr></thead>
    <tbody>${r.teams.map((tr) => `<tr>
      <td><strong>${esc(tr.name)}</strong>
        <span class="muted">${tr.boards.map((b) => `<a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.name)}</a>`).join(', ')}</span></td>
      <td class="share-col"><div class="share-wrap"><div class="share"><span style="width:${tr.share}%"></span></div><span class="share-pct">${tr.share}%</span></div></td>
      <td class="num">${fmt(tr.value)}</td>
      <td class="num">${tr.donePct}%</td>
    </tr>`).join('')}</tbody>
  </table>`;
}

function staleList(r) {
  if (!r.stale.length) return '';
  return `<details class="stale"><summary>⚠ ${r.stale.length} card${r.stale.length > 1 ? 's' : ''} in progress with no activity for 14+ days</summary>
    <ul>${r.stale.map((c) => `<li><a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.name)}</a>
      <span class="muted inline">· ${esc(c.team)} · ${c.days} days</span></li>`).join('')}</ul>
  </details>`;
}

function initiativeBlock(r) {
  const i = r.initiative;
  const sized = state.opts.mode === 'weight' && r.cards
    ? `<span class="muted inline">· ${r.sized} of ${r.cards} cards sized${r.sized < r.cards ? ' (the rest count as M)' : ''}</span>`
    : '';
  return `<section class="ini-block${i.a ? '' : ' closed'}">
    <div class="ini-head">
      <div class="ini-title">${UI.dot(i.c)}<strong>${esc(i.n)}</strong>${i.a ? '' : ' <span class="pill">Closed</span>'}
        <span class="muted">${UI.meta(i)}</span></div>
      <div class="ini-pct"><span>${r.donePct}%</span><span class="muted">done</span></div>
    </div>
    ${r.cards
      ? `${bar(r)}<div class="legend-row">${legend(r)} <span class="muted inline">${state.opts.mode === 'weight' ? 'in points · ' : ''}${r.cards} card${r.cards > 1 ? 's' : ''} · ${r.teams.length} team${r.teams.length > 1 ? 's' : ''}</span> ${sized}</div>
        ${teamsTable(r)}${staleList(r)}`
      : '<p class="muted">No cards linked yet.</p>'}
  </section>`;
}

function notes(report) {
  const out = [];
  const failed = state.boards.filter((b) => b.error);
  if (report.notConfigured.length) {
    out.push(`<strong>${report.notConfigured.map(esc).join(', ')}</strong>: lists not mapped, so every card counts as
      <em>not started</em>. Set the In progress / Done lists in the Power-Up settings of ${report.notConfigured.length > 1 ? 'those boards' : 'that board'}.`);
  }
  if (report.unknown) {
    out.push(`${report.unknown} card${report.unknown > 1 ? 's point' : ' points'} to initiatives that were deleted from the catalog.`);
  }
  if (failed.length) out.push(`Could not read: ${failed.map((b) => esc(b.name)).join(', ')}.`);
  return out.length ? UI.banner('yellow', out.join('<br>')) : '';
}

function render() {
  const report = INI.buildReport(state.catalog, state.boards, { ...state.opts, now: Date.now() });
  state.report = report;
  const tot = report.totals;
  let html = toolbar();
  html += `<div class="tiles">
    ${tile(tot.initiatives, 'Initiatives')}
    ${tile(tot.cards, 'Cards linked')}
    ${tile(`${tot.donePct}%`, 'Done', state.opts.mode === 'weight' ? 'by points' : 'by cards')}
    ${tile(tot.teams, 'Teams involved')}
    ${tile(tot.stale, 'Stale cards', 'in progress, 14+ days idle')}
  </div>`;
  html += notes(report);
  if (state.showCsv) {
    html += `<div class="csv-box"><p class="muted">If the download did not start, copy the text below and paste it into a spreadsheet.</p>
      <textarea readonly id="csv-text">${esc(INI.reportCsv(report))}</textarea></div>`;
  }
  html += report.initiatives.length
    ? report.initiatives.map(initiativeBlock).join('')
    : `<p class="muted dash-none">${state.catalog.items.length ? 'No initiatives for this filter.' : 'No initiatives yet. Create them from the Initiatives button on any board.'}</p>`;
  const boardsRead = state.boards.filter((b) => !b.error).length;
  html += `<p class="muted dash-foot">${boardsRead} board${boardsRead === 1 ? '' : 's'} read at
    ${state.loadedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Only open cards on boards you can see are counted;
    archived cards are left out.</p>`;
  screen(html);
}

// --- export ----------------------------------------------------------------------------------

function exportCsv() {
  const csv = INI.reportCsv(state.report);
  const name = `initiatives-${state.opts.period || 'all'}-${state.opts.mode}.csv`;
  try {
    const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (e) {
    console.warn('Download blocked', e);
  }
  // Trello's iframe may block downloads silently: always offer the text as a fallback.
  state.showCsv = true;
  render();
  const box = document.getElementById('csv-text');
  if (box) box.select();
}

// --- events ----------------------------------------------------------------------------------

root.addEventListener('click', async (e) => {
  const el = e.target.closest('button');
  if (!el) return;
  try {
    if (el.id === 'authorize') {
      // If the browser blocks Trello's window or the person closes it, authorize() may never settle:
      // keep the button usable instead of leaving it disabled forever.
      el.disabled = true;
      setTimeout(() => { el.disabled = false; }, 3000);
      try { await REST.authorize(t); } catch (err) { console.warn('Authorization cancelled', err); }
      return start();
    }
    if (el.id === 'refresh') return load();
    if (el.id === 'csv') return exportCsv();
  } catch (err) {
    fail(err);
  }
});

root.addEventListener('change', (e) => {
  if (e.target.id === 'o-period') state.opts.period = e.target.value;
  else if (e.target.name === 'o-mode') state.opts.mode = e.target.value;
  else if (e.target.id === 'o-closed') state.opts.includeClosed = e.target.checked;
  else return;
  state.showCsv = false;
  render();
});

function fail(err) {
  console.error(err);
  const again = err && err.status === 401
    ? '<br><button id="authorize" class="mod-primary small">Authorize again</button>'
    : '<br><button id="refresh" class="small">Try again</button>';
  screen(UI.banner('red', `Could not load the dashboard.<br><span class="muted">${esc(err && err.message)}</span>${again}`));
}

start().catch(fail);
