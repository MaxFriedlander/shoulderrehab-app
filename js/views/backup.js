import { exportData, importData, resetAllData, recordExport, getLastExportDate, hasLoggedData } from '../store.js';
import { formatDateISO, parseISODate, todayLocal } from '../utils.js';
import { APP_VERSION, CACHE_LABEL } from '../version.js';

export function render(container) {
  container.innerHTML = `
    <h1 class="page-title">Backup</h1>

    <section class="card">
      <h2 class="section-title">Export</h2>
      <p class="muted">Download all your logs, check-ins and ticks as a JSON file. Do this regularly — it's your only backup and the only way to move data to another device.</p>
      ${exportStatus()}
      <button class="primary-btn" id="export-btn">Export my data</button>
    </section>

    <section class="card">
      <h2 class="section-title">Import</h2>
      <p class="muted">Restore from a previously exported file. This <strong>replaces</strong> everything currently on this device.</p>
      <input type="file" id="import-input" accept="application/json" class="hidden" />
      <button class="secondary-btn" id="import-btn">Choose backup file…</button>
      <p id="import-status" class="import-status"></p>
    </section>

    <section class="card danger-zone">
      <h2 class="section-title">Reset</h2>
      <p class="muted">Wipe all logs and check-ins from this device. This cannot be undone unless you have an exported backup.</p>
      <button class="danger-btn" id="reset-btn">Reset all data…</button>
    </section>

    <p class="version-footer muted">v${APP_VERSION} · ${CACHE_LABEL}</p>
  `;

  container.querySelector('#export-btn').addEventListener('click', () => {
    doExport();
    render(container); // refresh the "last export" line
  });

  const fileInput = container.querySelector('#import-input');
  container.querySelector('#import-btn').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => handleImport(fileInput, container));

  container.querySelector('#reset-btn').addEventListener('click', () => {
    if (confirm('This will permanently delete all logged sets, check-ins and ticks on this device. Are you sure? Consider exporting a backup first.')) {
      if (confirm('Really reset? This is your last chance to back out.')) {
        resetAllData();
        alert('All data has been reset.');
      }
    }
  });
}

// §7 — nudge towards regular exports once there's data worth losing.
function exportStatus() {
  const last = getLastExportDate();
  if (!last) {
    if (!hasLoggedData()) return '';
    return `<p class="export-status warn">Never exported — your logs exist only on this device.</p>`;
  }
  const days = Math.floor((todayLocal().getTime() - parseISODate(last).getTime()) / 86400000);
  const text = days === 0 ? 'Last export: today' : days === 1 ? 'Last export: yesterday' : `Last export: ${days} days ago`;
  const warn = days > 14 && hasLoggedData();
  return `<p class="export-status ${warn ? 'warn' : ''}">${text}${warn ? ' — time for a fresh backup' : ''}</p>`;
}

function doExport() {
  recordExport(); // stamped first so the exported file itself carries the date
  const data = exportData();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `rehab-tracker-backup-${formatDateISO(new Date())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function handleImport(fileInput, container) {
  const file = fileInput.files[0];
  if (!file) return;
  const status = container.querySelector('#import-status');
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!confirm('This will replace all data currently on this device with the contents of this file. Continue?')) {
        status.textContent = '';
        fileInput.value = '';
        return;
      }
      importData(parsed);
      status.textContent = 'Import successful.';
      status.classList.remove('error');
    } catch (err) {
      status.textContent = `Import failed: ${err.message}`;
      status.classList.add('error');
    }
    fileInput.value = '';
  };
  reader.onerror = () => {
    status.textContent = 'Could not read that file.';
    status.classList.add('error');
    fileInput.value = '';
  };
  reader.readAsText(file);
}
