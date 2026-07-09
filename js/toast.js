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

// sticky: never auto-dismisses (used for the update-ready prompt).
// onClick: runs before dismissal when the toast is tapped.
export function showToast(message, { type = 'info', duration = 4000, sticky = false, onClick = null } = {}) {
  if (typeof document === 'undefined') return null;
  const container = ensureContainer();
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'toast-error' : ''} ${sticky ? 'toast-sticky' : ''}`;
  el.setAttribute('role', 'status');
  el.textContent = message;

  const dismiss = () => {
    if (timer) clearTimeout(timer);
    el.classList.add('toast-leaving');
    setTimeout(() => el.remove(), 180);
  };
  const timer = sticky ? null : setTimeout(dismiss, duration);
  el.addEventListener('click', () => {
    if (onClick) onClick();
    dismiss();
  });

  container.appendChild(el);
  return el;
}
