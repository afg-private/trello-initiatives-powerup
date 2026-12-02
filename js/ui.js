/* global INI */
/** Small rendering helpers shared by the popups. */
window.UI = (() => {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  const dot = (color) => `<span class="dot c-${esc(color)}"></span>`;

  const meta = (i) =>
    [i.p, INI.PRIORITIES[i.pr] + ' priority', i.o].filter(Boolean).map(esc).join(' · ');

  /** One initiative as a selectable row. */
  const initiativeOption = (i, { name = 'initiative', checked = false } = {}) => `
    <label class="choice">
      <input type="radio" name="${name}" value="${esc(i.id)}" ${checked ? 'checked' : ''} />
      <span>${dot(i.c)}<strong class="inline">${esc(i.n)}</strong>
        <span class="muted">${meta(i)}</span></span>
    </label>`;

  const banner = (cls, html) => `<div class="banner ${cls}">${html}</div>`;

  return { esc, dot, meta, initiativeOption, banner };
})();
