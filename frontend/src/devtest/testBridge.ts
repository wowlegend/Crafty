// testBridge.ts: the hooks by which play specs and probes drive the running game. DEV only: in the shipped game nothing here runs.

/** A page calls a hook by its name, with whatever it takes. */
type Hook = (...args: any[]) => unknown;
const registry: Record<string, Hook> = {};

// The guard and the annotation keep every hook out of the shipped game: with DEV false the body is empty, and the annotation lets
// the bundler drop each call with its argument (scripts/ci/bundle-budget.mjs fails on a shipped name).
/* @__NO_SIDE_EFFECTS__ */
export function registerTestHook(name: string, fn: Hook) { if (import.meta.env?.DEV) registry[name] = fn; }
export function callTestHook(name: string, ...args: unknown[]): any {
  return Object.prototype.hasOwnProperty.call(registry, name) ? registry[name](...args) : undefined;
}

/** Expose window.__craftyTest in DEV. */
export function installTestBridge() {
  if (typeof window === 'undefined') return;
  if (!import.meta.env || !import.meta.env.DEV) return; // dev-only
  window.__craftyTest = {
    call: (name: string, ...args: unknown[]) => callTestHook(name, ...args),
    list: () => Object.keys(registry),
    ready: () => true,
  };
}
