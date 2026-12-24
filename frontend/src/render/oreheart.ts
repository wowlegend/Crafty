// oreheart.ts: the body of the giant a cave's rock makes round a heart of ore (missions/caves/caves.ts): the golem of the beast forms in
// grey stone, its spikes and its cracks the ore's own light, moving as the Silt Warden does, whose bones it was built on, half as big again.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Motion } from '../motion/pack.ts';
import type { Triple } from '../types/place.ts';
import type { HeartOre } from './heartUrl.ts';

/** What each heart gives light in, 1 its brightest: iron copper-red, gold a pale warm white, diamond ice. */
const LIGHT: Readonly<Record<HeartOre, Triple>> = { iron: [1, 0.24, 0.08], gold: [1, 0.8, 0.46], diamond: [0.24, 0.78, 1] };
/** The golem's rock is violet: this makes grey stone of it, pale enough to be seen by a lamp. */
const GREY: Triple = [2.1, 2.15, 1.6];
/** How much smaller it is made than the body its moves were recorded for, and how far its feet are over its own root. */
const SMALLER = 1 / 1.5, FEET = 0.5;

/** Make the golem's own model over into one of ore. It is this address's alone, so nobody else wears what is changed here. */
export function oreheartOf(gltf: GLTF, ore: HeartOre): GLTF {
  const lit = LIGHT[ore];
  gltf.scene.traverse((o) => {
    if (o.name === 'root') o.position.y -= FEET;
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const { geometry } = m, of = geometry.getAttribute('color'), n = geometry.getAttribute('position').count, to = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      // The paint's own light and dark stay: a spike pales to its point.
      const k = /-glow$/.test(m.name) && of ? Math.max(of.getX(i), of.getY(i), of.getZ(i)) : 1, pale = Math.max(0, k - 0.72) * 1.6;
      for (let j = 0; j < 3; j++) to[i * 3 + j] = of ? Math.min(1, k * lit[j] + pale * (1 - lit[j])) : GREY[j];
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(to, 3));
  });
  return gltf;
}

/** The Warden's moves for it: the same turns, its hips and its steps as much shorter as it is. */
export function heartMoves(motion: Motion): Motion {
  return { ...motion, clips: new Map([...motion.clips].map(([name, c]) => [name, {
    ...c, place: c.place.map((v) => v * SMALLER), step: c.step?.map(([ms, m]) => [ms, m * SMALLER] as const) ?? null,
  }])) };
}
