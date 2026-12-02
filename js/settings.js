/* global TrelloPowerUp, INI, STORE, UI */
const APP = window.INI_APP || {};
const t = TrelloPowerUp.iframe({ appKey: APP.APP_KEY, appName: APP.APP_NAME });
const root = document.getElementById('content');

const ROLE_LABELS = { '': 'Not tracked', doing: 'In progress', done: 'Done' };

async function render() {
  const [team, lists] = await Promise.all([STORE.loadTeam(t), t.lists('id', 'name')]);
  const canEdit = STORE.canWrite(t, 'board');

  let html = canEdit ? '' : UI.banner('blue', 'Only board members can change these settings.');
  html += `<div class="field">
      <label class="field-label" for="team">Team name
        <span class="muted">How this board appears in the initiative reports.</span></label>
      <input id="team" maxlength="40" value="${UI.esc(team.name)}" />
    </div>
    <div class="section-title">Lists</div>
    <p class="muted">Tell the reports which lists mean work in progress and work done.</p>`;
  html += lists.length
    ? lists
        .map((l) => `<div class="list-row">
            <span class="list-name" title="${UI.esc(l.name)}">${UI.esc(l.name)}</span>
            <select data-list="${UI.esc(l.id)}" aria-label="Role of ${UI.esc(l.name)}">${Object.keys(ROLE_LABELS)
              .map((r) => `<option value="${r}" ${(team.lists[l.id] || '') === r ? 'selected' : ''}>${ROLE_LABELS[r]}</option>`)
              .join('')}</select>
          </div>`)
        .join('')
    : '<p class="muted">This board has no open lists yet.</p>';
  html += `<div class="actions"><button id="save" class="mod-primary wide">Save</button></div>
    <p class="muted center"><button class="link" id="catalog">Manage the Workspace initiatives →</button></p>`;

  root.innerHTML = html;
  if (!canEdit) {
    root.querySelectorAll('input, select').forEach((i) => { i.disabled = true; });
    root.querySelector('#save').hidden = true;
  }
  t.sizeTo('#content');
}

root.addEventListener('click', async (e) => {
  if (e.target.id === 'catalog') {
    return t.popup({ title: 'Initiatives', url: './catalog.html', height: 520 });
  }
  if (e.target.id !== 'save') return;
  const listsRoles = {};
  root.querySelectorAll('select[data-list]').forEach((s) => { if (s.value) listsRoles[s.dataset.list] = s.value; });
  e.target.disabled = true;
  try {
    await STORE.saveTeam(t, INI.normalizeTeam({ name: root.querySelector('#team').value, lists: listsRoles }));
    await t.alert({ message: 'Board settings saved ✔', display: 'success', duration: 3 });
    t.closePopup();
  } catch (err) {
    console.error(err);
    e.target.disabled = false;
    t.alert({ message: 'Could not save the settings. Please try again.', display: 'error', duration: 6 });
  }
});

render().catch((err) => {
  console.error(err);
  root.innerHTML = UI.banner('red', `Could not load the board lists: ${UI.esc(err && err.message)}`);
  t.sizeTo('#content');
});
