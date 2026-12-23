// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import React from 'react';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// drei's real Outlines, imported through the ESM fiber above (the form-gauntlet gate's mapping), so the hull is drei's own.
vi.mock('@react-three/drei', async () => ({ Outlines: (await import('@react-three/drei/core/Outlines.js')).Outlines }));
const { mountR3F } = await import('./_r3f.jsx');
const { EnhancedSpellProjectile } = await import('../../src/render/spellVfx.jsx');

// MAGIC READS AS A SOLID CORE. A projectile's silhouette is solid (normal blending, depth written) under at most one
// additive glow shell and its trail, so it neither washes pale against a bright sky nor paints through walls; and like
// everything else in the world it wears no black line. Driven on the MOUNTED projectile (tests/gates/_r3f.jsx).

const ELEMENTS = ['fireball', 'iceball', 'lightning', 'arcane'];

async function layers(type) {
  const projectile = { id: 1, type, size: 1, position: new THREE.Vector3(0, 60, 0), velocity: new THREE.Vector3(0, 0, -20) };
  const h = await mountR3F(<EnhancedSpellProjectile projectile={projectile} />);
  await h.step(2);
  const out = { meshes: 0, noDepthTest: 0, additive: 0, solid: 0, hulls: 0 };
  h.three().scene.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const m = o.material;
    if (m.uniforms?.thickness) { out.hulls += 1; return; } // a drei <Outlines> hull
    out.meshes += 1;
    if (m.depthTest === false) out.noDepthTest += 1;
    if (m.blending === THREE.AdditiveBlending) out.additive += 1;
    if (m.blending === THREE.NormalBlending && m.depthWrite && !m.transparent) {
      out.solid += 1;
    }
  });
  await h.unmount();
  return out;
}

describe('a spell is a solid core, one glow and its trail', () => {
  for (const type of ELEMENTS) {
    it(`${type}: a solid core; no layer drawn through walls; at most one additive shell beside the trail`, async () => {
      const l = await layers(type);
      expect(l.meshes, `the denominator: the mounted ${type} drew meshes`).toBeGreaterThanOrEqual(2);
      expect(l.noDepthTest, `${type}: layers with depthTest off ${JSON.stringify(l)}`).toBe(0);
      expect(l.additive, `${type}: additive layers (the glow shell and the trail) ${JSON.stringify(l)}`).toBeLessThanOrEqual(2);
      expect(l.solid, `${type}: a solid core ${JSON.stringify(l)}`).toBeGreaterThanOrEqual(1);
      expect(l.hulls, `${type}: no black line`).toBe(0);
    });
  }
});
