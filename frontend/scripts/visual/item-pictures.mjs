// The bag's pictures of everything that is not a weapon: potions, drops, relics, crowns, shields, armour, coins.
//   node scripts/visual/item-pictures.mjs [names,or,all] [--python path] [--quick] [--models dir]
// forge/goods.py builds and paints each model with Blender's Python (python -m pip install bpy scipy pillow), and
// forge/sheet.mjs --icons draws it in the game's own held materials, on nothing, 256 px, into src/ui/arms/<slug>.webp.
// Only the picture ships: the models go to --models, or nowhere. A weapon's picture comes from its shipped model:
//   node scripts/art/forge/sheet.mjs --icons src/ui/arms src/render/models/arm-*.glb
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const app = resolve(import.meta.dirname, '../..');
const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(`--${n}`); return i < 0 ? null : argv.splice(i, 2)[1]; };
const quick = argv.includes('--quick') ? argv.splice(argv.indexOf('--quick'), 1) : [];
const python = opt('python') ?? 'python3';
const keep = opt('models');
const names = argv[0] ?? 'all';
const dir = keep ? resolve(keep) : mkdtempSync(join(tmpdir(), 'goods-'));
mkdirSync(dir, { recursive: true });
const run = (cmd, args) => { const { status, error } = spawnSync(cmd, args, { cwd: app, stdio: 'inherit' }); if (status !== 0) throw error ?? new Error(`${cmd} stopped with ${status}`); };
try {
  run(python, ['scripts/art/forge/goods.py', names, dir, ...quick]);
  const want = names === 'all' ? null : names.split(',');
  const files = readdirSync(dir).filter((f) => f.endsWith('.glb') && (!want || want.includes(f.slice(0, -4)))).map((f) => join(dir, f));
  run('node', ['scripts/art/forge/sheet.mjs', '--icons', 'src/ui/arms', ...files]);
} finally { if (!keep) rmSync(dir, { recursive: true, force: true }); }
