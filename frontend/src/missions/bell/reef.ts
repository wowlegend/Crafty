// reef.ts: the reef that has grown on the great bell while it lay in the sea: the corals of the sea's own bed (render/seaModels.ts), rooted in the bronze and
// grown outward. The bell throws it off when it is rung (scene.tsx).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { anemone, braincoral, spongetubes, staghorn, tablecoral } from '../../render/seaModels.ts';
import { stocked } from '../stock.ts';

const KINDS = { staghorn, braincoral, spongetubes, tablecoral, anemone } as const;
/** [which, the turn round the bell, how high on it and how far from its middle in metres, size, the colour of its root and of its tips]. */
const GROWN: readonly [kind: keyof typeof KINDS, turn: number, up: number, out: number, size: number, root: string, tip: string][] = [
  ['staghorn', 0.3, 0.55, 2.3, 1.1, '#C2410F', '#FFB07A'], ['braincoral', 1.1, 0.75, 2.18, 0.8, '#7A2F8F', '#E58BE0'], ['spongetubes', 1.75, 1.3, 1.85, 0.95, '#B8860B', '#FFE07A'],
  ['tablecoral', 2.5, 0.9, 2.02, 0.75, '#B0305A', '#FF9DB5'], ['staghorn', 3.2, 1.5, 1.8, 0.95, '#A8326E', '#FFA6C9'], ['anemone', 3.75, 0.45, 2.35, 1.5, '#1C7A68', '#9BFFD8'],
  ['braincoral', 4.3, 1.2, 2.08, 0.9, '#B5521B', '#FFC27A'], ['staghorn', 5, 0.7, 2.1, 1.2, '#C9501A', '#FFC58F'], ['spongetubes', 5.6, 1.1, 1.9, 0.9, '#5B3FA0', '#C3A5FF'],
  ['staghorn', 0.9, 2.3, 1.75, 0.8, '#C2410F', '#FFB07A'], ['anemone', 2.2, 2.2, 1.78, 1.3, '#2F7FA8', '#A9ECFF'], ['tablecoral', 4.7, 2.4, 1.8, 0.6, '#C46A12', '#FFD08A'], ['anemone', 0, 1.25, 1.88, 1.2, '#8A2FA0', '#F3B0FF'],
];

/** All of it in one shape, in the bell's own frame: `color`, and its light in the fourth part of it. */
export const reef = stocked('bell reef', () => mergeGeometries(GROWN.map(([kind, turn, up, out, size, root, tip]) => {
  const { near } = KINDS[kind](), g = new THREE.BufferGeometry(), a = new THREE.Color(root), b = new THREE.Color(tip), c = new THREE.Color();
  g.setAttribute('position', new THREE.BufferAttribute(near.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(near.normal, 3));
  const tone = new Float32Array((near.position.length / 3) * 4);
  for (let i = 0; i < near.position.length / 3; i++) {
    // The models are white, darker in their folds, and say where they give light.
    const light = Math.min(1, near.color[i * 4]! * 1.15), glow = near.fx[i * 4 + 2]!;
    c.lerpColors(a, b, Math.min(1, light * light * 0.75 + glow * 0.5)).multiplyScalar(0.35 + 0.65 * light);
    tone.set([c.r, c.g, c.b, glow], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(tone, 4)); g.setIndex(new THREE.BufferAttribute(near.index, 1));
  const way = new THREE.Vector3(Math.sin(turn), 0.55, Math.cos(turn)).normalize();
  return g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(turn) * out, up, Math.cos(turn) * out), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way), new THREE.Vector3(size, size, size)));
})));
