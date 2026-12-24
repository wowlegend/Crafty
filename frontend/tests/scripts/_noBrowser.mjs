// Stands in for the browser under scripts/perf/speed.mjs: two builds at one pace, of which the one called `now` throws as it draws.
import { registerHooks } from 'node:module';

const PAGE = `
export class CouldNotMeasure extends Error {}
export const delay = async () => {}, census = async () => null, cardOf = async () => 'a card';
export const launch = async () => ({ isConnected: () => true, close: async () => {} });
export const serveBuild = async (dir) => ({ url: dir, close() {} });
export const openPlay = async (_, url) => ({ errors: url.endsWith('/now') ? ['boom', 'boom'] : [], page: { evaluate: async () => {} } });
export const clocks = async () => ({ main: 0, page: 0, card: 0, at: performance.now() });
export const watch = async (_, sec) => ({ frames: Array.from({ length: 100 }, () => [16, 8]), long: [], sec, grown: 0 });
`;
const SCENES = 'export const SCENES = { walk: { enter: async () => ({}), leave: async () => {} } };';
registerHooks({
  load(url, context, next) {
    const source = url.endsWith('/perf/_page.mjs') ? PAGE : url.endsWith('/perf/_scenes.mjs') && SCENES;
    return source ? { format: 'module', source, shortCircuit: true } : next(url, context);
  },
});
