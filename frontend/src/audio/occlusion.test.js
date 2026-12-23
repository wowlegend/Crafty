import { describe, it, expect, beforeAll } from 'vitest';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { wallsBetween } from './occlusion.js';

// What muffles a sound: the faces between it and the ear, counted in the game's own physics.
beforeAll(() => RAPIER.init());

const ALONG = { x: 1, y: 0, z: 0 };
const walls = (build, from = { x: 0, y: 0, z: 0 }) => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  build(world);
  world.step();
  return wallsBetween(world, RAPIER, from, ALONG, 10);
};
const box = (x, desc = RAPIER.RigidBodyDesc.fixed()) => (world) => {
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 2, 2), world.createRigidBody(desc.setTranslation(x, 0, 0)));
};
/** A wall a block thick at `x`, as the terrain's mesh has it: two faces and nothing between. */
const shell = (x) => (world) => {
  const v = [x - 0.5, x + 0.5].flatMap((X) => [X, -2, -2, X, 2, -2, X, 2, 2, X, -2, 2]);
  world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(v), new Uint32Array([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6])), world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
};

describe('wallsBetween', () => {
  it('open air is no wall, and one wall is one wall whichever collider it has', () => {
    expect(walls(() => {})).toBe(0);
    expect(walls(shell(5)), 'a wall of the terrain mesh').toBe(2);
    expect(walls(box(5)), 'the same wall as a solid box').toBe(2);
  });

  it('two walls are more than one', () => {
    expect(walls((w) => { box(3)(w); box(7)(w); })).toBe(4);
  });

  it("a sound inside a block is behind that block's one face, not five walls", () => {
    expect(walls(box(0))).toBe(1);
  });

  it('a creature, the player or a tumbling stone in the way is no wall', () => {
    expect(walls(box(5, RAPIER.RigidBodyDesc.kinematicPositionBased()))).toBe(0);
    expect(walls(box(5, RAPIER.RigidBodyDesc.dynamic()))).toBe(0);
  });
});
