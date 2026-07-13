# Shoulder Rehab App · V4 Plan

Spec for upgrading the app from V3 to V4. Written to be executed by Claude Code against the existing repo (`shoulderrehab-app`, GitHub Pages, vanilla JS + localStorage + service worker, hash routing).

**Companion file:** `V4_program_review.md` is the authoritative source for all program content changes. Where this plan says "per the review doc", read exercises, sets, reps, tempo and week notes from that file verbatim.

---

## 0. Scope summary

| # | Feature | Size |
|---|---------|------|
| 1 | V4 program data: upper body strength integrated into all 28 weeks | Data change |
| 2 | Live exercise editing (override layer, no redeploy needed for future edits) | Large |
| 3 | Mobility weekly tally (count per week instead of single checkbox) | Medium |
| 4 | Cardio-specific logging (duration/distance, no kg/reps/RPE) | Small-medium |

**Explicit non-goals:** RPE stays in the app exactly as it is today for all strength exercises. Do not remove RPE fields, prescriptions, or logic. The shoulder rehab circuit contents are unchanged (user adjusts those with their physio). No backend, no accounts, no framework migration.

---

## 1. Program data update (plan_data.json → V4)

### 1.1 Content changes

Apply every change in `V4_program_review.md` to `plan_data.json`. Do this programmatically (a one-off Node or Python script in `/scripts`, committed for auditability), not by hand. Summary of the deltas, with the review doc as source of truth for exact prescriptions:

- **W1-2, S3:** add the three-item seated upper primer (cable row, elbow-pinned pushdown, light curl) with the abdomen-comfort note.
- **W3-6, S2:** replace the single "Biceps / triceps" line with the curl + pushdown superset. W5-6: machine chest press line becomes "Incline DB press (neutral, light) OR machine chest press". W5-6 S4: add hammer curl.
- **W7-14, S2:** chest-supported row drops 4 sets → 3. The landmine press slot becomes neutral-grip DB shoulder press from W9 (light entry, physio gate note). W7-8 show it as a "starts W9" placeholder.
- **W7-14, S4:** incline press 4 → 3 sets. Remove wide-grip lat pulldown entirely. Add landmine press from W9 (moved from S2). Arms become a single superset line (EZ/hammer curl + overhead triceps extension from W9; curl only W7-8). W12 and W14: add close-grip push-ups. Deload W13 follows deload conventions.
- **W15-22, S2:** neutral-grip OHP is a main lift at 3 × 6-8. Remove single-arm DB row and bottom-up KB carry. Rear delt + arms is a superset with dead hangs during rests.
- **W15-22, S4:** incline press and pull-up/row at 3 × 6. W15-16 close-grip push-ups; W17-21 close-grip bench press 3 × 8. Arm superset 3 × 8-10. W22 deload per review doc.
- **W24-27, S2:** press line becomes "Bench OR neutral-grip OHP (alternate weekly)". Add hammer curl + pushdown maintenance superset. W28 taper untouched.
- **Week focus text:** update W9 and W17 focus strings per the review doc (overhead enters W9; W17 no longer announces it).
- **No dips anywhere.** If any dip reference survives, that is a bug.

### 1.2 New fields

- Add `"type": "cardio"` to every cardio item: the weekly `cardio` array entries AND in-session cardio exercises (stairmaster, bike warm-ups, Zone 2 blocks, intervals, sled work if present). Everything else defaults to strength; no tag needed.
- Add `"weeklyTarget": <n>` to each mobility routine in the `mobility` section. Default existing routines to sensible targets (daily-type flows 5, others 2-3); the user edits these in-app (Feature 3).
- Add a reference section: `"upperBodyReference"` containing the per-muscle-group progression table from the review doc (back, chest, shoulders/delts, biceps, triceps), rendered as a new collapsible card or tab wherever the app currently shows protocol reference content (alongside kneeProtocol / shoulderProtocol). Include the "Time rules" content (60-min target, cut order, cardio bolt-on rule) at the top of this reference view.
- Bump `meta.planVersion` to `4`.

---

## 2. Live exercise editing (override layer)

### 2.1 Principle

`plan_data.json` is a read-only template. All user edits live in a localStorage override object merged over the template at render time. The template is never mutated. This makes every future exercise change possible in-app with no commit or deploy.

### 2.2 Data model

New localStorage key `planOverrides`:

```json
{
  "version": 1,
  "overrides": [
    {
      "id": "ov_1721359000",
      "target": { "week": 17, "session": "S2", "index": 2 },
      "scope": "onward",            // "week" | "onward" | "all"
      "op": "replace",              // "replace" | "edit" | "remove" | "add"
      "exercise": {
        "name": "Lateral raise",
        "prescription": "3 × 12 @ RPE 8",
        "tempo": "2s",
        "type": "strength"
      },
      "created": "2026-07-13T09:00:00Z"
    }
  ]
}
```

Rules:
- `scope: "week"` applies to that week only; `"onward"` applies from that week to W28; `"all"` applies W1-28. Match sessions by label prefix (S1/S2/S3/S4), since labels vary by phase.
- For `op: "add"`, `index` is the insertion position. For `"edit"`, `exercise` contains only changed fields.
- Later overrides win when two target the same slot (apply in array order).
- Overrides apply to session exercises and weekly cardio items alike.

### 2.3 Merge function

In the plan-loading module, add `getEffectiveWeek(weekNumber)`: deep-clones the template week, applies matching overrides in order, returns the result. Every screen that currently reads a week from plan data reads through this function instead (today view, session view, week view, history lookups). Keep it pure and unit-testable.

### 2.4 UI

- Each exercise card gets an edit affordance (pencil icon or long-press) opening a bottom sheet with: **Edit** (name, sets × reps text, tempo), **Swap** (searchable list built from all unique exercise names in plan_data plus any user-created ones, with cues shown where they exist in `exerciseCues`), **Remove**, and **Add exercise** (from the session header, not the card).
- Every mutating action asks scope: "This week only / From this week on / All weeks". Default to "From this week on".
- Edited cards show a small "edited" badge. Badge tap offers **Restore to plan** (removes the relevant override(s) for that slot).
- Settings gains **Reset all plan edits** with a confirm dialog (clears `planOverrides`).

### 2.5 History rule

Lift history and PRs key off exercise name, unchanged. A swap therefore starts a fresh history line for the new name; the old exercise's history is preserved and reappears if swapped back. State this in the edit sheet in one line of grey helper text the first time a user swaps ("History is tracked per exercise name").

### 2.6 Backup integration

Add `planOverrides` to the Backup tab export and import, alongside existing keys. Import validates `version` and shape; malformed override arrays are rejected with a message rather than partially applied.

---

## 3. Mobility weekly tally

### 3.1 Behaviour

Each routine in "Mobility this week" shows a tally: current count vs weekly target (e.g. 3/5) with a tap-to-increment button and a row of filled/unfilled dots. Decrement via a small minus or long-press. Count is per program week and resets when the app rolls to a new week, using the same week-boundary logic the app already uses for weekly views. Routines with target 1 look and behave like the old checkbox (one tap fills it).

### 3.2 Data + migration

- Storage changes from boolean per routine to integer per routine, keyed by week: `mobilityLog[weekN][routineId] = count`.
- One-time migration on first V4 launch: existing `true` → 1, `false`/absent → 0. Gate the migration on a stored `schemaVersion` so it runs exactly once.
- Weekly targets come from `weeklyTarget` in plan_data (see 1.2) but are user-editable in-app; store target edits in a `mobilityTargets` localStorage key that shadows the plan value (same override philosophy as Feature 2, simpler shape). Include `mobilityTargets` in backup export/import.
- Weekly review screens read counts: show "hit target" when count ≥ target, and surface count/target rather than a tick.

---

## 4. Cardio-specific logging

### 4.1 Behaviour

Any item with `type: "cardio"` renders a cardio logging card: **duration (minutes)**, optional **distance or level** (single free-text/numeric field with a unit hint), and the done action. No kg, no reps, no RPE, anywhere cardio appears (weekly cardio block or inside a gym session).

### 4.2 Data + history

- Cardio log entries store `{duration, distanceOrLevel, date}`.
- History/chart view for a cardio item plots duration over time (distance as secondary if present). Strength charting is untouched.
- Existing cardio items that may have old strength-style logs: leave old entries in storage untouched; charts simply start plotting from the new fields. No migration needed.

---

## 5. Implementation order

1. **Schema + migration scaffolding:** add `schemaVersion` to storage, write the migration runner (mobility booleans → counts). Ship nothing user-visible yet.
2. **Program data script:** write `/scripts/build_v4_plan.js` (or .py) that transforms the V3 `plan_data.json` into V4 per section 1, including cardio `type` tags, mobility `weeklyTarget`, `upperBodyReference`, and `meta.planVersion = 4`. Commit both script and generated JSON. Manually diff-review W9, W13, W17, W22, W25 against `V4_program_review.md` before proceeding.
3. **Merge layer (Feature 2 core):** `getEffectiveWeek()` + reroute all week reads through it, with `planOverrides` empty. App should behave identically at this point. This is the safest place to catch regressions.
4. **Cardio cards (Feature 4):** small, isolated, good early win to verify the type tag flows through the merge layer.
5. **Mobility tally (Feature 3):** UI + targets + weekly review updates.
6. **Editing UI (Feature 2 UI):** bottom sheet, scope selector, badges, restore, reset-all, backup wiring. Largest chunk; do last.
7. **Reference tab:** render `upperBodyReference` and time rules.

## 6. Testing checklist

- Fresh install (cleared storage): app loads V4 plan, no migration errors, mobility tallies at 0.
- Upgrade path: seed V3-shaped localStorage (booleans, old logs), open app, confirm migration runs once and data survives.
- Override matrix: replace/edit/remove/add × week/onward/all, verify W13 and W22 deloads and W23 render correctly with an "onward" override crossing them.
- Restore to plan removes only the intended override; reset-all clears everything; template JSON byte-identical throughout (never written).
- Cardio card shows no kg/reps/RPE in both the weekly cardio block and an in-session cardio item; strength cards still show RPE.
- Backup export → wipe storage → import restores overrides, mobility counts and targets.
- Week rollover resets mobility counts for the new week only; prior weeks' counts remain in history.
- Service worker: confirm the new version actually reaches the phone (see deploy notes).
- grep the built plan JSON for "dip" and "Dip": zero hits.

## 7. Deploy instructions

The app is static files on GitHub Pages, so deploy is just pushing to the branch Pages serves (main). The only real deployment risk is the service worker caching the old version.

1. **Branch:** do the work on a `v4` branch. Test locally with any static server (`npx serve` or `python3 -m http.server`) since service workers and localStorage behave properly over http://localhost.
2. **Cache bust:** bump the cache name in the service worker (e.g. `rehab-cache-v3` → `rehab-cache-v4`) and make sure `plan_data.json` and all changed JS files are in the precache list. This is mandatory; without it phones keep serving V3 from cache indefinitely.
3. **Merge and push:** merge `v4` into `main`, push. GitHub Pages rebuilds automatically, usually live within a minute or two (check the repo's Actions/Pages tab if unsure).
4. **On the phone:** open the PWA. The new service worker installs in the background; close the app fully and reopen (or use the app's update prompt if one exists) to activate it. Verify `meta.planVersion` shows 4 somewhere visible (add it to the Settings/About footer as part of this work).
5. **Before upgrading on your phone:** take a Backup export from V3 first. The migration is designed to be safe, but a 30-second export makes it risk-free.
6. **Rollback:** if anything is wrong, revert the merge commit on main and bump the cache name again (`-v5`); Pages redeploys the old app. User data in localStorage is untouched by rollbacks because migrations only run forward on `schemaVersion`.

