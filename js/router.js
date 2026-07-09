// Tiny hash router. Routes are `#/view/arg1/arg2`.

const routes = [];
let notFoundHandler = () => {};
const afterDispatch = new Set();

export function route(pattern, handler) {
  // pattern like '/session/:week/:sessionIndex'
  const parts = pattern.split('/').filter(Boolean);
  routes.push({ parts, handler });
}

export function notFound(handler) {
  notFoundHandler = handler;
}

// Hook for cross-cutting per-navigation work (phase accent, wake lock).
export function onNavigate(fn) {
  afterDispatch.add(fn);
}

function match(hashPath) {
  const pathParts = hashPath.split('/').filter(Boolean);
  for (const r of routes) {
    if (r.parts.length !== pathParts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < r.parts.length; i += 1) {
      const rp = r.parts[i];
      const pp = pathParts[i];
      if (rp.startsWith(':')) {
        params[rp.slice(1)] = pp;
      } else if (rp !== pp) {
        ok = false;
        break;
      }
    }
    if (ok) return { handler: r.handler, params };
  }
  return null;
}

export function currentPath() {
  return (location.hash || '#/home').slice(1) || '/home';
}

// Scroll restore (§C10): remember scrollY per path, restore when returning
// to a previously visited path (e.g. session → back to home), scroll new
// paths to the top as before.
const scrollPositions = new Map();

export function navigate(path) {
  // Capture the outgoing scroll position here, BEFORE the hash changes:
  // the browser adjusts scroll as part of hash navigation, ahead of the
  // hashchange event, so saving inside dispatch() reads a clobbered value.
  scrollPositions.set(currentPath(), window.scrollY);
  if (location.hash.slice(1) === path) {
    dispatch();
  } else {
    location.hash = path;
  }
}

function dispatch() {
  const path = currentPath();
  const found = match(path);
  if (found) {
    found.handler(found.params);
  } else {
    notFoundHandler();
  }

  // A nav button may serve several routes (More covers /nutrition, /backup,
  // /whatsnew) — data-nav-target holds a space-separated list of prefixes.
  document.querySelectorAll('[data-nav-target]').forEach((el) => {
    const targets = el.getAttribute('data-nav-target').split(/\s+/);
    el.classList.toggle('active', targets.some((t) => path === t || path.startsWith(`${t}/`)));
  });

  const remembered = scrollPositions.get(path);
  if (remembered != null) {
    // Double rAF: the browser applies its own scroll handling for hash
    // navigations after the hashchange handler runs; restoring on the
    // second frame wins reliably.
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, remembered)));
  } else {
    window.scrollTo(0, 0);
  }
  for (const fn of afterDispatch) fn(path);
}

export function startRouter() {
  // Stop the browser restoring/adjusting scroll on hash history entries —
  // the router owns scroll position.
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('hashchange', dispatch);
  dispatch();
}
