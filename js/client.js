/* global TrelloPowerUp, INI, STORE */
const ICON = new URL('./img/icon.svg', window.location.href).href;
const { APP_KEY, APP_NAME, APP_AUTHOR } = window.INI_APP || {};

const openCardPopup = (t) => t.popup({ title: 'Initiative', url: './card.html', height: 420 });
const openCatalog = (t) => t.popup({ title: 'Initiatives', url: './catalog.html', height: 520 });
const DASH_ICON = new URL('./img/dashboard.svg', window.location.href).href;
const openDashboard = (t) => t.modal({ title: 'Initiatives dashboard', url: './dashboard.html', fullscreen: true });

/** The card's initiative (or null), resolved against the workspace catalog. */
async function cardInitiative(t) {
  const link = await STORE.loadCardLink(t);
  if (!link) return null;
  const { catalog } = await STORE.loadCatalog(t);
  return { link, initiative: INI.findInitiative(catalog, link.i) };
}

const keyMissing = !APP_KEY || String(APP_KEY).startsWith('YOUR_');

TrelloPowerUp.initialize(
  {
    // Card front: colored badge with the initiative name (and size, when set).
    'card-badges': async (t) => {
      const found = await cardInitiative(t);
      if (!found) return [];
      return [{
        text: INI.badgeText(found.initiative, found.link),
        color: found.initiative ? (found.initiative.a ? found.initiative.c : 'light-gray') : 'light-gray',
      }];
    },

    // Card back: same info; members who can edit the card can click it to change.
    'card-detail-badges': async (t) => {
      const found = await cardInitiative(t);
      if (!found) return [];
      const editable = STORE.canWrite(t, 'card');
      return [{
        title: 'Initiative',
        text: INI.badgeText(found.initiative, found.link).replace(/^🎯 /, ''),
        color: found.initiative && found.initiative.a ? found.initiative.c : 'light-gray',
        callback: editable ? openCardPopup : undefined,
      }];
    },

    // Only people who can edit the card get the button (observers / public-board visitors don't).
    'card-buttons': (t) =>
      STORE.canWrite(t, 'card') ? [{ icon: ICON, text: 'Initiative', callback: openCardPopup }] : [],

    'board-buttons': () => [
      { icon: { dark: ICON, light: ICON }, text: 'Initiatives', callback: openCatalog },
      { icon: { dark: DASH_ICON, light: DASH_ICON }, text: 'Dashboard', callback: openDashboard },
      // TEMPORARY: demo data loader, remove after seeding the demo boards.
      { icon: { dark: ICON, light: ICON }, text: 'Demo data', callback: (t) => t.popup({ title: 'Demo data', url: './seed.html', height: 220 }) },
    ],

    'show-settings': (t) => t.popup({ title: 'Initiatives – board settings', url: './settings.html', height: 520 }),
  },
  keyMissing ? { appName: APP_NAME || 'Initiatives' } : { appKey: APP_KEY, appName: APP_NAME, appAuthor: APP_AUTHOR }
);
