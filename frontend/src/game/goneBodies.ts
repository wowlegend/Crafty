// goneBodies.ts — a body or a collider that is asked for something after it was taken out of the world.
//
// Rapier answers that with a Rust panic, and a panic leaves its whole set lent out: every step after it throws "recursive use of an object",
// and nothing in the world moves again until the page is loaded anew. It came of one stale reference, read once: a hero who fell on the giant's
// back rose elsewhere, the giant's bodies went, and the picture of the hero asked its shell for a turn (fight/underfoot.ts). Here whatever leaves
// the world lets go of Rapier first, so such a question is an ordinary error, which costs the frame it was asked in and names itself.
//
// Two more ways to the same end: taking a body out twice, and hanging a collider on one that is gone. And `unmap` goes by a handle's place alone: taken out twice, a
// collider would strike whoever has its place since off the list, and the next ray that meets that one answers with no collider.
import { ColliderSet, RigidBody, RigidBodySet, type Collider } from '@dimforge/rapier3d-compat';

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
