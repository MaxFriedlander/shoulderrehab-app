// Tiny shared toast helper. Creates its container lazily so importing
// this module in a non-browser context (node tests) is safe.

let containerEl = null;

function ensureContainer() {
  if (containerEl && document.body.contains(containerEl)) return containerEl;
  containerEl = document.createElement('div');
  containerEl.className = 'toast-container';
  document.body.appendChild(containerEl);
  return containerEl;
}

export function showToast(message, { type = 'info', duration = 4000 } = {}) {
  if (typeof document === 'undefined') return;
  const container = ensureContainer();
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'toast-error' : ''}`;
  el.setAttribute('role', 'status');
  el.textContent = message;

  const dismiss = () => {
    clearTimeout(timer);
    el.classList.add('toast-leaving');
    setTimeout(() => el.remove(), 180);
  };
  const timer = setTimeout(dismiss, duration);
  el.addEventListener('click', dismiss);

  container.appendChild(el);
}
