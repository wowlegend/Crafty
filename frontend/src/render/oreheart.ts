// oreheart.ts: the body of the giant a cave's rock makes round a heart of ore (missions/caves/caves.ts): the golem of the beast forms in
// grey stone, its spikes and its cracks the ore's own light, moving as the Silt Warden does, whose bones it was built on, half as big again.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { whenPlayed, type Motion } from '../motion/pack.ts';
import type { Triple } from '../types/place.ts';
import { cloneSkinned } from './cloneSkinned.ts';
import type { HeartOre } from './heartUrl.ts';

/** What each heart gives light in, 1 its brightest: iron copper-red, gold a pale warm white, diamond ice. */
const LIGHT: Readonly<Record<HeartOre, Triple>> = { iron: [1, 0.24, 0.08], gold: [1, 0.8, 0.46], diamond: [0.24, 0.78, 1] };
/** The golem's rock is violet: this makes grey stone of it, pale enough to be seen by a lamp. */
const GREY: Triple = [2.1, 2.15, 1.6];
/** How much smaller it is made than the body its moves were recorded for, and how far its feet are over its own root. */
const SMALLER = 1 / 1.5, FEET = 0.5;

/** `of` in other colours: all else is one and the same, on the page and on the card. */
function painted(of: THREE.BufferGeometry, colour: Float32Array): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.index = of.index;
  Object.assign(g.attributes, of.attributes, { color: new THREE.BufferAttribute(colour, 3) });
  g.userData = of.userData;
  g.setDrawRange(of.drawRange.start, of.drawRange.count);
  return g;
}
/** The golem's rock in grey, which all three are made of. */
const stone = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function greyOf(of: THREE.BufferGeometry) {
  let g = stone.get(of);
  if (!g) stone.set(of, g = painted(of, Float32Array.from({ length: of.getAttribute('position').count * 3 }, (_, i) => GREY[i % 3])));
  return g;
}

/** The golem's own model made over into one of ore. It holds the golem's vertices and pictures and no others: a golem on the card is 8 MB, and a player meets all three. */
export function oreheartOf(golem: GLTF, ore: HeartOre): GLTF {
  const lit = LIGHT[ore], scene = cloneSkinned(golem.scene);
  scene.traverse((o) => {
    if (o.name === 'root') o.position.y -= FEET;
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const { geometry } = m, of = geometry.getAttribute('color');
    if (!of) { m.geometry = greyOf(geometry); return; }
    const to = new Float32Array(of.count * 3);
    for (let i = 0; i < of.count; i++) {
      // The paint's own light and dark stay: a spike pales to its point.
      const k = /-glow$/.test(m.name) ? Math.max(of.getX(i), of.getY(i), of.getZ(i)) : 1, pale = Math.max(0, k - 0.72) * 1.6;
      for (let j = 0; j < 3; j++) to[i * 3 + j] = Math.min(1, k * lit[j] + pale * (1 - lit[j]));
    }
    m.geometry = painted(geometry, to);
  });
  return { ...golem, scene };
}

let moves: { of: Motion; its: Motion } | null = null;
/** The Warden's moves for it, one set for all three: the same turns, its hips and its steps as much shorter as it is. */
export function heartMoves(motion: Motion): Motion {
  if (moves?.of !== motion) moves = { of: motion, its: shorter(motion) };
  return moves.its;
}
function shorter(motion: Motion): Motion {
  return { ...motion, clips: new Map([...motion.clips].map(([name, c]) => [name, Object.defineProperty(
    whenPlayed(c, () => ({ turns: c.turns, place: c.place.map((v) => v * SMALLER) })), 'step', { value: c.step?.map(([ms, m]) => [ms, m * SMALLER] as const) ?? null },
  )])) };
}
