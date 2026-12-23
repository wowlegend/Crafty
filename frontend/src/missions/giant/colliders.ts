// colliders.ts — what of the giant stops a player and carries them: its shell with all that stands on it, one body that
// moves (game/movingGround.ts), the claw while it lies in the sand, and the legs while their feet are down.
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Collider, ColliderDesc as Desc, RigidBody, World } from '@dimforge/rapier3d-compat';
import { addCarrier } from '../../game/movingGround.ts';
import { addHolds } from '../../travel/climb.ts';
import { BARNACLES, CRYSTALS, footOf } from './plan.ts';
import { CREATURE_GROUPS } from '../../world/structureColliders.ts';
import { crownPlug, shellMesh, vineHolds } from './shell.ts';
import { SOLIDS } from './solids.ts';
import type { LimbName } from './body.ts';
import type { Rig } from './rig.ts';

type Rapier = typeof import('@dimforge/rapier3d-compat');
export interface Place { x: number; y: number; z: number }
export interface Colliders {
  shell: RigidBody;
  /** Take up the rig's pose, `at` the arena's middle in the world. */
  write(rig: Rig, at: Place, state: { arms: readonly [boolean, boolean]; legs: boolean; crystal: number; crowned: boolean }): void;
  /** Move everything there at once, with nobody carried. */
  jump(): void;
  remove(): void;
}
/** Each segment of a claw's arm as a box: half its thickness, half its length, half its breadth, and how far along its middle is. */
const ARM_BOXES: ReadonlyArray<readonly [string, number, number, number, number]> = [['upper', 2.1, 6.0, 2.1, 5.2], ['fore', 2.5, 6.6, 2.4, 6.2], ['claw', 1.9, 6.6, 3.0, 6.0]];
const LEG_R = 1.25;

export function makeColliders(world: World, rapier: Rapier, step: (dt: number) => void): Colliders {
  const { ColliderDesc, RigidBodyDesc } = rapier;
  const fixed = () => world.createRigidBody(RigidBodyDesc.fixed());
  const solid = (d: Desc, body: RigidBody) => world.createCollider(d.setCollisionGroups(CREATURE_GROUPS), body);
  const shell = fixed();
  const mesh = shellMesh(true);
  solid(ColliderDesc.trimesh(mesh.vertices, mesh.indices), shell); // first, at the body's own origin: the ride reads its pose
  const plug = solid(ColliderDesc.convexHull(crownPlug())!, shell);
  const post = (r: number, h: number, p: Place) => solid(ColliderDesc.cylinder(h / 2, r).setTranslation(p.x, p.y + h / 2, p.z), shell);
  for (const s of SOLIDS) post(s.kind === 'palm' ? s.r : s.r * 0.82, s.kind === 'palm' ? s.h * 0.8 : s.h * 0.9, s);
  for (const b of BARNACLES) post(0.75, 1.0, footOf(b));
  const crystals: Collider[] = [...CRYSTALS.map((c) => post(c.wide * 0.8, c.h, footOf(c))), post(1.3, 5, { x: 0, y: 16.3, z: 0 })];
  const arms = [0, 1].map((i) => {
    const parts = ARM_BOXES.map(([name, a, l, b, y]) => { const body = fixed(); return { name: `arm${i}_${name}` as LimbName, body, c: solid(ColliderDesc.cuboid(a, l, b).setTranslation(0, y, 0), body) }; });
    for (const p of parts) p.c.setEnabled(false);
    return parts;
  });
  const legs = [0, 1, 2, 3, 4, 5].map((i) => { const body = fixed(); const c = solid(ColliderDesc.capsule(7, LEG_R).setTranslation(0, 9.5, 0), body); c.setEnabled(false); return { name: `leg${i}_lower` as LimbName, body, c }; });
  const offs = [addCarrier(shell, step), addHolds(vineHolds(shell))];
  const bodies = [shell, ...arms.flat().map((p) => p.body), ...legs.map((l) => l.body)];

  const m = new Matrix4(), base = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3();
  const pose = (body: RigidBody, of: Matrix4) => { of.decompose(p, q, s); body.setTranslation(p, true); body.setRotation(q, true); };
  const turnOn = (c: Collider, on: boolean) => { if (c.isEnabled() !== on) c.setEnabled(on); };
  return {
    shell,
    write(rig, at, state) {
      base.makeTranslation(at.x, at.y, at.z).multiply(rig.body);
      pose(shell, base);
      arms.forEach((parts, i) => { for (const a of parts) { if (state.arms[i]) pose(a.body, m.multiplyMatrices(base, rig.limbs[a.name])); turnOn(a.c, state.arms[i]!); } });
      legs.forEach((l, i) => { const down = state.legs && rig.feet[i]!.t >= 1; if (down) pose(l.body, m.multiplyMatrices(base, rig.limbs[l.name])); turnOn(l.c, down); });
      crystals.forEach((c, i) => turnOn(c, i >= state.crystal && !(i === 3 && state.crowned)));
      turnOn(plug, !state.crowned);
    },
    jump() { world.propagateModifiedBodyPositionsToColliders(); },
    remove() { for (const off of offs) off(); for (const b of bodies) if (b.isValid()) world.removeRigidBody(b); },
  };
}
