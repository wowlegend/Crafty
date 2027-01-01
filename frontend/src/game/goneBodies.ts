// goneBodies.ts — a body or a collider that is asked for something after it was taken out of the world.
//
// Rapier answers that with a Rust panic, and a panic leaves its whole set lent out: every step after it throws "recursive use of an object",
// and nothing in the world moves again until the page is loaded anew. It came of one stale reference, read once: a hero who fell on the giant's
// back rose elsewhere, the giant's bodies went, and the picture of the hero asked its shell for a turn (fight/underfoot.ts). Here whatever leaves
// the world lets go of Rapier first, so such a question is an ordinary error, which costs the frame it was asked in and names itself.
//
// Two more ways to the same end: taking a body out twice, and hanging a collider on one that is gone. And `unmap` goes by a handle's place alone: taken out twice, a
// collider would strike whoever has its place since off the list, and the next ray that meets that one answers with no collider.
import { ColliderSet, RigidBody, RigidBodySet, World, type Collider } from '@dimforge/rapier3d-compat';

const raw = new Proxy({}, { get: (_, asked) => (asked === 'contains' ? () => false : () => { throw new Error(`a body or a collider that was taken out of the world was asked for ${String(asked)}`); }) });

const { remove } = RigidBodySet.prototype, { unmap, createCollider } = ColliderSet.prototype, { collider } = RigidBody.prototype;

RigidBodySet.prototype.remove = function (handle, ...rest) {
  const body = this.get(handle);
  if (body?.handle !== handle) return;
  remove.call(this, handle, ...rest);
  Object.assign(body, { rawSet: raw });
};
ColliderSet.prototype.unmap = function (handle) {
  const c: Collider | null = this.get(handle);
  if (c?.handle !== handle) return;
  unmap.call(this, handle);
  Object.assign(c, { colliderSet: { raw } });
};
ColliderSet.prototype.createCollider = function (bodies, desc, parent) {
  if (parent !== undefined && bodies.get(parent)?.handle !== parent) throw new Error('a collider was made on a body that was taken out of the world');
  return createCollider.call(this, bodies, desc, parent);
};
/** Null where a body has no such collider, as everyone who asks takes it to be. */
RigidBody.prototype.collider = function (i) { return i < this.numColliders() ? collider.call(this, i) : null!; };

// And a third, which froze a world for good as another was opened over it: where most of what a world holds is taken out between two steps, the tree Rapier 0.19
// keeps of it is left broken, and a later step dies in it ("unreachable"). Seen on 31 Dec 2026 and had again at will: a storm of colliders put in and taken out fell
// over within two worlds, and with a step of no time after each fifth part 1,678 worlds held. Rapier 0.20 has it mended, and its character controller walks up to a fifth short.
/** How much of a world may go before its tree is put in order. */
const PART = 0.2;
const went = new WeakMap<World, number>(), { step, removeCollider, removeRigidBody } = World.prototype;
function gone(world: World, n: number) {
  const all = (went.get(world) ?? 0) + n;
  went.set(world, all);
  if (all < Math.max(1, world.colliders.len() * PART)) return;
  const { timestep } = world;
  world.timestep = 0;
  try { world.step(); } finally { world.timestep = timestep; }
}
World.prototype.step = function (...how) { went.set(this, 0); step.apply(this, how); };
World.prototype.removeCollider = function (c, wake) { removeCollider.call(this, c, wake); gone(this, 1); };
World.prototype.removeRigidBody = function (body) { const n = body.isValid() ? body.numColliders() : 0; removeRigidBody.call(this, body); if (n) gone(this, n); };
