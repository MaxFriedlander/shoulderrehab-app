import { exportData, importData, resetAllData, recordExport, getLastExportDate, hasLoggedData, exportPlanOverrides, importPlanOverrides, exportMobilityTargets, importMobilityTargets } from '../store.js';
import { formatDateISO, parseISODate, todayLocal } from '../utils.js';
import { APP_VERSION, CACHE_LABEL } from '../version.js';
import { getPlan } from '../planData.js';
import { showToast } from '../toast.js';

export function render(container) {
  container.innerHTML = `
    <h1 class="page-title">Backup</h1>

    <section class="card">
      <h2 class="section-title">Export</h2>
      <p class="muted">Save all your logs, check-ins and ticks as a JSON file. Do this regularly — it's your only backup and the only way to move data to another device.</p>
      ${exportStatus()}
      <button class="primary-btn" id="export-btn">Export my data</button>
      ${canShareFiles() ? `
        <button class="secondary-btn share-btn" id="share-btn">
          <svg class="share-icon"><use href="#icon-share"/></svg> Share backup…
        </button>` : ''}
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

    <p class="version-footer muted">v${APP_VERSION} · plan v${getPlan().meta.planVersion || 3} · ${CACHE_LABEL}<span id="storage-usage"></span></p>
  `;

  fillStorageUsage(container);

  container.querySelector('#export-btn').addEventListener('click', () => {
    doDownloadExport();
    render(container); // refresh the "last export" line
  });

  const shareBtn = container.querySelector('#share-btn');
  if (shareBtn) {
    shareBtn.addEventListener('click', async () => {
      const ok = await doShareExport();
      if (ok) render(container);
    });
  }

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

// §E4 — show how much of our storage quota is in use.
async function fillStorageUsage(container) {
  try {
    const est = await navigator.storage?.estimate?.();
    if (!est || !est.quota) return;
    const mb = (n) => (n / (1024 * 1024)).toFixed(n > 100 * 1024 * 1024 ? 0 : 1);
    const el = container.querySelector('#storage-usage');
    if (el) el.textContent = ` · Using ~${mb(est.usage || 0)} MB of ${mb(est.quota)} MB`;
  } catch {
    // best-effort
  }
}

function backupFile() {
  recordExport(); // stamped first so the exported file itself carries the date
  const data = exportData();
  // V4: plan edits + mobility targets live in their own localStorage keys —
  // carried as extra top-level fields so old backups (without them) still import.
  data.planOverrides = exportPlanOverrides();
  data.mobilityTargets = exportMobilityTargets();
  const name = `rehab-tracker-backup-${formatDateISO(new Date())}.json`;
  const json = JSON.stringify(data, null, 2);
  return { name, json };
}

function doDownloadExport() {
  const { name, json } = backupFile();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// §E4 — native share sheet (Files, AirDrop, etc.) where supported.
function canShareFiles() {
  if (!navigator.canShare) return false;
  try {
    const f = new File(['{}'], 'probe.json', { type: 'application/json' });
    return navigator.canShare({ files: [f] });
  } catch {
    return false;
  }
}

async function doShareExport() {
  const { name, json } = backupFile();
  const file = new File([json], name, { type: 'application/json' });
  try {
    await navigator.share({ files: [file], title: 'Comeback Plan backup' });
    return true;
  } catch (err) {
    // AbortError = user closed the sheet; anything else, fall back to download
    if (err && err.name !== 'AbortError') {
      showToast('Share failed — downloading instead.', { type: 'error' });
      doDownloadExport();
      return true;
    }
    return false;
  }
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
      // Validate plan edits BEFORE importing anything — a malformed
      // override section rejects the whole import rather than partially applying.
      if (parsed.planOverrides != null) importPlanOverrides(parsed.planOverrides);
      if (parsed.mobilityTargets != null) importMobilityTargets(parsed.mobilityTargets);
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
