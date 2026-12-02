/* global TrelloPowerUp, INI, STORE, UI */
const APP = window.INI_APP || {};
const t = TrelloPowerUp.iframe({ appKey: APP.APP_KEY, appName: APP.APP_NAME });
const root = document.getElementById('content');

let catalog = INI.normalizeCatalog(null);
let editingId = null; // id being edited, '' for a new one, null when the form is closed
let showClosed = false;

const canManage = () => STORE.canWrite(t, 'organization');

function row(i, manage) {
  return `<div class="ini-row ${i.a ? '' : 'closed'}">
    ${UI.dot(i.a ? i.c : 'light-gray')}
    <span class="ini-main"><strong>${UI.esc(i.n)}</strong>${i.a ? '' : ' <span class="pill">closed</span>'}
      <span class="muted">${UI.meta(i)}</span></span>
    ${manage
      ? `<span class="ini-actions">
          <button class="link" data-act="edit" data-id="${UI.esc(i.id)}">Edit</button>
          <button class="link" data-act="${i.a ? 'close' : 'reopen'}" data-id="${UI.esc(i.id)}">${i.a ? 'Close' : 'Reopen'}</button>
        </span>`
      : ''}
  </div>`;
}

function form(i) {
  i = i || { n: '', p: INI.currentPeriod(), pr: 2, c: 'blue', o: '' };
  return `<div class="form-card">
    <div class="section-title">${editingId ? 'Edit initiative' : 'New initiative'}</div>
    <label>Name<input id="f-n" maxlength="60" value="${UI.esc(i.n)}" placeholder="e.g. New checkout" /></label>
    <div class="two-cols">
      <label>Period<input id="f-p" maxlength="12" value="${UI.esc(i.p)}" placeholder="${INI.currentPeriod()}" /></label>
      <label>Priority<select id="f-pr">${[1, 2, 3]
        .map((p) => `<option value="${p}" ${i.pr === p ? 'selected' : ''}>${INI.PRIORITIES[p]}</option>`).join('')}</select></label>
    </div>
    <label>Owner <span class="muted inline">(optional)</span><input id="f-o" maxlength="40" value="${UI.esc(i.o)}" placeholder="Name or area" /></label>
    <div class="field-label small">Color</div>
    <div class="colors">${INI.COLORS
      .map((c) => `<label title="${c}"><input type="radio" name="f-c" value="${c}" ${i.c === c ? 'checked' : ''}/>${UI.dot(c)}</label>`).join('')}</div>
    <div class="actions row">
      <button id="f-cancel">Cancel</button>
      <button id="f-save" class="mod-primary">Save</button>
    </div>
  </div>`;
}

function sizesForm() {
  return `<details class="sizes"><summary>Card sizes (weights)</summary>
    <p class="muted">Used when reporting by weight. Cards without a size count as M.</p>
    <div class="two-cols three">${INI.SIZES
      .map((s) => `<label>${s}<input type="number" min="0.5" step="0.5" class="num" data-size="${s}" value="${catalog.sizes[s]}" /></label>`).join('')}</div>
    <button id="sizes-save">Save sizes</button>
  </details>`;
}

async function render() {
  const res = await STORE.loadCatalog(t);
  catalog = res.catalog;
  const manage = canManage() && !res.noWorkspace;
  const visible = catalog.items.filter((i) => showClosed || i.a);
  const closedCount = catalog.items.filter((i) => !i.a).length;

  let html = '';
  if (res.noWorkspace) {
    html += UI.banner('yellow', 'Move this board into a Workspace to share one list of initiatives across all its boards.');
  } else if (!manage) {
    html += UI.banner('blue', 'Initiatives are shared by every board in this Workspace. Only Workspace members can change them.');
  }

  if (editingId !== null) html += form(editingId ? INI.findInitiative(catalog, editingId) : null);

  html += `<div class="section-title row-between">Initiatives
      ${manage && editingId === null ? '<button id="add" class="mod-primary small">+ New</button>' : ''}</div>`;
  html += visible.length
    ? visible.map((i) => row(i, manage)).join('')
    : `<p class="muted">${catalog.items.length ? 'No active initiatives.' : 'No initiatives yet.'}</p>`;
  if (closedCount) {
    html += `<button class="link" id="toggle-closed">${showClosed ? 'Hide' : 'Show'} closed (${closedCount})</button>`;
  }
  if (manage) html += sizesForm();
  html += `<button id="dashboard" class="wide">📊 Open the dashboard</button>`;
  html += `<p class="muted usage">${INI.assertFits(catalog)}/${INI.STORAGE_LIMIT} characters of Workspace storage used.</p>`;

  root.innerHTML = html;
  t.sizeTo('#content');
}

async function persist(next, message) {
  await STORE.saveCatalog(t, next);
  catalog = next;
  if (message) t.alert({ message, display: 'success', duration: 3 });
}

root.addEventListener('click', async (e) => {
  const el = e.target.closest('button');
  if (!el) return;
  try {
    if (el.id === 'dashboard') {
      return t.modal({ title: 'Initiatives dashboard', url: './dashboard.html', fullscreen: true });
    }
    if (el.id === 'add') { editingId = ''; return render(); }
    if (el.id === 'f-cancel') { editingId = null; return render(); }
    if (el.id === 'toggle-closed') { showClosed = !showClosed; return render(); }
    if (el.dataset.act === 'edit') { editingId = el.dataset.id; return render(); }
    if (el.dataset.act === 'close' || el.dataset.act === 'reopen') {
      await persist(INI.setActive(catalog, el.dataset.id, el.dataset.act === 'reopen'));
      return render();
    }
    if (el.id === 'f-save') {
      el.disabled = true;
      const color = root.querySelector('input[name=f-c]:checked');
      const existing = editingId ? INI.findInitiative(catalog, editingId) : null;
      const next = INI.upsertInitiative(catalog, {
        id: editingId || undefined,
        n: root.querySelector('#f-n').value,
        p: root.querySelector('#f-p').value,
        pr: root.querySelector('#f-pr').value,
        o: root.querySelector('#f-o').value,
        c: color ? color.value : 'blue',
        a: existing ? existing.a : true,
      });
      await persist(next, 'Initiative saved ✔');
      editingId = null;
      return render();
    }
    if (el.id === 'sizes-save') {
      const sizes = {};
      root.querySelectorAll('input[data-size]').forEach((i) => { sizes[i.dataset.size] = i.value; });
      await persist(INI.normalizeCatalog({ ...catalog, sizes }), 'Sizes saved ✔');
      return render();
    }
  } catch (err) {
    console.error(err);
    el.disabled = false;
    t.alert({ message: (err && err.message) || 'Could not save. Please try again.', display: 'error', duration: 6 });
  }
});

render().catch((err) => {
  console.error(err);
  root.innerHTML = UI.banner('red', `Something went wrong loading this view.<br><span class="muted">${UI.esc(err && err.message)}</span>`);
  t.sizeTo('#content');
});
