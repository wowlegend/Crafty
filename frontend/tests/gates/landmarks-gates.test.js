import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '../../src');
const read = (rel) => readFileSync(resolve(SRC, rel), 'utf8');
import { seedClimate } from '../../src/world/climate.js';
import { landmarkAt } from '../../src/world/shrines.js';
import { landmarksInSight } from '../../src/world/landmarkField.js';
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('Landmark gate (World-M6)', () => {
  const t = strip(read('world/Terrain.jsx'));
  const field = strip(read('world/LandmarkField.jsx'));
  it('LandmarkField is mounted and draws exactly the landmarks landmarkAt holds, the finder\'s own rule (landmark-one-predicate-gates)', () => {
    expect(t).toMatch(/<LandmarkField \/>/);
    seedClimate(12345);
    let checked = 0;
    for (const [x, z] of [[0, 0], [1500, -1500], [-3000, 2000]]) {
      for (const m of landmarksInSight(x, z)) {
        if (m.kind === 'monolith') continue;
        const [cx, cz] = m.key.split('_').map(Number);
        const site = landmarkAt(cx, cz);
        expect(site, `drawn landmark ${m.key} is not one landmarkAt holds`).toBeTruthy();
        expect([m.x, m.z, m.baseY, m.kind]).toEqual([site.worldX, site.worldZ, site.surfaceY, site.type === 0 ? 'shrine' : 'arch']);
        checked++;
      }
    }
    expect(checked, 'SETUP: landmarks in sight').toBeGreaterThan(60);
  });
  it('placement is deterministic (no Math.random)', () => {
    expect(strip(read('world/landmarks.js'))).not.toMatch(/Math\.random/); // strip: the comment says "NEVER Math.random"
    expect(strip(read('world/landmarkField.js'))).not.toMatch(/Math\.random/);
  });
  it('the tall stone casts no shadow (it would clip the shadow camera); the lights are capture-null (tests/world/landmark-field.test.js)', () => {
    expect(field).toMatch(/castShadow=\{false\} receiveShadow/);
  });
});
