// Pure-logic tests (§E7): PR detection, pattern classification against real
// plan exercise names, week-number clamping, Epley e1RM, plate maths.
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

let session, patterns, utils, plates;

beforeAll(async () => {
  globalThis.localStorage = new MemoryStorage();
  globalThis.fetch = async (url) => {
    const text = fs.readFileSync(path.join(ROOT, String(url).replace(/^\.?\//, '')), 'utf8');
    return { ok: true, status: 200, json: async () => JSON.parse(text) };
  };
  utils = await import(path.join(ROOT, 'js/utils.js'));
  patterns = await import(path.join(ROOT, 'js/patterns.js'));
  plates = await import(path.join(ROOT, 'js/plates.js'));
  session = await import(path.join(ROOT, 'js/views/session.js'));
});

describe('PR detection (isPRSet)', () => {
  const baseline = { weight: 60, reps: 8 };
  it('heavier at same reps is a PR', () => {
    expect(session.isPRSet({ weight: '62.5', reps: '8' }, baseline)).toBe(true);
  });
  it('heavier at more reps is a PR', () => {
    expect(session.isPRSet({ weight: '61', reps: '10' }, baseline)).toBe(true);
  });
  it('same weight is not a PR, heavier at fewer reps is not a PR', () => {
    expect(session.isPRSet({ weight: '60', reps: '12' }, baseline)).toBe(false);
    expect(session.isPRSet({ weight: '70', reps: '5' }, baseline)).toBe(false);
  });
  it('no baseline or non-numeric input is never a PR', () => {
    expect(session.isPRSet({ weight: '100', reps: '5' }, null)).toBe(false);
    expect(session.isPRSet({ weight: '', reps: '8' }, baseline)).toBe(false);
  });
});

describe('pattern classification against real plan names', () => {
  const cases = [
    ['Back / front / goblet squat', 'squat'],
    ['Leg press OR goblet squat', 'squat'],
    ['Reverse lunge', 'squat'],
    ['Spanish squat hold', null],
    ['Wall-sit intervals', null],
    ['Knee isometric primer', null],
    ['Romanian deadlift', 'hinge'],
    ['DB RDL', 'hinge'],
    ['RDL + calf', 'hinge'],
    ['Hip thrust', 'hinge'],
    ['Kettlebell swing', null],
    ['Barbell bench press', 'press'],
    ['DB bench (neutral → flat)', 'press'],
    ['Flat DB / barbell bench', 'press'],
    ['Bench / incline press (maintain)', 'press'],
    ['Landmine press', 'press'],
    ['Neutral-grip DB shoulder press', 'press'],
    ['Pallof press', null],
    ['Chest-supported row', 'pull'],
    ['Weighted chin-up OR heavy row', 'pull'],
    ['Row / pull-up (maintain)', 'pull'],
    ['Lat pulldown → assisted chin-up', 'pull'],
    ['Face pull + external rotation', null],
    ['Glute bridge', null],
  ];
  it.each(cases)('%s → %s', (name, expected) => {
    const m = patterns.matchPattern(name);
    expect(m ? m.key : null).toBe(expected);
  });
});

describe('weekNumberForDate clamping', () => {
  const START = '2026-07-20';
  it('start date is week 1; day 7 is week 2', () => {
    expect(utils.weekNumberForDate(START, utils.parseISODate('2026-07-20'), 28)).toBe(1);
    expect(utils.weekNumberForDate(START, utils.parseISODate('2026-07-27'), 28)).toBe(2);
  });
  it('clamps below to 1 and above to 28', () => {
    expect(utils.weekNumberForDate(START, utils.parseISODate('2026-01-01'), 28)).toBe(1);
    expect(utils.weekNumberForDate(START, utils.parseISODate('2027-06-01'), 28)).toBe(28);
  });
});

describe('Epley e1RM', () => {
  it('w × (1 + r/30)', () => {
    expect(patterns.epley1RM(100, 1)).toBeCloseTo(103.33, 1);
    expect(patterns.epley1RM(60, 8)).toBeCloseTo(76, 5);
    expect(patterns.epley1RM(62, 5)).toBeCloseTo(72.33, 1);
  });
});

describe('plate calculator (§E — acceptance values)', () => {
  it('80kg on a 20kg bar → 25 + 5 per side', () => {
    expect(plates.formatPlates(80)).toBe('25 + 5 per side');
  });
  it('62.5kg → 20 + 1.25 per side', () => {
    expect(plates.formatPlates(62.5)).toBe('20 + 1.25 per side');
  });
  it('20kg → bar only; below bar flagged', () => {
    expect(plates.formatPlates(20)).toBe('bar only');
    expect(plates.formatPlates(15)).toContain('below the 20kg bar');
  });
  it('unrepresentable remainder marked approximate', () => {
    expect(plates.formatPlates(61)).toContain('≈'); // 20.5/side → 0.5 short
  });
  it('warm-up ramp rounds to 2.5 and never dips below the bar', () => {
    expect(plates.warmupRamp(80)).toEqual([
      { label: 'bar', weight: 20, reps: 10 },
      { label: '50%', weight: 40, reps: 5 },
      { label: '70%', weight: 55, reps: 3 },
    ]);
    expect(plates.warmupRamp(30)[1].weight).toBe(20); // 50% of 30 = 15 → clamped to bar
    expect(plates.warmupRamp(20)).toEqual([]); // bar-only work weight: no ramp
  });
  it('barbell-lift detection against real names', () => {
    expect(session.isBarbellLift('Back squat')).toBe(true);
    expect(session.isBarbellLift('Flat DB / barbell bench')).toBe(true);
    expect(session.isBarbellLift('Romanian deadlift')).toBe(true);
    expect(session.isBarbellLift('RDL + calf')).toBe(true);
    expect(session.isBarbellLift('Hip thrust')).toBe(true);
    expect(session.isBarbellLift('DB Romanian deadlift')).toBe(false);
    expect(session.isBarbellLift('Kettlebell swing')).toBe(false);
    expect(session.isBarbellLift('Landmine press')).toBe(false);
    expect(session.isBarbellLift('Machine chest press / neutral DB press')).toBe(false);
    expect(session.isBarbellLift('Neutral-grip DB shoulder press')).toBe(false);
  });
});
