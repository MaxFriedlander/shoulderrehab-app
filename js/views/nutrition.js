import { getPlan } from '../planData.js';
import { escapeHtml } from '../utils.js';

const BW_STORAGE_KEY = 'rft.nutrition.lastBodyweight';

export function render(container) {
  const nutrition = getPlan().nutrition;
  const savedBw = localStorage.getItem(BW_STORAGE_KEY) || '';

  container.innerHTML = `
    <h1 class="page-title">Nutrition</h1>
    <section class="card">
      <p class="muted">${escapeHtml(nutrition.note)}</p>
      <label class="field field-full">
        <span>Current bodyweight (kg)</span>
        <input type="number" inputmode="decimal" step="any" id="bw-input" value="${escapeHtml(savedBw)}" placeholder="e.g. 82" />
      </label>
    </section>
    <section class="card" id="results-card"></section>
    <section class="card">
      <h2 class="section-title">Sequence</h2>
      <ul class="principle-list">
        ${nutrition.sequence.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
      </ul>
    </section>
    <section class="card">
      <h2 class="section-title">Guidance</h2>
      <ul class="principle-list">
        ${nutrition.guidance.map((g) => `<li>${escapeHtml(g)}</li>`).join('')}
      </ul>
    </section>
  `;

  const input = container.querySelector('#bw-input');
  const resultsCard = container.querySelector('#results-card');

  const update = () => {
    const bw = parseFloat(input.value);
    localStorage.setItem(BW_STORAGE_KEY, input.value || '');
    resultsCard.innerHTML = renderResults(nutrition.coefficients, bw);
  };

  input.addEventListener('input', update);
  update();
}

function renderResults(coef, bw) {
  if (!bw || Number.isNaN(bw) || bw <= 0) {
    return '<p class="empty-state">Enter your bodyweight above to see your ranges.</p>';
  }

  const rows = [
    { label: 'Maintenance', range: mul(coef.maintenance, bw), unit: 'kcal/day' },
    { label: 'Recovery hold', range: mul(coef.recoveryHold, bw), unit: 'kcal/day' },
    { label: 'Fat-loss deficit', range: mul(coef.fatLossDeficit, bw), unit: 'kcal/day' },
    { label: 'Protein (build phase)', range: mul(coef.proteinBuild, bw), unit: 'g/day' },
    { label: 'Protein (deficit phase)', range: mul(coef.proteinDeficit, bw), unit: 'g/day' },
    { label: 'Target loss rate', range: mul(coef.lossRatePerWeek, bw), unit: 'kg/week', decimals: 2 },
    { label: 'Water', range: mul(coef.waterL, bw), unit: 'L/day', decimals: 1 },
  ];

  return `
    <h2 class="section-title">Your ranges at ${formatNum(bw, 1)} kg</h2>
    <div class="nutrition-grid">
      ${rows
        .map(
          (r) => `
        <div class="nutrition-row">
          <span class="nutrition-row-label">${escapeHtml(r.label)}</span>
          <span class="nutrition-row-value">${formatNum(r.range[0], r.decimals ?? 0)}–${formatNum(r.range[1], r.decimals ?? 0)} <span class="muted">${escapeHtml(r.unit)}</span></span>
        </div>`
        )
        .join('')}
    </div>
  `;
}

function mul([lo, hi], bw) {
  return [lo * bw, hi * bw];
}

function formatNum(n, decimals) {
  return n.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
