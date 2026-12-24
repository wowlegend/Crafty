// rankPieces.ts: what an elite's rank looks like on a monster's body (render/RankWear.tsx hangs it, render/CharacterBody.jsx
// washes the coat and the eyes). It rides the bodies' own chunk.
//
// An ember-touched elite wears a crest of three coals on its head; the siege captain adds a banner on its back. The blood
// moon's monsters wear crystal: three ragged shards of blood red out of the head, and on a lord a ring of them as a crown,
// with more breaking through its shoulders and back. A lord also stands a third taller (night/eliteLook.ts rankStature)
// and walks in a mist (LordMist.tsx); their red edge is render/feedbackGrammar.js's.
import * as THREE from 'three';
import type { Triple } from '../types/place.ts';
import { BLOOM_THRESHOLD, hdrGain } from './hdrGain.js';

/** An authored body's head and chest, in its rest frame, metres. */
export interface WearDims {
  headTop: number; // the skull's, under any spikes
  headW: number; headD: number; headZ: number;
  chestTop: number; chestW: number; chestBack: number;
}
export type Stuff = 'ember' | 'blood' | 'pole';
/** One piece, on the head or the chest: a box, or for a `shard` the octahedron that fills it. */
export interface Piece { on: 'head' | 'chest'; stuff: Stuff; pos: Triple; box: Triple; rot?: Triple; shard?: boolean }

/** What each stuff is made of. Its glow stays under the bloom's threshold: at night it reads, and the eyes still win. */
export const STUFFS: Readonly<Record<Stuff, THREE.MeshStandardMaterialParameters>> = Object.freeze({
  ember: { color: '#FF7A2A', emissive: '#FF7A2A', emissiveIntensity: 0.6, roughness: 0.8, metalness: 0 },
  blood: { color: '#BE1028', emissive: '#FF1024', emissiveIntensity: 0.32, roughness: 0.2, metalness: 0 }, // cut and wet, so each face is lit by itself
  pole: { color: '#3A2A1E', roughness: 0.9, metalness: 0 },
});

/** What a blood monster's coat is washed with: its own colours, darker and toward wine. */
export const BLOOD_COAT = '#c48e98';
const red = (hex: string, over: number) => new THREE.Color(hex).multiplyScalar(hdrGain(hex, BLOOM_THRESHOLD, over));
// Twice as far over the bloom's threshold as any monster's eyes, so the halo carries across the field on the one night the
// whole sky is red.
const BLOOD_EYES = red('#ff0c08', 2.4);
// Where more of the body glows than a pair of eyes, that strength would be a lamp: a cluster of eyes, a skin of coals.
const LESS: Record<string, THREE.Color> = { spider: red('#ff0c08', 1.2), skitterling: red('#ff0c08', 1.2), emberhusk: red('#ff1408', 0.7) };
/** What lights the glow a blood monster of `type` is painted with. */
export const bloodGlow = (type: string) => LESS[type] ?? BLOOD_EYES;

const SIZED_TO = 0.7; // the pieces are drawn for a head this wide and scale with the head's own width
// The crown's shards round the head, from the front: each one's height, the tallest over the brow.
const CROWN = [0.66, 0.38, 0.52, 0.34, 0.34, 0.52, 0.38];
const CROWN_LEAN = 0.3; // radians outward

/** What `rank` (game/eliteRank.js) puts on a body of dims `d`, in the body's rest frame. */
export function rankPieces(rank: string, d: WearDims): Piece[] {
  const { headTop: top, headZ: z, headW, chestTop, chestW, chestBack } = d;
  const k = headW / SIZED_TO;
  const shard = (on: Piece['on'], pos: Triple, w: number, h: number, rot: Triple, stuff: Stuff = 'blood'): Piece => ({ on, stuff, pos, box: [w * k, h * k, w * k], rot, shard: true });
  if (rank === 'blood') {
    const x = 0.3 * headW;
    return [
      shard('head', [0, top + 0.15 * k, z], 0.18, 0.54, [-0.12, 0, 0.06]),
      shard('head', [-x, top + 0.08 * k, z], 0.15, 0.4, [0, 0, 0.42]),
      shard('head', [x, top + 0.06 * k, z], 0.15, 0.33, [0, 0, -0.5]),
    ];
  }
  if (rank === 'bloodlord') {
    const crown = CROWN.map((h, i) => {
      const a = (i / CROWN.length) * Math.PI * 2, sin = Math.sin(a), cos = Math.cos(a);
      return shard('head', [sin * 0.4 * headW, top + h * k * 0.2, z + cos * 0.38 * d.headD], 0.17, h, [cos * CROWN_LEAN, 0, -sin * CROWN_LEAN]);
    });
    return crown.concat([-1, 1].flatMap((side) => [
      shard('chest', [side * chestW * 0.36, chestTop - 0.1 * k, chestBack * 0.2], 0.2, 0.6, [-0.2, 0, -side * 0.6]),
      shard('chest', [side * chestW * 0.2, chestTop - 0.2 * k, chestBack * 0.9], 0.18, 0.52, [-0.85, 0, -side * 0.3]),
    ]));
  }
  if (rank !== 'ember' && rank !== 'captain') return [];
  const coal = (x: number, h: number, lean: number) => shard('head', [x, top + h * k * 0.3, z], h * 0.42, h, [0, 0, lean], 'ember');
  const crest = [coal(0, 0.44, 0), coal(-0.28 * headW, 0.3, 0.3), coal(0.28 * headW, 0.3, -0.3)];
  if (rank === 'ember') return crest;
  const x = chestW * 0.3, back = chestBack - 0.06;
  return [...crest,
    { on: 'chest', stuff: 'pole', pos: [x, chestTop + 0.4, back], box: [0.06, 1.3, 0.06] },
    { on: 'chest', stuff: 'ember', pos: [x + 0.25, chestTop + 0.8, back], box: [0.44, 0.32, 0.03] },
  ];
}
