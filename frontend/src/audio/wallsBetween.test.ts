import { describe, it, expect, beforeAll } from 'vitest';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { wallsBetween } from './wallsBetween.ts';

/** Against real Rapier: a predicate that throws inside a ray cast is taken for a yes, so a mock would hide the mistake. */
describe('what muffles a sound', () => {
  beforeAll(() => RAPIER.init());
  const EAR = { x: 1, y: 0, z: 0 };
  const box = (world: RAPIER.World, x: number, body: RAPIER.RigidBodyDesc | null, half = 0.25) => {
    const parent = body && world.createRigidBody(body.setTranslation(x, 0, 0));
    const desc = RAPIER.ColliderDesc.cuboid(half, 1, 1);
    if (parent) world.createCollider(desc, parent);
    else world.createCollider(desc.setTranslation(x, 0, 0));
    return parent;
  };
  const walls = (build: (world: RAPIER.World) => RAPIER.RigidBody | null | void) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    const player = build(world) ?? null;
    world.step();
    const n = wallsBetween(RAPIER, world, { x: 0, y: 0, z: 0 }, EAR, 20, player);
    world.free();
    return n;
  };

  it('a wall counts going in and coming out, with a body of its own or none, however thick; the open counts nothing', () => {
    expect(walls(() => {})).toBe(0);
    expect(walls((w) => { box(w, 4, null); })).toBe(2);
    expect(walls((w) => { box(w, 6, null, 3); })).toBe(2);
    expect(walls((w) => { box(w, 4, null); box(w, 8, RAPIER.RigidBodyDesc.fixed()); })).toBe(4);
  });

  it('rubble in the air is no wall, and neither is the player', () => {
    expect(walls((w) => { for (const x of [2, 3, 4]) box(w, x, RAPIER.RigidBodyDesc.dynamic(), 0.12); })).toBe(0);
    expect(walls((w) => box(w, 6, RAPIER.RigidBodyDesc.kinematicPositionBased()))).toBe(0);
  });

  it('stops counting where the sound can get no duller', () => {
    expect(walls((w) => { for (let x = 2; x < 18; x += 2) box(w, x, null); })).toBe(5);
  });
});
