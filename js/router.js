// Tiny hash router. Routes are `#/view/arg1/arg2`.

const routes = [];
let notFoundHandler = () => {};

export function route(pattern, handler) {
  // pattern like '/session/:week/:sessionIndex'
  const parts = pattern.split('/').filter(Boolean);
  routes.push({ parts, handler });
}

export function notFound(handler) {
  notFoundHandler = handler;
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

export function navigate(path) {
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
  document.querySelectorAll('[data-nav-target]').forEach((el) => {
    const target = el.getAttribute('data-nav-target');
    el.classList.toggle('active', path === target || path.startsWith(`${target}/`));
  });
  window.scrollTo(0, 0);
}

export function startRouter() {
  window.addEventListener('hashchange', dispatch);
  dispatch();
}
