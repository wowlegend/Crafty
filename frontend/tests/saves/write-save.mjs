#!/usr/bin/env node
// Writes a save as the game's own code writes one: `node tests/saves/write-save.mjs <what>` plays a mid-game through
// today's store, hooks, verbs and terrain worker (midGame.js) and leaves tests/saves/<date>-<what>.json. No browser.
//
//   --stand <home|pier|bell|mirror|lair>  where the player is when it is saved
//   --dragon <hurt|slain>                 how far the dragon's fight has come
//   --root <a checkout's frontend>        that checkout's code writes it, on the day of its commit (an older game)
import { createRequire } from 'node:module';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { fixtureGit } from '../scripts/_isolatedGit.js';
import { midGame } from './midGame.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const { values: opts, positionals: [what] } = parseArgs({
  allowPositionals: true,
  options: { stand: { type: 'string', default: 'home' }, dragon: { type: 'string', default: 'hurt' }, root: { type: 'string' } },
});
if (!/^[a-z0-9-]+$/.test(what ?? '')) throw new Error('Say what the save is, in words-like-these: node tests/saves/write-save.mjs before-the-new-thing');
const root = resolve(opts.root ?? join(HERE, '../..'));
const require = createRequire(join(root, 'package.json'));
const pkg = (name) => import(pathToFileURL(require.resolve(name)).href);

// The save is dated by the code that wrote it, since a load may ask when a world was made.
if (opts.root) {
  const written = Date.parse(fixtureGit(root, 'log', '-1', '--format=%cI'));
  const ahead = written - Date.now();
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...a) { super(...(a.length ? a : [Real.now() + ahead])); }
    static now() { return Real.now() + ahead; }
  };
}
// The same dice every time, so the same code writes the same save.
let dice = 7;
Math.random = () => { dice = Math.imul(dice ^ (dice >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0; return ((dice ^ (dice >>> 13)) >>> 0) / 4294967296; };

const { JSDOM } = await pkg('jsdom');
const { window } = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const k of ['document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'Node', 'Element', 'HTMLElement', 'SVGElement', 'Event', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, k, { value: window[k], configurable: true, writable: true });
}
globalThis.window = window;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { createServer } = await pkg('vite');
const { default: react } = await pkg('@vitejs/plugin-react');
const server = await createServer({
  root, configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
// A module by the name it has or had: one that moved to TypeScript is found, one this version lacks is null.
const load = (path) => {
  const found = [path, path.replace(/\.jsx?$/, '.ts'), path.replace(/\.jsx?$/, '.tsx')].find((p) => existsSync(join(root, 'src', p)));
  return found ? server.ssrLoadModule(`/src/${found}`) : null;
};

try {
  const { renderHook, act } = await server.ssrLoadModule('@testing-library/react');
  const three = await server.ssrLoadModule('three');
  await midGame({ load, renderHook, act, three, stand: opts.stand, dragon: opts.dragon });
  const [entry] = JSON.parse(localStorage.getItem('crafty_world_saves'));
  const save = JSON.parse(localStorage.getItem(`crafty_world_save_${entry.id}`));
  const file = join(HERE, `${new Date().toISOString().slice(0, 10)}-${what}.json`);
  // A line for each part, so a diff of two saves reads.
  const lines = (o, deep) => `{\n${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${deep.includes(k) ? lines(v, []) : JSON.stringify(v)}`).join(',\n')}\n}`;
  writeFileSync(file, `${lines(save, ['player_data', 'questState', 'progression', 'game_state'])}\n`);
  console.log(`${file}\n${entry.name}: level ${save.progression.level}, ${save.world_data.blocks.length} blocks, ${save.chests.length} chests`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
}
process.exit(); // the game's own timers would keep the page open
