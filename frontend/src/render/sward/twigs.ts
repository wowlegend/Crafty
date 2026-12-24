// A leafy twig in nine words, as leafShaders.ts reads it: what a tree (trees/growTree.js) or a bush (coverModels.js) tells of itself for its leaves to be
// drawn as leaves. PURE.
import { LAYER } from '../trees/leafLayers.ts';

/** Twigs whose leaves can be, by the picture they wear otherwise; leafShaders.ts keeps what each kind of leaf is in this order. */
export const LEAFY: readonly number[] = [LAYER.broad, LAYER.broad2, LAYER.birch, LAYER.maple, LAYER.maple2, LAYER.jungle, LAYER.acacia, LAYER.spray, LAYER.clump];
/** After those: a fir's shoots with snow on them. */
export const LADEN = LEAFY.length;
/** And what hangs in strands: a vine's leaves, and a willow's; and a length of a palm's frond, a comb of long leaves. */
export const STRANDS: Readonly<Record<number, number>> = { [LAYER.vine]: LADEN + 1, [LAYER.willow]: LADEN + 2, [LAYER.frond]: LADEN + 3 };
export const TWIG_WORDS = 9;

type V3 = readonly number[];
export interface Twig {
  /** Its foot, the way it grows and the way its leaves face; metres. */
  at: V3; stem: V3; face: V3; size: number; bow: number;
  /** Its colour, linear; the sky it sees; which way the crown faces where it is; its hue, -1 to 1. */
  col: V3; ao: number; crown: V3; hue: number; layer: number;
  /** As trees/growTree.js's vertices have it: with the trunk, with its limb, unused, and a phase. */
  sway: V3; through: number;
  /** Whether snow lies on it. */
  laden?: boolean;
}

const float = new Float32Array(1), bits = new Uint32Array(float.buffer);
const f32 = (v: number) => { float[0] = v; return bits[0]; };
/** A number as a half: 0, or from 0.00006 up. */
const half = (v: number) => { const b = f32(v), e = ((b >>> 23) & 255) - 112; return e <= 0 ? 0 : ((b >>> 16) & 0x8000) | (e << 10) | ((b >>> 13) & 1023); };
/** A direction in two numbers from -1 to 1: the octahedron unfolded. */
const oct = (v: V3) => { const l = Math.abs(v[0]) + Math.abs(v[1]) + Math.abs(v[2]) || 1, x = v[0] / l, y = v[1] / l; return v[2] >= 0 ? [x, y] : [(1 - Math.abs(y)) * (x >= 0 ? 1 : -1), (1 - Math.abs(x)) * (y >= 0 ? 1 : -1)]; };
const octed = (v: V3) => { const [x, y] = oct(v); return ((Math.round(x * 32767) & 65535) | (Math.round(y * 32767) << 16)) >>> 0; };
const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
const four = (a: number, b: number, c: number, d: number) => (byte(a) | (byte(b) << 8) | (byte(c) << 16) | (byte(d) << 24)) >>> 0;
const root = (v: number) => Math.sqrt(Math.max(v, 0));

/** All a tree's or a bush's twigs, in an order that says nothing of where they stand: from afar the first part of them is all that is drawn (crowns.ts), and
 *  a fir, grown from the ground up, would have boughs at its foot and none above. */
export function mixed(words: readonly number[]) {
  const n = words.length / TWIG_WORDS, out = new Uint32Array(words.length), order = Array.from({ length: n }, (_, i) => i);
  let seed = 9;
  for (let i = n - 1; i > 0; i--) { seed = (Math.imul(seed, 48271) >>> 0) % 2147483647; const j = seed % (i + 1), was = order[i]; order[i] = order[j]; order[j] = was; }
  order.forEach((from, to) => { for (let k = 0; k < TWIG_WORDS; k++) out[to * TWIG_WORDS + k] = words[from * TWIG_WORDS + k]; });
  return out;
}

export function twigWords(out: number[], { at, stem, face, size, bow, col, ao, crown, hue, layer, sway, through, laden }: Twig) {
  const [u, v] = oct(crown);
  out.push(f32(at[0]), f32(at[1]), f32(at[2]), (half(size) | (half(bow) << 16)) >>> 0, octed(stem), octed(face), four(root(col[0]), root(col[1]), root(col[2]), ao),
    four(u * 0.5 + 0.5, v * 0.5 + 0.5, hue * 0.5 + 0.5, (laden ? LADEN : STRANDS[layer] ?? LEAFY.indexOf(layer)) / 255), four(sway[0], sway[1] / 2, sway[3], through / 1.5));
}
