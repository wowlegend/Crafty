// @vitest-environment jsdom
// A mission's shut door in the land's index: the component its scene mounts, in the scene's own frame, against the ground
// everything but the player walks by.
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { G, builtLand } from '../_support/builtLand.js';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/rapier', () => ({ RigidBody: ({ children }) => children, CuboidCollider: () => null }));
const { mountR3F } = await import('../gates/_r3f.jsx');
const { ShutDoor } = await import('../../src/missions/ShutDoor.tsx');
const { GameMethods } = await import('../../src/GameMethods');
const { createPlacedCellColliders, createEditSeq } = await import('../../src/world/placedCellColliders.js');
const { blowLands } = await import('../../src/combat/blowPath.ts');
const { projectileGrounded } = await import('../../src/game/projectilePhysics.js');
const { shoveAgainstWalls } = await import('../../src/game/captureRest.js');
const { siteYaw, toWorld } = await import('../../src/missions/sites.js');
const { DOORS, PAST } = await import('../../src/missions/mirror/plan.js');
const { GATE } = await import('../../src/missions/bell/plan.js');

let scene = null;
afterEach(async () => { await scene?.unmount(); scene = null; delete GameMethods.placedCells; });

const doors = {
  'the bell\'s gate': { at: { x: (GATE.x[0] + GATE.x[1]) / 2, z: GATE.z }, across: 'x', half: [1.55, GATE.h[1] / 2, 0.25] },
  'a mirror door': { ...DOORS.first.door, half: [1.55, 2, 0.25] },
  'one across the other way': { ...DOORS.hand.door, half: [1.55, 2, 0.25] },
  'the keeper\'s': { ...PAST, half: [1.55, 2, 0.25] },
};
for (const [name, { at, across, half }] of Object.entries(doors)) {
  it(`${name} stops a monster, a shove, a blow and a spell in every turn of its site, until it opens`, async () => {
    for (let turn = 0; turn < 4; turn++) {
      const here = toWorld({ x: 0, z: 0, turn }, at.x, at.z);
      const site = { x: -Math.floor(here.x), z: -Math.floor(here.z), turn };
      const ground = builtLand();
      GameMethods.placedCells = createPlacedCellColliders({}, {}, createEditSeq(), ground);
      const door = (
        <group position={[site.x, G, site.z]} rotation={[0, siteYaw(site), 0]}>
          <group position={[at.x, 0, at.z]} rotation={[0, across === 'z' ? Math.PI / 2 : 0, 0]}><ShutDoor half={half} at={[0, half[1], 0]} /></group>
        </group>
      );
      /** A point `out` metres before the door (or behind it) and `along` its slab. */
      const by = (out, along) => { const w = across === 'z' ? toWorld(site, at.x + out, at.z + along) : toWorld(site, at.x + along, at.z + out); return { x: w.x, y: G + 0.5, z: w.z }; };
      const passes = (along) => {
        const a = by(1.6, along), b = by(-1.6, along), shoved = { ...a };
        shoveAgainstWalls(shoved, b.x, b.z, ground.floorAt);
        const mid = by(0, along);
        return [Math.hypot(shoved.x - b.x, shoved.z - b.z) < 0.5, blowLands(ground.floorAt, a, G, b, G), !projectileGrounded({ ...mid, y: G + 2 }, ground.floorAt, ground.topAt)];
      };
      scene = await mountR3F(door);
      for (const along of [-1.1, 0.1, 1.1]) expect(passes(along), `turn ${turn}, shut, ${along} along it`).toEqual([false, false, false]);
      expect(passes(3.2), `turn ${turn}, past its end`).toEqual([true, true, true]);
      await scene.unmount();
      scene = null;
      expect(passes(0.1), `turn ${turn}, open`).toEqual([true, true, true]);
    }
  });
}
