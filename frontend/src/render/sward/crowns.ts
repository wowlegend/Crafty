// The trees and bushes near the eye whose leaves are drawn as leaves: render/TreeField.jsx tells their twigs and, each frame, which stand near; sward.ts draws them.
import { firstTime } from './firstTime.ts';
import type { Tree } from '../trees/forest.ts';
import type { Tier } from '../tierGovernor.ts';
import { TREES, TREE_WORDS, TWIGS } from './leafShaders.ts';
import { SMALL } from './swardShaders.ts';
import { TWIG_WORDS } from './twigs.ts';

/** Shapes whose twigs the card holds. */
const ROOM = 160 * TWIGS;
export const TWIG_ROOM = ROOM;
const shapes = new Map<string, { start: number; count: number }>();
/** The places each keeps while it is near, by which its leaves are remembered (sward.ts), and where in `data` it is this frame. */
const slots = new Map<Leafy, { places: number[]; first: number; parts: number }>();
let from = { x: 0, y: 0, z: 0 };
const free = Array.from({ length: TREES }, (_, i) => TREES - 1 - i);
const data = new Float32Array(TREES * TREE_WORDS), whole = new Uint32Array(data.buffer), sent = new Uint32Array(whole.length);
/** A bush, or anything else that grows leafy twigs and is no tree of the forest: as much of one as is needed here. */
export type Leafy = Pick<Tree, 'shape' | 'data'>;

let address = '', asked: string | null = null;
/** Whether this tier draws the meadow blade by blade near the eye, and leaves by the leaf on the trees there (render/sward). The low
 *  tier keeps the painted patches and twigs. `?grass=thick` has it on every tier, `?grass=small` as a phone would, `?grass=plain` on none. */
export function thickOn(tier: Tier) {
  const search = globalThis.location?.search ?? '';
  if (search !== address) { address = search; asked = new URLSearchParams(search).get('grass'); }
  const told = (globalThis as { __thickGrass?: boolean }).__thickGrass;
  if (asked === 'thick' || asked === 'small' || told === true) return true;
  return asked !== 'plain' && told !== false && tier !== 'low' && !firstTime.barred;
}

export const crowns = {
  /** Someone draws them (SwardView.tsx). */
  on: false,
  /** The world has been seen and has all it needs: what they are made of may be made. On a first visit it would hold up the first picture. */
  due: false,
  /** Nothing until the first shape has twigs: a tier that draws none pays nothing. */
  twigs: null as Uint32Array<ArrayBuffer> | null, told: 0, version: 0,
  data, count: 0,
  /** The twigs of a shape, once it has grown. */
  shape(name: string, twigs: Uint32Array | undefined) {
    if (!twigs || shapes.has(name)) return;
    const count = twigs.length / TWIG_WORDS;
    if (count === 0 || this.told + count > ROOM) return;
    (this.twigs ??= new Uint32Array(ROOM * TWIG_WORDS)).set(twigs, this.told * TWIG_WORDS);
    shapes.set(name, { start: this.told, count });
    this.told += count; this.version += 1;
  },
  has: (shape: string) => shapes.has(shape),
  /** The bushes near the eye (render/CoverProps.jsx), all of a frame's until told otherwise. */
  shrubs: [] as Leafy[],
  /** What a leaf must measure to be drawn, metres for each metre it is off, as the last picture had it (sward.ts). */
  least: 0.003,
  begin(eye: { x: number; y: number; z: number }) { this.count = 0; from = eye; for (const s of this.shrubs) this.add(s, 1); },
  /** How much of `data` the card has not seen: 0 while nothing near has come, gone or grown. */
  fresh() {
    const n = this.count * TREE_WORDS;
    for (let i = 0; i < n; i++) if (whole[i] !== sent[i]) { sent.set(whole.subarray(0, n)); return n; }
    return 0;
  },
  /** The card has a new list, with nothing in it. */
  forget() { sent.fill(0); },
  /** This frame `of` of this tree is drawn, or so much more of it: -f is what a share of f leaves (forest.ts levelShares). False when there is no room for it. */
  add(tree: Leafy, of: number) {
    const share = of < 0 ? 1 + of : of;
    const s = shapes.get(tree.shape);
    if (!s) return false;
    let at = slots.get(tree);
    if (at && at.first >= 0) { for (let p = 0; p < at.parts; p++) data[(at.first + p) * TREE_WORDS + 11] += share; return true; }
    // Afar fewer twigs stand for all of them, and fewer, larger leaves on each: twigs come in no order, so any first part of them is the whole crown; a fir has twice an oak's, and does with half of them sooner.
    const [x, y, z, size] = tree.data, off = Math.max(Math.hypot(x - from.x, y + 5 - from.y, z - from.z) - 4, 0.3);
    const fir = s.count >= 1400, thin = fir && SMALL, keep = Math.min(thin ? 0.75 : 1, Math.max(0.012, ((0.09 * size) / (off * 2.1 * this.least)) ** 2 * (thin ? 0.5 : 1))), part = Math.min(1, Math.max(0.16, keep * (fir ? 2 : Math.min(4, 2800 / s.count))));
    const count = Math.ceil(s.count * part), parts = Math.ceil(count / TWIGS);
    if (this.count + parts > TREES) return false;
    if (!at) slots.set(tree, at = { places: [], first: -1, parts: 0 });
    while (at.places.length < parts) { const place = free.pop(); if (place === undefined) return false; at.places.push(place); }
    at.first = this.count; at.parts = parts;
    for (let p = 0; p < parts; p++) {
      const o = this.count++ * TREE_WORDS;
      for (let k = 0; k < 11; k++) data[o + k] = tree.data[k];
      data[o + 11] = share; whole[o + 12] = s.start + p * TWIGS; whole[o + 13] = Math.min(TWIGS, count - p * TWIGS); whole[o + 14] = at.places[p]; data[o + 15] = part; data[o + 16] = keep;
    }
    return true;
  },
  /** As it was when `count` was this. */
  back(count: number) { this.count = count; for (const at of slots.values()) if (at.first >= count) at.first = -1; },
  /** Gives back the places of trees that were not near this frame. */
  end() {
    for (const [tree, at] of slots) if (at.first < 0) { slots.delete(tree); free.push(...at.places); } else at.first = -1;
  },
};
