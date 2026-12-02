/* global TrelloPowerUp, INI, STORE, UI */
const APP = window.INI_APP || {};
const t = TrelloPowerUp.iframe({ appKey: APP.APP_KEY, appName: APP.APP_NAME });
const root = document.getElementById('content');

async function render() {
  const [{ catalog, noWorkspace }, link] = await Promise.all([STORE.loadCatalog(t), STORE.loadCardLink(t)]);
  const canEdit = STORE.canWrite(t, 'card');
  const current = link && INI.findInitiative(catalog, link.i);
  const active = catalog.items.filter((i) => i.a);

  let html = '';
  if (noWorkspace) {
    html += UI.banner('yellow', 'This board is not in a Workspace, so there is no shared list of initiatives.');
  }
  if (!canEdit) {
    html += UI.banner('blue', 'Only board members who can edit this card can change its initiative.');
  }

  // A card can still point to an initiative that was closed: keep it visible and selectable.
  const options = current && !current.a ? [current, ...active] : active;

  html += `<div class="section-title">Initiative</div>`;
  if (!options.length) {
    html += `<p class="muted">No initiatives yet. Create them from the <strong>Initiatives</strong> button at the top of the board.</p>`;
  } else {
    html += `<label class="choice">
        <input type="radio" name="initiative" value="" ${link ? '' : 'checked'} />
        <span><strong>None</strong><span class="muted">This card is not part of an initiative.</span></span>
      </label>`;
    html += options.map((i) => UI.initiativeOption(i, { checked: link && link.i === i.id })).join('');
  }
  if (link && !current && !noWorkspace) {
    html += UI.banner('yellow', 'This card points to an initiative that no longer exists in the catalog.');
  }

  html += `<div class="section-title">Size <span class="muted inline">(optional)</span></div>
    <div class="segmented" role="radiogroup" aria-label="Size">
      ${['', ...INI.SIZES]
        .map((s) => `<label><input type="radio" name="size" value="${s}" ${(link && link.s ? link.s : '') === s ? 'checked' : ''}/>
          <span>${s || '—'}</span></label>`)
        .join('')}
    </div>
    <p class="muted">S = ${catalog.sizes.S}, M = ${catalog.sizes.M}, L = ${catalog.sizes.L} points. Unsized cards count as M.</p>`;

  html += `<div class="actions"><button id="save" class="mod-primary" ${canEdit && options.length ? '' : 'disabled'}>Save</button></div>`;
  root.innerHTML = html;
  if (!canEdit) root.querySelectorAll('input').forEach((i) => { i.disabled = true; });
  t.sizeTo('#content');
}

root.addEventListener('click', async (e) => {
  if (e.target.id !== 'save') return;
  const picked = root.querySelector('input[name=initiative]:checked');
  const size = root.querySelector('input[name=size]:checked');
  const id = picked ? picked.value : '';
  e.target.disabled = true;
  try {
    await STORE.saveCardLink(t, id ? { i: id, s: (size && size.value) || null } : null);
    t.closePopup();
  } catch (err) {
    console.error(err);
    e.target.disabled = false;
    await t.alert({ message: 'Could not save. Please try again.', display: 'error', duration: 6 });
  }
});

render().catch((err) => {
  console.error(err);
  root.innerHTML = UI.banner('red', `Something went wrong loading this view.<br><span class="muted">${UI.esc(err && err.message)}</span>`);
  t.sizeTo('#content');
});
