// The trees and bushes near the eye whose leaves are drawn as leaves: TreeField.tsx tells their twigs and, each frame, which stand near; sward.ts draws them.
import { firstTime } from './firstTime.ts';
import { DataUtils, type Plane } from 'three';
import type { Draw, Tree } from '../trees/forest.ts';
import { mulberry32 } from '../../game/seededRandom.ts';
import type { Tier } from '../tierGovernor.ts';
import { LEAVES, TREES, TREE_WORDS, TWIGS } from './leafShaders.ts';
import { SMALL } from './swardShaders.ts';
import { TWIG_WORDS } from './twigs.ts';

/** Shapes whose twigs the card holds. */
const ROOM = 160 * TWIGS;
export const TWIG_ROOM = ROOM;
interface Shape { start: number; count: number; /** The foot of each of its first few twigs and how far round that counts as in sight: x, y, z, metres. */ few: Float32Array }
const shapes = new Map<string, Shape>();
/** The places each keeps while it is near, by which its leaves are remembered (sward.ts), where in `data` it is this frame, and how much of it is told: the share
 *  of its twigs, and the share of its leaves that stands for them all. */
interface Slot { places: number[]; first: number; parts: number; asked: number; part: number; keep: number }
const slots = new Map<Leafy, Slot>();
let from = { x: 0, y: 0, z: 0 };
const free = Array.from({ length: TREES }, (_, i) => TREES - 1 - i);
/** How much they get of the twigs they ask for. 2: all; 1: as few as can carry all their leaves; below that fewer and larger leaves too.
 *  Not a longer list: all that a phone may ask for is over 3 MB more, and that many more twigs to look through in every frame. Not leaves on cards for the
 *  trees that do not fit: which those are changes with every step, and a tree would swap its whole look. */
let given = 2, frame = 0;
const givenOf = (room: number, most: number, least: number) => (most <= room ? 2 : least <= room ? 1 + (room - least) / (most - least) : room / least);
/** How much of a crown is in sight is told from so many of its twigs, and so not to the last one: that much of the card's list is given away. */
const LOOKED = 16, FILLED = 0.9;
const sides = new Float32Array(16); // of the view, a plane in four
const data = new Float32Array(TREES * TREE_WORDS), whole = new Uint32Array(data.buffer), sent = new Uint32Array(whole.length);
/** A bush, or anything else that grows leafy twigs and is no tree of the forest: as much of one as is needed here. */
export type Leafy = Pick<Tree, 'shape' | 'data'>;

/** Of a tree's first twigs those that the card will find in sight (leafShaders.ts, the same sums on a still day), as a share. */
function sightOf({ data: [x, y, z, size, cos, sin, leanX, leanZ] }: Leafy, { few }: Shape) {
  let seen = few.length / 4;
  for (let i = 0; i < few.length; i += 4) {
    const tx = few[i] * size, ty = few[i + 1] * size, tz = few[i + 2] * size, slack = few[i + 3] * size;
    const px = x + tx * cos + tz * sin + leanX * ty, py = y + ty, pz = z + tz * cos - tx * sin + leanZ * ty;
    for (let p = 0; p < 16; p += 4) if (sides[p] * px + sides[p + 1] * py + sides[p + 2] * pz + sides[p + 3] < -slack) { seen -= 1; break; }
  }
  return seen / (few.length / 4);
}

const asks = { trees: 0, twigs: 0, places: 0, placesLeast: 0 };
function ask(tree: Leafy) {
  const s = shapes.get(tree.shape);
  if (!s) return;
  let at = slots.get(tree);
  if (!at) slots.set(tree, at = { places: [], first: -1, parts: 0, asked: 0, part: 1, keep: 1 });
  // Afar fewer twigs stand for all of them, and fewer, larger leaves on each.
  const [x, y, z, size] = tree.data, off = Math.max(Math.hypot(x - from.x, y + 5 - from.y, z - from.z) - 4, 0.3);
  at.asked = frame;
  // What has twice an oak's twigs, a fir or a willow, does with half of them sooner; on a touch screen a fir has fewer and larger sprays too.
  const thin = SMALL && s.count >= 1400 && tree.shape.includes('pine');
  at.keep = Math.min(thin ? 0.75 : 1, Math.max(0.012, ((0.09 * size) / (off * 2.1 * crowns.least)) ** 2 * (thin ? 0.5 : 1))); at.part = Math.min(1, Math.max(0.16, at.keep * Math.min(4, Math.max(2, 2800 / s.count))));
  const most = s.count * at.part / TWIGS;
  asks.trees += 1; asks.twigs += s.count * at.part;
  if (most > 1) { asks.places += most; asks.placesLeast += s.count * at.keep / TWIGS; } // each has its first anyhow
}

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
    this.twigs ??= new Uint32Array(ROOM * TWIG_WORDS);
    // In no order, so that any first part of them is the whole crown: a pine grows them from its foot up, a bush lump by lump.
    const order = Array.from({ length: count }, (_, i) => i), r = mulberry32(count);
    for (let i = count - 1; i >= 0; i--) { const j = Math.floor(r() * (i + 1)), from = order[j] * TWIG_WORDS; order[j] = order[i]; this.twigs.set(twigs.subarray(from, from + TWIG_WORDS), (this.told + i) * TWIG_WORDS); }
    const few = new Float32Array(Math.min(count, LOOKED) * 4), foot = new Float32Array(this.twigs.buffer, this.told * TWIG_WORDS * 4);
    for (let i = 0; i < few.length / 4; i++) few.set([...foot.subarray(i * TWIG_WORDS, i * TWIG_WORDS + 3), 0.8 * DataUtils.fromHalfFloat(this.twigs[(this.told + i) * TWIG_WORDS + 3] & 0xffff)], i * 4);
    shapes.set(name, { start: this.told, count, few });
    this.told += count; this.version += 1;
  },
  has: (shape: string) => shapes.has(shape),
  /** The bushes near the eye (CoverProps.tsx), all of a frame's until told otherwise. */
  shrubs: [] as Leafy[],
  /** What a leaf must measure to be drawn, metres for each metre it is off, as the last picture had it (sward.ts). */
  least: 0.003,
  /** The places that went to another tree since the card last heard, which knows leaves by them (sward.ts). */
  handed: [] as number[],
  /** A new frame, seen from `eye` between `planes`, of the trees of `draws`. What the card's list holds is shared out among them before any is told, so that in a
   *  thick wood all stay in leaf: of all their twigs together no more are in sight than it has room for. */
  begin(eye: { x: number; y: number; z: number }, draws: Iterable<Draw> = [], planes: readonly Plane[] = []) {
    // What was taken comes back only as the eye moves on: to whoever stands and looks round no twig comes and goes.
    given = Math.min(2, given + 0.03 * Math.hypot(eye.x - from.x, eye.y - from.y, eye.z - from.z));
    this.count = 0; frame += 1; from = { x: eye.x, y: eye.y, z: eye.z };
    asks.trees = asks.twigs = asks.places = asks.placesLeast = 0;
    for (const s of this.shrubs) ask(s);
    for (const d of draws) if (d.level < 2 && !d.shadow) for (let i = 0; i < d.count; i++) if (d.shares[i] > 0) ask(d.trees[i]);
    for (const [tree, at] of slots) if (at.asked !== frame) { slots.delete(tree); free.push(...at.places); }
    const room = LEAVES.most * FILLED;
    if (asks.twigs > room) {
      let most = 0, least = 0;
      sides.fill(0);
      for (let p = 0; p < 4 && p < planes.length; p++) { const { normal: n, constant } = planes[p]; sides[p * 4] = n.x; sides[p * 4 + 1] = n.y; sides[p * 4 + 2] = n.z; sides[p * 4 + 3] = constant; }
      for (const [tree, at] of slots) { const s = shapes.get(tree.shape)!, seen = sightOf(tree, s) * s.count; most += seen * at.part; least += seen * at.keep; }
      given = Math.min(given, givenOf(room, most, least));
    }
    // With less than half of their leaves the near ones would look it: rather than that some draws keep theirs on cards, when `add` finds them no place.
    given = Math.min(given, Math.max(0.5, givenOf(TREES - asks.trees, asks.places, asks.placesLeast)));
    const leaves = Math.min(1, given), more = Math.max(0, given - 1);
    for (const [tree, at] of slots) {
      at.part = leaves * (at.keep + (at.part - at.keep) * more); at.keep *= leaves;
      at.first = -1; at.parts = Math.ceil(Math.ceil(shapes.get(tree.shape)!.count * at.part) / TWIGS);
      while (at.places.length > at.parts) free.push(at.places.pop()!);
    }
    for (const s of this.shrubs) this.add(s, 1);
  },
  /** How much of `data` the card has not seen: 0 while nothing near has come, gone or grown. */
  fresh() {
    const n = this.count * TREE_WORDS;
    for (let i = 0; i < n; i++) if (whole[i] !== sent[i]) { sent.set(whole.subarray(0, n)); return n; }
    return 0;
  },
  /** The card has a new list, with nothing in it. */
  forget() { sent.fill(0); this.handed.length = 0; },
  /** This frame `of` of this tree is drawn, or so much more of it: -f is what a share of f leaves (forest.ts levelShares). False when there is no place for it. */
  add(tree: Leafy, of: number) {
    const share = of < 0 ? 1 + of : of, at = slots.get(tree);
    if (!at || at.asked !== frame) return false;
    if (at.first >= 0) { for (let p = 0; p < at.parts; p++) data[(at.first + p) * TREE_WORDS + 11] += share; return true; }
    if (this.count + at.parts > TREES) return false;
    while (at.places.length < at.parts) { const place = free.pop(); if (place === undefined) return false; at.places.push(place); this.handed.push(place); }
    at.first = this.count;
    const { part, keep } = at, { start, count: all } = shapes.get(tree.shape)!, count = Math.ceil(all * part);
    for (let p = 0; p < at.parts; p++) {
      const o = this.count++ * TREE_WORDS;
      for (let k = 0; k < 11; k++) data[o + k] = tree.data[k];
      data[o + 11] = share; whole[o + 12] = start + p * TWIGS; whole[o + 13] = Math.min(TWIGS, count - p * TWIGS); whole[o + 14] = at.places[p]; data[o + 15] = part; data[o + 16] = keep;
    }
    return true;
  },
  /** As it was when `count` was this. */
  back(count: number) { this.count = count; for (const at of slots.values()) if (at.first >= count) at.first = -1; },
};
