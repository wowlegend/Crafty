// Dev-only bridge that lets the visual-regression harness drive the running
// app into known states (start game, set time-of-day, later set dangerLevel).
// In production builds this module's installer is a no-op.

let registry = {};

// The guard and the annotation keep every registration out of the production bundle: with DEV false the body is empty, and
// the annotation lets the bundler drop each call site with its arrow argument (bundle-budget.mjs fails on a shipped name).
// The annotation also holds where DEV is true, so a BUNDLED dev build (`vite build --mode development`) registers no hook
// and `__craftyTest.list()` is empty there; every harness that calls `__craftyTest` drives the dev server, which serves
// modules unbundled.
/* @__NO_SIDE_EFFECTS__ */
export function registerTestHook(name, fn) { if (import.meta.env?.DEV) registry[name] = fn; }
export function callTestHook(name, ...args) {
  return Object.prototype.hasOwnProperty.call(registry, name) ? registry[name](...args) : undefined;
}
/** @internal Test seam: resets module state between cases. */
export function _resetBridge() { registry = {}; } // test-only

/** Expose window.__craftyTest in dev so a Playwright spec or probe can call registered hooks. */
export function installTestBridge() {
  if (typeof window === 'undefined') return;
  if (!import.meta.env || !import.meta.env.DEV) return; // dev-only
  window.__craftyTest = {
    call: (name, ...args) => callTestHook(name, ...args),
    list: () => Object.keys(registry),
    ready: () => true,
  };
}
