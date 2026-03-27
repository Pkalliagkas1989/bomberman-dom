import { clearRenderState, render } from "./renderer.js";

/**
 * Creates an application instance with routing, mounting, and lifecycle controls.
 * @param {{ routes?: Record<string, () => unknown>, mode?: "pathname" | "hash" }} [options]
 * @returns {{
 *   createRouter: (routeTable?: Record<string, () => unknown>) => void,
 *   navigate: (path: string) => void,
 *   mount: (component: () => unknown, container: Element) => void,
 *   update: () => void,
 *   destroy: () => void,
 *   getCurrentPath: () => string
 * }}
 */
export function createApp({ routes: initialRoutes = {}, mode = "pathname" } = {}) {
  let routes = { ...initialRoutes };
  let currentPath = readCurrentPath();
  let rootContainer = null;
  let rootComponent = null;
  let routeChangeHandler = null;
  let frameHandle = null;
  let renderQueued = false;
  let destroyed = false;

  // Prefer frame scheduling for smoother updates, with a safe fallback.
  const requestNextFrame = typeof window.requestAnimationFrame === "function"
    ? window.requestAnimationFrame.bind(window)
    : callback => window.setTimeout(callback, 16);

  const cancelNextFrame = typeof window.cancelAnimationFrame === "function"
    ? window.cancelAnimationFrame.bind(window)
    : handle => window.clearTimeout(handle);

  const routeChangeEventName = mode === "hash" ? "hashchange" : "popstate";

  function normalizePath(path) {
    if (typeof path !== "string" || path.length === 0) {
      return "/";
    }

    return path.startsWith("/") ? path : `/${path}`;
  }

  function readCurrentPath() {
    if (mode === "hash") {
      const hash = typeof window.location.hash === "string"
        ? window.location.hash.replace(/^#/, "")
        : "";
      return normalizePath(hash || "/");
    }

    return normalizePath(window.location.pathname);
  }

  function renderNow() {
    if (destroyed || !rootContainer || typeof rootComponent !== "function") {
      return;
    }

    // Route-specific component wins; otherwise render the root component.
    const componentToRender = routes[currentPath] || rootComponent;
    render(componentToRender(), rootContainer);
  }

  function update() {
    if (destroyed || !rootContainer || typeof rootComponent !== "function") {
      return;
    }

    // Coalesce bursts of state changes into one render per frame.
    if (renderQueued) {
      return;
    }

    renderQueued = true;
    frameHandle = requestNextFrame(() => {
      renderQueued = false;
      frameHandle = null;
      renderNow();
    });
  }

  function createRouter(routeTable = {}) {
    routes = { ...routeTable };

    if (routeChangeHandler) {
      window.removeEventListener(routeChangeEventName, routeChangeHandler);
    }

    // Sync internal path when navigation comes from browser history.
    routeChangeHandler = function handleRouteChange() {
      currentPath = readCurrentPath();
      update();
    };

    window.addEventListener(routeChangeEventName, routeChangeHandler);
  }

  function navigate(path) {
    if (destroyed) {
      return;
    }

    const normalizedPath = normalizePath(path);

    if (mode === "hash") {
      const nextHash = `#${normalizedPath}`;
      if (window.location.hash !== nextHash) {
        window.location.hash = nextHash;
      }

      currentPath = normalizedPath;
      update();
      return;
    }

    // Avoid duplicate history entries for no-op navigations.
    if (window.location.pathname !== normalizedPath) {
      window.history.pushState({}, "", normalizedPath);
    }

    currentPath = normalizedPath;
    update();
  }

  function mount(component, container) {
    if (destroyed) {
      return;
    }

    rootContainer = container;
    rootComponent = component;
    update();
  }

  function destroy() {
    // Stop scheduled work first to prevent rendering after teardown.
    if (frameHandle !== null) {
      cancelNextFrame(frameHandle);
      frameHandle = null;
      renderQueued = false;
    }

    if (routeChangeHandler) {
      window.removeEventListener(routeChangeEventName, routeChangeHandler);
      routeChangeHandler = null;
    }

    if (rootContainer) {
      rootContainer.innerHTML = "";
      clearRenderState(rootContainer);
    }

    routes = {};
    rootContainer = null;
    rootComponent = null;
    destroyed = true;
  }

  function getCurrentPath() {
    return currentPath;
  }

  return {
    createRouter,
    navigate,
    mount,
    update,
    destroy,
    getCurrentPath
  };
}
