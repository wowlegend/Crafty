// The village as the game draws it: each model file parsed by the game's own loader and set out by villageGeometry.js.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { HUB_BUILDINGS } from '../../src/world/hubLayout.js';
import { HUB_PROPS, HUB_WALLS } from '../../src/world/hubDressing.js';
import { HUB_PAD } from '../../src/world/homeAnchor.js';
import { loadPlace, placeLoader } from '../../src/render/placeModels.js';
import { buildVillage } from '../../src/render/villageGeometry.js';

vi.mock('@react-three/rapier', () => ({ useRapier: () => ({}) }));
const { loadVillageModels, BUILDING_MODEL_URLS } = await import('../../src/render/HubModels.jsx');

const read = (url) => loadPlace(url, () => {
  const b = readFileSync(resolve(process.cwd(), `src/render/models/${url.match(/building-\w+\.glb/)[0]}`));
  return placeLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
});

let models;
beforeAll(async () => { models = await loadVillageModels(read); }, 60000);

describe('the village models', () => {
  it('there is a model for everything the layout stands up', () => {
    for (const { kind } of [...HUB_BUILDINGS, ...HUB_PROPS, { kind: 'hearth' }, { kind: 'plaza' }, { kind: 'terrace' }]) expect(models[kind]?.near, kind).toBeTruthy();
  });

  it.each(HUB_BUILDINGS.map((b) => b.kind))('%s stands on its terrace, taller than a player, with walls where it looks solid', (kind) => {
    const g = models[kind].near;
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    expect(max.y).toBeGreaterThan(2.5);
    expect(min.y, 'its foot hangs over the terrace').toBeLessThan(0.05);
    for (const w of HUB_WALLS[kind]) {
      const [x, y, z] = w.at, [hx, hy, hz] = w.half;
      expect(x - hx, `${kind}: a wall stands in open air`).toBeGreaterThan(min.x - 0.3);
      expect(x + hx).toBeLessThan(max.x + 0.3);
      expect(z - hz).toBeGreaterThan(min.z - 0.3);
      expect(z + hz).toBeLessThan(max.z + 0.3);
      expect(y + hy).toBeLessThan(max.y + 0.1);
    }
    // Its walls at a body's height stay on the stone cut for it; eaves and porches may hang over.
    const p = g.getAttribute('position');
    let out = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.8 && p.getY(i) < 1.6 && Math.hypot(p.getX(i), p.getZ(i)) > (HUB_PAD + 0.5) * Math.SQRT2 + 1.2) out++; // the lodge's porch posts stand a step past it, on level ground
    expect(out, 'walls past the terrace').toBe(0);
  });

  it('a model that fails leaves only its own place empty', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const some = await loadVillageModels((url) => (url.includes('stall') ? Promise.reject(new Error('404')) : read(url)));
    warn.mockRestore();
    expect(some.stall).toBeUndefined();
    const v = buildVillage(some, () => 50, 52);
    expect(v.near.index.count).toBeGreaterThan(100000);
  });

  it('keeps the village within its triangles, and paints lamplight on it', () => {
    const v = buildVillage(models, () => 50, 52);
    const tris = (v.near.index.count + v.floor.index.count) / 3;
    expect(tris).toBeLessThan(190000);
    expect(v.far.index.count / 3).toBeLessThan(13000);
    expect(Math.max(...v.floor.getAttribute('lamp').array.filter((_, i) => i % 2 === 0)), 'no lantern lights the paving').toBeGreaterThan(0.2);
    expect(Object.keys(BUILDING_MODEL_URLS).length).toBe(12); // the chest has its own file
  });
});
