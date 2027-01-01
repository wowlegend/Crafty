// stand.mjs: the game's server on this computer with no Cloudflare and no test runner, for the setup's rehearsal: the real cloud/worker.ts over the stand-ins that
// its tests use (tests/_support/cloudSite.js). What only those two have is answered here.
import { registerHooks } from 'node:module';

const MADE = {
  'cloudflare:workers': 'export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }',
  'crafty-game': 'export default () => ({});',
  vitest: 'export const vi = { resetModules() {}, getTimerCount: () => 0 };',
};
registerHooks({
  resolve: (name, context, next) => (Object.hasOwn(MADE, name) ? { url: `made:${name}`, shortCircuit: true } : next(name, context)),
  load: (url, context, next) => (url.startsWith('made:') ? { format: 'module', source: MADE[url.slice(5)], shortCircuit: true } : next(url, context)),
});
export const { site } = await import('../../tests/_support/cloudSite.js');
