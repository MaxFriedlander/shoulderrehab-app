// Minimal hand-rolled SVG line chart. No dependencies, works fully offline.
import { escapeHtml } from './utils.js';

// points: [{ x: 'label', y: number }], sorted ascending by x already.
export function lineChartSVG(points, { width = 320, height = 140, color = '#3b82f6', unit = '' } = {}) {
  const padding = { top: 16, right: 12, bottom: 22, left: 36 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;

  if (!points || points.length === 0) {
    return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg"><text x="${width / 2}" y="${height / 2}" text-anchor="middle" class="chart-empty">No data yet</text></svg>`;
  }

  const values = points.map((p) => p.y);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const range = max - min;
  const pad = range * 0.1;
  min -= pad;
  max += pad;

  const stepX = points.length > 1 ? innerW / (points.length - 1) : 0;
  const xFor = (i) => padding.left + stepX * i;
  const yFor = (v) => padding.top + innerH - ((v - min) / (max - min)) * innerH;

  const pathD = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(p.y).toFixed(1)}`)
    .join(' ');

  const areaD = `${pathD} L ${xFor(points.length - 1).toFixed(1)} ${(padding.top + innerH).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padding.top + innerH).toFixed(1)} Z`;

  const dots = points
    .map(
      (p, i) =>
        `<circle cx="${xFor(i).toFixed(1)}" cy="${yFor(p.y).toFixed(1)}" r="3" class="chart-dot"><title>${escapeHtml(p.x)}: ${escapeHtml(String(p.y))}${unit}</title></circle>`
    )
    .join('');

  const first = points[0].x;
  const last = points[points.length - 1].x;
  const latest = points[points.length - 1].y;

  return `
    <svg viewBox="0 0 ${width} ${height}" class="chart-svg" style="--chart-color:${color}">
      <line x1="${padding.left}" y1="${padding.top}" x2="${padding.left}" y2="${padding.top + innerH}" class="chart-axis" />
      <line x1="${padding.left}" y1="${padding.top + innerH}" x2="${padding.left + innerW}" y2="${padding.top + innerH}" class="chart-axis" />
      <path d="${areaD}" class="chart-area" />
      <path d="${pathD}" class="chart-line" />
      ${dots}
      <text x="${padding.left}" y="${height - 4}" class="chart-axis-label">${escapeHtml(first)}</text>
      <text x="${padding.left + innerW}" y="${height - 4}" text-anchor="end" class="chart-axis-label">${escapeHtml(last)}</text>
      <text x="${padding.left + innerW}" y="${padding.top + 10}" text-anchor="end" class="chart-latest">${escapeHtml(String(latest))}${unit}</text>
    </svg>
  `;
}

// Tiny inline sparkline for the exercise-history panel: just the shape of
// the trend, no axes or labels. values: array of numbers in time order.
export function sparklineSVG(values, { width = 132, height = 30, color = '#3b82f6' } = {}) {
  if (!values || values.length < 2) return '';
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) { min -= 1; max += 1; }
  const pad = 3;
  const stepX = (width - pad * 2) / (values.length - 1);
  const yFor = (v) => pad + (height - pad * 2) * (1 - (v - min) / (max - min));
  const pts = values.map((v, i) => `${(pad + stepX * i).toFixed(1)},${yFor(v).toFixed(1)}`).join(' ');
  const lastX = (pad + stepX * (values.length - 1)).toFixed(1);
  const lastY = yFor(values[values.length - 1]).toFixed(1);
  return `
    <svg viewBox="0 0 ${width} ${height}" class="sparkline" style="--chart-color:${color}" aria-hidden="true">
      <polyline points="${pts}" class="sparkline-line" />
      <circle cx="${lastX}" cy="${lastY}" r="2.5" class="sparkline-dot" />
    </svg>
  `;
}
