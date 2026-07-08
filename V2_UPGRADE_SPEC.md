# Comeback Plan — V2 Upgrade Specification

This document specifies the v2 upgrade of the existing "Comeback Plan" PWA (vanilla JS,
no build step, deployed on GitHub Pages). **Do not rewrite the app.** Work within the
existing architecture: hash router (`js/router.js`), single localStorage store
(`js/store.js`), per-view modules (`js/views/*.js`), static plan data (`plan_data.json`),
app-shell service worker (`sw.js`). Preserve all existing user data — the localStorage
blob `rft.userdata.v1` must keep loading via `migrate()` with zero data loss.

Set an `APP_VERSION = '2.0.0'` constant in one place (e.g. `js/utils.js` or a new
`js/version.js`) and use it wherever a version is displayed. Bump `CACHE_NAME` in
`sw.js` (e.g. `rft-cache-v4`) and add any new files to `PRECACHE_URLS`.

---

## 1. Home tab

### 1.1 "Today" hero card
- At the top of Home (above the week header) when viewing the **current** week, show a
  hero card surfacing the **next incomplete session** of the current week.
- Contents: session label, exercise count, phase-coloured accent, and a large
  **"Start session →"** button navigating to that session.
- If all sessions for the week are done: show a "Week complete 💪" state instead.
- When browsing a non-current week, hide the hero card.

### 1.2 Completion ring
- Replace the numeric `completion-card` count with an SVG **radial progress ring**
  (phase-coloured stroke, animated on render) showing sessions done vs target, with the
  big number in the centre. Keep the floor-hit messaging beneath it.

### 1.3 Adherence heatmap
- Add a compact section "The comeback at a glance": a 28-cell grid (one cell per week,
  grouped/tinted by phase) where each cell is coloured by status: floor hit (solid
  success), partial (dimmed), untouched (outline only). Current week gets a ring
  highlight. Tapping a cell navigates to that week.

### 1.4 Misc
- The phase chip in the week header becomes a **button** that navigates to
  `/reference/phases` (see §4).
- Fix the dead `${optional ? '' : ''}` code in `sessionCard()` — render a small
  "Optional" badge on sessions whose label matches /optional/i.

## 2. Session view

### 2.1 Set logging quality-of-life
- **Prefill:** "+ Add set" prefills the new row with the previous set's weight/reps
  (same session); if it's the first set, prefill from the most recent previous log of
  that exercise ("last time" data already exists via `getMostRecentPreviousLog`).
  Prefilled values are real values (saved immediately), shown normally.
- **Per-set done toggle:** add a small circular ✓ toggle at the end of each set row.
  Marking a set done triggers the rest timer (§2.2) and styles the row as completed.
  Persist the flag on the set object (`done: true`).
- **PR detection:** when a logged set beats the best weight (at ≥ same reps) from the
  most recent previous log of that exercise, show a subtle 🔥 PR flash/badge on the row.
  Keep it lightweight — no modal.

### 2.2 Rest timer
- When a set is marked done, start a countdown in a **sticky bottom bar** (above the
  nav): remaining time, a progress bar draining, +15s / skip buttons.
- Default 90s. Duration configurable (60/90/120/180s) via a small control in the
  session header or timer bar; persist choice in store `meta.restTimerSeconds`.
- On completion: flash the bar green and, where supported, `navigator.vibrate(200)`.
  Timer must survive re-renders within the session view; it's fine if it does not
  persist across full page reloads.

### 2.3 Post-session shoulder check
- When the user marks a **session complete**, show an inline prompt (not a blocking
  modal): "Shoulder check — pain right now?" with a 0–10 selector (tappable chips or
  slider) and a skip option.
- Store as `{ date, week, sessionIndex, pain }` in a new store collection
  `shoulderChecks: []` (add to `emptyData()` and `migrate()`).
- This feeds the pain-vs-load chart in Progress (§3.4).

### 2.4 Exercise history
- Tapping an exercise name currently toggles the cue. Extend the expanded cue panel
  with a **"History" section**: all previous logged instances of that exercise across
  weeks (week number, session, sets as `40×8, 40×8`), newest first, plus a mini
  sparkline of top-set weight over time if there are ≥2 numeric data points.

## 3. Progress tab

### 3.1 Check-in form — reduce to:
- Date, **Bodyweight (kg)**, Energy (1–5), Knee AM pain R (0–10), Shoulder pain (0–10),
  and the three y/n items (Cardio today, Shoulder rehab done today, Bend today) as
  **toggle chips** (tap = yes, tap again = clear) instead of text inputs, plus Notes.
- **Remove** form fields: waist, sleep, kneePainL, squat, hinge, press, pull.
- Do NOT delete historical values from stored check-ins; old entries keep showing
  their chips in History. Only the form and charts change.

### 3.2 Bodyweight trend — keep as is.

### 3.3 Auto-derived lift charts (replaces manual "Key lifts")
- Derive per-pattern strength progress from **session logs**, not check-ins.
- Pattern mapping via name rules (case-insensitive), e.g.:
  - squat: /squat|leg press|split squat|lunge/ — **exclude** /spanish|wall sit|isometric/
  - hinge: /deadlift|rdl|hinge|hip thrust|good morning/
  - press: /press|push-?up|dip/ — exclude /leg press/
  - pull: /row|pull-?up|chin-?up|pulldown|pull-down/
  Put the rules in one well-commented module (`js/patterns.js`) so they're easy to tune.
- For each week with data: best set = highest weight among sets with numeric weight
  and reps (tiebreak: more reps). Chart top-set weight per week using the existing
  `lineChartSVG`, one chart per pattern, keeping the existing per-pattern colours.
  Under each chart, show the current best as text (e.g. "Best: 60kg × 5, W14").
- Empty state per pattern: "No logged sets yet — they'll appear automatically."

### 3.4 Shoulder pain trend
- New chart: post-session shoulder checks (§2.3) over time. If check-in shoulder-pain
  entries exist, plot them in the same chart as a second series or merged points —
  simplest reasonable approach is fine.

## 4. Reference tab — new "Phases" sub-tab
- Add `{ key: 'phases', label: 'Phases' }` as the **first** tab.
- Render a vertical timeline of all 5 phases from `plan_data.json` `phases[]` (they
  already contain `name`, `weeks`, `dates`, `color`, `summary`): colour-coded marker,
  phase name, week range + dates, and the summary text as "Goals & outcomes".
- Highlight the **current phase** (derived from current week) with a stronger border
  and a "You are here" tag. Each phase card links to its first week on Home.
- Route `/reference/phases`; the Home phase chip (§1.4) navigates here.

## 5. New "What's New" tab (release notes)
- Add a 6th bottom-nav item **after Backup**: icon 🆕, label "What's New", route
  `/whatsnew`, new view `js/views/whatsnew.js`.
- Content is a static, hand-written changelog rendered from a small JS data structure
  (version, date, grouped bullet points). Seed it with the v2.0.0 notes below and keep
  v1.0.0 as the first entry ("Initial release: 28-week plan, session logging,
  check-ins, reference protocols, nutrition targets, offline PWA, JSON backup").
- Show `APP_VERSION` at the top.

**v2.0.0 release notes to include (edit wording for accuracy as you implement):**
- New: Today card on Home — jump straight into your next session
- New: Rest timer with configurable duration and vibration
- New: Set prefill from your last effort + PR flashes when you beat it
- New: Post-session shoulder pain check and pain trend chart
- New: Lift progress charts now auto-derived from your logged sets (no manual entry)
- New: 28-week adherence heatmap on Home
- New: Exercise history — tap any exercise name
- New: Phases tab in Reference with goals and outcomes for each training phase
- New: What's New tab (you're reading it)
- Changed: Progress check-in slimmed down (bodyweight, energy, knee R, shoulder pain,
  daily toggles); y/n fields are now one-tap chips
- Changed: refreshed athletic visual design — richer phase colours, completion ring,
  bolder numbers
- Fixed: inputs sized to prevent iOS zoom; set rows always fit the screen; data now
  saves instantly when the app is backgrounded

## 6. Visual design refresh (global)
- **Palette:** keep the near-black base (`--bg`, `--surface`) but replace the pastel
  phase colours in `plan_data.json` with saturated, athletic equivalents (keep hue
  family so meaning is preserved): e.g. #22d3ee (cyan), #34d399 (emerald),
  #fbbf24 (amber), #fb923c (ember orange), #a78bfa (violet). Week headers become a
  subtle diagonal **gradient** of the phase colour into the surface colour; ensure
  text contrast stays AA on all five.
- **Numerals:** big numbers (ring centre, timer, week number) use
  `font-variant-numeric: tabular-nums`, heavy weight (800), tight letter-spacing.
- **Set rows:** rebuild as CSS grid, e.g.
  `grid-template-columns: 1fr auto 1fr 1fr auto auto;` with `min-width: 0` on inputs so
  weight × reps × RPE × done ✓ × remove always fits a 320px-wide viewport. All inputs
  `font-size: 16px` minimum.
- **Viewport:** remove `maximum-scale=1` from the meta viewport (16px inputs make it
  unnecessary; restores pinch-zoom accessibility).
- **Touch targets:** all interactive elements ≥ 44px hit area.
- **Session header:** sticky within the session view, with a thin progress bar showing
  exercises done / total.
- Keep it restrained: no new fonts/libraries, no heavy animation — transitions ≤ 200ms,
  respect `prefers-reduced-motion`.

## 7. Backend / robustness
- **Flush on hide:** in `store.js`, add `pagehide` + `visibilitychange(hidden)`
  listeners that cancel the debounce and write localStorage synchronously.
- **Storage persistence:** on boot, call `navigator.storage?.persist?.()` (fire and
  forget) to reduce eviction risk.
- **Backup reminder:** store `meta.lastExportDate` when exporting. On the Backup tab
  show "Last export: N days ago" (warn style if > 14 days or never, and there is
  logged data).
- **Version stamp:** show `APP_VERSION` + cache name in a muted footer on Backup.
- **Error toast:** replace the silent `console.error` in `persist()` failure and the
  generic mount error with a small dismissible toast component (single shared helper).
- Keep the existing SW auto-reload-on-controllerchange behaviour; just bump
  `CACHE_NAME` and update `PRECACHE_URLS` with all new/renamed files.

## 8. Acceptance checklist (verify before finishing)
- [ ] Existing v1 localStorage data loads with no loss; old check-ins render fine
- [ ] All 6 nav tabs work; deep links (`#/reference/phases`, `#/whatsnew`) work
- [ ] Set rows fit a 320px viewport with no horizontal scroll; no iOS input zoom
- [ ] Rest timer runs, is configurable, survives in-view re-renders
- [ ] Auto lift charts populate from logged sets; empty states correct
- [ ] Session complete → shoulder check prompt → point appears on pain chart
- [ ] Adherence heatmap statuses correct for done/partial/untouched weeks
- [ ] Export/import round-trips the new fields (sets `done`, `shoulderChecks`,
      `meta.restTimerSeconds`, `meta.lastExportDate`)
- [ ] `sw.js` cache bumped; new files precached; app updates cleanly after deploy
- [ ] No console errors on any tab; `escapeHtml` used for all user-derived strings
