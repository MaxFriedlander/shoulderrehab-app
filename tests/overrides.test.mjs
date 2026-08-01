// V4 override merge layer (plan.md §2): pure applyOverridesToWeek matrix +
// getEffectiveWeek template-safety.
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

let planData, store;

beforeAll(async () => {
  globalThis.localStorage = new MemoryStorage();
  globalThis.fetch = async (url) => {
    const text = fs.readFileSync(path.join(ROOT, String(url).replace(/^\.?\//, '')), 'utf8');
    return { ok: true, status: 200, json: async () => JSON.parse(text) };
  };
  store = await import(path.join(ROOT, 'js/store.js'));
  planData = await import(path.join(ROOT, 'js/planData.js'));
  await planData.loadPlan();
});

const clone = (w) => JSON.parse(JSON.stringify(w));
const ex = (name) => ({ name, prescription: '3 × 12 @ RPE 8', tempo: '2s', type: 'strength' });
const ov = (week, session, index, scope, op, exercise) => ({
  id: `ov_t_${Math.random()}`, target: { week, session, index }, scope, op,
  ...(exercise ? { exercise } : {}), created: '2026-07-13T00:00:00Z',
});

describe('applyOverridesToWeek (pure)', () => {
  it('replace/week hits only that week', () => {
    const w17 = planData.applyOverridesToWeek(clone(planData.getWeek(17)), [ov(17, 'S2', 2, 'week', 'replace', ex('Lateral raise'))]);
    expect(w17.sessions[1].exercises[2].name).toBe('Lateral raise');
    expect(w17.sessions[1].exercises[2].edited).toBe(true);
    const w18 = planData.applyOverridesToWeek(clone(planData.getWeek(18)), [ov(17, 'S2', 2, 'week', 'replace', ex('Lateral raise'))]);
    expect(w18.sessions[1].exercises[2].name).not.toBe('Lateral raise');
  });

  it('edit/onward merges only changed fields from target week to W28, not before', () => {
    const o = [ov(16, 'S1', 2, 'onward', 'edit', { prescription: '5 × 5 @ RPE 8' })];
    const w15 = planData.applyOverridesToWeek(clone(planData.getWeek(15)), o);
    expect(w15.sessions[0].exercises[2].prescription).not.toBe('5 × 5 @ RPE 8');
    const w16 = planData.applyOverridesToWeek(clone(planData.getWeek(16)), o);
    expect(w16.sessions[0].exercises[2].prescription).toBe('5 × 5 @ RPE 8');
    expect(w16.sessions[0].exercises[2].name).toBe('Back squat'); // untouched field kept
    const w21 = planData.applyOverridesToWeek(clone(planData.getWeek(21)), o);
    expect(w21.sessions[0].exercises[2].prescription).toBe('5 × 5 @ RPE 8');
  });

  it('onward override crosses the rest week (W22), the deload (W23) and the post-holiday week (W24) without breaking them', () => {
    // W23 S2 slot 1 = Flat DB / barbell bench; W24 S2 is "Cardio + mobility"
    // whose slot 1 is Full mobility flow — the label-prefix match still finds
    // S2 and the index applies to whatever lives there, per spec.
    const o = [ov(20, 'S2', 1, 'onward', 'edit', { tempo: 'paused' })];
    const w22 = planData.applyOverridesToWeek(clone(planData.getWeek(22)), o);
    expect(w22.rest).toBe(true);
    expect(w22.sessions).toEqual([]); // zero-session week: override has nothing to apply to, no crash
    const w23 = planData.applyOverridesToWeek(clone(planData.getWeek(23)), o);
    expect(w23.sessions[1].exercises[1].tempo).toBe('paused');
    expect(w23.sessions[1].label).toContain('DELOAD');
    const w24 = planData.applyOverridesToWeek(clone(planData.getWeek(24)), o);
    expect(w24.sessions[1].exercises[1].edited).toBe(true);
    const w13 = planData.applyOverridesToWeek(clone(planData.getWeek(13)), o);
    expect(JSON.stringify(w13)).not.toContain('paused'); // before target week
  });

  it('remove/all and add/all apply everywhere the slot exists', () => {
    const rm = [ov(1, 'S1', 0, 'all', 'remove')];
    const originalLen = planData.getWeek(24).sessions[0].exercises.length;
    const w1 = planData.applyOverridesToWeek(clone(planData.getWeek(1)), rm);
    expect(w1.sessions[0].exercises[0].name).not.toBe('Stairmaster / incline walk');
    const w24 = planData.applyOverridesToWeek(clone(planData.getWeek(24)), rm);
    expect(w24.sessions[0].exercises.length).toBe(originalLen - 1);
    expect(w24.sessions[0].exercises[0].name).not.toBe('Goblet squat');

    const add = [ov(1, 'S1', 1, 'all', 'add', ex('Band pull-apart'))];
    const w7 = planData.applyOverridesToWeek(clone(planData.getWeek(7)), add);
    expect(w7.sessions[0].exercises[1].name).toBe('Band pull-apart');
  });

  it('weekly cardio items are targetable via session "cardio"', () => {
    const o = [ov(7, 'cardio', 0, 'onward', 'edit', { prescription: '45–50 min' })];
    const w8 = planData.applyOverridesToWeek(clone(planData.getWeek(8)), o);
    expect(w8.cardio[0].prescription).toBe('45–50 min');
    expect(w8.cardio[0].type).toBe('cardio'); // untouched field survives edit
  });

  it('later overrides win; out-of-range indices are skipped safely', () => {
    const o = [
      ov(17, 'S2', 1, 'week', 'replace', ex('First')),
      ov(17, 'S2', 1, 'week', 'replace', ex('Second')),
      ov(17, 'S2', 99, 'week', 'edit', { name: 'Ghost' }),
    ];
    const w17 = planData.applyOverridesToWeek(clone(planData.getWeek(17)), o);
    expect(w17.sessions[1].exercises[1].name).toBe('Second');
    expect(JSON.stringify(w17)).not.toContain('Ghost');
  });
});

describe('getEffectiveWeek + store integration', () => {
  it('identical to template with no overrides, and never returns the template object', () => {
    const eff = planData.getEffectiveWeek(9);
    expect(eff).toEqual(planData.getWeek(9));
    eff.sessions[0].exercises[0].name = 'MUTATED';
    expect(planData.getWeek(9).sessions[0].exercises[0].name).not.toBe('MUTATED'); // template safe
  });

  it('reads overrides from the store and applies them', () => {
    store.addPlanOverride({ target: { week: 9, session: 'S2', index: 2 }, scope: 'week', op: 'replace', exercise: ex('Cable OHP') });
    expect(planData.getEffectiveWeek(9).sessions[1].exercises[2].name).toBe('Cable OHP');
    expect(planData.getEffectiveWeek(10).sessions[1].exercises[2].name).not.toBe('Cable OHP');
    store.resetPlanOverrides();
    expect(planData.getEffectiveWeek(9).sessions[1].exercises[2].name).not.toBe('Cable OHP');
  });

  it('validatePlanOverrides accepts real shapes and rejects malformed ones', () => {
    store.addPlanOverride({ target: { week: 5, session: 'S1', index: 0 }, scope: 'all', op: 'remove' });
    const exported = store.exportPlanOverrides();
    expect(store.validatePlanOverrides(exported)).toBe(true);
    expect(store.validatePlanOverrides({ version: 2, overrides: [] })).toBe(false);
    expect(store.validatePlanOverrides({ version: 1, overrides: [{ id: 'x' }] })).toBe(false);
    expect(store.validatePlanOverrides({ version: 1, overrides: [{ id: 'x', target: { week: 1, session: 'S1', index: 0 }, scope: 'week', op: 'replace' }] })).toBe(false); // replace needs exercise
    expect(() => store.importPlanOverrides({ version: 1, overrides: 'nope' })).toThrow();
    store.importPlanOverrides(exported); // round-trip
    expect(store.getPlanOverridesArray().length).toBe(1);
    store.resetPlanOverrides();
  });
});
