// rankPieces.ts: what an elite's rank looks like on a monster's body (render/RankWear.tsx hangs it, render/CharacterBody.jsx
// washes the coat and the eyes). It rides the bodies' own chunk.
//
// An ember-touched elite wears a crest of three horns of live coal on its head; the siege captain adds a burnt banner on its back. The blood
// moon's monsters wear crystal: three clusters of blood red out of the head, and on a lord a ring of them as a crown,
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
  back: number; // the top of its back, under all that grows there
}
/** The things of the forge's file (rankGear.ts). */
export type Stuff = 'coal' | 'shard-0' | 'shard-1' | 'banner' | 'cloth';
/** One piece, on the head or the chest: where its foot is, how high it stands over that, and how it is turned. */
export interface Piece { on: 'head' | 'chest'; stuff: Stuff; pos: Triple; high: number; rot?: Triple }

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
const BANNER = 0.42; // how far the spear's head stands over its bar, metres: the cloth hangs two of these below

/** What `rank` (game/eliteRank.js) puts on a body of dims `d`, in the body's rest frame. */
export function rankPieces(rank: string, d: WearDims): Piece[] {
  const { headTop: top, headZ: z, headW, chestTop, chestW, chestBack, back } = d;
  const k = headW / SIZED_TO;
  let n = 0;
  const shard = (on: Piece['on'], pos: Triple, high: number, rot: Triple): Piece => ({ on, stuff: n++ % 2 ? 'shard-1' : 'shard-0', pos, high: high * k, rot });
  if (rank === 'blood') {
    const x = 0.27 * headW;
    return [
      shard('head', [0, top - 0.10 * k, z], 0.46, [-0.12, 0.3, 0.06]),
      shard('head', [-x, top - 0.13 * k, z], 0.36, [0, 1.2, 0.42]),
      shard('head', [x, top - 0.12 * k, z], 0.30, [0, 2.4, -0.5]),
    ];
  }
  if (rank === 'bloodlord') {
    const crown = CROWN.map((h, i) => {
      const a = (i / CROWN.length) * Math.PI * 2, sin = Math.sin(a), cos = Math.cos(a);
      return shard('head', [sin * 0.34 * headW, top - 0.12 * k, z + cos * 0.32 * d.headD], h * 0.86, [cos * CROWN_LEAN, i * 1.7, -sin * CROWN_LEAN]);
    });
    return crown.concat([-1, 1].flatMap((side) => [
      shard('chest', [side * chestW * 0.33, chestTop - 0.26 * k, chestBack * 0.2], 0.5, [-0.2, side, -side * 0.6]),
      shard('chest', [side * chestW * 0.18, chestTop - 0.36 * k, chestBack * 0.8], 0.46, [-0.85, -side, -side * 0.3]),
    ]));
  }
  if (rank !== 'ember' && rank !== 'captain') return [];
  const coal = (x: number, high: number, turn: number, lean: number): Piece => ({ on: 'head', stuff: 'coal', pos: [x, top - 0.1 * k, z], high: high * k, rot: [-0.16, turn, lean] });
  const crest = [coal(0, 0.46, 0.4, 0), coal(-0.26 * headW, 0.32, 2.2, 0.34), coal(0.26 * headW, 0.32, 4.1, -0.34)];
  if (rank === 'ember') return crest;
  // Its foot in the middle of the back; the cloth hangs on the far side of the spear, so that whoever it runs from sees the mark, and whoever it runs at
  // sees the coal over its head.
  const high = Math.min(1.5, Math.max(1, chestW / 0.6)), at: Triple = [chestW * 0.12, back + 0.8 * high, chestBack - 0.17], rot: Triple = [-0.13, Math.PI - 0.12, 0.05];
  return [...crest, { on: 'chest', stuff: 'banner', pos: at, high: BANNER * high, rot }, { on: 'chest', stuff: 'cloth', pos: at, high: BANNER * high, rot }];
}
