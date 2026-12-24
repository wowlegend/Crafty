// What has grown on the great old stones (render/LandmarkModels.tsx) since nobody kept them: the tree through the temple's roof, the
// crown the stone tree still wears, what found the bridge's deck, and ivy. Each is grown in its landmark's own frame and
// dressed for the land it stands in, by the same arithmetic and in the same leaves as the forest's trees (growTree.ts).
// The numbers are the stones' own, from scripts/art/build-landmark.py. PURE and seeded.
import { BARK, LEAF, Tree, add, along, grown, hang, hex, lerp, type Leaf, type V3 } from './growTree.ts';
import { LAYER } from './leafLayers.ts';
import { DRESSES, type Dress, type RuinKind } from './ruinsHere.ts';

const TAU = Math.PI * 2;
const BLOSSOM: Leaf = { deep: hex('#D96A93'), body: hex('#FF9FC2'), tip: hex('#FFE0EA') }, WISTERIA: Leaf = { deep: hex('#5B4C93'), body: hex('#9E8AD6'), tip: hex('#DCD2FA') };
/** By dress: the great trees' leaves and what layers hold them, the stone tree's, and the ivy's. */
const CROWN: Readonly<Record<Dress, { layers: number[]; leaf: Leaf }>> = {
  green: { layers: [LAYER.broad, LAYER.broad2], leaf: LEAF.great }, jungle: { layers: [LAYER.jungle], leaf: LEAF.jungle }, crimson: { layers: [LAYER.maple, LAYER.maple2], leaf: LEAF.mapleRed },
  swamp: { layers: [LAYER.broad, LAYER.broad2], leaf: LEAF.willow }, dry: { layers: [LAYER.acacia], leaf: LEAF.acacia },
};
const ELDER: typeof CROWN = { ...CROWN, green: { layers: [LAYER.broad2], leaf: BLOSSOM }, jungle: { layers: [LAYER.broad2], leaf: BLOSSOM }, swamp: { layers: [LAYER.broad2], leaf: WISTERIA } };
const IVY: Readonly<Record<Dress, Leaf>> = {
  green: { deep: hex('#1D4420'), body: hex('#3F7430'), tip: hex('#8DB04A') }, jungle: { deep: hex('#17452A'), body: hex('#3C8234'), tip: hex('#9CC24A') },
  crimson: { deep: hex('#6A2028'), body: hex('#B23A34'), tip: hex('#E98A55') }, swamp: { deep: hex('#33492A'), body: hex('#65803C'), tip: hex('#AEB866') }, dry: { deep: hex('#5C5A2C'), body: hex('#8F8A40'), tip: hex('#C8B765') },
};

/** A place of the model's as Blender has it (z up), in the landmark's frame. */
const at = (x: number, y: number, z: number): V3 => [x, z, -y];

/** One landmark's green: what it is grown with. */
class Ruin extends Tree {
  readonly dress: Dress;
  constructor(level: number, seed: number, dress: Dress, bark: Tree['bark']) {
    super(level, seed, bark);
    this.dress = dress;
    this.H = 1e6; // stone holds it: no wind bows it from its foot
  }

  /** The leaves of the masses set down since the last. */
  leaves(look: Parameters<Tree['crown']>[0]) { this.crown(look); this.masses = []; }

  /** Lumps of ivy on a wall, in leaf: a few at a time, for each leaf looks at the sky past every lump there is. */
  ivy(lumps: readonly (readonly [at: V3, size: V3])[]) {
    const dry = this.dress === 'dry';
    for (let i = 0; i < lumps.length; i += 14) {
      for (const [c, size] of lumps.slice(i, i + 14)) this.mass(c, size, 0.85);
      this.leaves({ layers: [LAYER.maple], ...IVY[this.dress], per: dry ? 1.6 : 2.6, size: 0.8, lift: -0.35, hang: 0.9, flat: 0.1, inner: 0.4, bendTo: 0, swing: 0.25, through: 0.7, wood: 0, vary: 0.35, each: 3 });
    }
  }
  /** Ivy down `path`, `w` metres to a side at its head and a tail at its foot, `n` lumps of it to the metre. */
  drape(path: readonly V3[], w: number, n = 0.95) {
    const { r } = this, long = path.slice(1).reduce((l, p, i) => l + Math.hypot(p[0] - path[i][0], p[1] - path[i][1], p[2] - path[i][2]), 0), lumps = Math.max(3, Math.round(long * n));
    this.ivy(Array.from({ length: lumps + 1 }, (_, i) => {
      const t = i / lumps, q = w * lerp(1, 0.34, t) * (0.75 + 0.5 * r()), off = w * 0.75 * (1 - 0.6 * t);
      return [add(along(path, t), [(r() - 0.5) * off, (r() - 0.5) * 0.6, (r() - 0.5) * off]), [q * 0.72, q * 0.95, q * 0.72]] as const;
    }));
  }

  /** A limb from the trunk's `line` to each mass, which starts its branches. */
  bear(line: readonly V3[], girth: number, from: number, to: number) {
    const lo = Math.min(...this.masses.map((b) => b.c[1])), hi = Math.max(...this.masses.map((b) => b.c[1]));
    for (const b of this.masses) {
      const p = along(line, lerp(from, to, (b.c[1] - lo) / Math.max(1, hi - lo)));
      b.hub = [lerp(b.c[0], p[0], 0.12), b.c[1] - b.r[1] * 0.45, lerp(b.c[2], p[2], 0.12)];
      const k = girth * (0.6 + 0.09 * b.r[0]);
      this.limb(p, b.hub, k, k * 0.3, { sides: 8, rings: 7, rise: 0.3, phase: b.phase, swing: 0.4 });
    }
  }
  /** Strands from under the masses: `n` of them, `lo` to `hi` metres long. */
  strands(n: number, lo: number, hi: number, layer: number, leaf: Leaf) {
    const { r } = this, from = this.masses.slice(1);
    for (let i = 0; i < n; i++) {
      const b = from[Math.floor(r() * from.length)], a = r() * TAU, k = 0.3 + 0.6 * r();
      hang(this, [b.c[0] + Math.cos(a) * b.r[0] * k, b.c[1] - b.r[1] * 0.5, b.c[2] + Math.sin(a) * b.r[2] * k], a, lo + r() * (hi - lo), 1 + r() * 0.7, layer, leaf, 0);
    }
  }
}

/** The living wood of the tree that turned to stone, as pale as the rest of it. */
const PALE_BARK = { ...BARK.oak, tile: 2.1, moss: 0.35, colour: hex('#BDB2A0') };
const GREAT_BARK = { ...BARK.oak, tile: 2.1, colour: hex('#857362') };
const barkOf = (kind: RuinKind, dress: Dress) => (kind === 'eldertree' ? PALE_BARK : dress === 'jungle' ? { ...BARK.jungle, tile: 2.4 } : dress === 'dry' ? BARK.acacia : GREAT_BARK);

const GROW: Readonly<Record<RuinKind, (t: Ruin) => void>> = {
  /** Up from the floor and out through the dome it broke, its roots down over the walls. */
  temple(t) {
    const { r, dress } = t, C = -25, line = [[0.5, 1, C - 0.5], [0.4, 6, C - 0.7], [0.2, 12, C - 0.8], [1.6, 22, C - 0.4], [3, 31, C - 0.6], [3.5, 38, C - 0.2]] as const;
    const ring = (n: number, off: number, out: number, y: number, f: () => V3) => { for (let i = 0; i < n; i++) { const a = off + ((i + (r() - 0.5) * 0.5) / n) * TAU, q = out * (0.85 + 0.3 * r()); t.mass([3 + Math.cos(a) * q, y + (r() - 0.5) * 2.2, C + Math.sin(a) * q], f()); } };
    t.mass([3.2, 45, C], [5, 3.6, 5]);
    ring(5, r() * TAU, 6.4, 42.4, () => [4 + r(), 2.8 + r() * 0.7, 4 + r()]);
    ring(8, r() * TAU, 11.4, 38.6, () => [3.4 + r() * 1.2, 2 + r() * 0.6, 3.4 + r() * 1.2]);
    ring(6, r() * TAU, 14, 34, () => [2.4 + r() * 0.9, 1.5 + r() * 0.4, 2.4 + r() * 0.9]);
    ring(4, r() * TAU, 14.6, 29.8, () => [1.7 + r() * 0.7, 1.2 + r() * 0.4, 1.7 + r() * 0.7]);
    t.tube(line, (u) => lerp(3, 1.15, u ** 0.8), { sides: 16, rings: 14, flare: (u, a) => 1 + 0.14 * Math.cos(a * 5 + u * 3) + 0.6 * Math.exp(-u * 12) });
    t.bear(line, 0.55, 0.8, 0.99);
    const strands = dress === 'jungle' ? [30, 4, 10] as const : dress === 'swamp' ? [46, 4, 11] as const : [10, 2, 5] as const;
    if (dress !== 'crimson') t.strands(t.level === 2 ? strands[0] / 3 : strands[0], strands[1], strands[2], LAYER.vine, dress === 'swamp' ? LEAF.willow : LEAF.moss);
    t.leaves({ ...CROWN[dress].leaf, layers: CROWN[dress].layers, per: 0.8, size: 1.85, inner: 0.5, wood: 0.034, flat: dress === 'crimson' ? 0.85 : 0.45 });
    for (let i = 0; i < 7; i++) {
      const a = 0.2 + i * 0.86, foot = 9 + 4 * r() - 4, p = (q: number, y: number, turn = 0): V3 => [Math.cos(a + turn) * q, y, C - Math.sin(a + turn) * q], wind = (r() - 0.5) * 0.24;
      const root = [p(4.6, 30.5), p(9.6, 26, wind * 0.3), p(10.7, 19, wind), p(11, 13, -wind * 0.6), p(11.4, foot, wind)];
      t.tube(root, (u) => lerp(0.72, 0.16, u), { sides: 8, rings: 14 });
      t.tube([along(root, 0.5), p(11, 14, wind + 0.12), p(11.2, 8 + 3 * r(), wind + 0.2)], (u) => lerp(0.34, 0.1, u), { sides: 6, rings: 8 });
      t.drape([p(10.1, 26, 0.22), p(10.5, 18, 0.2 + wind), p(10.7, 10 + 6 * r(), 0.24)], 1.6);
    }
    // It has the one side of the drum, thick at the roof's edge and thinner the further round and down.
    const side = -0.55 + r() * 0.3;
    const lumps: [V3, V3][] = [];
    for (let i = 0; i < 95; i++) {
      const u = (r() + r() - 1) * 1.5, y = 5 + 24 * Math.sqrt(r()), k = 1 - Math.abs(u) * 0.45, q = 10 - Math.max(0, y - 23) * 0.32;
      if (y < 27 - 24 * k * (0.6 + 0.6 * r())) continue;
      const a = side + u;
      lumps.push([[Math.cos(a) * q, y, C - Math.sin(a) * q], [1 + 0.7 * r(), 1.1 + 0.8 * r(), 1 + 0.7 * r()]]);
    }
    t.ivy(lumps.sort((p, q) => p[0][1] - q[0][1]));
  },
  /** The tree that turned to stone, in flower still: out of the ends of its boughs grow living ones, and what they carry lies over them in shelves. */
  eldertree(t) {
    const { r, dress } = t, look = { ...ELDER[dress].leaf, layers: ELDER[dress].layers, per: 0.62, size: 2.2, inner: 0.45, wood: 0.03, flat: 0.6, vary: 0.3, through: dress === 'crimson' ? 1 : 0.12 };
    const boughs: { from: V3; m: Tree['masses'] }[] = ([[0.3, 27, 23, 6], [2.4, 30, 25, 7], [4.2, 28, 20, 5], [5.4, 34, 21, 8], [1.3, 37, 19, 8], [3.3, 40, 17, 9], [4.9, 43, 13, 11], [0.2, 43, 12, 12]] as const).map(([a, z, l, up], i) => {
      const c = Math.cos(a), s = Math.sin(a), p = (out: number, side: number, y: number): V3 => [c * out - s * side, z + up + y, -(s * out + c * side)], w = 1.22 - 0.06 * i;
      const set: [V3, V3][] = [[p(l + 5.5, 0, 2.2), [6.2 * w, 2.9, 6.2 * w]], [p(l + 0.5, 6.5, 3 + r()), [5.6 * w, 2.7, 5.6 * w]], [p(l + 0.5, -6.5, 2.4 + r()), [5.6 * w, 2.7, 5.6 * w]], [p(l + 7.5, 5.5 * (r() - 0.5), -1.8), [3.6 * w, 1.6, 3.6 * w]]];
      for (const [at3, size] of set) t.mass(at3, size);
      return { from: p(l - 4, 0, -1.6), m: t.masses.slice(-4) };
    });
    t.mass([0, 58, 0], [7.5, 4.6, 7.5]);
    const top = r() * TAU;
    for (let i = 0; i < 6; i++) { const a = top + (i / 6) * TAU; t.mass([Math.cos(a) * 9.5, 54 + r() * 2, Math.sin(a) * 9.5], [6 + r(), 3.4 + r() * 0.6, 6 + r()]); }
    boughs.push({ from: [-0.8, 43, 0], m: t.masses.slice(-7) });
    for (const { from, m } of boughs) for (const b of m) {
      b.hub = [b.c[0], b.c[1] - b.r[1] * 0.5, b.c[2]];
      t.limb(from, b.hub, 0.95, 0.2, { sides: 8, rings: 9, rise: 0.12, phase: b.phase, swing: 0.3 });
    }
    if (dress !== 'crimson') t.strands(t.level === 2 ? 30 : 90, 3, dress === 'swamp' ? 11 : 6, LAYER.vine, ELDER[dress].leaf);
    t.leaves(look);
  },
  /** Two trees that found the deck, and ivy over its edge. */
  bridge(t) {
    const { r, dress } = t, W = 4.5;
    for (const [x, y, h] of [[-21, 0.4, 12.5], [-31, -1.5, 8.5]] as const) {
      const foot = at(x, y, 32.2), line = [foot, add(foot, [h * 0.04, h * 0.2, 0]), add(foot, [-h * 0.03, h * 0.42, h * 0.02]), add(foot, [h * 0.02, h * 0.62, 0])], a0 = r() * TAU, w = h * 0.24;
      t.mass(add(foot, [0, h * 0.86, 0]), [w, w * 0.72, w]);
      for (let i = 0; i < 6; i++) { const a = a0 + (i / 6) * TAU, q = h * (0.25 + 0.08 * r()); t.mass(add(foot, [Math.cos(a) * q, h * (0.58 + 0.14 * r()), Math.sin(a) * q]), [w * (0.7 + 0.2 * r()), w * 0.5, w * (0.7 + 0.2 * r())]); }
      t.tube(line, (u) => h * lerp(0.05, 0.02, u), { sides: 11, rings: 9, flare: (u, a) => 1 + (0.8 + 0.4 * Math.cos(a * 5)) * Math.exp(-u * 9) });
      t.bear(line, h * 0.014, 0.5, 0.98);
      t.leaves({ ...CROWN[dress].leaf, layers: CROWN[dress].layers, per: 1.6, size: 1.15, wood: 0.024 });
    }
    for (let i = 0; i < 17; i++) {
      const x = -44 + 58 * ((i + 0.7 * r()) / 17), s = i % 3 ? -1 : 1, l = 4 + 9 * r();
      t.drape([at(x, s * (W - 0.6), 33.2), at(x + 0.3, s * (W + 0.35), 32.6), at(x - 0.4, s * (W + 0.3), 32 - l * 0.5), at(x, s * (W + 0.25), 32 - l)], 1.5);
    }
  },
  /** The hill that hangs in the air: a tree in flower that leans out over its edge, brush, and what trails off the rim. */
  loft(t) {
    const { r, dress } = t, on = (a: number, w: number, z: number) => at(Math.cos(a) * w, Math.sin(a) * w, z), look = { ...ELDER[dress].leaf, layers: ELDER[dress].layers, per: 1.15, size: 1.45, inner: 0.5, wood: 0.028, flat: 0.5, vary: 0.3 };
    for (const [a, w, h, lean] of [[2.72, 12.4, 15, 3.4], [0.62, 12.8, 8.5, 1.4]] as const) {
      const foot = on(a, w, 39.8), out = add(on(a, 1, 0), [0, 0, 0]), line = [foot, add(add(foot, out, lean * 0.15), [0, h * 0.2, 0]), add(add(foot, out, lean * 0.5), [h * 0.04, h * 0.42, 0]), add(add(foot, out, lean), [0, h * 0.6, h * 0.03])], a0 = r() * TAU, q = h * 0.23, top = line[3];
      t.mass(add(top, [0, h * 0.27, 0]), [q, q * 0.7, q]);
      for (let i = 0; i < 7; i++) { const b = a0 + (i / 7) * TAU, k = h * (0.27 + 0.1 * r()); t.mass(add(top, [Math.cos(b) * k, h * (0.02 + 0.16 * r()), Math.sin(b) * k]), [q * (0.75 + 0.2 * r()), q * 0.5, q * (0.75 + 0.2 * r())]); }
      t.tube(line, (u) => h * lerp(0.052, 0.022, u), { sides: 11, rings: 10, flare: (u, b) => 1 + (0.9 + 0.5 * Math.cos(b * 5)) * Math.exp(-u * 9) });
      t.bear(line, h * 0.015, 0.45, 0.98);
      if (dress !== 'crimson') t.strands(t.level === 2 ? 5 : 16, 1.4, 4, LAYER.vine, ELDER[dress].leaf);
      t.leaves(look);
    }
    for (let i = 0; i < 9; i++) t.mass(on(-1 + 5.1 * ((i + r()) / 9), 8.5 + 7 * r(), 41.9), [1 + r(), 0.7 + 0.4 * r(), 1 + r()]);
    t.leaves({ ...CROWN[dress].leaf, layers: CROWN[dress].layers, per: 2, size: 0.8, inner: 0.4, wood: 0, bendTo: 0.3 });
    for (let i = 0; i < 15; i++) { const a = -0.95 + 5.05 * ((i + 0.8 * r()) / 15), l = 4 + 9 * r(), w = 17.6 + r(); t.drape([on(a, w - 1.6, 40.3), on(a, w, 39.6), on(a + 0.03, w + 0.2, 39 - l * 0.5), on(a, w - 0.5, 39 - l)], 1.35); }
  },
  gate(t) { for (const s of [-1, 1]) t.drape([at(s * 5.2, 0.4, 9.8), at(s * 6.5, 0.7, 7.6), at(s * 7.3, 0.9, 4), at(s * 7.4, 1.1, 0.6)], 0.95, 1.6); },
  head(t) { t.drape([at(-3.6, 12, 9.4), at(-5.4, 11.2, 7.4), at(-6.5, 10.2, 4.4), at(-6.9, 9.4, 1)], 1.25, 1.5); },
  king(t) { t.drape([at(2.4, 10, 9.2), at(3.2, 9.8, 6.2), at(3.4, 9.3, 2.2), at(3.8, 9, 0.4)], 1.05, 1.6); },
  spirit(t) { t.drape([at(-2.2, 9.4, 7.2), at(-2.9, 9.5, 4.6), at(-3.2, 9.3, 1.6), at(-3.5, 9.4, 0.3)], 0.95, 1.6); },
};

/** As trees/growTree.ts's growTree: the arrays of what grows on a landmark, at a level. */
export const growRuin = (kind: RuinKind, variant: number, level: number, apart = false) => grown(() => {
  const dress = DRESSES[variant], t = new Ruin(level, 2003 + variant * 71 + kind.length * 13, dress, barkOf(kind, dress));
  GROW[kind](t);
  return t;
}, apart);
