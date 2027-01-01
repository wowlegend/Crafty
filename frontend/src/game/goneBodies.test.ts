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

// Without the guard the engine dies in a step within the first three hundred of these, and answers nothing after.
it('a world that is emptied and filled again, as when another is opened over it, goes on', () => {
  let q = 7;
  const r = () => (q = (q * 16807) % 2147483647) / 2147483647, w = new World({ x: 0, y: -20, z: 0 }), all: RAPIER.Collider[] = [];
  const add = () => all.push(w.createCollider(ColliderDesc.cuboid(0.5, 0.5, 0.5).setTranslation(Math.floor(r() * 60) - 29.5, Math.floor(r() * 40) + 0.5, Math.floor(r() * 60) - 29.5)));
  for (let i = 0; i < 12; i++) add();
  for (let k = 0; k < 2000; k++) {
    const n = 1 + Math.floor(r() * 6);
    if (all.length && (r() < 0.5 || all.length > 24)) for (const c of all.splice(Math.floor(r() * all.length), n)) w.removeCollider(c, true);
    else for (let i = n; i--;) add();
    w.step();
  }
  expect(w.timestep).toBeCloseTo(1 / 60);
  expect(w.castRay(new RAPIER.Ray({ x: 0, y: 90, z: 0 }, { x: 0, y: -1, z: 0 }), 1, true)).toBeNull();
});
