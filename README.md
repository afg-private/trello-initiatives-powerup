# Initiatives — Trello Power-Up

Link cards on any board of a Workspace to the company's yearly or quarterly initiatives, so teams know
what has priority and leadership can see which teams are moving each initiative forward.

## What the MVP does

| Where | What you get |
|---|---|
| **"Initiatives" board button** | The Workspace-wide catalog of initiatives (name, period such as `2026-Q1`, priority, owner, color). Workspace members can add, edit, close and reopen them; everyone else sees a read-only list. |
| **"Initiative" card button** | Pick the card's initiative and, optionally, its size (S / M / L). |
| **Card front / back** | Colored badge `🎯 New checkout · M`. Closed initiatives show in gray. |
| **Power-Up settings (per board)** | Team name for reports and which lists mean *In progress* and *Done*. |

The catalog is shared by **every board in the Workspace** (one list, no duplicated names per board).

### Contribution: count or weight

Reports (next phase) can use either:

- **Count** — number of cards linked to the initiative. Needs nothing extra from the teams.
- **Weight** — S / M / L points (default 1 / 2 / 4, configurable in the catalog). Cards without a size
  count as **M**, so the weighted view never drops cards; the report will show how many cards were sized.

## Data model (Trello Power-Up storage, all `shared`)

| Scope | Key | Value |
|---|---|---|
| `organization` | `catalog` | `{ sizes: {S,M,L}, items: [{ id, n, p, pr, c, o, a }] }` — max 8192 characters |
| `board` | `team` | `{ name, lists: { [listId]: "doing" \| "done" } }` |
| `card` | `initiative` | `{ i: initiativeId, s: "S" \| "M" \| "L" \| null }` |

No backend, no tracking: everything lives in Trello. The 8192-character limit fits roughly 60–80
initiatives; the catalog screen shows how much is used.

## Project structure

```
index.html            connector (loaded by Trello)
card.html             pick the card's initiative and size
catalog.html          Workspace catalog (view / manage)
settings.html         board settings (team name, list roles)
js/core.js            pure logic, tested in Node  →  node test/core.test.js
js/store.js           Trello storage access
js/client.js          Power-Up capabilities
dev/harness.html      render the popups locally with a mocked Trello client (not deployed)
```

## Deploy

1. Create a GitHub repository, push, and set **Settings → Pages → Source: GitHub Actions**.
   Every push to `main` runs the tests and publishes the site.
2. At https://trello.com/power-ups/admin create a new Power-Up for the Workspace:
   - Iframe connector URL: `https://<user>.github.io/<repo>/index.html`
   - Icon: `https://<user>.github.io/<repo>/img/powerup-icon.png`
3. Capabilities: `board-buttons`, `card-badges`, `card-buttons`, `card-detail-badges`, `show-settings`.
4. On each team board: **Power-Ups → Custom → Initiatives → Add**, then open the Power-Up settings to set
   the team name and the In progress / Done lists.

The MVP needs no API key. The cross-board dashboard will (REST API to read every board of the Workspace);
add it then as the `TRELLO_API_KEY` repository secret.

## Local preview

```bash
python3 -m http.server 8090
# http://localhost:8090/dev/harness.html?page=catalog   (role=admin | member | observer, add &noworkspace)
```

## Roadmap

1. **MVP (this)** — catalog, card link + size, badges, board settings.
2. **Dashboard** — every board in the Workspace: per initiative % done, cards in progress / done,
   teams involved and their share (count or weight), stale cards; CSV export for the executive committee.
3. **History** — daily snapshot (GitHub Action + service token) for trends over the quarter and
   time-in-progress as an effort signal that needs no input from the teams.
