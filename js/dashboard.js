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

const PRIORITY_CLASS = { 1: 'high', 2: 'medium', 3: 'low' };
const priorityPill = (pr) => `<span class="prio prio-${PRIORITY_CLASS[pr]}">${INI.PRIORITIES[pr]}</span>`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function hero() {
  const { mode, period, includeClosed } = state.opts;
  const periods = INI.periodsOf(state.catalog);
  const read = state.loadedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `<header class="hero">
    <div class="hero-title">
      <div class="eyebrow">Strategic initiatives</div>
      <h1>${period ? esc(period) : 'All periods'} portfolio</h1>
      <div class="hero-sub">${plural(state.boards.filter((b) => !b.error).length, 'board')} · updated ${read}</div>
    </div>
    <div class="hero-controls">
      <label class="hero-field"><span>Period</span>
        <select id="o-period">
          <option value="">All periods</option>
          ${periods.map((p) => `<option value="${esc(p)}" ${p === period ? 'selected' : ''}>${esc(p)}</option>`).join('')}
        </select>
      </label>
      <div class="hero-field"><span>Contribution</span>
        <div class="toggle" role="radiogroup" aria-label="Contribution by">
          ${[['count', 'Count'], ['weight', 'Weight']].map(([v, l]) => `<label title="${v === 'count'
            ? 'Each card counts 1'
            : 'S / M / L points; unsized cards count as M'}"><input type="radio" name="o-mode" value="${v}" ${mode === v ? 'checked' : ''}/><span>${l}</span></label>`).join('')}
        </div>
      </div>
      <label class="hero-check"><input type="checkbox" id="o-closed" ${includeClosed ? 'checked' : ''}/> Include closed</label>
      <div class="hero-actions">
        <button id="refresh" class="btn-ghost">Refresh</button>
        <button id="csv" class="btn-light">Export CSV</button>
      </div>
    </div>
  </header>`;
}

function kpi(value, label, hint, extra, cls) {
  return `<div class="kpi${cls ? ` ${cls}` : ''}">
    <div class="kpi-label">${esc(label)}</div>
    <div class="kpi-value">${value}</div>
    ${extra || ''}
    ${hint ? `<div class="kpi-hint">${hint}</div>` : ''}
  </div>`;
}

function bar(r, thin) {
  if (!r.value) return `<div class="bar${thin ? ' thin' : ''} empty"></div>`;
  return `<div class="bar${thin ? ' thin' : ''}" role="img" aria-label="${r.donePct}% done">
    ${['done', 'doing', 'todo'].map((s) => (r[s] ? `<span class="seg seg-${s}" style="width:${(100 * r[s]) / r.value}%"
      title="${LABELS[s]}: ${fmt(r[s])} ${unit()}"></span>` : '')).join('')}
  </div>`;
}

function legend(r) {
  return ['done', 'doing', 'todo']
    .map((s) => `<span class="legend"><span class="swatch seg-${s}"></span><strong>${fmt(r[s])}</strong> ${LABELS[s].toLowerCase()}</span>`)
    .join('');
}

/** One line per initiative: the view the executive committee reads first. */
function overview(report) {
  if (!report.initiatives.length) return '';
  return `<section class="panel">
    <h2 class="panel-title">At a glance</h2>
    <table class="overview">
      <thead><tr><th>Initiative</th><th>Priority</th><th class="hide-sm">Owner</th><th class="hide-sm">Teams</th>
        <th class="progress-col">Progress</th><th class="num">Done</th></tr></thead>
      <tbody>${report.initiatives.map((r) => `<tr class="${r.initiative.a ? '' : 'closed'}">
        <td><a href="#ini-${esc(r.initiative.id)}" class="ini-link">${UI.dot(r.initiative.c)}${esc(r.initiative.n)}</a>
          ${r.initiative.a ? '' : '<span class="tag">Closed</span>'}${r.stale.length ? `<span class="tag tag-alert" title="Cards in progress with no activity for 14+ days">${r.stale.length} stale</span>` : ''}</td>
        <td>${priorityPill(r.initiative.pr)}</td>
        <td class="hide-sm">${esc(r.initiative.o) || '<span class="muted inline">—</span>'}</td>
        <td class="hide-sm">${r.teams.length || '<span class="muted inline">—</span>'}</td>
        <td class="progress-col">${r.cards ? bar(r, true) : '<span class="muted inline">No cards yet</span>'}</td>
        <td class="num pct">${r.cards ? `${r.donePct}%` : '—'}</td>
      </tr>`).join('')}</tbody>
    </table>
    <div class="legend-row">${['done', 'doing', 'todo'].map((k) => `<span class="legend"><span class="swatch seg-${k}"></span>${LABELS[k]}</span>`).join('')}</div>
  </section>`;
}

function teamsTable(r) {
  if (!r.teams.length) return '';
  return `<table class="teams">
    <thead><tr><th>Team</th><th class="share-col">Share of the initiative</th><th class="num">${unit() === 'points' ? 'Points' : 'Cards'}</th><th class="num">Done</th></tr></thead>
    <tbody>${r.teams.map((tr) => `<tr>
      <td><strong>${esc(tr.name)}</strong>
        <span class="boards">${tr.boards.map((b) => `<a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.name)}</a>`).join(', ')}</span></td>
      <td class="share-col"><div class="share-wrap"><div class="share"><span style="width:${tr.share}%"></span></div><span class="share-pct">${tr.share}%</span></div></td>
      <td class="num">${fmt(tr.value)}</td>
      <td class="num">${tr.donePct}%</td>
    </tr>`).join('')}</tbody>
  </table>`;
}

function staleList(r) {
  if (!r.stale.length) return '';
  return `<details class="stale"><summary>${plural(r.stale.length, 'card')} in progress with no activity for 14+ days</summary>
    <ul>${r.stale.map((c) => `<li><a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.name)}</a>
      <span class="muted inline">· ${esc(c.team)} · ${c.days} days</span></li>`).join('')}</ul>
  </details>`;
}

function initiativeBlock(r) {
  const i = r.initiative;
  const sized = state.opts.mode === 'weight' && r.cards
    ? ` · ${r.sized} of ${r.cards} cards sized${r.sized < r.cards ? ' (the rest count as M)' : ''}`
    : '';
  const meta = [i.p, i.o].filter(Boolean).map(esc).join(' · ');
  return `<section class="ini-block prio-border-${PRIORITY_CLASS[i.pr]}${i.a ? '' : ' closed'}" id="ini-${esc(i.id)}">
    <div class="ini-head">
      <div class="ini-title">
        <div class="ini-name">${UI.dot(i.c)}<span>${esc(i.n)}</span></div>
        <div class="ini-meta">${priorityPill(i.pr)}${i.a ? '' : '<span class="tag">Closed</span>'}<span>${meta}</span></div>
      </div>
      <div class="ini-pct"><span class="big">${r.cards ? `${r.donePct}%` : '—'}</span><span class="kpi-hint">done</span></div>
    </div>
    ${r.cards
      ? `${bar(r)}<div class="legend-row">${legend(r)}<span class="muted inline">${state.opts.mode === 'weight' ? 'in points · ' : ''}${plural(r.cards, 'card')} · ${plural(r.teams.length, 'team')}${sized}</span></div>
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
  return out.length ? `<div class="notice">${out.join('<br>')}</div>` : '';
}

function render() {
  const report = INI.buildReport(state.catalog, state.boards, { ...state.opts, now: Date.now() });
  state.report = report;
  const tot = report.totals;
  let html = hero();
  html += '<main class="dash-body">';
  html += `<div class="kpis">
    ${kpi(`${tot.donePct}%`, 'Done', state.opts.mode === 'weight' ? 'weighted by S / M / L' : 'share of linked cards',
      `<div class="kpi-bar"><span style="width:${tot.donePct}%"></span></div>`, 'kpi-main')}
    ${kpi(tot.initiatives, 'Initiatives')}
    ${kpi(tot.cards, 'Cards linked')}
    ${kpi(tot.teams, 'Teams involved')}
    ${kpi(tot.stale, 'Stale cards', 'in progress, 14+ days idle', '', tot.stale ? 'kpi-alert' : '')}
  </div>`;
  html += notes(report);
  if (state.showCsv) {
    html += `<div class="csv-box"><p class="muted">If the download did not start, copy the text below and paste it into a spreadsheet.</p>
      <textarea readonly id="csv-text">${esc(INI.reportCsv(report))}</textarea></div>`;
  }
  html += overview(report);
  html += report.initiatives.length
    ? `<h2 class="section-heading">By initiative</h2>${report.initiatives.map(initiativeBlock).join('')}`
    : `<p class="muted dash-none">${state.catalog.items.length ? 'No initiatives for this filter.' : 'No initiatives yet. Create them from the Initiatives button on any board.'}</p>`;
  html += `<p class="dash-foot">Only open cards on boards you can see are counted; archived cards are left out.
    Progress follows each board's list mapping (In progress / Done).</p>`;
  html += '</main>';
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
