# Comeback Plan — Training Tracker

A personal, offline-first Progressive Web App for following and logging the
Comeback Plan (`plan_data.json`). No backend, no accounts, no database —
everything you log lives only on your device (`localStorage`), and the app
works fully offline once it's been opened one time.

## How it's built

Plain HTML/CSS/JS, ES modules, zero build step, zero dependencies. It's just
static files — `index.html`, `css/`, `js/`, `plan_data.json`, a web manifest,
a service worker, and some generated icons.

- **Program data** (`plan_data.json`) is read-only config: weeks, sessions,
  exercises, protocols, nutrition coefficients. The app never writes to it.
- **Your data** (logged sets, check-ins, ticks) lives in `localStorage` under
  the key `rft.userdata.v1`, autosaved on every change. It survives app
  updates and reloads. `js/store.js` is the only module that touches it.
- **Offline support** comes from `sw.js`, a service worker that precaches the
  app shell + `plan_data.json` on first load and serves everything from cache
  afterwards (falling back to network for freshness when available).

## Run it locally

Any static file server works — the only requirement is serving over
`http://`, not opening `index.html` directly via `file://` (ES modules and
service workers both require a real origin).

```bash
# Option A — Python (already on macOS)
npm start
# equivalent to: python3 -m http.server 8080

# Option B — Node, if you prefer
npx serve .
```

Then open the printed local URL (e.g. `http://localhost:8080`) in your
browser.

## Deploy to GitHub Pages

1. Create a new GitHub repo and push this folder to it (see "Initial commit"
   below — already done for you if you're reading this after setup).
2. On GitHub: **Settings → Pages → Build and deployment → Source** → select
   **Deploy from a branch**, branch `main`, folder `/ (root)`. Save.
3. GitHub will publish to `https://<your-username>.github.io/<repo-name>/`
   within a minute or two. No build step, no Actions workflow needed — it's
   plain static files.
4. Re-deploys: just `git push` to `main` again; Pages picks up the new files
   automatically.

The manifest and service worker use relative paths (`./`), so this works
whether the site is served from the domain root or a repo subpath.

## Install on iPhone ("Add to Home Screen")

1. Open the deployed GitHub Pages URL in **Safari** on your iPhone (must be
   Safari — other iOS browsers can't install PWAs to the home screen).
2. Tap the **Share** icon (square with an up arrow) in the toolbar.
3. Scroll down and tap **Add to Home Screen**.
4. Tap **Add**. The app now has its own icon and opens full-screen, without
   Safari's UI, like a native app.
5. Open it once while online so the service worker can install and cache
   everything — after that it works with airplane mode on.

## Your data — backup is important

Since there's no account or server, **the Backup tab is your only way to
back up or move your data between devices.** Use **Export** regularly (it
downloads a JSON file) and keep a copy somewhere safe (Files app, email to
yourself, cloud drive). **Import** restores from that file and fully
replaces what's on the current device — it'll ask you to confirm first.

An app update (re-installing, or GitHub Pages shipping new code) never
touches `localStorage`, so your logs are safe across updates. Clearing
Safari's site data for the app, or uninstalling it from the home screen,
**will** delete your local data — export a backup before doing either.

## Project layout

```
index.html              App shell, SVG icon set, 4-tab bottom nav
manifest.webmanifest    PWA manifest (icons, standalone display, etc.)
sw.js                   Service worker: stale-while-revalidate + opt-in updates
plan_data.json          Program definition (read-only, source of truth)
css/styles.css          All styling
js/
  app.js                Boots the app, routes, phase accent, wake lock, SW updates
  router.js             Tiny hash router (#/view/params) + scroll restore
  planData.js           Loads + reads plan_data.json (read-only)
  store.js              Reads/writes your data in localStorage (additive schema)
  utils.js              Date math, formatting, small helpers
  charts.js             Hand-rolled SVG charts: lines, tooltips, MA, pain-vs-load
  patterns.js           Movement-pattern rules + Epley e1RM
  plates.js             Plate calculator + warm-up ramp maths
  timer.js              Rest timer bar: chime, notification, inline chip
  toast.js              Toasts (incl. sticky update prompt)
  version.js            APP_VERSION + CACHE_LABEL
  views/
    home.js             Week view, hero card, ring, daily + weekly heatmaps
    session.js          List/Focus logging, summary, pain checks, home swaps, plates
    progress.js         Stats header, check-ins, e1RM + bodyweight + pain charts
    reference.js        Phases, cardio guide, knee/shoulder, mobility, principles
    nutrition.js        Nutrition calculator
    backup.js           Export / share / import / reset, storage usage
    whatsnew.js         Release notes
    more.js             More tab: links + settings (equipment, rest, sound)
icons/                  Generated PNG app icons (192, 512, 512 maskable)
tests/                  Vitest unit tests (dev-only; app has no dependencies)
scripts/                CI guards: plan_data validation, cache-name sync
```

## Tests

`npm install` once, then `npm test` (Vitest, dev-only — the app itself stays
zero-dependency and zero-build). CI (GitHub Actions) runs the tests plus
plan-data validation and a sw.js/version.js cache-name sync check on every push.

## Notes on a couple of design choices

- **Current week** is computed from `meta.startDate` vs. today's date each
  time you open Home (clamped to weeks 1–28), but you can freely browse
  other weeks with the switcher or the jump-to-week list — it doesn't lock
  you to "today."
- **Progressive overload helper**: when logging an exercise, the app looks
  back through every session log (by week/session order) for the most
  recent time you logged sets for that exact exercise name, and shows it
  inline so you can try to beat it.
- **Mobility/cardio ticks** are tracked per week against the plan's global
  mobility list and each week's cardio entries — separate from session
  exercise logging.
