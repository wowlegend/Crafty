// The standing trees round the player, and which of them each draw holds. A tree of the field (world/loadedTrees.ts: its
// spot, its kind and its seed) gets its own shape, size, heading, lean and hue from its seed; each frame the trees that
// the view can see are dealt to near, mid and far draws of their shape, two levels sharing a tree while it crosses from
// one to the next, and the trees whose shadow falls in view to the shadow's draws.
// The arrays are filled in place: nothing here allocates while the view only turns.
import * as THREE from 'three';
import type { Point } from '../../types/place.ts';
import { TREE_KINDS, TREE_STRIDE } from '../../world/treeKinds.js';
import { CUT, STUMP, drawOf as draw, treeScale } from '../../world/treeCut.ts';
import { VARIANTS } from './growTree.js';
import { RUIN_SPAN, type RuinHere } from './ruinsHere.ts';
import { CARRIED, type CarriedTree } from './carriedTrees.ts';

/** By kind: the most it leans (metres a metre), and how far its hue wanders. */
export type TreeKind = keyof typeof VARIANTS;
const NATURE: Readonly<Record<TreeKind, readonly [lean: number, hue: number]>> = {
  oak: [0.06, 0.55], birch: [0.05, 0.5], maple: [0.06, 0.6], pine: [0.025, 0.35], snowpine: [0.025, 0.25], jungle: [0.05, 0.45], acacia: [0.05, 0.4],
  willow: [0.04, 0.4], palm: [0.05, 0.4], snag: [0.08, 0.2], sapling: [0.08, 0.7], bigcap: [0.03, 0.5], stool: [0.05, 0.5], great: [0.01, 0.2], coral: [0.02, 0], coralbare: [0.02, 0],
};
/** Roughly how tall and how wide a kind stands, for the first look at whether it can be seen (growTree.js measures the rest). */
const SPAN: Readonly<Record<TreeKind, readonly [tall: number, wide: number]>> = { oak: [10.8, 6.6], birch: [13, 4], maple: [9.2, 6], pine: [15.2, 4.8], snowpine: [15.2, 4.5], jungle: [18.2, 7.3], acacia: [8.8, 5.8], willow: [9.3, 5.6], palm: [10.7, 5.2], snag: [8.2, 4.2], sapling: [4.1, 2], bigcap: [10.8, 4.2], stool: [1.6, 1.8], great: [34.6, 18.4], coral: [9.6, 6.4], coralbare: [9.6, 6.4] };

/** One tree as the forest keeps it. */
export interface Tree extends Point {
  kind: TreeKind;
  /** The grown shape it is drawn with: its kind and which of that kind's, and `-stump` for what a feller left of it. */
  shape: string;
  scale: number; tall: number; wide: number;
  /** When it came into the world, seconds, or -1 until it is first dealt; and whether it is up to its size since. */
  born: number; grown: boolean;
  /** What its place in a draw holds (treeGeometry.ts INSTANCE_FLOATS). */
  data: number[];
  /** A blow has just landed on it: when, seconds, and which way and how far it gave. */
  struck?: { at: number; x: number; z: number; lean: [number, number] };
  draws?: (Draw | null)[];
  /** It stands past the loaded chunks: drawn to so many metres, in its last level, and casting nothing. */
  beyond?: boolean;
  /** It stands on something that moves (carriedTrees.ts), and there. */
  on?: CarriedTree;
  /** Whether it is not drawn, and the count of `hide` that said so. */
  hidden?: boolean; asked?: number;
}
/** A great tree, or a mushroom as tall as one (world/treeCut.ts TITAN): drawn as itself however far off. */
const isGreat = (t: Tree) => t.kind === 'great' || t.scale > 2;
/** One draw of a shape at a level, and the trees dealt to it this frame: the first `count`, each with the share of it that is drawn here. */
export interface Draw { key: string; shape: string; level: number; shadow: boolean; trees: Tree[]; shares: number[]; count: number }

/** The tree of kind `kindNo` at a spot, or null for a kind there is none of. */
export function makeTree(x: number, y: number, z: number, kindNo: number, seed: number): Tree | null {
  const cut = kindNo >= STUMP, kind = TREE_KINDS[cut ? kindNo - STUMP : kindNo] as TreeKind | undefined;
  if (!kind) return null;
  const [lean, hue] = NATURE[kind], yaw = draw(seed, 1) * Math.PI * 2, tilt = draw(seed, 2) * Math.PI * 2, lt = lean * draw(seed, 3);
  const scale = treeScale(kind, seed);
  const [h, w] = cut ? [CUT[kind][0], CUT[kind][1] * 3] : SPAN[kind];
  // Neighbours share a hue, as one stand grown from one soil does, and each keeps a little of its own.
  const region = Math.sin(x * 0.043 + Math.sin(z * 0.031) * 1.7) * 0.6 + Math.sin(z * 0.057 + 1.3) * 0.4;
  return {
    kind, shape: `${kind}-${Math.floor(draw(seed, 5) * VARIANTS[kind])}${cut ? '-stump' : ''}`, x, y, z, scale, tall: h * scale, wide: w * scale, born: -1, grown: cut,
    data: [x, y, z, scale, Math.cos(yaw), Math.sin(yaw), Math.cos(tilt) * lt, Math.sin(tilt) * lt, hue * (region * 0.6 + (draw(seed, 6) - 0.5) * 1.1), 0.9 + 0.2 * draw(seed, 7), draw(seed, 8), 1],
  };
}

/** Where a tree of a hero's ten metres crosses from near to mid and from mid to far, metres from the eye, by tier. */
type Crossings = readonly [toMid: number, toFar: number];
export const LEVEL_AT: Readonly<Record<'low' | 'med' | 'high', Crossings>> = { low: [9, 24], med: [16, 42], high: [23, 60] };
/** The span a crossing takes, as a share of its distance. */
const CROSSING = 0.15;
/** Seconds a newly loaded tree takes to grow in. By size and not by dither: the temporal filter locks onto the sky it saw
 *  through a dithered trunk and leaves it there as white specks. */
const COME_IN = 0.8;
/** The longest shadow a tree is drawn for, metres. The sun never climbs past 32 degrees, so every shadow is long. */
export const TREE_SHADOW_REACH = 34;
/** Casters past this from the eye are not drawn: no tier's shadow reaches so far (render/sunCascades.js). */
const SHADOW_FAR = 84;
/** Nearer than this a caster is its mid shape, and past it its far one. */
const SHADOW_NEAR = 26;

/** How much of a tree each level draws at `d` metres, `at` its crossings: [level, share, level, -share] with -1 for none. A
 *  negative share draws the pixels the same positive one leaves. */
export function levelShares(d: number, at: Crossings, out = [0, 1, -1, 0]) {
  out[0] = 2; out[1] = 1; out[2] = -1; out[3] = 0;
  for (let l = 0; l < 2; l++) {
    const half = at[l] * CROSSING * 0.5;
    if (d >= at[l] + half) continue;
    out[0] = l;
    if (d > at[l] - half) {
      const f = 1 - (d - at[l] + half) / (2 * half);
      out[1] = f; out[2] = l + 1; out[3] = -f;
    }
    break;
  }
  return out;
}

/** Past this from the eye a stump is not drawn. */
const STUMP_SEEN = 95;
/** Seconds a struck tree shivers for. */
const SHIVER = 0.9;

/** Whether a sphere meets the six planes. */
function meets(planes: readonly THREE.Plane[], x: number, y: number, z: number, r: number) {
  for (let p = 0; p < 6; p++) { const { normal: n, constant } = planes[p]; if (n.x * x + n.y * y + n.z * z + constant < -r) return false; }
  return true;
}

export function createForest() {
  const chunks = new Map<string, { from: Float32Array | null; trees: Tree[] }>(); // by chunk, with the array it came as
  let all: Tree[] = [], seen = -1, version = 0;
  const draws = new Map<string, Draw>(); // by `${shape}-${level}` or `shadow-...`
  const frustum = new THREE.Frustum(), m = new THREE.Matrix4(), share = [0, 1, -1, 0];
  let casters = 0, out = 0, hides: ((t: Tree) => boolean) | null = null, asks = 0;

  function drawOf(tree: Tree, level: number, shadow: boolean): Draw {
    const at = shadow ? 3 + level : level;
    const memo = (tree.draws ??= [null, null, null, null, null, null]);
    const known = memo[at];
    if (known) return known;
    const key = `${shadow ? 'shadow-' : ''}${tree.shape}-${level}`;
    let d = draws.get(key);
    if (!d) draws.set(key, d = { key, shape: tree.shape, level, shadow, trees: [], shares: [], count: 0 });
    memo[at] = d;
    return d;
  }
  function put(tree: Tree, level: number, s: number, shadow: boolean) {
    const d = drawOf(tree, level, shadow);
    d.trees[d.count] = tree; d.shares[d.count] = s; d.count += 1;
  }

  return {
    draws,
    get trees() { return all; },
    get version() { return version; },
    /** What the last view dealt for lies between. */
    planes: frustum.planes as readonly THREE.Plane[],

    /** Bring the forest up to the loaded chunks. True when it changed. */
    sync(loaded: { chunks: ReadonlyMap<string, Float32Array>; version: number }) {
      if (seen === loaded.version) return false;
      seen = loaded.version;
      for (const key of [...chunks.keys()]) if (!loaded.chunks.has(key) && key !== GREATS && key !== RUINS && key !== BEYOND && key !== CARRIED_TREES && key !== ALOFT) chunks.delete(key);
      for (const [key, from] of loaded.chunks) {
        if (chunks.get(key)?.from === from) continue;
        const old = chunks.get(key), trees: Tree[] = [];
        for (let i = 0; i + TREE_STRIDE <= from.length; i += TREE_STRIDE) {
          const t = makeTree(from[i], from[i + 1], from[i + 2], from[i + 3], from[i + 4]);
          if (!t) continue;
          // A chunk meshed again keeps the trees it had, and one seen from afar stands already: only a new one comes in.
          const was = (old ?? chunks.get(isGreat(t) ? GREATS : BEYOND))?.trees.find((o) => o.x === t.x && o.z === t.z);
          if (was) { t.born = was.born; t.grown = was.grown; t.data[3] = was.data[3]; }
          trees.push(t);
        }
        chunks.set(key, { from, trees });
      }
      all = [...chunks.values()].flatMap((c) => c.trees);
      version += 1;
      return true;
    },

    /** The tree, or the stump, that stands on (x, z), or null. */
    at(x: number, z: number) { return all.find((t) => !t.on && Math.abs(t.x - x) < 0.3 && Math.abs(t.z - z) < 0.3) ?? null; },
    /** A blow lands on `tree`, driving it along (x, z): it gives, and shivers back. */
    strike(tree: Tree, x: number, z: number, now: number) {
      if (tree.struck) [tree.data[6], tree.data[7]] = tree.struck.lean;
      tree.struck = { at: now, x, z, lean: [tree.data[6], tree.data[7]] };
    },

    /** The great trees in sight, for those whose chunks are not loaded. */
    setGreats(list: readonly (Point & { seed: number })[], kindNo: number) {
      const at = new Set([...chunks].filter(([k]) => k !== GREATS).flatMap(([, c]) => c.trees.filter(isGreat).map((t) => `${t.x},${t.z}`)));
      const trees = list.filter((g) => !at.has(`${g.x},${g.z}`)).map((g) => { const t = makeTree(g.x, g.y, g.z, kindNo, g.seed)!; t.grown = true; return t; });
      chunks.set(GREATS, { from: null, trees });
      all = [...chunks.values()].flatMap((c) => c.trees);
      version += 1;
    },

    /** The trees past the loaded chunks (world/beyondTrees.ts), and how far off they are drawn: `stands` says whose own chunk has come since. */
    setBeyond(from: Float32Array, reach: number, stands: (x: number, z: number) => boolean) {
      const had = new Map(chunks.get(BEYOND)?.trees.map((t) => [`${t.x},${t.z}`, t])), trees: Tree[] = [];
      for (let i = 0; i + TREE_STRIDE <= from.length; i += TREE_STRIDE) {
        if (stands(from[i], from[i + 2])) continue;
        const t = had.get(`${from[i]},${from[i + 2]}`) ?? makeTree(from[i], from[i + 1], from[i + 2], from[i + 3], from[i + 4]);
        if (t) { t.grown = t.beyond = true; trees.push(t); }
      }
      out = reach * reach;
      chunks.set(BEYOND, { from: null, trees });
      all = [...chunks.values()].flatMap((c) => c.trees);
      version += 1;
    },

    /** Those that `which` says stand on and are not drawn. */
    hide(which: ((t: Tree) => boolean) | null) { hides = which; asks += 1; version += 1; },

    /** What grows on the landmarks in sight, which nobody fells. */
    setRuins(list: readonly RuinHere[]) {
      chunks.set(RUINS, { from: null, trees: list.map(({ x, y, z, kind, shape, yaw, size }) => ({
        kind: 'great', shape, x, y, z, scale: size, tall: RUIN_SPAN[kind][0] * size, wide: RUIN_SPAN[kind][1] * size, born: 0, grown: true,
        data: [x, y, z, size, Math.cos(yaw), Math.sin(yaw), 0, 0, 0, 1, draw(Math.abs(x * 0.137 + z * 0.071) % 1, 8), 1],
      })) });
      all = [...chunks.values()].flatMap((c) => c.trees);
      version += 1;
    },

    /** What stands on rock in the sky (carriedTrees.ts aloftTrees). */
    setAloft(list: readonly CarriedTree[]) {
      chunks.set(ALOFT, { from: null, trees: list.map(({ x, y, z, tall, yaw, shape, lot }) => {
        const kind = shape.split('-')[0] as TreeKind, scale = tall / SPAN[kind][0];
        return { kind, shape, x, y, z, scale, tall, wide: SPAN[kind][1] * scale, born: 0, grown: true, data: [x, y, z, scale, Math.cos(yaw), Math.sin(yaw), 0, 0, (lot - 0.5) * 0.9, 0.92 + 0.16 * lot, lot, 1] };
      }) });
      all = [...chunks.values()].flatMap((c) => c.trees);
      version += 1;
    },

    /** What stands on something that moves, and none of it once the list is empty; and where that is now, `at` its place. */
    setCarried(list: readonly CarriedTree[]) {
      chunks.set(CARRIED_TREES, { from: null, trees: list.map((on) => {
        const kind = on.shape.split('-')[0] as TreeKind, scale = on.tall / SPAN[kind][0];
        return { kind, shape: on.shape, x: 0, y: 0, z: 0, scale, tall: on.tall, wide: SPAN[kind][1] * scale, born: 0, grown: true, on, data: [0, 0, 0, scale, 1, 0, 0, 0, (on.lot - 0.5) * 0.9, 0.92 + 0.16 * on.lot, on.lot + CARRIED, 1] };
      }) });
      all = [...chunks.values()].flatMap((c) => c.trees);
      version += 1;
    },
    carry(at: THREE.Matrix4) {
      const e = at.elements, turn = Math.atan2(e[8], e[10]);
      for (const t of chunks.get(CARRIED_TREES)?.trees ?? []) {
        const { x, y, z, yaw } = t.on!, d = t.data, a = turn + yaw;
        t.x = d[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; t.y = d[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; t.z = d[2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        d[4] = Math.cos(a); d[5] = Math.sin(a); d[6] = e[4] / e[5]; d[7] = e[6] / e[5];
      }
    },

    /**
     * Deal the trees to their draws for this view: `key` the direction to the light, `at` the tier's crossings, `now`
     * seconds. Returns whether the trees that cast changed.
     */
    deal(camera: THREE.Camera, key: readonly number[], at: Crossings, now: number) {
      for (const d of draws.values()) d.count = 0;
      const planes = frustum.setFromProjectionMatrix(m.copy(camera.matrixWorld).invert().premultiply(camera.projectionMatrix)).planes;
      const e = camera.matrixWorld.elements, ex = e[12], ey = e[13], ez = e[14];
      const up = Math.max(key[1], 1e-3), ax = -key[0] / up, az = -key[2] / up;
      let sig = version, growing = false;
      for (let i = 0; i < all.length; i++) {
        const t = all[i];
        if (hides) { if (t.asked !== asks) { t.asked = asks; t.hidden = hides(t); } if (t.hidden) continue; }
        const dx = t.x - ex, dz = t.z - ez;
        if (t.beyond) { if (dx * dx + dz * dz < out && meets(planes, t.x, t.y + t.tall * 0.5, t.z, Math.max(t.tall * 0.5, t.wide) * 1.12)) put(t, 2, 1, false); continue; }
        const dy = Math.max(0, Math.abs(t.y + t.tall * 0.5 - ey) - t.tall * 0.5);
        const d = Math.sqrt(dx * dx + dz * dz + dy * dy), cy = t.y + t.tall * 0.5, r = Math.max(t.tall * 0.5, t.wide) * 1.12;
        if (t.born === -1) t.born = now;
        if (!t.grown) {
          const k = Math.min(1, Math.max(0, (now - t.born) / COME_IN));
          t.data[3] = t.scale * Math.max(0.001, 1 - (1 - k) ** 3);
          t.grown = k === 1;
          growing = true;
        }
        if (t.struck) {
          const s = (now - t.struck.at) / SHIVER, a = s >= 1 ? 0 : 0.045 * (1 - s) ** 2 * Math.cos(s * 26);
          t.data[6] = t.struck.lean[0] + t.struck.x * a; t.data[7] = t.struck.lean[1] + t.struck.z * a;
          if (s >= 1) delete t.struck;
        }
        if (d > STUMP_SEEN && t.tall < 2.2 && t.shape.endsWith('stump')) continue;
        const inView = meets(planes, t.x, cy, t.z, r);
        if (inView) {
          // A taller tree holds its near shape further out: what counts is how big it stands on screen.
          levelShares(d / Math.max(0.55, t.tall / 10), at, share);
          put(t, share[0], share[1], false);
          if (share[2] >= 0) put(t, share[2], share[3], false);
        }
        if (t.on || d > SHADOW_FAR + t.wide) continue;
        // The tree and its shadow laid along the ground, in one sphere.
        let sx = ax * t.tall, sz = az * t.tall;
        const run = Math.hypot(sx, sz), k = run > TREE_SHADOW_REACH ? TREE_SHADOW_REACH / run : 1;
        sx *= k; sz *= k;
        if (inView || meets(planes, t.x + sx / 2, cy, t.z + sz / 2, r + Math.min(run, TREE_SHADOW_REACH) / 2)) {
          const level = d < SHADOW_NEAR ? 1 : 2;
          put(t, level, 1, true);
          sig = (sig * 33 + i * 2 + level) % 2147483647;
        }
      }
      const changed = growing || sig !== casters;
      casters = sig;
      return changed;
    },
  };
}
const GREATS = 'greats';
const RUINS = 'ruins';
const BEYOND = 'beyond';
const CARRIED_TREES = 'carried';
const ALOFT = 'aloft';
