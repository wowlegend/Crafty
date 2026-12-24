// What was taken out of the world is no longer asked in Rust: one such question froze every body in the game until the page was loaded anew.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it } from 'vitest';
import './goneBodies.ts';

beforeAll(async () => { await RAPIER.init(); });
const { ColliderDesc, RigidBodyDesc, World } = RAPIER;

function world() {
  const w = new World({ x: 0, y: -10, z: 0 }), falls = w.createRigidBody(RigidBodyDesc.dynamic().setTranslation(0, 50, 0));
  w.createCollider(ColliderDesc.ball(1), falls);
  const shell = w.createRigidBody(RigidBodyDesc.fixed()), plate = w.createCollider(ColliderDesc.cuboid(5, 1, 5), shell);
  w.step();
  /** Whether the world still goes on: a body in the air comes down. */
  const goesOn = () => { const { y } = falls.translation(); w.step(); w.step(); return falls.translation().y < y; };
  return { w, shell, plate, falls, goesOn };
}

it.each<[string, (o: ReturnType<typeof world>) => unknown]>([
  ['a body asked where it is', ({ shell }) => shell.rotation()],
  ['the collider that went with it', ({ plate }) => plate.translation()],
  ['a collider hung on it', ({ w, shell }) => w.createCollider(ColliderDesc.ball(1), shell)],
])('%s after it was taken out is an error of one frame, and the world goes on', (_, ask) => {
  const o = world();
  o.w.removeRigidBody(o.shell);
  expect([o.shell.isValid(), o.plate.isValid()]).toEqual([false, false]);
  expect(() => ask(o)).toThrow(/taken out of the world/);
  expect(o.goesOn()).toBe(true);
});

it('taken out twice, a body or a collider strikes nobody off who has its place since', () => {
  const { w, shell, plate, goesOn } = world();
  w.removeRigidBody(shell);
  const next = w.createRigidBody(RigidBodyDesc.fixed()), wall = w.createCollider(ColliderDesc.cuboid(1, 1, 1), next);
  w.removeRigidBody(shell); w.removeCollider(plate, false);
  expect([next.isValid(), wall.isValid(), w.getCollider(wall.handle) === wall, w.getRigidBody(next.handle) === next]).toEqual([true, true, true, true]);
  expect(goesOn()).toBe(true);
});

it('a body with no collider answers null for its first', () => {
  const { w, goesOn } = world();
  expect(w.createRigidBody(RigidBodyDesc.fixed()).collider(0)).toBeNull();
  expect(goesOn()).toBe(true);
});
