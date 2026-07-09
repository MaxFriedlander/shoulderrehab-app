// Minimal hand-rolled SVG charts. No dependencies, works fully offline.
//
// v3 (§C7): gridlines with y labels, tap-to-inspect tooltips (invisible
// widened hit rects + wireChartTooltips), optional moving-average overlay,
// and a bars+lines pain-vs-load chart.
import { escapeHtml } from './utils.js';

function niceRange(values) {
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.1;
  return { min: min - pad, max: max + pad };
}

function fmt(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

// points: [{ x: 'label', y: number }], sorted ascending by x already.
// options.ma: optional array of numbers aligned to points — when present it
// is drawn as the solid line and the raw series drops to a thin 40% trace.
export function lineChartSVG(points, { width = 320, height = 140, color = '#3b82f6', unit = '', ma = null } = {}) {
  const padding = { top: 16, right: 12, bottom: 22, left: 36 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;

  if (!points || points.length === 0) {
    return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg"><text x="${width / 2}" y="${height / 2}" text-anchor="middle" class="chart-empty">No data yet</text></svg>`;
  }

  const allValues = points.map((p) => p.y).concat(ma ? ma.filter((v) => v != null) : []);
  const { min, max } = niceRange(allValues);

  const stepX = points.length > 1 ? innerW / (points.length - 1) : 0;
  const xFor = (i) => padding.left + stepX * i;
  const yFor = (v) => padding.top + innerH - ((v - min) / (max - min)) * innerH;

  const pathFor = (vals) => vals
    .map((v, i) => (v == null ? null : `${i === 0 || vals[i - 1] == null ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(v).toFixed(1)}`))
    .filter(Boolean)
    .join(' ');

  const rawD = pathFor(points.map((p) => p.y));
  const areaD = `${rawD} L ${xFor(points.length - 1).toFixed(1)} ${(padding.top + innerH).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padding.top + innerH).toFixed(1)} Z`;

  // 3 horizontal gridlines with y-value labels (§C7).
  const gridlines = [0.25, 0.5, 0.75].map((f) => {
    const v = min + (max - min) * f;
    const y = yFor(v).toFixed(1);
    return `<line x1="${padding.left}" y1="${y}" x2="${padding.left + innerW}" y2="${y}" class="chart-grid" />
      <text x="${padding.left - 4}" y="${y}" dy="3" text-anchor="end" class="chart-grid-label">${fmt(v)}</text>`;
  }).join('');

  const dots = points
    .map((p, i) => `<circle cx="${xFor(i).toFixed(1)}" cy="${yFor(p.y).toFixed(1)}" r="3" class="chart-dot" />`)
    .join('');

  // Invisible widened hit rects for tap-to-inspect (§C7). Tooltip values
  // carried as data attributes, read by wireChartTooltips.
  const hitW = Math.max(stepX, 18);
  const hits = points
    .map((p, i) => `<rect class="chart-hit" x="${(xFor(i) - hitW / 2).toFixed(1)}" y="${padding.top}" width="${hitW.toFixed(1)}" height="${innerH}"
      data-cx="${xFor(i).toFixed(1)}" data-cy="${yFor(p.y).toFixed(1)}" data-label="${escapeHtml(p.x)}" data-value="${escapeHtml(String(p.y))}${unit}" />`)
    .join('');

  const first = points[0].x;
  const last = points[points.length - 1].x;
  const latest = points[points.length - 1].y;

  return `
    <svg viewBox="0 0 ${width} ${height}" class="chart-svg" data-vbw="${width}" data-vbh="${height}" style="--chart-color:${color}">
      ${gridlines}
      <line x1="${padding.left}" y1="${padding.top}" x2="${padding.left}" y2="${padding.top + innerH}" class="chart-axis" />
      <line x1="${padding.left}" y1="${padding.top + innerH}" x2="${padding.left + innerW}" y2="${padding.top + innerH}" class="chart-axis" />
      ${ma ? '' : `<path d="${areaD}" class="chart-area" />`}
      <path d="${rawD}" class="chart-line ${ma ? 'chart-raw' : ''}" />
      ${ma ? `<path d="${pathFor(ma)}" class="chart-line chart-ma" />` : ''}
      ${dots}
      ${hits}
      <text x="${padding.left}" y="${height - 4}" class="chart-axis-label">${escapeHtml(first)}</text>
      <text x="${padding.left + innerW}" y="${height - 4}" text-anchor="end" class="chart-axis-label">${escapeHtml(last)}</text>
      <text x="${padding.left + innerW}" y="${padding.top + 10}" text-anchor="end" class="chart-latest">${escapeHtml(String(latest))}${unit}</text>
    </svg>
  `;
}

// Delegate handler for tap-to-inspect: attach once per chart container
// (the .chart-wrap). Tapping a point shows a tooltip above it; tapping
// anywhere else — including outside any chart — dismisses it via a single
// document-level listener.
let dismissWired = false;

export function wireChartTooltips(container) {
  if (!dismissWired && typeof document !== 'undefined') {
    dismissWired = true;
    document.addEventListener('click', (ev) => {
      if (ev.target.closest('.chart-hit')) return; // the chart handler owns this tap
      document.querySelectorAll('.chart-tooltip').forEach((t) => t.remove());
    });
  }
  container.addEventListener('click', (ev) => {
    const hit = ev.target.closest('.chart-hit');
    document.querySelectorAll('.chart-tooltip').forEach((t) => t.remove());
    if (!hit) return;
    const svg = hit.closest('svg');
    const wrap = svg.parentElement;
    if (getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
    const svgRect = svg.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    const scaleX = svgRect.width / Number(svg.getAttribute('data-vbw'));
    const scaleY = svgRect.height / Number(svg.getAttribute('data-vbh'));
    const cx = Number(hit.getAttribute('data-cx')) * scaleX + (svgRect.left - wrapRect.left);
    const cy = Number(hit.getAttribute('data-cy')) * scaleY + (svgRect.top - wrapRect.top);
    const tip = document.createElement('div');
    tip.className = 'chart-tooltip';
    tip.textContent = `${hit.getAttribute('data-label')}: ${hit.getAttribute('data-value')}`;
    wrap.appendChild(tip);
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.max(2, Math.min(cx - tw / 2, wrap.clientWidth - tw - 2))}px`;
    tip.style.top = `${Math.max(2, cy - tip.offsetHeight - 10)}px`;
  });
}

// §C7 — pain vs load: weekly volume bars + shoulder/knee mean-pain lines.
// rows: [{ week, volume, shoulder|null, knee|null }] sorted by week.
export function painLoadChartSVG(rows, { width = 320, height = 150 } = {}) {
  const padding = { top: 14, right: 10, bottom: 22, left: 28 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;

  if (!rows || !rows.length) {
    return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg"><text x="${width / 2}" y="${height / 2}" text-anchor="middle" class="chart-empty">No data yet</text></svg>`;
  }

  const maxVol = Math.max(...rows.map((r) => r.volume), 1);
  const slot = innerW / rows.length;
  const barW = Math.min(slot * 0.6, 22);
  const xFor = (i) => padding.left + slot * i + slot / 2;
  const yPain = (p) => padding.top + innerH - (p / 10) * innerH;
  const yVol = (v) => padding.top + innerH - (v / maxVol) * innerH;

  const bars = rows
    .map((r, i) => `<rect x="${(xFor(i) - barW / 2).toFixed(1)}" y="${yVol(r.volume).toFixed(1)}" width="${barW.toFixed(1)}" height="${(padding.top + innerH - yVol(r.volume)).toFixed(1)}" class="pl-bar" />`)
    .join('');

  const seriesPath = (key) => rows
    .map((r, i) => (r[key] == null ? null : `${i === 0 || rows[i - 1][key] == null ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yPain(r[key]).toFixed(1)}`))
    .filter(Boolean)
    .join(' ');

  const seriesDots = (key, cls) => rows
    .map((r, i) => (r[key] == null ? '' : `<circle cx="${xFor(i).toFixed(1)}" cy="${yPain(r[key]).toFixed(1)}" r="3" class="${cls}" />`))
    .join('');

  // pain axis labels 0 / 5 / 10
  const painLabels = [0, 5, 10].map((p) =>
    `<text x="${padding.left - 4}" y="${yPain(p).toFixed(1)}" dy="3" text-anchor="end" class="chart-grid-label">${p}</text>
     <line x1="${padding.left}" y1="${yPain(p).toFixed(1)}" x2="${padding.left + innerW}" y2="${yPain(p).toFixed(1)}" class="chart-grid" />`
  ).join('');

  const firstW = `W${rows[0].week}`;
  const lastW = `W${rows[rows.length - 1].week}`;

  return `
    <svg viewBox="0 0 ${width} ${height}" class="chart-svg" data-vbw="${width}" data-vbh="${height}">
      ${painLabels}
      ${bars}
      <path d="${seriesPath('shoulder')}" class="pl-line pl-shoulder" />
      <path d="${seriesPath('knee')}" class="pl-line pl-knee" />
      ${seriesDots('shoulder', 'pl-dot pl-shoulder')}
      ${seriesDots('knee', 'pl-dot pl-knee')}
      <text x="${padding.left}" y="${height - 4}" class="chart-axis-label">${firstW}</text>
      <text x="${padding.left + innerW}" y="${height - 4}" text-anchor="end" class="chart-axis-label">${lastW}</text>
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
