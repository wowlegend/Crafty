import { expect, it } from 'vitest';
import * as THREE from 'three';
import { NO_ALLOCATION_BYTES, youngBytesPerCall } from './_youngGrowth.js';
import { webgpu } from '../_support/threeAsBuilt.js';

// A PLACE IS WRITTEN WITHOUT MAKING ANYTHING. three's shader functions name what they take in objects of their own, `{ x: 'float', ... }`, and to V8
// those are the same kind of object as every `{ x, y, z }` the game keeps: as published, each write to one of its numbers made a new one on the heap
// (16 bytes in node, on every frame, for every monster, blow and spark). The build turns those names round (vite.config.js plainPoints). BLIND SPOT:
// what else a page loads beside three.
it('writing to a plain place allocates nothing once three is loaded', async () => {
  await webgpu();
  const writes = { // each its own function, so that none is compiled for two kinds of object
    'x y z': ((o) => (i) => { o.x = i * 0.37; o.y = i * 1.1; o.z = i / 3; })({ x: 1.5, y: 2.5, z: 3.5 }),
    'x z': ((o) => (i) => { o.x = i * 0.37; o.z = i / 3; })({ x: 1.5, z: 3.5 }),
    'x y z and a speed': ((o) => (i) => { o.x = i * 0.37; o.y = i * 1.1; o.z = i / 3; o.vx = i * 0.2; o.vz = i * 0.3; })({ x: 1.5, y: 2.5, z: 3.5, vx: 0.5, vz: 0.5 }),
    Vector3: ((o) => (i) => { o.x = i * 0.37; o.y = i * 1.1; o.z = i / 3; })(new THREE.Vector3(1.5, 2.5, 3.5)),
  };
  for (const [kind, write] of Object.entries(writes)) expect(youngBytesPerCall(write), kind).toBeLessThan(NO_ALLOCATION_BYTES);
});
