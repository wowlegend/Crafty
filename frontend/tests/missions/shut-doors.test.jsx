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
const { shoveAgainstWalls } = await import('../../src/game/shove.ts');
const { siteYaw, toWorld } = await import('../../src/missions/sites.js');
const { DOORS, PAST } = await import('../../src/missions/mirror/plan.js');
const { GATE } = await import('../../src/missions/bell/plan.js');
const { Solids } = await import('../../src/missions/tower/scene.tsx');
const plan = await import('../../src/missions/tower/plan.ts');
const { createGroundIndex } = await import('../../src/world/groundIndex.js');
const { useGameStore } = await import('../../src/store/useGameStore');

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
        return [Math.hypot(shoved.x - b.x, shoved.z - b.z) < 0.5, blowLands(ground.floorAt, a, G, b, G)];
      };
      scene = await mountR3F(door);
      for (const along of [-1.1, 0.1, 1.1]) expect(passes(along), `turn ${turn}, shut, ${along} along it`).toEqual([false, false]);
      expect(passes(3.2), `turn ${turn}, past its end`).toEqual([true, true]);
      await scene.unmount();
      scene = null;
      expect(passes(0.1), `turn ${turn}, open`).toEqual([true, true]);
    }
  });
}

it('the bars over the tower\'s hatches bear whoever is on them, level with the floor, whichever way up it is and however it is turned', async () => {
  useGameStore.setState({ missions: { tower: {} } });
  for (let turn = 0; turn < 4; turn++) {
    const site = { x: 40, z: -30, turn }, ground = createGroundIndex();
    GameMethods.placedCells = createPlacedCellColliders({}, {}, createEditSeq(), ground);
    // The stone round each hatch and under it, as the land has it: the shaft goes down through the slab, and on to the next floor.
    const floors = plan.COPIES.flatMap((copy) => ['library', 'works'].map((name) => {
      const { x, z, n } = plan.HATCHES[name], under = copy === 'up' ? 1 : -1, face = under > 0 ? n[0] : n[1];
      for (let i = x[0] - 2; i < x[1] + 2; i++) for (let k = z[0] - 2; k < z[1] + 2; k++) for (let d = 0; d < 14; d++) {
        const own = { x: i + 0.5, n: face + under * (d + 0.5), z: k + 0.5 };
        if (!plan.stoneIn(copy, own)) continue;
        const c = plan.toCopy(copy, own), w = toWorld(site, c.x, c.z);
        ground.addCell(Math.floor(w.x), G + Math.floor(c.h), Math.floor(w.z));
      }
      const c = plan.toCopy(copy, { x: x[0] + 1.3, n: face, z: z[0] + 1.6 }), w = toWorld(site, c.x, c.z);
      return { name: `${name}, ${copy}, turn ${turn}`, falls: () => G + c.h - ground.floorAt(w.x, w.z, G + c.h) };
    }));
    for (const { name, falls } of floors) expect(falls(), `${name}, open`).toBeGreaterThan(5);
    let barred = true;
    scene = await mountR3F(<group position={[site.x, G, site.z]} rotation={[0, siteYaw(site), 0]}><Solids run={{ shut: () => barred }} /></group>);
    await scene.step(2);
    for (const { name, falls } of floors) expect(falls(), `${name}, shut`).toBe(0);
    barred = false;
    await scene.step(2);
    for (const { name, falls } of floors) if (name.startsWith('works')) expect(falls(), `${name}, open again`).toBeGreaterThan(5);
    await scene.unmount();
    scene = null;
  }
});
