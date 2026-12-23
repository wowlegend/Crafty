// debrisPool.js — the cubes a broken block bursts into (world/BlockParticleSystem.jsx): each a Rapier body that exists
// only while its cube is alive. A standing pool of parked bodies costs every step though it sleeps, because
// @react-three/rapier 2.2 copies the pose of every body in the world before each step, and a <RigidBody> is three scene
// objects for the renderer to walk.
import * as THREE from 'three';
import type { RapierContext } from '@react-three/rapier';
import type { Point } from '../types/place.ts';

type World = RapierContext['world'];
type Body = ReturnType<World['createRigidBody']>;

export const DEBRIS_CAP = 200;
export const DEBRIS_PER_BLOCK = 8;
export const DEBRIS_LIFE_SEC = 2;
export const DEBRIS_SIZE = 0.25;
const STEP_SEC = 1 / 60; // <Physics>'s fixed step
const POSE = 7; // x, y, z and a quaternion

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _to = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _one = new THREE.Vector3(1, 1, 1);
const _gone = new THREE.Matrix4().makeScale(0, 0, 0);

/** The pool over one physics world. `rand` is Math.random, or a test's. */
export function createDebrisPool(world: World, rapier: RapierContext['rapier'], rand = Math.random) {
  const bodies: (Body | null)[] = new Array(DEBRIS_CAP).fill(null);
  const ages = new Float32Array(DEBRIS_CAP);
  const before = new Float32Array(DEBRIS_CAP * POSE); // every cube's pose at the step before the last one, and at it
  const after = new Float32Array(DEBRIS_CAP * POSE);
  let next = 0; // the slot the next cube takes: the oldest cube's, once all are alive
  let used = 0; // slots below this have held a cube since the pool was last empty: the instances to draw
  let live = 0;
  let sinceStep = 0;

  const readPose = (body: Body, i: number) => {
    const t = body.translation(), r = body.rotation(), o = i * POSE;
    after[o] = t.x; after[o + 1] = t.y; after[o + 2] = t.z;
    after[o + 3] = r.x; after[o + 4] = r.y; after[o + 5] = r.z; after[o + 6] = r.w;
  };
  const drop = (body: Body, i: number) => {
    // Its collider goes with it. Where <Physics> unmounted first, the world and the body are gone already.
    if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
    bodies[i] = null;
    live -= 1;
  };

  return {
    live: () => live,
    used: () => used,

    /** Burst the block whose lowest corner is (x, y, z). `onSlot(i)` hears each slot taken, to colour its instance. */
    burst({ x, y, z }: Point, onSlot?: (i: number) => void) {
      for (let n = 0; n < DEBRIS_PER_BLOCK; n++) {
        const i = next;
        next = (next + 1) % DEBRIS_CAP;
        const old = bodies[i];
        if (old) drop(old, i);
        const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic()
          .setTranslation(x + 0.5 + (rand() - 0.5) * 0.5, y + 0.5 + (rand() - 0.5) * 0.5, z + 0.5 + (rand() - 0.5) * 0.5)
          .setLinvel((rand() - 0.5) * 4, rand() * 4 + 2, (rand() - 0.5) * 4)
          .setAngvel({ x: rand() * 10 - 5, y: rand() * 10 - 5, z: rand() * 10 - 5 }));
        world.createCollider(rapier.ColliderDesc.cuboid(DEBRIS_SIZE / 2, DEBRIS_SIZE / 2, DEBRIS_SIZE / 2)
          .setMass(0.1).setRestitution(0.5).setFriction(0.8), body);
        bodies[i] = body;
        ages[i] = 0;
        live += 1;
        used = Math.max(used, i + 1);
        readPose(body, i);
        before.set(after.subarray(i * POSE, (i + 1) * POSE), i * POSE);
        onSlot?.(i);
      }
    },

    /** After each physics step: keep the last two poses, which `draw` moves between on a display faster than the step. */
    stepped() {
      sinceStep = Math.max(0, sinceStep - STEP_SEC);
      if (live === 0) return;
      before.set(after);
      for (let i = 0; i < used; i++) { const body = bodies[i]; if (body) readPose(body, i); }
    },

    /** Age every cube by `delta` seconds and write the drawn instances' matrices; a dead cube's body leaves the world. */
    draw(mesh: THREE.InstancedMesh, delta: number) {
      sinceStep = Math.min(STEP_SEC, sinceStep + delta);
      if (live === 0) return;
      const t = sinceStep / STEP_SEC;
      for (let i = 0; i < used; i++) {
        const body = bodies[i];
        if (!body) continue;
        ages[i] += delta;
        if (ages[i] >= DEBRIS_LIFE_SEC) {
          drop(body, i);
          mesh.setMatrixAt(i, _gone);
          continue;
        }
        const o = i * POSE;
        _p.fromArray(before, o).lerp(_to.fromArray(after, o), t);
        _q.fromArray(before, o + 3).slerp(_r.fromArray(after, o + 3), t);
        mesh.setMatrixAt(i, _m.compose(_p, _q, _one));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (live === 0) { next = 0; used = 0; }
    },

    clear() {
      for (let i = 0; i < used; i++) { const body = bodies[i]; if (body) drop(body, i); }
      next = 0;
      used = 0;
    },
  };
}
