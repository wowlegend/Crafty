// A tree grown by arithmetic: a trunk and limbs as tapering tubes, branches fanning out of each limb's end through the
// round mass of leaves it carries, and along the branches real twigs (render/trees/leafLayers.ts), each a card cut close
// to its outline and bent under its own weight. A card's normal leans to its mass and to the whole crown, so the light
// falls on a few soft volumes and not on a thousand cards; how much sky each card sees through the leaves above it is
// worked out here and painted in, so the crown has its deep cool hollows at every hour.
//
// Three levels come from one tree: near, mid and far take the same limbs and masses and fewer, larger cards of the same
// shuffled list, so a tree keeps its outline as it crosses from one to the next.
//
// PURE and seeded: a (kind, variant, level) is the same arrays every time. render/trees/treeModels.job.ts runs it.
import { LAYER, rng } from './leafLayers.ts';
import { CAPS } from '../../world/caps.ts';
import { LEAFY, STRANDS, twigWords } from '../sward/twigs.ts';

const TAU = Math.PI * 2;
/** A place, a direction or a colour in linear light. */
export type V3 = readonly number[];
export type Leaf = { deep: V3; body: V3; tip: V3 };
type Bark = { layer: number; moss: number; colour: V3; tile: number; stretch: number; open?: number; heart?: V3 };
/** A round mass of leaves: its middle, its three radii, how thick it is, where its sway starts, and where its branches do. */
type Mass = { c: V3; r: V3; density: number; phase: number; hub?: V3 };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const add = (a: V3, b: V3, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const times = (a: V3, k: number) => [a[0] * k, a[1] * k, a[2] * k];
export const mix3 = (a: V3, b: V3, t: number) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** An sRGB hex as linear light. */
export const hex = (h: string) => [1, 3, 5].map((i: number) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

/** How a level thins the crown: the share of the cards it keeps, how much each grows to cover for the rest, and how many
 *  leaf clusters a card then holds across, so a leaf is a leaf's size at every distance. */
export const LEVELS = Object.freeze([{ keep: 1, grow: 1, across: 1 }, { keep: 0.46, grow: 1.32, across: 1 }, { keep: 0.32, grow: 1.62, across: 2 }]);

/** A twig's outline from its stem to its tip: how far along, and half how wide there, as shares of its length. The leaves of
 *  every twig layer are laid inside it (scripts/art/bake-foliage.py), so little of a card is empty. */
export const CARD = Object.freeze([[0, 0.2], [0.45, 0.5], [1, 0.32]]);
/** Afar a card is a square of twigs. */
const CARD_FAR = [[0, 0.5], [1, 0.5]];
/** Snow that lies on a bough. */
const SNOW_ON: V3 = hex('#DAE4F1');

// THE ARRAYS. Every vertex: position (metres from the trunk's foot), normal, uv, `tint` its colour (square-rooted, so
// eight bits hold the darks) with the sky it sees in alpha, `sway` how far wind moves it (the trunk's bend, its limb's
// swing, its leaf's flutter, and a phase), `skin` its texture layer, 1 for a leaf, how much sun it lets through, and how much of its own light it gives by night.
class Mesh {
  p: number[] = []; n: number[] = []; uv: number[] = []; tint: number[] = []; sway: number[] = []; skin: number[] = []; glow: number[] = []; i: number[] = [];

  get count() { return this.p.length / 3; }

  vert(p: V3, n: V3, u: number, v: number, c: V3, ao: number, sway: V3, layer: number, leaf: number, through: number, glow = 0) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.uv.push(u, v);
    this.tint.push(c[0], c[1], c[2], ao); this.sway.push(...sway); this.skin.push(layer, leaf, through); this.glow.push(glow);
    return this.count - 1;
  }

  /** `place` five floats a vertex (position, uv), `look` sixteen bytes (normal as 0..1, tint, sway, skin), and the index. */
  arrays() {
    const N = this.count, place = new Float32Array(N * 5), look = new Uint8Array(N * 16);
    const byte = (v: number) => Math.round(clamp01(v) * 255);
    for (let i = 0; i < N; i++) {
      place.set([this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2], this.uv[i * 2], this.uv[i * 2 + 1]], i * 5);
      const n = norm([this.n[i * 3], this.n[i * 3 + 1], this.n[i * 3 + 2]]), o = i * 16;
      for (let c = 0; c < 3; c++) {
        look[o + c] = byte(n[c] * 0.5 + 0.5);
        look[o + 4 + c] = byte(Math.sqrt(Math.max(0, this.tint[i * 4 + c])));
      }
      look[o + 7] = byte(this.tint[i * 4 + 3]);
      for (let c = 0; c < 4; c++) look[o + 8 + c] = byte(this.sway[i * 4 + c]);
      look[o + 12] = this.skin[i * 3]; look[o + 13] = byte(this.skin[i * 3 + 1]); look[o + 14] = byte(this.skin[i * 3 + 2]); look[o + 15] = byte(this.glow[i]);
    }
    return { place, look, index: new (N > 65535 ? Uint32Array : Uint16Array)(this.i) };
  }
}

/** A point along a list of points, `t` 0 to 1, with a soft curve through them (Catmull-Rom). */
export function along(pts: readonly V3[], t: number) {
  const n = pts.length - 1, f = clamp01(t) * n, i = Math.min(n - 1, Math.floor(f)), k = f - i;
  const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n, i + 2)];
  return [0, 1, 2].map((x) => 0.5 * (2 * b[x] + (c[x] - a[x]) * k + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * k * k + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * k * k * k));
}

export class Tree {
  m = new Mesh();
  masses: Mass[] = [];
  H = 1;
  level: number;
  r: () => number;
  bark: Bark;
  twigs: number[] | null;
  /** It sits for the picture that stands for it far off (world/farTreeAtlas.ts), taken once: its shoots are cards of their own. */
  sits = sitting;
  constructor(level: number, seed: number, bark: Bark) {
    this.level = level;
    this.twigs = wantsTwigs && level < 2 ? [] : null;
    this.r = rng(seed);
    this.bark = bark;
  }

  /** How far the trunk's own bend carries a point at height `y`. */
  bend(y: number) { return Math.pow(clamp01(y / this.H), 1.6); }

  /**
   * A tapering tube through `pts` of radius `rad(t)`: a trunk, a limb, a root. `flare(t, a)` widens it at an angle (the
   * root's spread). `swing` is how far its end moves with the limb it is.
   */
  tube(pts: readonly V3[], rad: (t: number) => number, { sides = 8, rings = 6, flare = null, swing = 0, phase = 0, colour = null, cap = false }: {
    sides?: number; rings?: number; flare?: ((t: number, a: number) => number) | null; swing?: number; phase?: number;
    colour?: ((p: V3, t: number) => V3) | null; cap?: boolean;
  } = {}) {
    const { m, bark } = this;
    const S = Math.max(3, Math.round(sides * [1, 0.7, 0.5][this.level])), R = Math.max(1, Math.round(rings * [1, 0.6, 0.35][this.level]));
    let side: V3 | null = null, run = 0, prev: V3 | null = null;
    const first = m.count;
    const girth = Math.max(1, Math.round(TAU * rad(0.3) / bark.tile));
    for (let i = 0; i <= R; i++) {
      const t = flare ? Math.pow(i / R, 1.5) : i / R, c = along(pts, t), ahead = along(pts, Math.min(1, t + 0.02)), back = along(pts, Math.max(0, t - 0.02));
      const d = norm(sub(ahead, back));
      side = side ? norm(sub(side, [d[0] * dot(side, d), d[1] * dot(side, d), d[2] * dot(side, d)])) : norm(Math.abs(d[1]) > 0.9 ? cross(d, [0, 0, 1]) : cross(d, [0, 1, 0]));
      const other = cross(d, side);
      if (prev) run += len(sub(c, prev));
      prev = c;
      const r = rad(t);
      for (let s = 0; s <= S; s++) {
        const a = (s % S) / S * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const out = [side[0] * ca + other[0] * sa, side[1] * ca + other[1] * sa, side[2] * ca + other[2] * sa];
        const k = flare ? flare(t, a) : 1;
        const p = add(c, out, r * k);
        // The flare turns the skin up toward the sky, so roots catch light on their backs.
        const n = flare ? norm(add(out, [0, 1, 0], clamp01((k - 1) * 0.55))) : out;
        const under = clamp01(0.62 + 0.38 * n[1] + 0.25 * (1 - Math.abs(d[1])) * n[1]);
        const crown = this.sky(p, 0.62);
        const ground = 0.6 + 0.4 * smooth(-0.1, 1.1, p[1]);
        const col = colour ? colour(p, t) : bark.colour;
        m.vert(p, n, s / S * girth, run / (bark.tile * bark.stretch), col, lerp(clamp01(lerp(0.55, 1, under) * crown * ground), 1, bark.open ?? 0), [this.bend(p[1]), swing * t, 0, phase], bark.layer, 0, bark.moss);
      }
    }
    for (let i = 0; i < R; i++) for (let s = 0; s < S; s++) {
      const a = first + i * (S + 1) + s, b = a + S + 1;
      m.i.push(a, a + 1, b, a + 1, b + 1, b);
    }
    if (cap) {
      const top = first + R * (S + 1), c = along(pts, 1), k = m.vert(add(c, [0, rad(1) * 0.1, 0]), [0, 1, 0], 0.5, 0.5, bark.heart || bark.colour, 0.8, [this.bend(c[1]), swing, 0, phase], bark.layer, 0, bark.moss);
      for (let s = 0; s < S; s++) m.i.push(top + s, top + s + 1, k);
    }
  }

  /** How much sky a point sees through the crown's masses: rays up and out, each dimmed by the leaves it crosses. */
  sky(p: V3, thick = 1) {
    if (this.masses.length === 0) return 1;
    let sum = 0, w = 0;
    for (const [d, k] of SKY_RAYS) {
      let through = 0;
      for (const b of this.masses) {
        // The ray against the ellipsoid, in the space where that is a unit sphere.
        const o = [(p[0] - b.c[0]) / b.r[0], (p[1] - b.c[1]) / b.r[1], (p[2] - b.c[2]) / b.r[2]];
        const q = [d[0] / b.r[0], d[1] / b.r[1], d[2] / b.r[2]];
        const A = dot(q, q), B = dot(o, q), C = dot(o, o) - 0.92, D = B * B - A * C;
        if (D <= 0) continue;
        const s = Math.sqrt(D), t1 = (-B + s) / A, t0 = Math.max(0, (-B - s) / A);
        if (t1 > t0) through += (t1 - t0) * b.density;
      }
      sum += k * Math.exp(-through * 0.55 * thick);
      w += k;
    }
    return sum / w;
  }

  /** A round mass of leaves at `c`. */
  mass(c: V3, r: V3 | number, density = 1) {
    this.masses.push({ c, r: typeof r === 'number' ? [r, r, r] : r, density, phase: this.r() });
  }

  /**
   * The crown: from the end of each mass's limb branches fan out to its skin, and twigs stand along them, `per` a square
   * metre of that skin, `size` metres long. `leaf` gives the layers and the colours (deep inside, the body, the sunlit
   * tips); `lift` how far a twig turns up from its branch, `hang` how far it and its branch bow down, `flat` 1 for leaves
   * held level.
   */
  crown({ layers, deep, body, tip, per, size, lift = 0.25, hang = 0.3, flat = 0.45, inner = 0.42, bendTo = 0.4, through = 1, swing = 1, vary = 0.5, wood = 0.02, each = 6 }: Leaf & {
    layers: readonly number[]; per: number; size: number; lift?: number; hang?: number; flat?: number; inner?: number; bendTo?: number; through?: number;
    swing?: number; vary?: number; wood?: number; each?: number;
  }) {
    const { r } = this;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const b of this.masses) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], b.c[k] - b.r[k]); hi[k] = Math.max(hi[k], b.c[k] + b.r[k]); }
    // The whole crown is lit about a point low in it, so its top reads sunlit and its skirts turn away.
    const heart = [(lo[0] + hi[0]) / 2, lerp(lo[1], hi[1], 0.3), (lo[2] + hi[2]) / 2];
    const cards: { at: V3; stem: V3; face: V3; out: V3; b: Mass; k: number; hue: number; size: number; bow: number; layer: number; phase: number }[] = [];
    const depth = (p: V3, b: Mass) => len([(p[0] - b.c[0]) / b.r[0], (p[1] - b.c[1]) / b.r[1], (p[2] - b.c[2]) / b.r[2]]);
    for (const b of this.masses) {
      const [rx, ry, rz] = b.r;
      const area = 4 * Math.PI * Math.pow((Math.pow(rx * ry, 1.6) + Math.pow(rx * rz, 1.6) + Math.pow(ry * rz, 1.6)) / 3, 1 / 1.6);
      const n = Math.max(4, Math.round(area * per * b.density / each)), off = r() * TAU, hue = (r() - 0.5) * vary;
      const hub = b.hub ?? [b.c[0], b.c[1] - ry * 0.35, b.c[2]];
      for (let i = 0; i < n; i++) {
        const y = 1 - 1.72 * (i + 0.5) / n, s = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + off + (r() - 0.5) * 0.5, reach = 0.72 + 0.24 * r();
        const end = [b.c[0] + Math.cos(a) * s * rx * reach, b.c[1] + y * ry * reach, b.c[2] + Math.sin(a) * s * rz * reach];
        const L = len(sub(end, hub));
        // Out of the hub upward, then over and down.
        const branch = [hub, add(mix3(hub, end, 0.42), [0, 1, 0], L * 0.16), add(mix3(hub, end, 0.76), [0, 1, 0], L * 0.1), add(end, [0, -1, 0], L * hang * 0.3)];
        if (this.level === 0 && wood > 0) this.tube(branch, (t: number) => lerp(wood * (0.6 + 0.5 * L), 0.007, t), { sides: 3, rings: 3, swing: swing * 0.6, phase: b.phase });
        for (let j = 0; j < each; j++) {
          const t = j === each - 1 ? 0.9 : lerp(0.34, 0.92, (j + 0.6 * r()) / (each - 1)), at = along(branch, t);
          const way = norm(sub(along(branch, Math.min(1, t + 0.08)), along(branch, t - 0.08)));
          const across = norm(cross(way, [0.01, 1, 0])), side = j === each - 1 ? (r() - 0.5) * 0.4 : (j % 2 ? 1 : -1) * (0.7 + 0.6 * r());
          const stem = norm(add(add(add(way, across, side), [0, 1, 0], lift + (r() - 0.5) * 0.5), [0, -1, 0], hang * 0.7));
          const long = size * (0.78 + 0.44 * r()), p = add(at, stem, long * 0.5), k = depth(p, b);
          // A twig buried in a neighbouring mass is never seen.
          if (k < inner || this.masses.some((o) => o !== b && depth(p, o) < 0.5)) continue;
          const out = norm([(p[0] - b.c[0]) / rx ** 2, (p[1] - b.c[1]) / ry ** 2, (p[2] - b.c[2]) / rz ** 2]);
          let face = add(add([0, flat, 0], out, 0.55), [r() - 0.5, r() - 0.5, r() - 0.5], 1.5);
          face = norm(sub(face, [stem[0] * dot(face, stem), stem[1] * dot(face, stem), stem[2] * dot(face, stem)]));
          cards.push({ at, stem, face, out, b, k: Math.min(1, k), hue: hue + (r() - 0.5) * 0.5, size: long, bow: 0.12 + 0.3 * hang + 0.12 * r(), layer: layers[Math.floor(r() * layers.length)], phase: r() });
        }
      }
    }
    // Shuffled once, before any level takes its share, so every level's cards are a sample of the whole crown.
    for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    const { keep, grow, across } = LEVELS[this.level];
    // From afar a leaf deep in the crown, seen through a gap, is only a dark speck: the far level keeps the outer ones.
    const pool = this.level < 2 ? cards : cards.filter((c) => c.k > 0.7);
    const n = Math.max(8, Math.round(cards.length * keep));
    const rows = this.level < 2 ? CARD : CARD_FAR;
    for (const c of pool.slice(0, n)) {
      const right = cross(c.stem, c.face), h = c.size * grow, sky = this.sky(add(add(c.at, c.stem, c.size * 0.5), c.out, 0.12));
      // Grown for those left out, a card keeps its middle where it was.
      const foot = add(c.at, c.stem, -(h - c.size) * 0.5);
      if (this.twigs && LEAFY.includes(c.layer)) {
        const p = add(c.at, c.stem, c.size * 0.55), nb = norm([(p[0] - c.b.c[0]) / c.b.r[0] ** 2, (p[1] - c.b.c[1]) / c.b.r[1] ** 2, (p[2] - c.b.c[2]) / c.b.r[2] ** 2]), n3 = norm(add(mix3(nb, norm(sub(p, heart)), bendTo), c.face, 0.14));
        const lit = clamp01(0.5 + 0.5 * n3[1]) * smooth(0.45, 1, c.k), ao = clamp01(sky);
        twigWords(this.twigs, { ...c, crown: n3, ao, col: mix3(mix3(deep, body, smooth(0.02, 0.4, ao)), tip, clamp01(lit * lit * smooth(0.35, 0.9, ao) * 0.62 + c.hue * 0.22 + 0.06)), sway: [this.bend(p[1]), swing * (0.35 + 0.65 * c.k), 0, (c.b.phase + c.phase * 0.12) % 1], through: through * lerp(0.45, 1, sky) });
        continue;
      }
      const first = this.m.count;
      for (const [v, half] of rows) for (const u of [-1, 1]) {
        // The twig bows as it goes, and its two sides fall away from its rib.
        const p = add(add(add(foot, c.stem, h * v), right, u * h * half), add([0, -1, 0], c.face, -0.35), h * (c.bow * v * v + 0.1 * half * 2));
        const nb = norm([(p[0] - c.b.c[0]) / c.b.r[0] ** 2, (p[1] - c.b.c[1]) / c.b.r[1] ** 2, (p[2] - c.b.c[2]) / c.b.r[2] ** 2]);
        const n3 = norm(add(mix3(nb, norm(sub(p, heart)), bendTo), c.face, 0.14));
        const lit = clamp01(0.5 + 0.5 * n3[1]) * smooth(0.45, 1, c.k), ao = clamp01(sky * (0.86 + 0.14 * v));
        let col = mix3(deep, body, smooth(0.02, 0.4, ao));
        col = mix3(col, tip, clamp01(lit * lit * smooth(0.35, 0.9, ao) * 0.62 + c.hue * 0.22 + 0.12 * v));
        this.m.vert(p, n3, 0.5 + u * half * across, v * across, col, ao, [this.bend(p[1]), swing * (0.35 + 0.65 * c.k), 0.15 + 0.85 * v, (c.b.phase + c.phase * 0.12) % 1], c.layer, 1, through * lerp(0.45, 1, sky));
      }
      for (let i = 0; i + 1 < rows.length; i++) { const o = first + i * 2; this.m.i.push(o, o + 1, o + 3, o, o + 3, o + 2); }
    }
    return heart;
  }

  /**
   * A long leaf along `pts` (a conifer's bough, a palm's frond, a curtain of willow, a vine): a strip `width(t)` metres
   * wide with its ribs along `pts`, folded down its middle by `fold`. `wide` is its cross direction.
   */
  strip(pts: readonly V3[], wide: V3, width: (t: number) => number, { layer, rows = 3, fold = 0, colour, ao, normal, swing = 1, phase = 0, flutter = 1, through = 0.8, v0 = 0, v1 = 1, flat = false, laden = false }: {
    layer: number; laden?: boolean; rows?: number; fold?: number; colour: (t: number, s: number) => V3; ao: (p: V3, t: number, s: number) => number;
    normal: (p: V3, t: number, s: number, face: V3) => V3; swing?: number; phase?: number; flutter?: number; through?: number; v0?: number; v1?: number; flat?: boolean;
  }) {
    if ((this.twigs || this.sits) && layer === LAYER.snow) { this.pillow(pts, wide, width, swing, phase); return; }
    if (this.twigs && layer === LAYER.frond) {
      // A palm's: a bowed stalk, and lengths of its comb of long leaves along it, shorter at the foot and the tip.
      const small = Math.min(1, len(sub(pts[pts.length - 1], pts[0])) / 1.8), n = small < 0.7 ? 5 : 8; // a fern's on a trunk is a third of a palm's
      this.tube([0, 0.3, 0.6, 1].map((u) => along(pts, u * 0.97)), (u: number) => 0.034 * small * (1 - 0.82 * u), { sides: 4, rings: 6, swing, phase, colour: () => hex('#8C9A4E') });
      for (let j = 0; j < n; j++) {
        const t = 0.1 + (0.86 * j) / n, at = along(pts, t), stem = norm(sub(along(pts, Math.min(1, t + 0.1)), at)), f = norm(cross(wide, stem)), face = f[1] < 0 ? [-f[0], -f[1], -f[2]] : f;
        twigWords(this.twigs, { at, stem, face, size: 0.68 * small * (0.55 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12))), bow: 0, col: colour(Math.min(1, t + 0.1), 1), ao: ao(at, Math.min(1, t + 0.15), 1), crown: normal(at, t, 0, face), hue: this.r() - 0.5, layer, sway: [this.bend(at[1]), swing * (0.3 + 0.7 * t), 0, phase], through });
      }
      return;
    }
    if (this.twigs && STRANDS[layer]) {
      // A curtain of strands, each a stalk with its leaves down both sides of it.
      const vine = layer === LAYER.vine, n = Math.max(1, Math.round(width(0.5) * (vine ? 1.9 : 3.6))), long = pts[0][1] - pts[pts.length - 1][1], step = vine ? 0.36 : 0.4;
      for (let q = 0; q < n; q++) {
        const off = (n === 1 ? 0 : q / (n - 1) - 0.5) * width(0.5) * 0.9 + (this.r() - 0.5) * 0.15, much = 0.62 + 0.38 * this.r(), own = phase + q * 0.37, sunk = 0.75 * this.r();
        const away = normal(pts[0], 0, 0, [0, 1, 0]);
        // It rises out of the crown and bows over, each from a height of its own: a straight end stood over the leaves like a stick, and ends in a row like a rail.
        const line = ([[0, -1, -0.6], [0, -0.45, -0.16], [0.03, 0, 0], [0.17, 0, 0], [0.4, 0, 0], [0.7, 0, 0], [1, 0, 0]] as const).map(([u, back, down]) =>
          add(add(add(along(pts, u * much), wide, off * (1 + 0.12 * Math.sin(u * 5 + q * 2))), [away[0], 0, away[2]], back), [0, down - sunk * (1 - u), 0])), steps = Math.max(2, Math.round((long * much) / step));
        this.tube(line, (u: number) => (vine ? 0.014 : 0.006) * Math.min(1, 0.4 + u * 4) * (1 - 0.6 * u), { sides: 3, rings: 6, swing: swing * 0.6, phase: own, colour: () => (vine ? hex('#5A5A38') : hex('#8A9A4A')) });
        for (let j = 0; j < steps; j++) {
          const u = 0.2 + (0.8 * (j + 0.4)) / steps, at = along(line, u), a = j * 2.4 + q, o = [Math.cos(a), 0, Math.sin(a)], stem = norm([o[0] * (vine ? 0.7 : 0.4), -1, o[2] * (vine ? 0.7 : 0.4)]), f = norm(add(o, [0, vine ? 0.7 : 0.4, 0]));
          twigWords(this.twigs, { at, stem, face: norm(sub(f, [stem[0] * dot(f, stem), stem[1] * dot(f, stem), stem[2] * dot(f, stem)])), size: 0.6 * (1.05 - 0.35 * u), bow: 0, col: colour(u, 0), ao: ao(at, u, 0), crown: normal(at, u, 0, f), hue: this.r() - 0.5, layer, sway: [this.bend(at[1]), swing * (0.2 + 0.8 * u), 0, own], through });
        }
      }
      return;
    }
    if (this.twigs ? LEAFY.includes(layer) : this.sits && layer === LAYER.spray) {
      // A bough of real shoots: twigs off both its sides and one at its tip, all lying as it does.
      const fir = layer === LAYER.spray, n = Math.max(fir ? 3 : 2, Math.min(5, Math.round(width(0.5) * 2.2))); // near its top a fir has short boughs, and is as close as lower down
      for (let j = 0; j <= n; j++) for (const s of j === n ? [0] : [-1, 1]) {
        const t = j === n ? 0.8 : 0.16 + 0.7 * (j + 0.5 + s * 0.18) / n, at = along(pts, t), d = norm(sub(along(pts, Math.min(1, t + 0.05)), along(pts, t - 0.05))), w = norm(sub(wide, [d[0] * dot(wide, d), d[1] * dot(wide, d), d[2] * dot(wide, d)]));
        const stem = norm(add(add(d, w, s * 0.95), [0, -1, 0], 0.1)), up = norm(cross(w, d)), flatly = up[1] < 0 ? [-up[0], -up[1], -up[2]] : up, size = (width(t) + (fir ? 0.3 * Math.max(0, 1 - width(0.5)) : 0)) * (s === 0 ? 0.42 : 0.56) * (1.05 - 0.3 * t), p = add(at, stem, size * 0.5);
        // A fir's shoots hang to either side of their bough like a roof: as flat as it grows, those over one's head were lines.
        const face = fir ? norm(add(flatly, w, s * 0.42)) : flatly;
        const shoot = { laden, at, stem, face: norm(sub(face, [stem[0] * dot(face, stem), stem[1] * dot(face, stem), stem[2] * dot(face, stem)])), size, bow: 0.16, col: colour(Math.min(1, t + 0.2), s), ao: ao(p, Math.min(1, t + 0.15), s), crown: normal(p, t, s, face), hue: this.r() - 0.5, layer, sway: [this.bend(p[1]), swing * (0.3 + 0.7 * t), 0, phase], through };
        if (this.twigs) twigWords(this.twigs, shoot); else this.shoot(shoot);
      }
      return;
    }
    const { m } = this, R = Math.max(1, Math.round(rows * [1, 0.67, 0.34][this.level]));
    const cols = fold && this.level < 2 ? [-1, 0, 1] : [-1, 1];
    const first = m.count;
    for (let i = 0; i <= R; i++) {
      const t = i / R, c = along(pts, t), d = norm(sub(along(pts, Math.min(1, t + 0.03)), along(pts, Math.max(0, t - 0.03))));
      const w = norm(sub(wide, [d[0] * dot(wide, d), d[1] * dot(wide, d), d[2] * dot(wide, d)]));
      const face = norm(cross(w, d));
      for (const s of cols) {
        const p = add(add(c, w, s * width(t) / 2), face, -Math.abs(s) * fold * width(t) / 2);
        const n = normal(p, t, s, face);
        m.vert(p, n, (s + 1) / 2, lerp(v0, v1, t), colour(t, s), ao(p, t, s), [this.bend(p[1]), swing * (0.3 + 0.7 * t), flutter * t, phase], layer, 1, flat ? 0 : through);
      }
    }
    const C = cols.length;
    for (let i = 0; i < R; i++) for (let s = 0; s < C - 1; s++) {
      const a = first + i * C + s, b = a + C;
      m.i.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }

  /** A twig as a card of its own, for a picture: the bough's own leaf in small. */
  private shoot({ at, stem, face, size, col, ao, crown, laden, layer }: { at: V3; stem: V3; face: V3; size: number; col: V3; ao: number; crown: V3; laden?: boolean; layer: number }) {
    const { m } = this, w = norm(cross(stem, face)), first = m.count, c = laden ? mix3(col, SNOW_ON, 0.12) : col;
    for (const [t, wide] of [[-0.12, 0.3], [0.45, 0.52], [1.1, 0.34]]) for (const s of [-1, 1]) m.vert(add(add(add(at, stem, t * size), w, s * wide * size), face, -t * t * 0.16 * size), crown, 0.5 + s * 0.5, clamp01((t + 0.12) / 1.22), c, ao, [0, 0, 0, 0], layer, 1, 0.5);
    for (const k of [0, 2]) m.i.push(first + k, first + k + 1, first + k + 2, first + k + 1, first + k + 3, first + k + 2);
  }

  /**
   * The snow that a bough of shoots carries: a thick soft pillow that lies along `pts` and hangs over to both sides, in lumps, with a round end that sags off
   * the bough's tip. White stains on the shoots alone left a tree speckled, with no boughs one could tell apart.
   */
  private pillow(pts: readonly V3[], wide: V3, width: (t: number) => number, swing: number, phase: number) {
    const { m, r } = this, long = len(sub(pts[pts.length - 1], pts[0])), near = this.level === 0, R = near ? 9 : 4, C = near ? 5 : 3, first = m.count, from = 0.2 + 0.16 * r(), to = 0.9 + 0.1 * r(), lump = r() * TAU, deep = 0.12 + 0.24 * Math.min(1, long / 2), heaps = long > 1 ? 2 + Math.floor(r() * 1.99) : 1, own = near || this.sits; // by the eye in heaps, one behind the other; from ten steps off in one, and over the needles, or they leave scraps of it to be seen
    for (let i = 0; i <= R; i++) {
      const u = lerp(i / R, 0.5 - 0.5 * Math.cos((Math.PI * i) / R), 0.75), t = lerp(from, to, u), c = along(pts, t), d = norm(sub(along(pts, Math.min(1, t + 0.04)), along(pts, t - 0.04))), w = norm(sub(wide, [d[0] * dot(wide, d), d[1] * dot(wide, d), d[2] * dot(wide, d)])), f = norm(cross(w, d)), up = f[1] < 0 ? [-f[0], -f[1], -f[2]] : f;
      // Round at both its ends, and never as wide twice.
      const round = Math.sqrt(Math.max(0, 1 - Math.abs(u * 2 - 1) ** 2.2)), heap = own ? 0.42 + 0.58 * Math.abs(Math.sin(Math.PI * heaps * u ** 0.85)) ** 0.7 : 1, half = (own ? 0.56 : 0.76) * Math.tanh(width(t) * (this.sits ? 0.54 : near ? 0.76 : 0.8)) * Math.min(1, round * 1.15) * heap * (1 + 0.2 * Math.sin(lump + u * 7.3)) + 0.004;
      for (let s = 0; s <= C; s++) {
        const q = (s / C) * 2 - 1, dome = Math.sqrt(Math.max(0, 1 - q * q)), rim = Math.abs(q) ** 3, side = q * half * (1 + 0.2 * Math.sin(lump * 2 + u * 11 + q * 5) - 0.16 * rim); // its edge turns in under it
        const high = (own ? 0.06 : 0.13) + deep * round * heap * dome * (0.8 + 0.3 * Math.sin(lump * 3 + u * 9 + q * 3)) - Math.abs(q) ** 1.6 * half * 0.42 - rim * deep * 0.55 * round, p = add(add(c, w, side), up, high);
        // (Of its picture it sees a finger's breadth, which is one grey: snow has no bark. Drawn very small instead, it was a weave to whoever stood close.)
        const n = norm(add(add([0, 0.25 + dome * 0.6, 0], up, 0.35 + dome), add([0, 0, 0], w, q * 1.1).map((v, k) => v + d[k] * (u - 0.5) * 1.5 * (1 - round * 0.5)) as V3, 1));
        m.vert(p, n, p[0] * 0.05, p[2] * 0.05, SNOW_ON, lerp(0.3, 1, dome ** 0.8) * lerp(0.7, 1, u) * lerp(0.8, 1, heap), [this.bend(p[1]), swing * (0.3 + 0.7 * t), 0, phase], LAYER.barkSmooth, 0, 0);
      }
    }
    for (let i = 0; i < R; i++) for (let s = 0; s < C; s++) { const a = first + i * (C + 1) + s, b = a + C + 1; m.i.push(a, a + 1, b, a + 1, b + 1, b); }
    // Closed below, or one who stands under the bough looks into a hollow shell.
    for (let i = 0; i < R; i++) { const a = first + i * (C + 1), b = a + C + 1; m.i.push(a + C, a, b + C, a, b, b + C); }
  }

  /** A trunk from the ground to `top`, wandering by `wander`, its foot spread into `roots` roots. Returns its line. */
  trunk({ height, r0, r1, wander = 0.3, roots = 5, flare = 1.1, flareH = 0.09, sides = 10, rings = 9, lean = [0, 0], power = 0.8, colour = null, cap = false }: {
    height: number; r0: number; r1: number; wander?: number; roots?: number; flare?: number; flareH?: number; sides?: number; rings?: number; lean?: V3;
    power?: number; colour?: ((p: V3, t: number) => V3) | null; cap?: boolean;
  }) {
    const { r } = this, pts: V3[] = [[0, -0.6, 0]], a0 = r() * TAU;
    const n = 4;
    for (let i = 0; i <= n; i++) {
      const t = i / n, w = wander * Math.sin(t * Math.PI * 0.9 + 0.2) * t;
      pts.push([lean[0] * t * t + Math.cos(a0 + t * 2.4) * w, height * t, lean[1] * t * t + Math.sin(a0 + t * 2.4) * w]);
    }
    const p1 = r() * TAU, p2 = r() * TAU;
    const spread = (t: number, a: number) => {
      const y = Math.max(0, along(pts, t)[1]);
      const k = Math.exp(-y / (height * flareH));
      return 1 + flare * k * (0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(a * roots + p1), 2) + 0.2 * Math.cos(a * 2 + p2)) + 0.05 * Math.cos(a * 3 + p2 + t * 4);
    };
    this.tube(pts, (t) => lerp(r0, r1, Math.pow(t, power)), { sides, rings, flare: spread, colour, cap });
    return pts;
  }

  /** A limb from `from` out to `to`, rising first and then reaching, as limbs do. */
  limb(from: V3, to: V3, r0: number, r1: number, { sides = 6, rings = 5, rise = 0.35, swing = 0.5, phase = 0 } = {}) {
    const d = sub(to, from), h = Math.hypot(d[0], d[2]);
    const mid = [from[0] + d[0] * 0.38, from[1] + d[1] * 0.38 + h * rise * 0.35, from[2] + d[2] * 0.38];
    const mid2 = [from[0] + d[0] * 0.72 + (this.r() - 0.5) * h * 0.12, from[1] + d[1] * 0.74 + h * rise * 0.18, from[2] + d[2] * 0.72 + (this.r() - 0.5) * h * 0.12];
    this.tube([from, mid, mid2, to], (t) => lerp(r0, r1, Math.pow(t, 0.85)), { sides, rings, swing, phase });
  }
}

const SKY_RAYS: [V3, number][] = [[[0, 1, 0], 1.3], ...[0, 1, 2, 3, 4].map((i): [V3, number] => [norm([Math.cos(i * TAU / 5), 0.9, Math.sin(i * TAU / 5)]), 1]),
  ...[0, 1, 2, 3].map((i): [V3, number] => [norm([Math.cos(i * TAU / 4 + 0.4), 0.12, Math.sin(i * TAU / 4 + 0.4)]), 0.6])];

export const BARK = {
  oak: { layer: LAYER.barkOak, moss: 0.9, colour: hex('#8C8075'), tile: 1.05, stretch: 1 },
  birch: { layer: LAYER.barkBirch, moss: 0.12, open: 0.5, colour: hex('#F5F2EA'), tile: 0.8, stretch: 1.1 },
  maple: { layer: LAYER.barkOak, moss: 0.7, colour: hex('#80766D'), tile: 0.8, stretch: 1.1 },
  pine: { layer: LAYER.barkPine, moss: 0.5, colour: hex('#8A6B58'), tile: 0.9, stretch: 1.15 },
  jungle: { layer: LAYER.barkSmooth, moss: 1, colour: hex('#A79C8E'), tile: 1.5, stretch: 1.2 },
  acacia: { layer: LAYER.barkOak, moss: 0.1, colour: hex('#947E69'), tile: 0.7, stretch: 1.2 },
  willow: { layer: LAYER.barkOak, moss: 1, colour: hex('#7C726A'), tile: 0.95, stretch: 1 },
  palm: { layer: LAYER.barkPalm, moss: 0.05, colour: hex('#AE9A80'), tile: 0.8, stretch: 1.4 },
  snag: { layer: LAYER.barkOak, moss: 0.9, colour: hex('#A69D90'), tile: 0.9, stretch: 1.5 },
};

/** Colours are sRGB as painted: deep in the crown, its body, and its young outer leaves. */
export const LEAF = {
  oak: { deep: hex('#24541D'), body: hex('#578D2A'), tip: hex('#AABB41') },
  oakWarm: { deep: hex('#2F541D'), body: hex('#6E922B'), tip: hex('#BCC348') },
  birch: { deep: hex('#396423'), body: hex('#7BA432'), tip: hex('#C5CC56') },
  mapleGreen: { deep: hex('#2D5822'), body: hex('#729B2D'), tip: hex('#C3C646') },
  mapleGold: { deep: hex('#A06A26'), body: hex('#E0A332'), tip: hex('#FFD75E') },
  mapleRed: { deep: hex('#A22A20'), body: hex('#E2482C'), tip: hex('#FF9148') },
  pine: { deep: hex('#184430'), body: hex('#367149'), tip: hex('#7BA264') },
  snow: { deep: hex('#14322C'), body: hex('#275443'), tip: hex('#527E66') }, // dark, for the snow to lie on
  jungle: { deep: hex('#184A26'), body: hex('#45892C'), tip: hex('#97BB3F') },
  acacia: { deep: hex('#475822'), body: hex('#879633'), tip: hex('#C9C056') },
  willow: { deep: hex('#3B5B26'), body: hex('#819D3D'), tip: hex('#C5CA64') },
  palm: { deep: hex('#245429'), body: hex('#629632'), tip: hex('#B2C34D') },
  sapling: { deep: hex('#356924'), body: hex('#699630'), tip: hex('#B3C246') },
  great: { deep: hex('#225124'), body: hex('#548D2E'), tip: hex('#ABC046') },
  coral: { deep: hex('#EE7078'), body: hex('#FFA58E'), tip: hex('#FFE0C0') },
  moss: { deep: hex('#47652A'), body: hex('#74903A'), tip: hex('#AEBD58') },
};

const ringed = <T>(r: () => number, n: number, off: number, f: (a: number, i: number) => T) => Array.from({ length: n }, (_, i) => f(off + (i + (r() - 0.5) * 0.45) / n * TAU, i));

/** Limbs from the trunk's line to the under-heart of each mass, where its branches start. */
function carry(t: Tree, line: readonly V3[], { r = 0.16, from = [0.45, 0.95], sides = 6, rise = 0.35 } = {}) {
  for (const b of t.masses) {
    const reach = Math.hypot(b.c[0], b.c[2]);
    const at = along(line, lerp(1 / (line.length - 1), 1, clamp01(lerp(from[0], from[1], clamp01((b.c[1] - reach * 0.55) / t.H * 1.25)))));
    if (at[1] > b.c[1] - 0.2) at[1] = Math.max(0.8, b.c[1] - 0.4 - reach * 0.4);
    b.hub = [b.c[0] * 0.94 + at[0] * 0.06, b.c[1] - b.r[1] * 0.42, b.c[2] * 0.94 + at[2] * 0.06];
    const rr = r * (0.62 + 0.14 * b.r[0]);
    t.limb(at, b.hub, rr, rr * 0.3, { sides, rings: 7, rise, phase: b.phase });
  }
}

function maple(level: number, v: number, seed: number, H: number, leaf: Leaf | null) {
  const t = new Tree(level, seed, BARK.maple), { r } = t;
  t.H = H;
  const lean = [(r() - 0.5) * 1.6, (r() - 0.5) * 1.6], off = r() * TAU;
  const shelves = [[0.42, 3.1, 4], [0.6, 2.7, 4], [0.78, 1.8, 3], [0.94, 0.4, 1]];
  shelves.forEach(([y, w, n], s) => ringed(r, n, off + s * 1.1, (a) => t.mass([lean[0] * y + Math.cos(a) * w * (0.75 + 0.35 * r()), H * y + (r() - 0.5) * 0.5, lean[1] * y + Math.sin(a) * w * (0.75 + 0.35 * r())], [1.55 + r() * 0.45, 0.52 + r() * 0.14, 1.55 + r() * 0.45], 1.1)));
  const line = t.trunk({ height: H * 0.82, r0: 0.3, r1: 0.07, lean, wander: 0.5, roots: 4, flare: 1.0 });
  carry(t, line, { r: 0.12, from: [0.26, 0.96], rise: 0.25 });
  if (leaf) t.crown({ layers: [LAYER.maple, LAYER.maple2], ...leaf, per: 2.3, size: 0.98, flat: 0.9, hang: 0.35, bendTo: 0.3, through: 1.15 });
  roots(t, line, 0.34);
  return t;
}

const GROW: Record<TreeKind, (level: number, v: number) => Tree> = {
  // The broad oak: a stout leaning trunk, limbs from head height, a wide dome in cloud-like masses.
  oak(level: number, v: number) {
    const t = new Tree(level, 101 + v * 17, BARK.oak), { r } = t;
    const [H, W, low] = [[9.2, 3.5, 1], [10.8, 3.1, 0.6], [8.2, 3.9, 1.2], [9.8, 3.4, 0.9]][v];
    t.H = H;
    const lean = [(r() - 0.5) * 1.1, (r() - 0.5) * 1.1], off = r() * TAU;
    t.mass([lean[0] * 0.9, H - 1.75, lean[1] * 0.9], [2.0, 1.6, 2.0]);
    ringed(r, 3, off, (a) => t.mass([lean[0] * 0.8 + Math.cos(a) * W * 0.52, H - 2.6 + r() * 0.7, lean[1] * 0.8 + Math.sin(a) * W * 0.52], [1.75 + r() * 0.35, 1.35 + r() * 0.2, 1.75 + r() * 0.35]));
    ringed(r, 5, off + 0.7, (a) => t.mass([lean[0] * 0.5 + Math.cos(a) * W * (0.86 + 0.2 * r()), H * 0.52 + (r() - 0.35) * 1.3, lean[1] * 0.5 + Math.sin(a) * W * (0.86 + 0.2 * r())], [1.35 + r() * 0.5, 1.0 + r() * 0.25, 1.35 + r() * 0.5]));
    ringed(r, Math.round(3 * low), off + 1.9, (a) => t.mass([Math.cos(a) * W * 1.02, H * 0.4 + r() * 0.5, Math.sin(a) * W * 1.02], [0.95 + r() * 0.3, 0.7 + r() * 0.15, 0.95 + r() * 0.3]));
    const line = t.trunk({ height: H * 0.72, r0: 0.46, r1: 0.17, lean, wander: 0.35, roots: 5, flare: 1.7, flareH: 0.055, sides: 15, rings: 12 });
    carry(t, line, { r: 0.2, from: [0.36, 0.95], sides: 8 });
    t.crown({ layers: [LAYER.broad, LAYER.broad2], ...(v === 2 ? LEAF.oakWarm : LEAF.oak), per: 2.3, size: 1.05, wood: 0.026 });
    roots(t, line, 0.5);
    return t;
  },
  // The birch: slim pale stems, a tall loose crown the sky shows through, its sprays hanging.
  birch(level: number, v: number) {
    const t = new Tree(level, 211 + v * 23, BARK.birch), { r } = t;
    const stems = [[[0, 0, 11.5]], [[-0.25, 0.1, 10.6], [0.35, -0.2, 9.0]], [[0, 0, 12.6]], [[-0.3, -0.2, 9.8], [0.3, 0.1, 11.2], [0.05, 0.45, 8.0]]][v];
    t.H = Math.max(...stems.map((s: V3) => s[2]));
    const lines = stems.map(([x, z, H], s: number) => {
      const a = Math.atan2(z, x || 0.01), out = stems.length > 1 ? 1.5 : (r() - 0.5) * 1.4;
      const line = [[x * 0.5, -0.5, z * 0.5], [x, 0.4, z], [x + Math.cos(a) * out * 0.35, H * 0.4, z + Math.sin(a) * out * 0.35], [x + Math.cos(a) * out * 0.75, H * 0.72, z + Math.sin(a) * out * 0.75], [x + Math.cos(a) * out * 0.9, H * 0.97, z + Math.sin(a) * out * 0.9]];
      const n = stems.length > 1 ? 7 : 11;
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1), c = along(line, 0.42 + 0.56 * k), b = i * 2.4 + s + r(), w = (1 - k * 0.8) * 1.25 * (i === n - 1 ? 0.1 : 1);
        t.mass([c[0] + Math.cos(b) * w, c[1] - 0.1, c[2] + Math.sin(b) * w], [1.2 - 0.5 * k + r() * 0.25, 1.05 - 0.2 * k + r() * 0.2, 1.2 - 0.5 * k + r() * 0.25], 0.85);
      }
      return line;
    });
    lines.forEach((line, s) => {
      const k = stems[s][2] / 11.5;
      t.tube(line, (u) => lerp(0.2, 0.035, Math.pow(u, 0.9)) * k, { sides: 8, rings: 9, flare: (u: number, a: number) => 1 + 0.55 * Math.exp(-Math.max(0, along(line, u)[1]) / 0.35) * (0.6 + 0.4 * Math.cos(a * 4)), colour: (p) => mix3(hex('#4A4038'), BARK.birch.colour, smooth(0, 0.55, p[1] + 0.2 * Math.sin(p[0] * 9 + p[2] * 7))) });
    });
    const n = t.masses.length / lines.length;
    t.masses.slice().forEach((b, i: number) => {
      const line = lines[Math.floor(i / n)], at = along(line, 0.42 + 0.46 * ((i % n) / (n - 1)));
      t.limb(at, [b.c[0], b.c[1] + 0.1, b.c[2]], 0.055, 0.012, { sides: 4, rings: 3, rise: 0.7, phase: b.phase });
    });
    t.crown({ layers: [LAYER.birch], ...LEAF.birch, per: 1.9, size: 0.95, lift: -0.1, hang: 0.95, flat: 0.2, inner: 0.2, through: 1.1, swing: 1.4, wood: 0.012 });
    return t;
  },
  // The maple: forked low, its leaves in wide level shelves with sky between.
  maple: (level: number, v: number) => maple(level, v, 307 + v * 29, [7.8, 8.8, 7.0, 8.2][v], [LEAF.mapleGold, LEAF.mapleGreen, LEAF.mapleRed, LEAF.mapleGold][v]),
  // The tree by a mended place, and the same one bare while the place is broken: limb for limb, so its leaves come onto it.
  coral: (level: number, v: number) => maple(level, v, 1301 + v * 29, [8.2, 7.6][v], LEAF.coral),
  coralbare: (level: number, v: number) => maple(level, v, 1301 + v * 29, [8.2, 7.6][v], null),
  // Spruce, and every other one a Scots pine.
  pine: (level: number, v: number) => (v % 2 ? scots(level, v) : conifer(level, v, false)),
  snowpine: (level: number, v: number) => conifer(level, v, true),
  // The rain forest's tall one: buttress roots, a clear pale trunk, a wide double-decked crown hung with vines.
  jungle(level: number, v: number) {
    const t = new Tree(level, 503 + v * 37, BARK.jungle), { r } = t;
    const [H, W] = [[15.5, 4.3], [18, 3.8], [13.5, 4.6]][v];
    t.H = H;
    const lean = [(r() - 0.5) * 1.8, (r() - 0.5) * 1.8], off = r() * TAU;
    t.mass([lean[0], H - 1.5, lean[1]], [2.4, 1.3, 2.4]);
    ringed(r, 5, off, (a) => t.mass([lean[0] + Math.cos(a) * W * (0.72 + 0.2 * r()), H - 2.5 + (r() - 0.5) * 0.9, lean[1] + Math.sin(a) * W * (0.72 + 0.2 * r())], [1.9 + r() * 0.5, 0.95 + r() * 0.2, 1.9 + r() * 0.5]));
    ringed(r, 3, off + 1, (a) => t.mass([lean[0] * 0.7 + Math.cos(a) * W * 0.8, H * 0.62 + (r() - 0.5) * 1.4, lean[1] * 0.7 + Math.sin(a) * W * 0.8], [1.45 + r() * 0.4, 0.75 + r() * 0.2, 1.45 + r() * 0.4]));
    const line = t.trunk({ height: H * 0.88, r0: 0.5, r1: 0.2, lean, wander: 0.4, roots: 5, flare: 0.8, flareH: 0.05, rings: 11 });
    // Buttresses: thin blades of root standing off the trunk.
    ringed(r, 5, r() * TAU, (a) => {
      const R = 1.35 + r() * 0.6, h = 1.7 + r() * 1.1;
      t.tube([[Math.cos(a) * 0.25, h, Math.sin(a) * 0.25], [Math.cos(a) * 0.62, h * 0.42, Math.sin(a) * 0.62], [Math.cos(a + 0.08) * R * 0.75, 0.22, Math.sin(a + 0.08) * R * 0.75], [Math.cos(a + 0.14) * R * 1.25, -0.35, Math.sin(a + 0.14) * R * 1.25]], (u: number) => lerp(0.16, 0.13, u), { sides: 6, rings: 6 });
    });
    carry(t, line, { r: 0.17, from: [0.5, 0.99], rise: 0.4 });
    t.crown({ layers: [LAYER.jungle], ...LEAF.jungle, per: 1.6, size: 1.35, hang: 0.5, wood: 0.024 });
    hangVines(t, level === 2 ? 4 : 12, 2.2, 5.5);
    // And woody ones as thick as an arm, that climbed it once and hang free of it now: down to the ground, or in a bight from bough to bough.
    if (level < 2) {
      ringed(r, 4, r() * TAU, (a) => {
        const R = W * (0.35 + 0.5 * r()), y = H * (0.58 + 0.12 * r()), slack = 0.5 + 0.9 * r(), b = a + (r() - 0.5) * 0.7, away = R * (0.45 + 0.75 * r());
        liana(t, [[Math.cos(a) * R, y, Math.sin(a) * R], [Math.cos(a) * (R + slack * 0.3), y * 0.62, Math.sin(a) * (R + slack * 0.3)], [Math.cos(b) * (away + slack), y * 0.26, Math.sin(b) * (away + slack)], [Math.cos(b) * away, -0.5, Math.sin(b) * away]], 0.035 + 0.03 * r());
      });
      ringed(r, 2, r() * TAU, (a) => {
        const b = a + 1.1 + r() * 0.8, R = W * 0.62, y = H * 0.62, low = 2.6 + r() * 1.6, c = (a + b) / 2, at = (q: number, k: number, h: number): V3 => [Math.cos(q) * k, h, Math.sin(q) * k];
        liana(t, [at(a, R, y), at(lerp(a, c, 0.35), R * 1.06, lerp(low, y, 0.42)), at(c, R * 1.12, low), at(lerp(b, c, 0.35), R * 1.06, lerp(low, y, 0.5)), at(b, R, y + 0.6)], 0.03 + 0.018 * r());
      });
      // Ferns and bromeliads that never touch the ground: they sit on the trunk, and thickest where the boughs leave it.
      for (const [k, i] of [0.2, 0.3, 0.43, 0.55, 0.63, 0.7].map((k, i) => [k + (r() - 0.5) * 0.08, i])) perch(t, along(line, k), lerp(0.42, 0.24, k), i * 2.4 + r(), 0.6 + 0.6 * r(), i % 3 === 1);
    }
    return t;
  },
  // The acacia: a forked trunk opening like a hand under flat plates of leaf.
  acacia(level: number, v: number) {
    const t = new Tree(level, 601 + v * 41, BARK.acacia), { r } = t;
    const [H, W] = [[7.4, 3.4], [6.4, 3.9], [8.4, 3.0]][v];
    t.H = H;
    const off = r() * TAU, lean = [(r() - 0.5) * 1.6, (r() - 0.5) * 1.6];
    t.mass([lean[0], H - 0.45, lean[1]], [1.9, 0.48, 1.9]);
    ringed(r, 5, off, (a) => t.mass([lean[0] + Math.cos(a) * W * (0.65 + 0.25 * r()), H - 0.8 + (r() - 0.5) * 0.55, lean[1] + Math.sin(a) * W * (0.65 + 0.25 * r())], [1.65 + r() * 0.4, 0.42 + r() * 0.1, 1.65 + r() * 0.4]));
    ringed(r, 2, off + 2, (a) => t.mass([Math.cos(a) * W * 0.95, H * 0.68, Math.sin(a) * W * 0.95], [1.1, 0.34, 1.1]));
    const line = t.trunk({ height: H * 0.5, r0: 0.3, r1: 0.19, lean: [lean[0] * 0.5, lean[1] * 0.5], wander: 0.4, roots: 4, flare: 0.8, rings: 6 });
    carry(t, line, { r: 0.13, from: [0.8, 1], rise: 0.12 });
    t.crown({ layers: [LAYER.acacia], ...LEAF.acacia, per: 2.3, size: 1.0, flat: 1.6, lift: 0.1, hang: 0.1, bendTo: 0.2, through: 0.9 });
    return t;
  },
  // The willow: a bowed trunk and long curtains of leaves that brush the ground.
  willow(level: number, v: number) {
    const t = new Tree(level, 701 + v * 43, BARK.willow), { r } = t;
    const [H, W] = [[8.2, 3.2], [7.2, 3.6], [9.2, 3.0]][v];
    t.H = H;
    const lean = [(r() - 0.5) * 2.2, (r() - 0.5) * 2.2], off = r() * TAU;
    t.mass([lean[0], H - 1.5, lean[1]], [1.9, 1.35, 1.9]);
    ringed(r, 5, off, (a) => t.mass([lean[0] * 0.8 + Math.cos(a) * W * 0.68, H - 2.6 + r() * 0.6, lean[1] * 0.8 + Math.sin(a) * W * 0.68], [1.5 + r() * 0.3, 1.05, 1.5 + r() * 0.3]));
    const line = t.trunk({ height: H * 0.66, r0: 0.44, r1: 0.18, lean, wander: 0.55, roots: 6, flare: 1.3 });
    carry(t, line, { r: 0.17, from: [0.45, 0.98], rise: 0.5 });
    t.crown({ layers: [LAYER.broad2], ...LEAF.willow, per: 0.9, size: 0.95, hang: 0.8 });
    const n = [46, 26, 13][level], c = [lean[0] * 0.8, 0, lean[1] * 0.8];
    for (let i = 0; i < n; i++) {
      const a = (i + r() * 0.6) / n * TAU * (level === 2 ? 1 : 2), R = W * (i % 2 ? 1.12 : 0.72) + (r() - 0.5) * 0.7, y0 = H - 2.4 - (R / W) * 0.9 + r() * 1.1;
      const y1 = Math.max(0.9, y0 - 2.4 - r() * 3.4);
      hang(t, [c[0] + Math.cos(a) * R, y0, c[2] + Math.sin(a) * R], a, y0 - y1, (level === 2 ? 2.4 : 1.35) * (0.85 + 0.3 * r()), LAYER.willow, LEAF.willow, 0.25);
    }
    roots(t, line, 0.52);
    return t;
  },
  // The palm: a long bowed trunk and a fountain of fronds.
  palm(level: number, v: number) {
    const t = new Tree(level, 809 + v * 47, BARK.palm), { r } = t;
    const H = [7.6, 9.2, 6.2][v], a = r() * TAU, bow = [1.6, 2.4, 1.1][v];
    t.H = H;
    const top = [Math.cos(a) * bow, H, Math.sin(a) * bow];
    const line = [[-Math.cos(a) * 0.1, -0.6, -Math.sin(a) * 0.1], [0, 0, 0], [Math.cos(a) * bow * 0.22, H * 0.34, Math.sin(a) * bow * 0.22], [Math.cos(a) * bow * 0.6, H * 0.7, Math.sin(a) * bow * 0.6], top];
    t.tube(line, (u: number) => lerp(0.23, 0.13, u) + 0.16 * Math.exp(-Math.max(0, along(line, u)[1]) / 0.4), { sides: 9, rings: 11 });
    const n = [24, 15, 9][level];
    for (let i = 0; i < n; i++) {
      const b = i * 2.39996 + r() * 0.3, k = i / n, up = lerp(2.3, -0.1, k), L = 3.5 * (0.85 + 0.3 * r());
      const o = [Math.cos(b), 0, Math.sin(b)], reach = L * lerp(0.62, 0.86, k);
      const pts = [top, add(top, [o[0] * reach * 0.36, up * 0.62 + 0.3, o[2] * reach * 0.36]), add(top, [o[0] * reach * 0.76, up * 0.72 + 0.12, o[2] * reach * 0.76]), add(top, [o[0] * reach * 1.06, up * 0.5 - 0.85, o[2] * reach * 1.06])];
      const old = k > 0.86;
      t.strip(pts, cross(o, [0, 1, 0]), () => (level === 2 ? 1.6 : 1.2), {
        layer: LAYER.frond, rows: 5, fold: 0.42, phase: r(), swing: 1.2, flutter: 1.4,
        colour: (u) => mix3(mix3(LEAF.palm.deep, LEAF.palm.body, smooth(0, 0.35, u)), old ? hex('#B59A4C') : LEAF.palm.tip, old ? 0.7 : 0.55 * u),
        ao: (_p, u) => clamp01(lerp(0.35, 1, smooth(0, 0.4, u)) * lerp(1, 0.62, k)), normal: (_p, _u, s, f) => norm(add([f[0], Math.abs(f[1]) + 0.5, f[2]], o, 0.5 + s * 0.1)),
      });
    }
    if (level < 2) for (let i = 0; i < 4; i++) {
      const b = i * 1.7, c = add(top, [Math.cos(b) * 0.24, -0.26, Math.sin(b) * 0.24]);
      t.tube([add(c, [0, 0.17, 0]), add(c, [0, 0.08, 0]), c, add(c, [0, -0.16, 0])], (u: number) => 0.02 + 0.14 * Math.sin(Math.PI * clamp01(u * 0.96 + 0.02)), { sides: 6, rings: 4, colour: () => hex('#7C5C38') });
    }
    return t;
  },
  // A dead tree, silver and broken, moss in its forks.
  snag(level: number, v: number) {
    const t = new Tree(level, 907 + v * 53, BARK.snag), { r } = t;
    const H = [6.4, 4.2, 7.6][v];
    t.H = H * 1.3;
    const line = t.trunk({ height: H, r0: 0.36, r1: v === 1 ? 0.24 : 0.08, lean: [(r() - 0.5) * 1.5, (r() - 0.5) * 1.5], wander: 0.5, roots: 5, flare: 1.2, power: 1.1, cap: v === 1 });
    const n = v === 1 ? 3 : 7;
    for (let i = 0; i < n; i++) {
      const k = 0.38 + 0.55 * (i / n), at = along(line, k + 0.04), a = i * 2.4 + r(), L = (1 - k) * 3.2 + 0.5 + r() * 0.8, to = add(at, [Math.cos(a) * L, L * (0.35 + 0.4 * r()), Math.sin(a) * L]);
      t.limb(at, to, 0.1 * (1.25 - k), 0.02, { sides: 5, rings: 4, rise: -0.25 });
      if (level < 2 && L > 1) for (const s of [-1, 1]) t.strip([mix3(at, to, 0.55), mix3(at, add(to, [0, 0.3, 0]), 0.95), add(to, [Math.cos(a + s * 0.5) * 0.8, 0.55, Math.sin(a + s * 0.5) * 0.8])], norm([-Math.sin(a) * 0.6, s * 0.7, Math.cos(a) * 0.6]), () => 1.25, {
        layer: LAYER.twigs, rows: 2, colour: () => hex('#8C8072'), ao: () => 0.85, normal: () => norm([Math.cos(a), 0.8, Math.sin(a)]), flat: true, flutter: 0.2, swing: 0.5, phase: r(),
      });
    }
    return t;
  },
  // A young tree, or a tall bush: what stands at the wood's edge.
  sapling(level: number, v: number) {
    const t = new Tree(level, 1009 + v * 59, BARK.oak), { r } = t;
    const H = [3.1, 2.3, 3.8][v];
    t.H = H * 1.4;
    const n = [4, 5, 5][v], off = r() * TAU;
    t.mass([0, H - 0.55, 0], [0.62, 0.62, 0.62], 1.2);
    ringed(r, n, off, (a, i) => { const y = lerp(0.36, 0.72, i / (n - 1)); t.mass([Math.cos(a) * 0.62, H * y, Math.sin(a) * 0.62], [0.58 + r() * 0.16, 0.5 + r() * 0.1, 0.58 + r() * 0.16], 1.2); });
    const line = t.trunk({ height: H * 0.82, r0: 0.075, r1: 0.02, wander: 0.15, roots: 3, flare: 0.8, sides: 6, rings: 5 });
    carry(t, line, { r: 0.035, from: [0.2, 0.95], sides: 4 });
    t.crown({ layers: [LAYER.broad2, LAYER.birch], ...LEAF.sapling, per: 5, size: 0.62, inner: 0.2, through: 1.15, swing: 1.6, wood: 0.012, each: 4 });
    return t;
  },
  bigcap: (level: number, v: number) => mushroom('bigcap', level, v),
  stool: (level: number, v: number) => mushroom('stool', level, v),
  // The great tree: one in a valley, seen across it, old as the hills. The fourth is gold, and stands on the Isleback alone (world/islebackWood.ts).
  great(level: number, v: number) {
    const t = new Tree(level, 1103 + v * 61, { ...BARK.oak, tile: 2.1, colour: hex('#857362') }), { r } = t;
    const [H, W] = [[30, 11.5], [34, 10.5], [27, 13], [27, 14]][v];
    t.H = H;
    const lean = [(r() - 0.5) * 3, (r() - 0.5) * 3], off = r() * TAU;
    t.mass([lean[0], H - 4, lean[1]], [5.2, 3.8, 5.2]);
    ringed(r, 4, off, (a) => t.mass([lean[0] + Math.cos(a) * W * 0.5, H - 6.4 + r() * 1.6, lean[1] + Math.sin(a) * W * 0.5], [4.4 + r(), 3.2 + r() * 0.6, 4.4 + r()]));
    ringed(r, 7, off + 0.5, (a) => t.mass([Math.cos(a) * W * (0.85 + 0.2 * r()), H * 0.57 + (r() - 0.4) * 3.4, Math.sin(a) * W * (0.85 + 0.2 * r())], [3.3 + r() * 1.1, 2.2 + r() * 0.5, 3.3 + r() * 1.1]));
    ringed(r, 5, off + 1.4, (a) => t.mass([Math.cos(a) * W * 1.05, H * 0.4 + r() * 1.6, Math.sin(a) * W * 1.05], [2.1 + r() * 0.8, 1.4 + r() * 0.4, 2.1 + r() * 0.8]));
    const line = t.trunk({ height: H * 0.7, r0: 1.75, r1: 0.6, lean, wander: 1.1, roots: 6, flare: 0.75, flareH: 0.075, sides: 18, rings: 14 });
    // A root comes out of the trunk high up as a low ridge, leaves it at a flat angle, and only then turns out over the ground.
    const skin = (y: number) => lerp(1.75, 0.6, Math.pow(clamp01(y / (H * 0.7)), 0.8)), thick = (u: number) => (u < 0.35 ? lerp(0.22, 0.66, smooth(0, 1, u / 0.35)) : lerp(0.66, 0.2, (u - 0.35) / 0.65));
    ringed(r, 7, r() * TAU, (a, i) => {
      const R = 4.2 + r() * 2.6, h = 1.8 + r() * 1.6, s = (i % 2 ? 1 : -1) * 0.25;
      const on = (y: number, out: number, u: number, turn = 0): V3 => { const c = along(line, y / (H * 0.7)), d = skin(y) - thick(u) + out; return [c[0] + Math.cos(a + turn) * d, y, c[2] + Math.sin(a + turn) * d]; };
      t.tube([on(h + 2.6, -0.12, 0, -s * 0.5), on(h + 1, 0.16, 0.2, -s * 0.2), on(h * 0.62, 0.62, 0.4), [Math.cos(a) * 2.9, h * 0.24, Math.sin(a) * 2.9], [Math.cos(a + s) * R * 0.82, 0.16, Math.sin(a + s) * R * 0.82], [Math.cos(a + s * 1.7) * R * 1.05, -0.7, Math.sin(a + s * 1.7) * R * 1.05]], thick, { sides: 8, rings: 11 });
    });
    carry(t, line, { r: 0.42, from: [0.36, 0.97], sides: 9, rise: 0.4 });
    t.crown({ layers: [LAYER.broad, LAYER.broad2], ...(v === 3 ? LEAF.mapleGold : LEAF.great), per: 1.05, size: 1.7, inner: 0.5, wood: 0.035 });
    hangVines(t, level === 2 ? 6 : 20, 3, 8);
    return t;
  },
};

/** The roots at the foot of a middling tree, seen only from close by: each comes out of the trunk as a low ridge and runs into the ground. `thick` is the trunk's radius down there. */
function roots(t: Tree, line: readonly V3[], thick: number, n = 5) {
  const { r } = t;
  if (t.level === 0) ringed(r, n, r() * TAU, (a, i) => {
    const R = thick * (2.2 + r() * 1.1), h = thick * (1.7 + r() * 1.3), s = (i % 2 ? 1 : -1) * 0.3, w = thick * (0.4 + r() * 0.16), on = (d: number, y: number, turn = 0): V3 => { // the trunk may lean
      const k = Math.max(1, line.findIndex((p) => p[1]! > y)), c = mix3(line[k - 1]!, line[k]!, (y - line[k - 1]![1]!) / (line[k]![1]! - line[k - 1]![1]!)); return [c[0]! + Math.cos(a + turn) * d, y, c[2]! + Math.sin(a + turn) * d]; };
    t.tube([on(thick * 0.42, h * 1.6), on(thick * 0.76, h * 0.9), on(thick * 1.28, h * 0.32), on(R * 0.74, 0, s * 0.5), on(R, -0.26, s), on(R * 1.3, -0.95, s * 1.3)], (u) => w * (u < 0.3 ? lerp(0.35, 1, u / 0.3) : lerp(1, 0.3, (u - 0.3) / 0.7)), { sides: 6, rings: 8 });
  });
}

/** A curtain of leaves hanging `drop` metres from `at`, facing out along `a`. */
export function hang(t: Tree, at: V3, a: number, drop: number, width: number, layer: number, leaf: Leaf, inward = 0.1) {
  const { r } = t, o = [Math.cos(a), 0, Math.sin(a)], w = [-o[2] + (r() - 0.5) * 0.7, 0, o[0] + (r() - 0.5) * 0.7];
  const pts = [at, add(at, [o[0] * inward, -drop * 0.3, o[2] * inward]), add(at, [o[0] * inward, -drop * 0.65, o[2] * inward]), add(at, [o[0] * inward * 0.4, -drop, o[2] * inward * 0.4])];
  const dim = 0.72 + 0.28 * r();
  t.strip(pts, w, () => width, {
    layer, rows: 3, v0: 1, v1: 0, phase: r(), swing: 1.5, flutter: 1,
    colour: (u) => mix3(mix3(leaf.deep, leaf.body, 0.45 + 0.55 * u), leaf.tip, 0.55 * u * u), ao: (_p, u) => lerp(0.5, 1, u) * dim, normal: () => norm([o[0], 0.35, o[2]]), through: 1,
  });
}

/** A woody climber along `pts`: close by two stems wound round each other, a little moss on them; farther off, one. */
function liana(t: Tree, pts: readonly V3[], thick: number) {
  const { r, level } = t, phase = r(), turns = 3 + r() * 3, bark = hex('#7A6A4C'), moss = hex('#5B6B34'), green = r();
  const colour = (_p: V3, u: number) => mix3(bark, moss, clamp01(0.5 + 0.5 * Math.sin(u * 17 + green * TAU)) * 0.8);
  if (level) { t.tube(pts, (u: number) => thick * 1.35 * (1 + 0.12 * Math.sin(u * 27 + phase * 9)), { sides: 4, rings: 9, colour }); return; }
  for (const s of [0, 1]) {
    const own = Array.from({ length: 21 }, (_, i): V3 => {
      const u = i / 20, a = s * Math.PI + u * turns * TAU, k = thick * (0.72 + 0.5 * Math.sin(u * 9 + phase * 7) ** 2);
      return add(along(pts, u), [Math.cos(a) * k, Math.sin(a) * k * 0.3, Math.sin(a) * k]);
    });
    t.tube(own, (u: number) => thick * (s ? 0.62 : 0.85) * (1 + 0.14 * Math.sin(u * 31 + s * 2)), { sides: s ? 3 : 4, rings: 16, colour });
  }
}

/** A rosette of long leaves that sits on a trunk of radius `on` at `c`, on its side toward `a`, `size` metres from heart to tip: a fern, or with `red` a bromeliad whose heart is in flower. */
function perch(t: Tree, c: V3, on: number, a: number, size: number, red: boolean) {
  const { r, level } = t, o: V3 = [Math.cos(a), 0, Math.sin(a)], heart = add(c, o, on), n = (level ? 5 : 9) - (red ? 1 : 0), leaf = LEAF.jungle;
  for (let i = 0; i < n; i++) {
    const b = i * 2.4 + r() * 0.5, k = (i + 0.5) / n, up = lerp(1.15, 0.15, k), L = size * (0.75 + 0.35 * k) * (red ? 0.7 : 1);
    const d = norm(add([Math.cos(b), up, Math.sin(b)], o, 0.75)), at = (u: number, fall: number) => add(add(heart, d, L * u), [0, -1, 0], L * fall);
    t.strip([add(heart, o, -0.05), at(0.4, 0), at(0.75, 0.12), at(1, 0.42 + 0.2 * r())], norm(cross(d, [0, 1, 0.01])), (u: number) => L * (red ? 0.2 : 0.4) * Math.sin(Math.PI * (0.14 + 0.8 * u)), {
      layer: LAYER.frond, rows: 3, fold: 0.35, phase: r(), swing: 0.7, flutter: 0.6,
      colour: (u) => (red ? mix3(hex('#D8323A'), mix3(leaf.body, leaf.tip, 0.5), smooth(0.35, 0.75, u + k * 0.5)) : mix3(leaf.deep, leaf.tip, 0.25 + 0.6 * u)),
      ao: (_p, u) => lerp(0.45, 1, u) * lerp(1, 0.75, k), normal: (_p, _u, _s, f) => norm(add([f[0], Math.abs(f[1]) + 0.4, f[2]], o, 0.3)),
    });
  }
}

function hangVines(t: Tree, n: number, lo: number, hi: number) {
  const { r } = t;
  for (let i = 0; i < n; i++) {
    const b = t.masses[1 + Math.floor(r() * (t.masses.length - 1))], a = r() * TAU, k = 0.35 + 0.5 * r();
    const at = [b.c[0] + Math.cos(a) * b.r[0] * k, b.c[1] - b.r[1] * 0.55, b.c[2] + Math.sin(a) * b.r[2] * k];
    hang(t, at, a, Math.min(at[1] - 1.8, lo + r() * (hi - lo)), 0.95 + r() * 0.5, LAYER.vine, LEAF.moss, 0);
  }
}

// The conifer: a straight mast and whorls of drooping boughs, wide at the skirt and close at the spire. In the snow each
// bough carries a pillow of it.
function conifer(level: number, v: number, snow: boolean) {
  const t = new Tree(level, 401 + v * 31, { ...BARK.pine, moss: snow ? 0.15 : 0.5 }), { r } = t;
  const [H, W, skirt] = [[12.5, 2.7, 1.5], [15.5, 2.9, 2.6], [10.2, 2.9, 1.0], [8.4, 2.2, 0.9]][v];
  t.H = H;
  const leaf = snow ? LEAF.snow : LEAF.pine, S = hex('#DDE7F3'), SB = hex('#8FA8C9');
  // Farther off the shelves of snow would run together in white stripes: they shrink and take on the needles' colour.
  const lies = [0.8, 0.74, 0.6][level], dim = [0, 0.2, 0.42][level];
  // A bough's sides hang, afar lower than near by; and the farthest, a single flat card, leans to one side or the other in turn. As flat as they grow, all those at the height of
  // one's eyes were lines, and there the tree was a bare spike.
  const sag = [0.34, 0.65, 0.34][level], leans = level === 2 ? 0.8 : 0;
  const lean = [(r() - 0.5) * 0.5, (r() - 0.5) * 0.5];
  const line = t.trunk({ height: H * 0.97, r0: 0.3, r1: 0.03, lean, wander: 0.12, roots: 5, flare: 1.0, flareH: 0.045, sides: 9, rings: 9, colour: (p) => mix3(BARK.pine.colour, hex('#3B4438'), smooth(skirt, skirt + 2.5, p[1])) });
  // The dark heart of the boughs: far off, where needles are finer than a pixel, it is what keeps the tree whole. Close by it was a mast painted green from a man's height up.
  const heart = t.sits ? 0.15 : [0.1, 0.27, 0.44][level]!;
  if (!wantsTwigs) t.tube([[lean[0] * 0.2, skirt + 0.5, lean[1] * 0.2], [lean[0] * 0.5, H * 0.55, lean[1] * 0.5], [lean[0] * 0.95, H * 0.97, lean[1] * 0.95]],
    (u: number) => W * heart * Math.pow(1 - u, 0.9) * smooth(-0.04, 0.16, u) + 0.02, { sides: 9, rings: 6, colour: (_p, u) => mix3(leaf.deep, leaf.body, 0.2 + 0.4 * u) });
  const whorls = Math.round((H - skirt) / [0.44, 0.66, 0.92][level]);
  for (let i = 0; i < whorls; i++) {
    const k = i / (whorls - 1 || 1), y = lerp(skirt + 0.45, H * 0.965, 1 - Math.pow(1 - k, 1.12));
    const c = along(line, 0.2 + 0.8 * (y / (H * 0.97)));
    // Uneven tiers: every few whorls reach further, so the outline steps like layered skirts.
    const tier = 0.86 + 0.2 * Math.sin(i * 1.9 + v * 2) + 0.1 * (r() - 0.5);
    const L = (W * Math.pow(1 - k, 0.82) * tier + 0.34) * (level === 2 ? 1.06 : 1);
    const n = Math.max(level === 2 ? 4 : 4, Math.round(lerp(9, 5, k) * [1, 0.85, 0.7][level])), off = i * 1.31 + r();
    for (let j = 0; j < n; j++) {
      const a = off + (j + (r() - 0.5) * 0.4) / n * TAU, o = [Math.cos(a), 0, Math.sin(a)], l = L * (0.84 + 0.3 * r());
      const drop = lerp(0.42, -0.35, smooth(0.35, 1, k)) * l + (snow ? 0.12 * l : 0), lift = l * 0.1;
      const from = add(c, o, 0.05);
      const pts = [from, add(from, [o[0] * l * 0.35, lift * 0.5 - drop * 0.18, o[2] * l * 0.35]), add(from, [o[0] * l * 0.7, -drop * 0.62, o[2] * l * 0.7]), add(from, [o[0] * l, -drop + l * 0.05, o[2] * l])];
      const wide = [-o[2], (r() - 0.5) * 0.7 + (j % 2 ? leans : -leans), o[0]], ph = r(), shade = 0.86 + 0.14 * r();
      const width = l * lerp(0.7, 0.85, k) * [1, 1.2, 1.55][level] + 0.2;
      const seen = (u: number) => clamp01((0.2 + 0.8 * Math.pow(u, 1.1)) * lerp(0.7, 1, k) * shade);
      // Its needles run together afar: there it is itself drawn to a point, or it stands on the sky as a bar with a round end, and the tree as a comb.
      const broad = (u: number) => width * lerp([1, 1.15, 1.35][level]!, [1, 0.62, 0.3][level]!, u);
      t.strip(pts, wide, broad, {
        layer: LAYER.spray, laden: snow, rows: 3, fold: sag, phase: ph, swing: 0.7, flutter: 0.6, through: 0.25,
        colour: (u, s) => mix3(mix3(leaf.deep, leaf.body, smooth(0.05, 0.75, u)), leaf.tip, smooth(0.55, 1.05, u) * (s === 0 ? 0.5 : 0.75)),
        ao: (_p, u) => seen(u), normal: (_p, _u, s) => norm([o[0] * 0.8 + wide[0] * s * 0.35, 0.62 + 0.2 * k, o[2] * 0.8 + wide[2] * s * 0.35]),
      });
      if (snow) {
        const up = 0.05 + 0.03 * l;
        t.strip(pts.map((p: V3, q: number) => add(p, [0, up + (q === 3 ? -0.03 : 0), 0])), wide, (u: number) => broad(u) * lies, {
          layer: LAYER.snow, rows: 3, fold: sag * 0.9, phase: ph, swing: 0.7, flutter: 0, through: 0.04, v0: r() * 0.1, v1: 0.9 + r() * 0.12,
          colour: (u, s) => mix3(mix3(SB, S, s === 0 ? 1 : 0.5), leaf.body, dim), ao: (_p, u) => lerp(0.5, 1, u) * lerp(0.7, 1, k), normal: (_p, _u, s) => norm([o[0] * 0.42 + wide[0] * s * 0.5, 1, o[2] * 0.42 + wide[2] * s * 0.5]),
        });
      }
    }
  }
  if (!snow) roots(t, line, 0.36); // under the snow its boughs hide them
  return t;
}

// The Scots pine: a tall bare mast, orange toward its top, and level cushions of long needles held up to the light.
function scots(level: number, v: number) {
  const t = new Tree(level, 451 + v * 31, { ...BARK.pine, moss: 0.35 }), { r } = t;
  const H = v === 1 ? 14.5 : 11.5, W = v === 1 ? 2.7 : 3.0, off = r() * TAU, lean = [(r() - 0.5) * 1.8, (r() - 0.5) * 1.8];
  t.H = H;
  t.mass([lean[0], H - 0.7, lean[1]], [1.5, 0.7, 1.5]);
  ringed(r, 4, off, (a) => t.mass([lean[0] + Math.cos(a) * W * (0.6 + 0.2 * r()), H - 1.7 + (r() - 0.5) * 0.8, lean[1] + Math.sin(a) * W * (0.6 + 0.2 * r())], [1.35 + r() * 0.4, 0.5 + r() * 0.12, 1.35 + r() * 0.4]));
  ringed(r, 4, off + 0.8, (a) => t.mass([lean[0] * 0.8 + Math.cos(a) * W * (0.7 + 0.35 * r()), H * 0.7 + (r() - 0.5) * 1.6, lean[1] * 0.8 + Math.sin(a) * W * (0.7 + 0.35 * r())], [1.2 + r() * 0.4, 0.45 + r() * 0.12, 1.2 + r() * 0.4]));
  ringed(r, 2, off + 2.2, (a) => t.mass([Math.cos(a) * W * 0.75, H * 0.52 + r() * 0.8, Math.sin(a) * W * 0.75], [0.85, 0.36, 0.85]));
  const line = t.trunk({ height: H * 0.93, r0: 0.34, r1: 0.09, lean, wander: 0.4, roots: 5, flare: 0.9, flareH: 0.045, sides: 11, rings: 11, colour: (p) => mix3(BARK.pine.colour, hex('#C07A48'), smooth(H * 0.3, H * 0.7, p[1])) });
  carry(t, line, { r: 0.09, from: [0.5, 0.98], rise: 0.15 });
  t.crown({ layers: [LAYER.clump], deep: hex('#123B2C'), body: hex('#34694A'), tip: hex('#83A857'), per: 2.3, size: 0.84, lift: 0.75, hang: 0, flat: 0.1, inner: 0.2, through: 0.35, swing: 0.7, wood: 0.018 });
  roots(t, line, 0.4);
  return t;
}

// A mushroom as a tree (world/caps.ts says how big each is): a fibrous stem with a torn skirt, a cap turned like a pot with pale warts on it, a sheet of
// fine gills under that, and threads that hang from its rim, each with a drop at its end. `glow` is how much light a point gives by night, and the run of
// the skin, `v`, goes up the stem and on out along the gills, so that a pulse of light can (treeNodeMaterial.ts).
const STEM = { layer: LAYER.barkSmooth, moss: 0.2, open: 0.25, colour: hex('#E9DDC4'), tile: 1.7, stretch: 1.9 };
/** Its crown, its rim, its gills. Lilac gills shine violet, cream ones like the sea. */
const SKINS: Readonly<Record<'bigcap' | 'stool', readonly (readonly [V3, V3, V3])[]>> = {
  bigcap: [[hex('#DC3A26'), hex('#FF9A5C'), hex('#FFE9C9')], [hex('#7A52C8'), hex('#D9A2F0'), hex('#EBD2FF')], [hex('#F0A02E'), hex('#FFD98A'), hex('#FFF0CF')]],
  stool: [[hex('#F26A8B'), hex('#FFC0C6'), hex('#FFF0E8')], [hex('#36B7A8'), hex('#A9F0DC'), hex('#EFFFF2')]],
};
/** Metres of a stem to one `v`, as its bark is laid; the gills go on by the same. */
const RUN = STEM.tile * STEM.stretch;

/** A pot turned about the upright through (cx, cz): `at(u)` its radius and height from one end to the other, `look` a colour, the sky seen there and its glow, `v` where the skin's run begins and ends. */
function turned(t: Tree, cx: number, cz: number, at: (u: number, a: number, s: number) => readonly [r: number, y: number], look: (u: number, s: number, a: number) => readonly [V3, number, number?], sides: number, rings: number, { inside = false, tile = 3.4, v = null, moss = 0 }: { inside?: boolean; tile?: number; v?: readonly [number, number] | null; moss?: number }) {
  const { m } = t, first = m.count, big = at(0.6, 0, 0)[0] + 0.4, round = Math.max(1, Math.round((TAU * big) / tile / 2));
  for (let i = 0; i <= rings; i++) for (let s = 0; s <= sides; s++) {
    const u = i / rings, k = s % sides, a = (k / sides) * TAU, [r, y] = at(u, a, k), [r0, y0] = at(Math.max(0, u - 0.03), a, k), [r1, y1] = at(Math.min(1, u + 0.03), a, k);
    // The way the line of the pot runs, turned a quarter: out of it, and under a cap down.
    const dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy) || 1, out = -dy / l, up = dr / l, [c, ao, glow] = look(u, k, a);
    m.vert([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], [Math.cos(a) * out, up, Math.sin(a) * out], (s / sides) * round, v ? lerp(v[0], v[1], u) : (u * big) / tile, c, ao, [t.bend(y) * 0.35, 0, 0, 0], LAYER.barkSmooth, 0, moss, glow);
  }
  for (let i = 0; i < rings; i++) for (let s = 0; s < sides; s++) {
    const a = first + i * (sides + 1) + s, b = a + sides + 1;
    if (inside) m.i.push(a, a + 1, b, a + 1, b + 1, b); else m.i.push(a, b, a + 1, a + 1, b, b + 1);
  }
}

function mushroom(kind: 'bigcap' | 'stool', level: number, v: number) {
  const { top, wide, deep } = CAPS[kind][v]!, [skin, rim, gill] = SKINS[kind][v]!, big = kind === 'bigcap', t = new Tree(level, 3301 + v * 67 + (big ? 0 : 500), STEM), { r, m } = t;
  t.H = top * 1.3;
  const girth = big ? 0.42 + wide * 0.06 : wide * 0.3, lean = [(r() - 0.5) * top * 0.09, (r() - 0.5) * top * 0.09], [cx, cz] = lean as [number, number], under = top - deep, off = r() * TAU, wave = r() * TAU;
  const dark = times(skin, 0.42);
  t.tube([[0, -0.35, 0], [cx * 0.1 + 0.05, top * 0.3, cz * 0.1], [cx * 0.55, top * 0.62, cz * 0.55], [cx, top - deep * 0.42, cz]], (u) => girth * (1.5 - 0.75 * smooth(0, 1, u * 2.4) + 0.12 * smooth(0, 1, u * 3 - 2)), { sides: big ? 22 : 9, rings: big ? 12 : 8, colour: (p) => mix3(mix3(hex('#A98F66'), STEM.colour, smooth(0, 1, p[1]! / Math.max(1, top * 0.4))), gill, smooth(0.02, 0.4, p[1]! / under)) });
  // Its gills light the stem under them, and light runs up it in a few veins.
  for (let i = 0; i < m.count; i++) {
    const x = m.p[i * 3]!, y = m.p[i * 3 + 1]!, z = m.p[i * 3 + 2]!, h = clamp01(y / under), vein = Math.max(0, Math.sin(Math.atan2(z - cz * h, x - cx * h) * 4 + y * 0.9 + wave)) ** 3;
    m.glow[i] = clamp01(0.5 * smooth(0.5, 1, h) ** 2 + vein * 0.55 * smooth(0, 0.4, h));
  }
  // The rim hangs in slow folds, and never level.
  const fold = (a: number) => Math.sin(a * 3 + wave) * 0.05 + Math.sin(a * 5 - wave * 2) * 0.035, tip = (a: number) => Math.cos(a - off) * 0.045 * wide;
  const dome = (u: number, a: number): readonly [number, number] => { const q = Math.min(1, u * 1.04), w = Math.sin(q * Math.PI * 0.5), k = u ** 4; return [wide * w * (1 + fold(a) * k), top - deep * (1 - Math.cos(q * Math.PI * 0.5)) * (1 + fold(a) * 1.6 * k) + tip(a) * u - k * 0.06 * deep]; };
  // Its skin: dark at the crown, drawn in fine streaks from there, and at the rim so thin that the gills show through it.
  const S = [big ? 64 : 40, 24, 10][level]!, R = [12, 6, 4][level]!, streaks = Array.from({ length: S }, () => 0.84 + 0.24 * r());
  turned(t, cx, cz, dome, (u, s) => {
    const thin = smooth(0.62, 1, u), line = level ? 1 : lerp(1, streaks[s]!, smooth(0.08, 0.4, u)) * (s % 2 ? 1 - thin * 0.16 : 1);
    return [times(mix3(mix3(dark, skin, smooth(0, 0.42, u)), rim, thin), line), lerp(1, 0.86, u), thin * thin * (s % 2 && !level ? 0.24 : 0.46)];
  }, S, R, { tile: 0.8 });
  // Its gills, from the rim in to the stem: every other one is short, and between two it is deep and dark.
  const n = [big ? 176 : 104, big ? 72 : 40, 16][level]!, from = dome(1, 0), hang = level === 2 ? 0 : wide * 0.05, rise = (under + deep * 0.62 - from[1] + 0.12 * deep) * 0.8;
  const edge = (u: number, s: number) => (level === 2 ? (s % 2 ? 0.25 : 0.75) : s % 2 ? 0 : s % 4 ? 1 - smooth(0.3, 0.55, u) : 1);
  turned(t, cx, cz, (u, a, s) => { const [r0, y0] = dome(1, a); return [lerp(r0 * 0.985, girth * 0.78, u), y0 + smooth(0, 1, u * 1.6) * rise + hang * (0.45 - edge(u, s)) * smooth(0, 0.16, u)]; }, (u, s) => {
    const e = edge(u, s);
    return [mix3(times(gill, 0.42), gill, e), lerp(0.42, 0.92, e) * lerp(1, 0.7, u), lerp(0.3, lerp(0.66, 1, u * u), e)];
  }, n, [6, 4, 1][level]!, { inside: true, v: [(under + wide) / RUN, under / RUN] });
  if (big && level < 2) { // the torn skirt round its stem
    const y = top * 0.66 - deep * 0.3, x = cx * 0.6, z = cz * 0.6, rag = (a: number) => 0.24 * Math.sin(a * 5 + wave) + 0.16 * Math.sin(a * 11 - wave);
    turned(t, x, z, (u, a, s) => [girth * (0.74 + u * (1.05 + 0.12 * Math.sin(a * 7 + wave))), y - u * u * girth * (1.35 + rag(a) + (s % 2 ? 0.14 : 0)) + 0.12 * girth * Math.sin(u * Math.PI)], (u, s) => [times(gill, 0.8 + 0.2 * u), s % 2 ? 0.7 : 0.95, 0.12 + u * u * 0.7], [44, 16][level]!, [4, 2][level]!, { v: [y / RUN, y / RUN] });
  }
  if (big && level < 2) threads(t, [54, 18][level]!, (a) => { const [rr, y] = dome(1, a); return [cx + Math.cos(a) * rr * 0.965, y + 0.02, cz + Math.sin(a) * rr * 0.965]; }, under * 0.36, gill, under / RUN);
  // Warts: what is left of the skin it broke out of. Large at the crown, crumbs by the rim.
  const warts = [big ? 44 : 20, big ? 18 : 8, 0][level]!, cream = mix3(hex('#FFF3DC'), gill, 0.35);
  for (let i = 0; i < warts; i++) {
    const u = 0.08 + 0.84 * Math.sqrt((i + 0.4) / warts), a = off + i * 2.39996 + (r() - 0.5) * 0.5, [rr, y] = dome(u, a), size = (big ? 0.24 : 0.1) * (1.3 - u * 0.8) * (0.45 + 0.75 * r()), long = 0.8 + 0.6 * r(), turn = r() * TAU;
    const steep = Math.min(0.9, u * u * (deep / wide) * 1.5), sides = level ? 5 : 7, rings: readonly (readonly [number, number, number])[] = level ? [[1, -0.04, 0.6]] : [[1.08, -0.08, 0.5], [0.86, 0.3, 0.85], [0.42, 0.52, 1]], first = m.count;
    const out: V3 = [Math.cos(a) * steep, Math.sqrt(1 - steep * steep), Math.sin(a) * steep], e1: V3 = [out[1] * Math.cos(a), -steep, out[1] * Math.sin(a)], e2: V3 = [-Math.sin(a), 0, Math.cos(a)], mid: V3 = [cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr];
    const put = (k: number, h: number, b: number, ao: number, lie: number) => {
      const c = Math.cos(b), q = Math.sin(b) * long, way = add(times(e1, c), e2, q);
      return m.vert(add(add(mid, way, k), out, h), add(out, way, lie), b / TAU, k, times(cream, 0.6 + 0.4 * ao), ao, [t.bend(y) * 0.35, 0, 0, 0], LAYER.barkSmooth, 0, 0, 0.3 * ao);
    };
    const ragged = Array.from({ length: sides }, () => size * (0.78 + 0.44 * r()));
    for (const [k, h, ao] of rings) for (let s = 0; s <= sides; s++) put(k * ragged[s % sides]!, h * size, turn + ((s % sides) / sides) * TAU, ao, 1.3 * k);
    const crown = put(0, size * (level ? 0.4 : 0.58), 0, 1, 0), row = sides + 1;
    for (let j = 0; j < rings.length; j++) for (let s = 0; s < sides; s++) {
      const o = first + j * row + s;
      if (j === rings.length - 1) m.i.push(o, crown, o + 1); else m.i.push(o, o + row, o + 1, o + 1, o + row, o + row + 1);
    }
  }
  return t;
}

/** Threads that hang from the rim of a cap at `from(angle)`, up to `longest` metres of them, each a strip that is seen from every side and a drop of light at its end. They go with the wind. */
function threads(t: Tree, n: number, from: (a: number) => V3, longest: number, colour: V3, v: number) {
  const { m, r, level } = t, wide = level ? 0.034 : 0.015, parts = level ? 2 : 4;
  let a = r() * TAU;
  for (let i = 0; i < n; i++) {
    // They come in companies, long in their middle.
    a += (TAU / n) * (0.35 + 1.3 * r());
    const top = from(a), company = 0.5 + 0.5 * Math.sin(a * 4 + 1.7), long = longest * (0.12 + 0.88 * company ** 1.5 * (0.35 + 0.65 * r())), phase = r(), turn = r() * Math.PI, sway = (k: number) => [t.bend(top[1]) * 0.35, k * 0.8, 0, phase];
    for (const q of [turn, turn + Math.PI / 2]) {
      const side: V3 = [Math.cos(q) * wide, 0, Math.sin(q) * wide], out: V3 = [-Math.sin(q), 0, Math.cos(q)], first = m.count;
      for (let k = 0; k <= parts; k++) { const u = k / parts, p: V3 = [top[0], top[1] - long * u, top[2]]; for (const d of [-1, 1]) m.vert(add(p, side, d), out, d, u * long, colour, 0.9, sway(u), LAYER.barkSmooth, 0, 0, lerp(0.25, 0.6, u)); }
      for (let k = 0; k < parts; k++) { const o = first + k * 2; m.i.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
    const size = (level ? 0.07 : 0.045) * (0.7 + 0.7 * r()), y = top[1] - long, first = m.count, ring = 4;
    m.vert([top[0], y + size * 1.7, top[2]], [0, 1, 0], 0, v, colour, 1, sway(1), LAYER.barkSmooth, 0, 0, 1);
    for (let s = 0; s < ring; s++) { const b = (s / ring) * TAU; m.vert([top[0] + Math.cos(b) * size, y, top[2] + Math.sin(b) * size], [Math.cos(b), 0, Math.sin(b)], 0, v, colour, 1, sway(1), LAYER.barkSmooth, 0, 0, 1); }
    m.vert([top[0], y - size, top[2]], [0, -1, 0], 0, v, colour, 1, sway(1), LAYER.barkSmooth, 0, 0, 1);
    for (let s = 0; s < ring; s++) { const o = first + 1 + s, e = first + 1 + ((s + 1) % ring); m.i.push(first, e, o, first + ring + 1, o, e); }
  }
}

/** Every kind that can be grown, and how many trees of each there are. */
export const VARIANTS = Object.freeze({ oak: 4, birch: 4, maple: 4, pine: 4, snowpine: 4, jungle: 3, acacia: 3, willow: 3, palm: 3, snag: 3, sapling: 3, bigcap: 3, stool: 2, great: 3, coral: 2, coralbare: 2 });
export type TreeKind = keyof typeof VARIANTS;

/** While true a tree grows its leafy twigs apart from its mesh. */
let wantsTwigs = false, sitting = false;
/** One tree's arrays (Mesh.arrays) and the space it takes: { place, look, index, height, reach }. `apart`: without its leafy twigs, and
 *  those as `twigs`, for leaves of their own (the near or the mid level). */
export function growTree(kind: TreeKind, variant: number, level: number, apart = false, sits = false) {
  if (!Object.hasOwn(VARIANTS, kind)) throw new RangeError(`no such tree: ${kind}`);
  const grow = GROW[kind]; // looked up here, where the name has just been checked
  sitting = sits;
  try { return grown(() => grow(level, variant), apart); } finally { sitting = false; }
}
/** What `grow` grows, as growTree gives it. */
export function grown(grow: () => Tree, apart = false) {
  wantsTwigs = apart;
  const t = grow(), a = t.m.arrays();
  wantsTwigs = false;
  let height = 0, reach = 0;
  for (let i = 0; i < a.place.length; i += 5) { height = Math.max(height, a.place[i + 1]); reach = Math.max(reach, Math.hypot(a.place[i], a.place[i + 2])); }
  return { ...a, height, reach, twigs: t.twigs && new Uint32Array(t.twigs) };
}
