// build.mjs: node scripts/art/ship/build.mjs [out.glb] [--no-ao]. Builds the ship (ship.mjs), bakes how much sky each corner
// sees into its colour, and packs one GLB (pack.mjs).
import { build } from './ship.mjs';
import { bake, pack } from './pack.mjs';

const out = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? new URL('../../../src/ship/models/ship.glb', import.meta.url).pathname;
const parts = build();
if (!process.argv.includes('--no-ao')) bake(parts, { skip: ['glow', 'line'] });
await pack(parts, out, { errOf: () => +(process.env.ERR ?? 0.0055) });
