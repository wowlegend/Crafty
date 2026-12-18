// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import React from 'react';

// A SPELL'S IMPACT MARKS THE GROUND (feedback-grammar plan M6, U7; MASTERPIECE:one-feedback-grammar/c). The pure grammar
// (render/impactGrammar.js) and the REAL pools (render/ImpactPools.jsx) driven through R3F's own reconciler
// (tests/gates/_r3f.jsx): every element throws 6 to 10 debris, the pools hold their caps and recycle the oldest, an idle
// pool hides its mesh (no draw), the debris is seeded (Math.random never called), and the mark lies on the floor under
// the impact, not at the impact's height.
// BLIND SPOT: nothing is drawn; the e2e feedback-grammar spec reads a real cast's pools in the game.

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const G = await import('../../src/render/impactGrammar.js');
const P = await import('../../src/render/ImpactPools.jsx');
const { SPELL_TYPES } = await import('../../src/game/spells.js');

const at = (x, y, z) => ({ x, y, z });
const flat = () => 63;

beforeEach(() => P.resetImpactPools());
afterEach(() => vi.restoreAllMocks());

async function mountPools() {
  const h = await mountR3F(<P.ImpactPools />);
  await h.step(1);
  const [marks, debris] = h.three().scene.children[0].children;
  return { h, marks, debris };
}

describe('the impact grammar', () => {
  it('every spell has a grammar, and its debris count is 6 to 10', () => {
    const spells = Object.keys(SPELL_TYPES);
    expect(spells.length, 'the denominator: the spell roster').toBe(4);
    for (const s of spells) {
      expect(G.IMPACT_GRAMMAR[s], `${s} has no impact grammar`).toBeTruthy();
      const n = G.IMPACT_GRAMMAR[s].debris.count;
      expect(n >= 6 && n <= 10, `${s} throws ${n}`).toBe(true);
    }
  });

  it('the debris is seeded: two impacts in the same order throw the same cubes, and Math.random is never called', () => {
    const spy = vi.spyOn(Math, 'random');
    const read = () => {
      P.resetImpactPools();
      P.spawnImpact(at(0, 64, 0), 'fireball', flat);
      return P.debrisSnapshot();
    };
    const one = read();
    const two = read();
    expect(one.length, 'the denominator: fire\'s cubes').toBe(10);
    expect(two).toEqual(one);
    expect(spy, 'Math.random in an impact').not.toHaveBeenCalled();
  });

  it('the mark lies on the floor under the impact, and an impact high over the ground marks nothing', () => {
    expect(G.markFloorY(flat, 0, 64.2, 0)).toBeCloseTo(63.01, 6);
    expect(G.markFloorY(() => null, 0, 64.2, 0), 'no floor: at the impact').toBeCloseTo(64.21, 6);
    expect(G.markFloorY(flat, 0, 63 + G.MARK_MAX_DROP + 0.5, 0), 'a mid-air hit').toBe(null);
    expect(P.spawnImpact(at(0, 70, 0), 'iceball', flat).mark, 'a mid-air hit spawns no mark').toBe(false);
  });
});

describe('the mounted pools', () => {
  it('an impact shows both meshes, the mark on the floor; past every life both hide (no draw when idle)', async () => {
    const { h, marks, debris } = await mountPools();
    expect([marks.visible, debris.visible], 'idle at mount').toEqual([false, false]);
    P.spawnImpact(at(2, 64.3, -1), 'fireball', flat);
    await h.step(1);
    expect([marks.visible, debris.visible], 'an impact draws its mark and its debris').toEqual([true, true]);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const ys = [];
    for (let i = 0; i < marks.count; i++) {
      marks.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      if (m.elements[0] !== 0) ys.push(p.y);
    }
    expect(ys.length, 'the denominator: a mark and a ring drawn').toBe(2);
    for (const y of ys) expect(y > 63.005 && y < 63.03, `a mark drawn at y ${y}, not on the floor at 63`).toBe(true);
    P.advanceImpactPools(10000);
    await h.step(1);
    expect(P.impactPoolsLive()).toEqual({ marks: 0, debris: 0 });
    expect([marks.visible, debris.visible], 'idle pools draw nothing').toEqual([false, false]);
    await h.unmount();
  });

  it('30 impacts fill each pool to its cap and no further, the newest replacing the oldest', async () => {
    for (let i = 0; i < 30; i++) { P.spawnImpact(at(i, 64, 0), 'fireball', flat); P.advanceImpactPools(1); }
    const live = P.impactPoolsLive();
    expect(live.marks, 'marks').toBe(G.MARK_CAP);
    expect(live.debris, 'debris').toBe(G.DEBRIS_CAP);
    expect(P.markSnapshot().some((s) => s.x === 29), 'the newest impact holds a slot').toBe(true);
    expect(P.markSnapshot().some((s) => s.x === 0), 'the oldest impact was replaced').toBe(false);
  });
});
