// Plate calculator + warm-up ramp maths (§C9). Pure functions, unit-tested.

export const BAR_KG = 20;
export const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

// Greedy per-side breakdown for a total barbell weight. Any remainder the
// plate set can't represent (< 1.25kg/side) is returned so the UI can show
// the loading as approximate.
export function plateBreakdown(totalKg, barKg = BAR_KG) {
  if (!Number.isFinite(totalKg) || totalKg <= 0) return null;
  if (totalKg < barKg) return { belowBar: true, perSide: [], remainder: 0 };
  let remaining = (totalKg - barKg) / 2;
  const perSide = [];
  for (const p of PLATES) {
    while (remaining >= p - 1e-9) {
      perSide.push(p);
      remaining -= p;
    }
  }
  return { belowBar: false, perSide, remainder: Math.round(remaining * 100) / 100 };
}

export function formatPlates(totalKg, barKg = BAR_KG) {
  const b = plateBreakdown(totalKg, barKg);
  if (!b) return '';
  if (b.belowBar) return `below the ${barKg}kg bar`;
  if (!b.perSide.length) return 'bar only';
  const list = b.perSide.join(' + ');
  return b.remainder > 0 ? `${list} per side (≈, ${b.remainder}kg short)` : `${list} per side`;
}

export function roundTo2p5(kg) {
  return Math.round(kg / 2.5) * 2.5;
}

// bar × 10 · 50% × 5 · 70% × 3 · work sets (percentages rounded to 2.5,
// never below the bar).
export function warmupRamp(workKg, barKg = BAR_KG) {
  if (!Number.isFinite(workKg) || workKg <= barKg) return [];
  return [
    { label: 'bar', weight: barKg, reps: 10 },
    { label: '50%', weight: Math.max(barKg, roundTo2p5(workKg * 0.5)), reps: 5 },
    { label: '70%', weight: Math.max(barKg, roundTo2p5(workKg * 0.7)), reps: 3 },
  ];
}
