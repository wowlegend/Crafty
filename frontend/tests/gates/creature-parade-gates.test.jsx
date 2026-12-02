// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';

/**
 * THE TITLE SCREEN'S CREATURE PARADE (render/CreatureParade.jsx), mounted through R3F's own reconciler
 * (tests/gates/_r3f.jsx) and stepped: each bound creature walks, legendaries first, on the plinth's back arc behind the
 * hero, turned the way it walks, at the title's scale. The path itself is render/creatureParade.test.js's.
 * BLIND SPOT: nothing is drawn; how the walkers read beside the hero is the lookbook's.
 */
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { CreatureParade } = await import('../../src/render/CreatureParade.jsx');
const { PARADE_R } = await import('../../src/render/creatureParade.js');

let r = null;
afterEach(async () => { if (r) await r.unmount(); r = null; });

/** The walkers: the parade's direct child groups, each holding one creature body. */
const walkersOf = (scene) => scene.children[0].children;

describe('the bound creatures on the title screen', () => {
  it('walks each one, the legendary first, on the back arc of the plinth, turning the way it goes', async () => {
    r = await mountR3F(<CreatureParade bound={['coilet', 'orrery', 'rimelet']} />);
    const walkers = walkersOf(r.three().scene);
    expect(walkers.length, 'not one walker a bound creature').toBe(3);
    const meshes = walkers.map((w) => { let n = 0; w.traverse((o) => { if (o.isMesh) n += 1; }); return n; });
    expect(meshes.filter((n) => n === 0), 'a walker has no body').toEqual([]);
    expect(meshes[0], 'the legendary did not walk first (the Orrery has its rings)').toBeGreaterThan(meshes[1]);

    const start = walkers.map((w) => w.position.clone());
    await r.step(240, 1 / 60);
    for (const w of walkers) {
      expect(Math.hypot(w.position.x, w.position.z)).toBeCloseTo(PARADE_R, 6);
      expect(w.position.z, 'a walker came in front of the hero').toBeLessThan(0);
    }
    expect(walkers.filter((w, i) => w.position.distanceTo(start[i]) < 0.05).length, 'a walker stood still for four seconds').toBe(0);
    const before = walkers.map((w) => w.position.clone());
    await r.step(1, 1 / 60);
    const heading = walkers.map((w, i) => Math.atan2(w.position.x - before[i].x, w.position.z - before[i].z));
    walkers.forEach((w, i) => {
      const off = Math.abs(Math.atan2(Math.sin(heading[i] - w.rotation.y), Math.cos(heading[i] - w.rotation.y)));
      expect(off, `walker ${i} does not face the way it walks`).toBeLessThan(0.3);
    });
    const size = new THREE.Box3().setFromObject(walkers[0]).getSize(new THREE.Vector3());
    expect(Math.max(size.x, size.y, size.z), 'the legendary walks at world size beside the hero').toBeLessThan(2.2);
  });

  it('walks nobody for a world that has bound nothing', async () => {
    r = await mountR3F(<CreatureParade bound={[]} />);
    expect(walkersOf(r.three().scene)).toEqual([]);
  });
});
