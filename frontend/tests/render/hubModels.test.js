// The outpost buildings as the game draws them: each file parsed by three's own GLTFLoader and merged by the game's own
// mergePaintedGeometry, then HubModels drawing each model or, until it loads or when it fails, the block stand-in.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HUB_BUILDINGS } from '../../src/world/hubLayout.js';
import { HUB_PAD } from '../../src/world/homeAnchor.js';
import { mergePaintedGeometry } from '../../src/render/paintedModel.js';

vi.mock('../../src/render/MobToonMaterial', () => ({ MobToonMaterial: () => null }));
const { loadBuildingGeometries, BUILDING_MODEL_URLS } = await import('../../src/render/HubModels.jsx');

const KINDS = [...new Set(HUB_BUILDINGS.map((b) => b.kind))];
function parse(kind) {
  const bytes = readFileSync(resolve(process.cwd(), `src/render/models/building-${kind}.glb`));
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new Promise((resolve, reject) => new GLTFLoader().parse(ab, '', resolve, reject));
}

describe('the building models', () => {
  it('every building in the layout has a model', () => {
    expect(Object.keys(BUILDING_MODEL_URLS).sort()).toEqual([...KINDS].sort());
  });

  it.each(KINDS)('%s is one painted geometry standing on its terrace', async (kind) => {
    const g = mergePaintedGeometry((await parse(kind)).scene);
    expect(g, 'no mesh in the model').not.toBeNull();
    const n = g.getAttribute('position').count;
    expect([g.getAttribute('color').count, g.getAttribute('normal').count]).toEqual([n, n]);
    g.computeBoundingBox();
    const box = g.boundingBox;
    expect(box.min.y, 'it does not stand on the ground').toBeLessThan(0.05);
    expect(box.min.y, 'it is sunk into the ground').toBeGreaterThan(-0.6);
    expect(box.max.y, 'a building lower than a player').toBeGreaterThan(2.5);
    // The terrace stampHub lays is HUB_PAD blocks either side of the anchor; a wall's foot past it would hang over the
    // slope. What is bedded below the ground (the lookout's hay) may lie on that slope.
    const p = g.getAttribute('position');
    let reach = 0;
    for (let i = 0; i < n; i++) if (Math.abs(p.getY(i)) < 0.05) reach = Math.max(reach, Math.abs(p.getX(i)), Math.abs(p.getZ(i)));
    expect(reach, 'it reaches past its terrace').toBeLessThanOrEqual(HUB_PAD + 0.5);
    const c = g.getAttribute('color');
    const tones = new Set();
    for (let i = 0; i < n; i++) tones.add(`${Math.round(c.getX(i) * 20)},${Math.round(c.getY(i) * 20)},${Math.round(c.getZ(i) * 20)}`);
    expect(tones.size, 'painted in one flat colour').toBeGreaterThan(12);
  });

  it('a model that fails to load leaves only its own kind unseen', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const g = await loadBuildingGeometries((url) => (url.includes('stall') ? Promise.reject(new Error('404')) : parse(url.match(/building-(\w+)\.glb/)[1])));
    warn.mockRestore();
    expect(g.stall).toBeNull();
    expect(KINDS.filter((k) => k !== 'stall').every((k) => g[k] instanceof THREE.BufferGeometry)).toBe(true);
  });
});
