// Store schema + migration tests (§E7). The store reads localStorage at
// module load, so the environment is stubbed BEFORE the dynamic import.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

// A byte-faithful v1-era blob: no shoulderChecks/kneeChecks, boolean cardio
// and mobility ticks, sets without `done`, minimal meta.
const V1_BLOB = {
  schemaVersion: 1,
  sessionLogs: {
    '7_0': {
      week: 7, sessionIndex: 0, sessionLabel: 'S1 · Lower A — strength + knee',
      done: true, completedDate: '2026-08-31',
      exercises: {
        'Back / front / goblet squat': { sets: [{ id: 'a1', weight: '60', reps: '8', rpe: '7', notes: '' }], done: true, notes: 'felt good' },
      },
      cardio: {}, updatedAt: '2026-08-31T10:00:00Z',
    },
    'cardio_7': { week: 7, cardio: { 0: true } },
  },
  weekMobility: { '7': { '0_0': true } },
  checkins: [
    { id: 'c1', date: '2026-08-30', bodyweight: '85', waist: '90', sleep: '7', energy: '4', squat: '60x8', notes: 'v1 entry' },
  ],
  meta: { lastOpenedWeek: 7 },
};

let store;

beforeAll(async () => {
  globalThis.localStorage = new MemoryStorage();
  globalThis.localStorage.setItem('rft.userdata.v1', JSON.stringify(V1_BLOB));
  globalThis.fetch = async (url) => {
    const text = fs.readFileSync(path.join(ROOT, String(url).replace(/^\.?\//, '')), 'utf8');
    return { ok: true, status: 200, json: async () => JSON.parse(text) };
  };
  store = await import(path.join(ROOT, 'js/store.js'));
});

describe('migrate(): v1 blob → v3 shape with zero loss', () => {
  it('keeps v1 session logs, sets, notes and done flags', () => {
    const log = store.getSessionLog(7, 0);
    expect(log.done).toBe(true);
    expect(log.exercises['Back / front / goblet squat'].sets[0].weight).toBe('60');
    expect(log.exercises['Back / front / goblet squat'].notes).toBe('felt good');
  });

  it('keeps v1 check-ins including fields no longer in the form', () => {
    const c = store.getCheckins()[0];
    expect(c.waist).toBe('90');
    expect(c.squat).toBe('60x8');
  });

  it('reads legacy boolean cardio/mobility ticks as done', () => {
    expect(store.getCardioTicks(7)[0]).toBe(true);
    expect(store.getMobilityTicks(7)['0_0']).toBe(true);
  });

  it('fills v3 defaults additively', () => {
    expect(store.getKneeChecks()).toEqual([]);
    expect(store.getShoulderChecks()).toEqual([]);
    expect(store.getEquipmentMode()).toBe('gym');
    expect(store.getSoundOn()).toBe(true);
    expect(store.getSessionViewMode()).toBe('list');
    expect(store.getRestTimerSeconds()).toBe(90);
    expect(store.getLastOpenedWeek()).toBe(7); // pre-existing meta preserved
  });
});

describe('v3 dated ticks', () => {
  it('new ticks store {done, date}; legacy booleans are never rewritten', () => {
    store.setCardioDone(8, 0, true);
    const t = store.getCardioTicks(8)[0];
    expect(t.done).toBe(true);
    expect(t.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(store.getCardioTicks(7)[0]).toBe(true); // legacy untouched
  });

  it('daily activity map skips undated legacy ticks but counts dated ones', () => {
    const map = store.getDailyActivityMap();
    expect(map['2026-08-31']).toBe(true); // completedDate
    const dated = store.getCardioTicks(8)[0].date;
    expect(map[dated]).toBe(true);
  });
});

describe('v3 store features', () => {
  it('startedAt is set once and never overwritten', () => {
    store.setSessionStartedAt(9, 0, 'S1', '2026-09-15T10:00:00Z');
    store.setSessionStartedAt(9, 0, 'S1', '2026-09-15T11:00:00Z');
    expect(store.getSessionLog(9, 0).startedAt).toBe('2026-09-15T10:00:00Z');
  });

  it('knee checks mirror shoulder checks', () => {
    store.addKneeCheck({ date: '2026-09-15', week: 9, sessionIndex: 0, pain: 3 });
    expect(store.hasKneeCheck(9, 0)).toBe(true);
    expect(store.hasKneeCheck(9, 1)).toBe(false);
    expect(store.getKneeChecks()[0].pain).toBe(3);
  });

  it('rest override wins over global default, null clears it', () => {
    expect(store.getRestSecondsFor('Back squat')).toBe(90);
    store.setRestOverride('Back squat', 180);
    expect(store.getRestSecondsFor('Back squat')).toBe(180);
    expect(store.getRestSecondsFor('Bench')).toBe(90);
    store.setRestOverride('Back squat', null);
    expect(store.getRestSecondsFor('Back squat')).toBe(90);
  });

  it('countSessionsDoneForWeek uses the plan session count, not a hardcoded 4 (3-entry week 24, 0-entry rest week 22)', async () => {
    const planData = await import(path.join(ROOT, 'js/planData.js'));
    await planData.loadPlan();
    expect(planData.getWeek(24).sessions.length).toBe(3);
    store.setSessionDone(24, 1, 'note-session', true); // a real entry — counted
    store.setSessionDone(24, 9, 'phantom-session', true); // no such session in the plan
    // If the bound were anything other than the plan's actual sessions.length
    // (3), this phantom index-9 entry would either be missed (bound < 9) or
    // — the real regression risk — silently counted anyway by a stale
    // hardcoded loop that doesn't consult the plan at all.
    expect(store.countSessionsDoneForWeek(24)).toBe(1);
    // the rest week has zero sessions — must not throw and must count 0.
    expect(planData.getWeek(22).sessions.length).toBe(0);
    expect(store.countSessionsDoneForWeek(22)).toBe(0);
  });

  it('export/import round-trips every v3 field', () => {
    const exported = store.exportData();
    expect(Array.isArray(exported.kneeChecks)).toBe(true);
    expect(exported.meta.restTimerSeconds).toBe(90);
    expect(exported.meta.equipmentMode).toBe('gym');
    expect(exported.sessionLogs['9_0'].startedAt).toBe('2026-09-15T10:00:00Z');
    store.resetAllData();
    expect(store.getKneeChecks().length).toBe(0);
    store.importData(exported);
    expect(store.getKneeChecks().length).toBe(1);
    expect(store.getSessionLog(9, 0).startedAt).toBe('2026-09-15T10:00:00Z');
    expect(store.getCardioTicks(7)[0]).toBe(true); // legacy boolean survives round-trip
  });
});

describe('V4 schema 2: mobility booleans → counts (runs exactly once)', () => {
  it('migrated legacy per-item ticks into per-routine counts', () => {
    // V1_BLOB seeded weekMobility['7'] = { '0_0': true } (schemaVersion absent→1)
    expect(store.getMobilityCount(7, 0)).toBe(1);
    expect(store.getMobilityCount(7, 1)).toBe(0);
    // legacy weekMobility kept untouched
    expect(store.getMobilityTicks(7)['0_0']).toBe(true);
  });

  it('stamps schemaVersion 2 so the migration never re-runs', () => {
    expect(store.exportData().schemaVersion).toBe(2);
    // simulate re-import of already-migrated data with a manual count edit:
    const blob = store.exportData();
    blob.mobilityLog['7']['0'] = 4;
    store.importData(blob);
    expect(store.getMobilityCount(7, 0)).toBe(4); // not clobbered back to 1
  });

  it('tallies increment/decrement and clamp at 0; weeks are independent', () => {
    store.incrementMobilityCount(8, 2);
    store.incrementMobilityCount(8, 2);
    expect(store.getMobilityCount(8, 2)).toBe(2);
    store.incrementMobilityCount(8, 2, -1);
    expect(store.getMobilityCount(8, 2)).toBe(1);
    store.incrementMobilityCount(8, 2, -5);
    expect(store.getMobilityCount(8, 2)).toBe(0);
    expect(store.getMobilityCount(9, 2)).toBe(0); // other weeks untouched
  });

  it('mobility targets shadow plan defaults and round-trip', () => {
    expect(store.getMobilityTarget(0, 5)).toBe(5); // plan default
    store.setMobilityTarget(0, 4);
    expect(store.getMobilityTarget(0, 5)).toBe(4); // user override wins
    store.setMobilityTarget(0, null);
    expect(store.getMobilityTarget(0, 5)).toBe(5); // cleared
    store.setMobilityTarget(1, 7);
    const exported = store.exportMobilityTargets();
    expect(exported['1']).toBe(7);
    store.setMobilityTarget(1, null);
    store.importMobilityTargets(exported);
    expect(store.getMobilityTarget(1, 3)).toBe(7);
  });
});
