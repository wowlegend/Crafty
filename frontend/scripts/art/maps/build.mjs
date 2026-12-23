// build.mjs: node scripts/art/maps/build.mjs [isles|cove] [--no-ao]. Everything wooden, iron and gold that the Three Maps mission stands in the
// world, written with the ship's kit so that it wears her sheet and her material: isles.glb (the wreck, the chests, the bottle,
// the fires, the gate) and cove.glb (the tavern).
import { bake, pack } from '../ship/pack.mjs';

const args = process.argv.slice(2), only = args.find((a) => !a.startsWith('--')), quick = args.includes('--no-ao');
const file = (n) => new URL(`../../../src/missions/maps/props/models/${n}.glb`, import.meta.url).pathname;
const parts = (o) => Object.fromEntries(Object.entries(o).map(([k, mesh]) => [k, { mesh, at: [0, 0, 0] }]));

if (only !== 'cove') {
  const { wreck } = await import('./wreck.mjs');
  const { small } = await import('./small.mjs');
  const { jaw } = await import('./jaw.mjs');
  const p = parts({ ...wreck(), ...small(), ...jaw() });
  if (!quick) bake(p, { cast: (n) => (n === 'wreck-patch' ? ['wreck', n] : n.endsWith('-gold') ? [n.slice(0, -5), n] : [n]), floor: (n) => (n.startsWith('wreck') ? -0.3 : /-lid|gold|coals|coin|stopper|jaw/.test(n) ? null : -0.01), skip: ['coals', 'coin'] });
  await pack(p, file('isles'), { errOf: (n) => (n.startsWith('wreck') ? 0.036 : n.startsWith('jaw') ? 0.025 : 0.006), uvs: (n) => !n.startsWith('jaw'), STEP: 0.0012, light: true });
}
if (only !== 'isles') {
  const { tavern } = await import('./tavern.mjs');
  const p = parts(tavern());
  if (!quick) bake(p, { cast: () => ['tavern', 'tavern-stone'], floor: () => -0.01, skip: ['tavern-glow'] });
  await pack(p, file('cove'), { errOf: (n) => (n === 'tavern-stone' ? 0.045 : 0.02), uvs: (n) => n !== 'tavern-stone', STEP: 0.002, light: true });
}
