# Comeback Plan — V3 Upgrade Specification

This document specifies the v3 upgrade of the "Comeback Plan" PWA (vanilla JS, no build
step, GitHub Pages). **Do not rewrite the app.** Work within the existing architecture:
hash router (`js/router.js`), single localStorage store (`js/store.js`), per-view modules
(`js/views/*.js`), static plan data (`plan_data.json`), app-shell service worker (`sw.js`).

**Data safety is non-negotiable:** the localStorage blob `rft.userdata.v1` must keep
loading via `migrate()` with zero data loss. All schema changes in this spec are ADDITIVE.

Set `APP_VERSION = '3.0.0'` in `js/version.js`, bump `CACHE_NAME` to `rft-cache-v5`
(update `CACHE_LABEL` to match), and add all new/renamed files to `PRECACHE_URLS`.

Work through the sections in order: §A (data/store), §B (plan data changes), §C (UX/UI),
§D (engineering), §E (What's New + acceptance). Commit in logical chunks.

---

## §A — Store & schema (additive migrations first)

Extend `emptyData()` and `migrate()` with, all additive:

- `kneeChecks: []` — post-session knee pain checks `{ id, date, week, sessionIndex, pain }`,
  mirroring `shoulderChecks`.
- `meta.equipmentMode: 'gym'` — `'gym' | 'home'` (§C6).
- `meta.restOverrides: {}` — map of exerciseName → seconds (§C4).
- `meta.soundOn: true` — rest-timer chime toggle.
- Session logs gain `startedAt: null` (ISO string) — set the first time any set in the
  session is marked done, never overwritten (§C3).
- Cardio and mobility ticks currently store booleans with no dates. Change the setters to
  write `{ done: true, date: 'YYYY-MM-DD' }` objects **while still reading legacy boolean
  values as done-with-unknown-date**. Never rewrite legacy entries. The daily heatmap (§C5)
  simply skips undated ticks; the weekly strip still counts them.

Add store helpers: `addKneeCheck`, `getKneeChecks`, `hasKneeCheck(week, sessionIndex)`,
`getEquipmentMode` / `setEquipmentMode`, `getRestSecondsFor(exerciseName)` (override →
global default), `setRestOverride(exerciseName, seconds|null)`, `setSessionStartedAt`,
`getDailyActivityMap()` (date → true from: session `completedDate`/`startedAt`, dated
cardio ticks, dated mobility ticks, check-in dates, shoulder/knee check dates), and
`currentStreakDays(activityMap)`.

**Fix (E1):** `countSessionsDoneForWeek` hardcodes `for (i < 4)`. Derive the bound from
`getWeek(week).sessions.length` (import from planData, or pass it in). Weeks with a 5th
session must count correctly.

---

## §B — plan_data.json programming changes

Apply these edits exactly. Where full session definitions are given, replace verbatim.
Keep the JSON structure identical (`week/dates/phase/focus/deload/christmas/sessions/cardio`).

### B1. Remove boxing, everywhere

- Delete the exercises **"Shadow boxing (light)"** and **"Footwork ladder / drills"** from
  all weeks. Remove the words "Boxing" / "boxing" from all session labels, week `focus`
  strings, and the Phase 4 `summary` (see B2 for replacements). **Keep "Skipping"** — it is
  retained deliberately as tendon energy-storage work, not boxing.
- Phase 4 (`phases[4]`) becomes:
  `"name": "Power & Peak"`,
  `"summary": "Power and plyometrics — gated by the tendon 24h rule. Ski-legs eccentric endurance, lateral power, tempo running. Taper into the trip fit, leaner, pain-free."`

### B2. Rebuild Weeks 24–28 (Power & Peak) with real progression

Rationale (leave as a JSON-adjacent comment in the commit message, not the JSON): the block
now peaks eccentric quad endurance and lateral power for skiing, plus tempo running and
change-of-direction for return to footy, with a genuine −40% taper in W28.

Common to all five weeks: 3 core sessions + optional 4th; `cardio: []` (conditioning is
written into the sessions).

**Week 24** — focus: `"Power intro: hops + swings + ski legs. Box jumps ONLY if the tendon is happy (24h rule)."`
- S1 · Power + Lower (tendon-gated)
  - Pre-session primer | 6–8 min | Mobility tab
  - Ankle hops / pogos | 3 × 10 | short contact
  - Box jump (IF tendon happy) | 4 × 3 | land soft, step down
  - Kettlebell swing | 4 × 10 @ RPE 7 | explosive hip
  - Back squat (maintain) | 3 × 5 @ RPE 7 | moderate
  - RDL + calf | 3 × 8 @ RPE 7 | —
- S2 · Upper (maintain) + Throws
  - Med-ball chest/rotational throw | — (starts W25) | explosive · W25+
  - Bench / incline press (maintain) | 3 × 6 @ RPE 7 | moderate
  - Row / pull-up (maintain) | 4 × 6 @ RPE 7–8 | —
  - Face pull + external rotation | 3 × 15 | —
  - Dead hang | 2 × 20–30s | relaxed shoulders
- S3 · Ski Legs + Conditioning
  - Wall-sit intervals | 3 × 45s | quad burn OK, knee pain ≤3/10
  - Step-down (eccentric) | 3 × 8/leg | 3s lower
  - Skater jump (small, stick landing) | 3 × 5/side | quiet landings
  - Skipping | 4 × 2 min | light
  - Tempo runs | 6 × 30s stride / 90s walk | ~80% effort, smooth
- S4 · (optional 4th) Zone-2 cardio
  - Easy bike / walk / ruck / stairs | 30–40 min | Zone 2

**Week 25** — focus: `"Med-ball throws start IF the shoulder's signed off. Progress jumps by the 24h rule."`
Same as W24 with these changes:
- S1: Ankle hops / pogos → `3 × 12`; Box jump → `5 × 3`
- S2: Med-ball chest/rotational throw → `4 × 5 | explosive`
- S3: Wall-sit intervals → `4 × 45s`; Skater jump → `3 × 6/side`

**Week 26** — focus: `"Build the bounce: bigger laterals, longer holds. Sharp landings, quiet knees."`
Same as W25 with these changes:
- S1: Ankle hops / pogos → `3 × 15`
- S3: Wall-sit intervals → `4 × 60s`; Skater jump → `Lateral bound (stick 2s)` | `3 × 5/side` | quiet landings; Tempo runs → `8 × 30s stride / 90s walk`

**Week 27** — focus: `"Peak week. Strength + power + engine together. Sharp, not fried."`
Same as W26 with these changes:
- S1: add after Box jump → `Depth drop landing (low box, IF tendon happy) | 3 × 3 | absorb, stick`
- S3: Wall-sit intervals → `3 × 75s`; Skater jump line → `Skater bounds (continuous) | 3 × 6/side | rhythm`; Tempo runs → `Intervals | 5 × 3 min hard / 2 min easy | RPE 8`

**Week 28** — focus: `"Taper. Roughly −40% volume, same crispness. Arrive at the trip fit, leaner, pain-free."`
- S1 · Power + Lower (taper)
  - Pre-session primer | 6–8 min | Mobility tab
  - Ankle hops / pogos | 2 × 10 | short contact
  - Box jump (IF tendon happy) | 3 × 3 | land soft, step down
  - Kettlebell swing | 3 × 8 @ RPE 6–7 | crisp
  - Back squat | 2 × 5 @ RPE 6–7 | smooth
- S2 · Upper (taper)
  - Med-ball chest/rotational throw | 3 × 4 | explosive
  - Bench / incline press | 2 × 6 @ RPE 6–7 | smooth
  - Row / pull-up | 3 × 6 | —
  - Face pull + external rotation | 2 × 15 | —
- S3 · Ski Legs (light) + Easy Engine
  - Wall-sit intervals | 2 × 45s | easy
  - Skipping | 3 × 2 min | light
  - Easy bike / walk / ruck | 20–30 min | Zone 2
- S4 · (optional 4th) Full mobility flow + walk
  - Full mobility flow | 12–15 min | —
  - Easy walk | 20–30 min | easy

Keep the final `"End of program → holiday…"` note if such a field exists; update wording to
remove boxing ("Re-cut with me post-holiday for the next block.").

### B3. Phase 2 rotation at W11 (weeks 11, 12, 14 — leave W13 deload as is)

In weeks 11, 12 and 14, apply these substitutions to the existing sessions (all other
exercises unchanged):
- `DB bench (neutral → flat)` → `Barbell bench press | 4 × 8 @ RPE 7–8 | controlled`
- `Bulgarian split squat` → `Reverse lunge | 3 × 8/leg @ RPE 7–8 | 3s down`
- Shift main-lift rep ranges in these weeks from 10–12 to **8–10** (e.g. squat variant,
  RDL, rows, pulldown/chin-up) — keep set counts. Accessories (lateral raise, calf, core)
  stay 12–15.
- Update W11 `focus` to mention the rotation, e.g.
  `"New stimulus: barbell bench + reverse lunges in, reps drop to 8–10. Same movements, heavier intent."`

### B4. RPE targets written into prescriptions (P6)

Sweep all weeks and append RPE to prescriptions using these rules (format: `3 × 8 @ RPE 7–8`):
- Main compounds (squat/front squat/leg press/bench/press/row/pulldown/chin-up/RDL/hip
  thrust/landmine): **RPE 7–8** (Phase 3 heavy 5–8 rep work: **RPE 8**).
- Tendon HSR work (leg press/squat/split squat/leg extension at 3s tempo): **RPE 7**,
  and knee pain ≤3/10 per the 24h rule.
- Isolation/accessories (lateral raise, rear delt, biceps/triceps, calf, core): **RPE 8–9**.
- Power/plyo (swings, jumps, throws, bounds): no RPE number — use `crisp, not grinding`.
- Rehab circuits, mobility, cardio, isometrics: no RPE.
Do not change set/rep numbers outside B2/B3.

### B5. Copenhagen adductor progression (P4)

Insert into one lower/full-body session per week:
- Weeks 7–10: `Copenhagen plank (short lever) | 3 × 20s/side | knee on bench`
- Weeks 11–14 (not W13): `Copenhagen plank (short lever) | 3 × 30s/side | knee on bench`
- Weeks 15–18: `Copenhagen plank (long lever) | 3 × 20–30s/side | foot on bench`
- Weeks 19–22 (not W22): `Copenhagen raise | 3 × 6–8/side | slow`
Add cue: `"Copenhagen plank": ["Side plank with top leg on a bench; squeeze the inside of the thigh. Groin armour for footy and knee offload.", "Side plank + top-leg lift"]`
and `"Copenhagen raise": ["Long-lever Copenhagen, lower and lift the body with the inner thigh. Progress slowly.", "Short-lever holds"]`.

### B6. Phase 3 shoulder additions (P5)

In one upper session per week in weeks 15–21:
- `Dead hang | 2 × 20–40s | relaxed shoulders` (cue: `"Passive hang from a bar. Grip, lats, gentle capsule stretch. Physio clearance overrides.", "Band-assisted hang"`)
- `Bottom-up KB carry | 3 × 20m/side | light, wrist stacked` (cue: `"Kettlebell upside-down at shoulder height, walk tall. The best cuff-integration drill there is.", "Suitcase carry"`)

### B7. Cardio progression ladder + rucking (P7)

- Update the weekly `cardio[]` prescriptions: Phase 1 Zone 2 `25–30 min` (unchanged);
  Phase 2 Zone 2 → `30–40 min`; Phase 3 Zone 2 → `40–45 min`.
- Phase 2 Intervals → `4 × 2 min hard / 2 min easy | RPE 8`; Phase 3 Intervals →
  `5 × 3 min hard / 2 min easy | RPE 8`.
- Everywhere a Zone-2 entry lists modes, include ruck/hike: e.g.
  `Zone 2 (stairs / walk / bike / ruck)`. Add cue:
  `"Ruck": ["Loaded walk — pack with 8–15kg, brisk pace, nose-breathing. Quietly great tendon, engine and ski conditioning.", "Unloaded hike"]`.

### B8. Nutrition guidance additions (P8)

Append to `nutrition.guidance`:
- `"Fibre 30–38g/day — fruit, veg, oats, legumes. Fullness + gut health in a deficit."`
- `"Creatine monohydrate 5g daily, any time. Cheap, safe, meaningful for strength and recomp."`

### B9. Home swaps map (feeds §C6)

Add a top-level `"homeSwaps"` object to plan_data.json mapping gym-equipment exercise names
(exact `name` strings as they appear in sessions) → home alternative names, e.g.:
`"Leg press OR goblet squat": "Goblet squat (3s tempo)"`,
`"Lat pulldown (neutral/close)": "Band pulldown / bent-over row"`,
`"Lat pulldown → assisted chin-up": "Doorframe row / band pulldown"`,
`"Machine chest press / neutral DB press": "Neutral DB press / push-up"`,
`"Seated leg curl": "Nordic curl (eccentric) / slider leg curl"`,
`"Leg curl": "Slider leg curl / Nordic"`,
`"Front squat OR hack squat": "Front squat / heavy goblet squat"`,
`"Hanging knee raise / cable crunch": "Lying leg raise / dead bug (weighted)"`,
`"Wide-ish lat pulldown": "Band pulldown / pull-up"`,
`"Chest-supported row": "Single-arm DB row"`,
`"Barbell / chest-supported row": "Single-arm DB row"`.
Cover every session exercise that needs a machine/cable; anything already doable at home
with DBs/bands/bodyweight is omitted. Ensure each swap has (or gets) an `exerciseCues` entry.

### B10. Interval training explainer content (NEW — for Reference › Cardio)

Add a top-level `"cardioGuide"` object to plan_data.json. The Reference cardio tab renders
it above the derived per-week cardio summary (§C8). Content, verbatim:

```json
"cardioGuide": {
  "intro": "Every cardio prescription in this plan is one of the types below. Same engine, different gears — the plan tells you which gear, this tells you what it should feel like.",
  "types": [
    {
      "name": "Zone 2 (the base)",
      "what": "Steady, conversational cardio. Roughly 60–70% of max heart rate (max ≈ 220 minus your age), or RPE 3–4/10.",
      "feel": "You can speak full sentences and mostly nose-breathe. If you can't talk, you're going too hard — slow down. It should feel almost too easy.",
      "why": "Builds the aerobic base: more mitochondria, better recovery between sets and between sessions, fat-burning engine. It's the foundation everything else sits on — most of your weekly cardio should live here.",
      "how": "Incline walk, bike, stairs, easy row, ruck or hike. 25–45 min per the week's prescription. Any machine or the great outdoors — the mode doesn't matter, the effort does."
    },
    {
      "name": "Intervals (the top end)",
      "what": "Repeated hard efforts with easy recovery. Read '5 × 3 min hard / 2 min easy' as: 3 minutes hard, 2 minutes very easy, repeated 5 times (25 min of work).",
      "feel": "Hard = RPE 8/10 — you could say a few words, not a sentence, and the last repeat should feel like genuine work. Easy = properly easy: slow spin or walk, let the heart rate come down.",
      "why": "Raises the ceiling (VO2max) and your ability to repeat efforts — the fitness that matters for footy, skiing and life. One or two of these a week is plenty; more just steals recovery.",
      "how": "Bike, stairmaster, rower or running once the knee is cleared. Warm up 5 min easy first, cool down 3–5 min after. If knee pain passes 3/10, switch to bike."
    },
    {
      "name": "Tempo runs / strides",
      "what": "Short smooth efforts at ~80%: e.g. '6 × 30s stride / 90s walk' = run smooth and tall for 30 seconds, walk 90 seconds, repeat 6 times.",
      "feel": "Fast but relaxed — think 'quick feet, tall posture', never sprinting or straining. RPE 7. You finish each one feeling like you could have done more.",
      "why": "Reintroduces running load gradually — tendon-friendly speed work and the bridge back to footy training.",
      "how": "Grass or track ideally. Only appears in Phase 4, after the tendon has earned it. Obey the 24-hour rule: any next-morning knee pain above baseline → drop back to bike intervals."
    },
    {
      "name": "Circuits (mixed conditioning)",
      "what": "Rounds of simple movements back-to-back, e.g. KB swing / step-up / carry / bike, 3–4 rounds.",
      "feel": "Steady grind, RPE 7 — breathing hard but moving well the whole time. It's conditioning, not a max-effort workout; don't let form rot to chase the clock.",
      "why": "Whole-body work capacity when time is short — strength endurance and engine in one.",
      "how": "45–60s per station or a fixed rep scheme, 60–90s rest between rounds. Scale load so the last round looks like the first."
    }
  ],
  "rules": [
    "Zone 2 is the default: when in doubt, go easier and longer.",
    "Hard days hard, easy days easy — don't turn Zone 2 into a grey-zone grind.",
    "Cardio never overrides the knee: pain >3/10 during, or worse next morning, means switch modes (bike beats stairs beats running) and regress.",
    "Fasted or fed doesn't matter — consistency does."
  ]
}
```

---

## §C — UX/UI

### C1. Bottom nav: 6 tabs → 4 + More (U1)

- Nav becomes: **Home · Progress · Reference · More**.
- New view `js/views/more.js` (route `/more`) listing: Nutrition, Backup, What's New — each
  a large tappable row (icon, label, chevron) navigating to the existing routes. Also house
  the global settings here: Equipment mode toggle (§C6), rest-timer default duration, and
  sound on/off. Existing deep links `/nutrition`, `/backup`, `/whatsnew` keep working; when
  on any of those routes the **More** tab shows as active (`data-nav-target` logic: More is
  active for `/more`, `/nutrition`, `/backup`, `/whatsnew`).

### C2. Inline SVG icon set (U2)

- Replace all emoji nav icons with inline SVG stroke icons (24×24, `stroke="currentColor"`,
  `fill="none"`, stroke-width 2, round caps) embedded once as `<symbol>`s in `index.html`
  and referenced via `<svg><use href="#icon-home"/></svg>`. Icons needed: home (house),
  progress (trending-up), reference (book-open), more (three dots), plus small ones reused
  in-app: timer (clock), flame (streak/PR), check, chevron, dumbbell, share.
- Active nav tab tints to the **current phase colour** (see C7): set a CSS variable
  `--phase-accent` on `<body>` from the computed current week's phase on boot and on route
  change; `.nav-btn.active { color: var(--phase-accent) }`.

### C3. Focus Mode + session summary (U3, U4)

- Session header gains a segmented toggle: **List | Focus** (persist choice in
  `meta.sessionViewMode`, default `list`).
- **Focus mode:** one exercise per screen — progress dots across the top (one per exercise,
  filled when done), exercise name + prescription + cue always visible (no toggle), "last
  time" line, set rows, notes, and large **‹ Prev / Next ›** buttons (min 48px). When the
  exercise's last set is marked done, auto-advance to the next incomplete exercise after a
  short 400ms beat. The rest-timer bar behaves exactly as in list mode.
- `startedAt`: the first time any set in the session is marked done, call
  `setSessionStartedAt(week, sessionIndex, now)` if unset.
- **Session summary:** on marking the session complete (either mode), replace the current
  inline shoulder prompt with a summary card at the top of the view:
  duration (`completed − startedAt`, omit if `startedAt` missing), total volume
  (Σ weight×reps over numeric sets), sets completed, PR count (reuse `isPRSet` against each
  exercise's baseline), then two pain check rows — **Shoulder 0–10** and **Knee 0–10**
  chips, each independently answerable or skippable (writes `shoulderChecks` /
  `kneeChecks`). Card is dismissible; re-completing a session doesn't duplicate checks
  (`hasShoulderCheck` / `hasKneeCheck` guards, as now).

### C4. Rest timer upgrades (U5, E9)

- **Chime:** Web Audio two-tone beep on completion (created/unlocked on first user gesture;
  respect `meta.soundOn`). Keep `navigator.vibrate` for Android.
- **Notification fallback:** if `Notification.permission === 'granted'` and the document is
  hidden when the timer completes, show a local notification "Rest over — back to work".
  Request permission the first time a user turns sound on in More (never unprompted on boot).
- **Per-exercise override:** in the exercise detail panel (and focus mode), a small
  `Rest: 90s ▾` control cycling 60/90/120/180/default, stored in `meta.restOverrides`.
  `startRestTimer(exerciseName)` uses `getRestSecondsFor(exerciseName)`.
- Show a small live countdown chip inline next to the set row that triggered it (in
  addition to the bottom bar).

### C5. Daily activity heatmap + streak (U6)

- On Home, replace the "at a glance" section with two layers:
  1. **Daily grid** ("Last 12 weeks"): GitHub-style — columns = weeks, rows = Mon–Sun,
     cell filled (phase-accent) when `getDailyActivityMap()` has that date, today ringed.
     Tapping a cell does nothing (display only). Above it: `🔥 N-day streak` using
     `currentStreakDays` (streak = consecutive days with any activity, today or yesterday
     anchored).
  2. Keep the existing 28-cell weekly phase strip below it, unchanged, as the program map.

### C6. Home / Gym equipment mode (U10)

- Toggle lives in the More screen and as a small chip in the session header
  (`🏋 Gym / 🏠 Home` — use SVG icons, not emoji).
- When mode is `home` and an exercise name has an entry in `plan_data.homeSwaps`, the
  session view renders the swap name (with a subtle `home` badge) and **logs under the swap
  name** — history, prefill and PR detection all use the displayed (swapped) name so home
  and gym progress are tracked as the distinct exercises they are.
- Home view session cards are unaffected (labels/counts unchanged).

### C7. Progress tab restructure (U7, U8, U9)

- **Stats header** (top of page, 2×2 grid of stat cards): current bodyweight + Δ vs 7 days
  ago (arrow up/down, green/red per direction of goal — down is green), total sessions done
  / total elapsed, current streak, this week's volume (Σ weight×reps across the current
  week's session logs).
- **Collapse the check-in form** behind a `+ New check-in` button; expanded state not
  persisted.
- **Chart upgrades** (in `charts.js`, keep it dependency-free):
  - 3 horizontal gridlines with y-value labels (muted, tabular-nums).
  - Tap/click a point → small tooltip (x label + value) positioned above the point;
    tap elsewhere dismisses. Pointer events on an invisible widened hit rect per point.
  - Bodyweight chart adds a **7-day moving average** second path (solid; raw series drops
    to 40% opacity thin line + dots).
  - Lift charts switch from top-set weight to **estimated 1RM (Epley: w × (1 + r/30))**
    per week (best e1RM among numeric sets); label charts "e1RM"; "Best" line shows both:
    `Best: 62kg × 5 (e1RM 72kg), W14`.
- **Pain vs load chart** (replaces the pain-only chart): weekly bars = total session volume
  (kg, scaled to chart height, muted phase colour), overlaid line+dots = mean pain that week
  (shoulder and knee as two series — pink and amber). Legend beneath. Y-left = pain 0–10,
  bars unlabeled (relative).

### C8. Reference › Cardio: interval explainer (NEW)

- At the top of the Cardio tab, before the derived per-week summary, render
  `plan_data.cardioGuide`: intro paragraph, then one card per `types[]` entry with the name
  as the card title and the four fields as short labelled paragraphs (**What · Feels like ·
  Why · How**), then the `rules[]` as the existing principle-list style under a "Cardio
  rules" heading.

### C9. Plate calculator + warm-up ramp (U11)

- In the exercise detail panel for barbell lifts (name matches
  /barbell|back squat|front squat|bench|deadlift|rdl(?!.*db)|row(?=.*barbell)|hip thrust/i
  — tune against real names, exclude DB/KB/machine), add a `Plates` button. Tapping opens a
  small inline panel: input defaults to the heaviest weight typed this session (or last
  time), shows per-side plate loading (20kg bar; plates 25/20/15/10/5/2.5/1.25) e.g.
  `80kg → 20 + 10 per side`, plus a warm-up ramp: `bar × 10 · 50% × 5 · 70% × 3 · work sets`
  (rounded to 2.5).

### C10. Micro-polish (U12)

- `--accent` usages that mean "brand" switch to `var(--phase-accent)` (charts keep their
  own per-series colours; danger/success unchanged).
- Enlarge the remove-set `×` hit area to ≥44px (padding, not glyph size).
- **Scroll restore:** router remembers scrollY per path; on `navigate` back to a previously
  visited path (e.g. session → home) restore it; new paths scroll to top as now.
- Bump `--text-muted` to `#98a0b3` for AA at small sizes.
- All big numerals (ring, timer, stats header, week number): `font-variant-numeric:
  tabular-nums`, weight 800.

---

## §D — Engineering

- **E1** — done in §A (session count loop).
- **E2 Wake Lock:** while a session view is mounted, `navigator.wakeLock?.request('screen')`;
  re-acquire on `visibilitychange` back to visible; release on route change away. Silent
  failure is fine.
- **E3 Service worker → stale-while-revalidate:** for GET requests, respond from cache
  immediately when present, fire a background fetch to refresh the cache. Remove the
  auto-reload on `controllerchange`; instead, when a new SW is `waiting`, show a persistent
  (non-auto-dismiss) toast "Update ready — tap to refresh" which posts `skipWaiting` and
  reloads on tap. Never reload mid-session automatically.
- **E4 Share export + storage:** on Backup, add a `Share backup…` button using
  `navigator.share({ files: [new File(...)] })` when supported (feature-detect
  `navigator.canShare`), falling back to the existing download. Record `lastExportDate` on
  either path. Show `navigator.storage.estimate()` usage as "Using ~X MB of Y MB" in the
  version footer.
- **E5 Memoise session-view scans:** compute one pass of previous logs per exercise per
  render (a `Map` keyed by exercise name holding `{history, prev, baseline}`) instead of
  the current three separate `findPreviousExerciseLogs` walks per exercise.
- **E6 Targeted Progress updates:** saving a check-in updates the stats header, bodyweight
  chart and history list in place (re-render those sections' containers only); no full-page
  innerHTML replace, no scroll jump.
- **E7 Tests + CI:** add dev-only Vitest (`package.json` devDependency; app itself stays
  zero-dependency, zero-build). Unit-test: `store.migrate()` (v1 blob → v3 shape, legacy
  boolean ticks preserved), PR detection, `patterns.js` classification against a list of
  real plan exercise names, `weekNumberForDate` clamping, Epley e1RM, plate calculator
  maths. Add `.github/workflows/ci.yml`: on push/PR run `npm test`, validate
  `plan_data.json` (parses; every week has ≥3 sessions; every session exercise name that
  isn't cardio/mobility/rehab has an `exerciseCues` or `homeSwaps` coverage warning —
  warnings not failures; `phases` cover weeks 1–28), and assert `CACHE_NAME` in `sw.js`
  equals `CACHE_LABEL` in `js/version.js`.
- **E8 Plan de-duplication (optional, last):** support an optional per-week
  `"sameAs": <weekNumber>` field resolved at load in `planData.js` (deep-copy that week's
  `sessions`/`cardio`, keep own `week/dates/focus/flags`). Use it only where weeks are truly
  identical after the B-section edits. Skip this item if it threatens the schedule.
- **E9** — covered in §C4 (timer notification).

---

## §E — What's New + acceptance

Add a v3.0.0 entry to the What's New data (keep v2/v1 entries):
- New: Focus Mode — one exercise per screen with auto-advance
- New: Session summary — duration, volume, PRs, plus shoulder AND knee pain checks
- New: Home/Gym mode — every machine exercise swaps to its home version automatically
- New: Daily streak heatmap on Home
- New: Progress stats header, tap-to-inspect charts, e1RM lift trends, 7-day weight average
- New: Pain vs training load chart
- New: Plate calculator + warm-up ramp on barbell lifts
- New: Rest timer chime, per-exercise durations, and locked-screen notification
- New: Cardio explained — what Zone 2, intervals, strides and circuits actually mean
- New: Share backups straight to Files/AirDrop
- Changed: Program rebuilt for Phase 4 — boxing out, ski-legs + running prep in, real week-to-week progression, and a proper taper
- Changed: Copenhagen adductor work, dead hangs, RPE targets and cardio progression added across the plan
- Changed: 4-tab navigation with a new More screen; fresh icons; screen stays awake during sessions
- Fixed: session counting for weeks with extra sessions; no more scroll-jump when saving a check-in; app no longer auto-reloads mid-workout on update

**Acceptance checklist (verify before finishing):**
- [ ] v1/v2 localStorage blobs load with zero loss; legacy boolean cardio/mobility ticks still show done
- [ ] 4 nav tabs; `/nutrition`, `/backup`, `/whatsnew` deep links work and highlight More
- [ ] No emoji remain in nav or session header controls
- [ ] Focus mode: dots, prev/next, auto-advance, timer works; list mode unchanged
- [ ] Session summary shows duration/volume/PRs; both pain checks store and chart correctly
- [ ] Home mode swaps every `homeSwaps` exercise and logs under the swapped name
- [ ] Daily heatmap + streak correct across a month of mixed activity; weekly strip unchanged
- [ ] Charts: gridlines, tap tooltips, 7-day MA, e1RM, pain-vs-load render with and without data
- [ ] Reference › Cardio shows the explainer cards above the weekly summary
- [ ] Plate calc maths: 80kg total on a 20kg bar → (80−20)/2 = 30/side → shows "25 + 5 per side"; 62.5kg → "20 + 1.25 per side"
- [ ] W24–28 in plan data match §B2 exactly; no "boxing"/"shadow"/"footwork ladder" strings anywhere in plan_data.json
- [ ] RPE appears on main lifts, absent on rehab/mobility/cardio/plyo
- [ ] Wake lock held during session view, released on leaving
- [ ] SW: offline works; update shows toast, no auto-reload; cache is `rft-cache-v5` and matches `CACHE_LABEL`
- [ ] `npm test` green; CI workflow passes; export/import round-trips all new fields
- [ ] No console errors on any tab; `escapeHtml` on all user-derived strings