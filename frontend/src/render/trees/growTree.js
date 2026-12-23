// A tree grown by arithmetic: a trunk and limbs as tapering tubes, and a crown of leaf cards (render/trees/leafLayers.js)
// laid over the round masses the limbs carry. A card's normal is bent to its mass and to the whole crown, so the light
// falls on a few soft volumes and not on a thousand cards; how much sky each card sees through the leaves above it is
// worked out here and painted in, so the crown has its deep cool hollows at every hour.
//
// Three levels come from one tree: near, mid and far take the same limbs and masses and fewer, larger cards of the same
// shuffled list, so a tree keeps its outline as it crosses from one to the next.
//
// PURE and seeded: a (kind, variant, level) is the same arrays every time. render/trees/treeModels.worker.js runs it.
import { LAYER, rng } from './leafLayers.js';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** An sRGB hex as linear light. */
const hex = (h) => [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

/** How a level thins the crown: the share of the cards it keeps, how much each grows to cover for the rest, and how many
 *  leaf clusters a card then holds across, so a leaf is a leaf's size at every distance. */
export const LEVELS = Object.freeze([{ keep: 1, grow: 1, across: 1 }, { keep: 0.46, grow: 1.32, across: 1 }, { keep: 0.32, grow: 1.62, across: 2 }]);

// THE ARRAYS. Every vertex: position (metres from the trunk's foot), normal, uv, `tint` its colour (square-rooted, so
// eight bits hold the darks) with the sky it sees in alpha, `sway` how far wind moves it (the trunk's bend, its limb's
// swing, its leaf's flutter, and a phase), `skin` its texture layer, 1 for a leaf, and how much sun it lets through.
class Mesh {
  constructor() { this.p = []; this.n = []; this.uv = []; this.tint = []; this.sway = []; this.skin = []; this.i = []; }

  get count() { return this.p.length / 3; }

  vert(p, n, u, v, c, ao, sway, layer, leaf, through) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.uv.push(u, v);
    this.tint.push(c[0], c[1], c[2], ao); this.sway.push(...sway); this.skin.push(layer, leaf, through);
    return this.count - 1;
  }

  /** `place` five floats a vertex (position, uv), `look` sixteen bytes (normal as 0..1, tint, sway, skin), and the index. */
  arrays() {
    const N = this.count, place = new Float32Array(N * 5), look = new Uint8Array(N * 16);
    const byte = (v) => Math.round(clamp01(v) * 255);
    for (let i = 0; i < N; i++) {
      place.set([this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2], this.uv[i * 2], this.uv[i * 2 + 1]], i * 5);
      const n = norm([this.n[i * 3], this.n[i * 3 + 1], this.n[i * 3 + 2]]), o = i * 16;
      for (let c = 0; c < 3; c++) {
        look[o + c] = byte(n[c] * 0.5 + 0.5);
        look[o + 4 + c] = byte(Math.sqrt(Math.max(0, this.tint[i * 4 + c])));
      }
      look[o + 7] = byte(this.tint[i * 4 + 3]);
      for (let c = 0; c < 4; c++) look[o + 8 + c] = byte(this.sway[i * 4 + c]);
      look[o + 12] = this.skin[i * 3]; look[o + 13] = byte(this.skin[i * 3 + 1]); look[o + 14] = byte(this.skin[i * 3 + 2]);
    }
    return { place, look, index: new Uint16Array(this.i) };
  }
}

/** A point along a list of points, `t` 0 to 1, with a soft curve through them (Catmull-Rom). */
function along(pts, t) {
  const n = pts.length - 1, f = clamp01(t) * n, i = Math.min(n - 1, Math.floor(f)), k = f - i;
  const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n, i + 2)];
  return [0, 1, 2].map((x) => 0.5 * (2 * b[x] + (c[x] - a[x]) * k + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * k * k + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * k * k * k));
}

class Tree {
  constructor(level, seed, bark) {
    this.m = new Mesh();
    this.level = level;
    this.r = rng(seed);
    this.bark = bark;
    this.masses = [];
    this.cards = [];
    this.strips = [];
    this.H = 1;
  }

  /** How far the trunk's own bend carries a point at height `y`. */
  bend(y) { return Math.pow(clamp01(y / this.H), 1.6); }

  /**
   * A tapering tube through `pts` of radius `rad(t)`: a trunk, a limb, a root. `flare(t, a)` widens it at an angle (the
   * root's spread). `swing` is how far its end moves with the limb it is.
   */
  tube(pts, rad, { sides = 8, rings = 6, flare = null, swing = 0, phase = 0, colour = null, cap = false } = {}) {
    const { m, bark } = this;
    const S = Math.max(3, Math.round(sides * [1, 0.7, 0.5][this.level])), R = Math.max(1, Math.round(rings * [1, 0.6, 0.35][this.level]));
    let side = null, run = 0, prev = null;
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
        m.vert(p, n, s / S * girth, run / (bark.tile * bark.stretch), col, clamp01(lerp(0.55, 1, under) * crown * ground), [this.bend(p[1]), swing * t, 0, phase], bark.layer, 0, bark.moss);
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
  sky(p, thick = 1) {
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
  mass(c, r, density = 1) {
    this.masses.push({ c, r: typeof r === 'number' ? [r, r, r] : r, density, phase: this.r() });
  }

  /**
   * The crown: cards over every mass, `per` a square metre of its skin, `size` metres across. `leaf` gives the layers, the
   * colours (deep inside, the body, the sunlit tips) and how the cards lie: `tilt` off the mass's skin, `hang` 1 for
   * leaves that keep their tops up.
   */
  crown({ layers, deep, body, tip, per, size, tilt = 0.6, hang = 0.8, inner = 0.58, bendTo = 0.4, through = 1, swing = 1, vary = 0.5 }) {
    const { r } = this;
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const b of this.masses) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], b.c[k] - b.r[k]); hi[k] = Math.max(hi[k], b.c[k] + b.r[k]); }
    // The whole crown is lit about a point low in it, so its top reads sunlit and its skirts turn away.
    const heart = [(lo[0] + hi[0]) / 2, lerp(lo[1], hi[1], 0.3), (lo[2] + hi[2]) / 2];
    const cards = [];
    for (const b of this.masses) {
      const [rx, ry, rz] = b.r;
      const area = 4 * Math.PI * Math.pow((Math.pow(rx * ry, 1.6) + Math.pow(rx * rz, 1.6) + Math.pow(ry * rz, 1.6)) / 3, 1 / 1.6);
      const n = Math.max(6, Math.round(area * per * b.density)), off = r() * TAU;
      const hue = (r() - 0.5) * vary;
      for (let i = 0; i < n; i++) {
        const y = 1 - 2 * (i + 0.5) / n, s = Math.sqrt(1 - y * y), a = i * 2.39996 + off + (r() - 0.5) * 0.5;
        const d = [Math.cos(a) * s, clamp01((y + 1) / 2 + (r() - 0.5) * 0.12) * 2 - 1, Math.sin(a) * s];
        const deepness = r(), k = lerp(1, inner, deepness * deepness);
        const p = [b.c[0] + d[0] * rx * k, b.c[1] + d[1] * ry * k, b.c[2] + d[2] * rz * k];
        // A card buried in a neighbouring mass is never seen.
        if (this.masses.some((o) => o !== b && len([(p[0] - o.c[0]) / o.r[0], (p[1] - o.c[1]) / o.r[1], (p[2] - o.c[2]) / o.r[2]]) < 0.66)) continue;
        const out = norm([d[0] / rx, d[1] / ry, d[2] / rz]);
        const face = norm(add(out, [(r() - 0.5) * 2, (r() - 0.5) * 2 * (hang > 0.5 ? 0.5 : 1), (r() - 0.5) * 2], tilt));
        cards.push({ p, out, face, b, k, hue: hue + (r() - 0.5) * 0.35, roll: (r() - 0.5) * 2 * (1 - hang) * Math.PI + (r() - 0.5) * 0.9, size: size * (0.78 + 0.5 * r()), layer: layers[Math.floor(r() * layers.length)], phase: r() });
      }
    }
    // Shuffled once, before any level takes its share, so every level's cards are a sample of the whole crown.
    for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    const { keep, grow, across } = LEVELS[this.level];
    // From afar a leaf deep in the crown, seen through a gap, is only a dark speck: the far level keeps the outer ones.
    const pool = this.level < 2 ? cards : cards.filter((c) => c.k > 0.84);
    const n = Math.max(8, Math.round(cards.length * keep));
    for (const c of pool.slice(0, n)) {
      const up0 = Math.abs(c.face[1]) > 0.97 ? [c.out[0] + 0.01, 0, c.out[2]] : [0, 1, 0];
      let right = norm(cross(up0, c.face)), up = cross(c.face, right);
      const cr = Math.cos(c.roll), sr = Math.sin(c.roll);
      [right, up] = [add([right[0] * cr, right[1] * cr, right[2] * cr], up, sr), add([up[0] * cr, up[1] * cr, up[2] * cr], right, -sr)];
      const h = c.size * grow / 2;
      const ids = [];
      const sky = this.sky(add(c.p, c.out, 0.12));
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        // The top edge tucks in toward the crown and the bottom stands off it, as leaves lie over each other.
        const p = add(add(add(c.p, right, u * h), up, v * h), c.out, -v * h * 0.22);
        const nb = norm([(p[0] - c.b.c[0]) / c.b.r[0] ** 2, (p[1] - c.b.c[1]) / c.b.r[1] ** 2, (p[2] - c.b.c[2]) / c.b.r[2] ** 2]);
        const n3 = norm(add(mix3(nb, norm(sub(p, heart)), bendTo), c.face, 0.16));
        const lit = clamp01(0.5 + 0.5 * n3[1]) * smooth(0.55, 1, c.k);
        const ao = clamp01(sky * (0.84 + 0.16 * v * -1 * 0.5));
        let col = mix3(deep, body, smooth(0.05, 0.55, ao));
        col = mix3(col, tip, clamp01(lit * lit * smooth(0.35, 0.9, ao) * 0.9 + c.hue * 0.35));
        ids.push(this.m.vert(p, n3, (u + 1) / 2 * across, (v + 1) / 2 * across, col, ao, [this.bend(p[1]), swing * (0.35 + 0.65 * c.k), 0.5 + 0.5 * (v < 0 ? 1 : 0.2), (c.b.phase + c.phase * 0.12) % 1], c.layer, 1, through * lerp(0.35, 1, sky)));
      }
      this.m.i.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    }
    return heart;
  }

  /**
   * A long leaf along `pts` (a conifer's bough, a palm's frond, a curtain of willow, a vine): a strip `width(t)` metres
   * wide with its ribs along `pts`, folded down its middle by `fold`. `wide` is its cross direction.
   */
  strip(pts, wide, width, { layer, rows = 3, fold = 0, colour, ao, normal, swing = 1, phase = 0, flutter = 1, through = 0.8, v0 = 0, v1 = 1, flat = false }) {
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

  /** A trunk from the ground to `top`, wandering by `wander`, its foot spread into `roots` roots. Returns its line. */
  trunk({ height, r0, r1, wander = 0.3, roots = 5, flare = 1.1, flareH = 0.09, sides = 10, rings = 9, lean = [0, 0], power = 0.8, colour = null, cap = false }) {
    const { r } = this, pts = [[0, -0.6, 0]], a0 = r() * TAU;
    const n = 4;
    for (let i = 0; i <= n; i++) {
      const t = i / n, w = wander * Math.sin(t * Math.PI * 0.9 + 0.2) * t;
      pts.push([lean[0] * t * t + Math.cos(a0 + t * 2.4) * w, height * t, lean[1] * t * t + Math.sin(a0 + t * 2.4) * w]);
    }
    const p1 = r() * TAU, p2 = r() * TAU;
    const spread = (t, a) => {
      const y = Math.max(0, along(pts, t)[1]);
      const k = Math.exp(-y / (height * flareH));
      return 1 + flare * k * (0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(a * roots + p1), 2) + 0.2 * Math.cos(a * 2 + p2)) + 0.05 * Math.cos(a * 3 + p2 + t * 4);
    };
    this.tube(pts, (t) => lerp(r0, r1, Math.pow(t, power)), { sides, rings, flare: spread, colour, cap });
    return pts;
  }

  /** A limb from `from` out to `to`, rising first and then reaching, as limbs do. */
  limb(from, to, r0, r1, { sides = 6, rings = 5, rise = 0.35, swing = 0.5, phase = 0 } = {}) {
    const d = sub(to, from), h = Math.hypot(d[0], d[2]);
    const mid = [from[0] + d[0] * 0.38, from[1] + d[1] * 0.38 + h * rise * 0.35, from[2] + d[2] * 0.38];
    const mid2 = [from[0] + d[0] * 0.72 + (this.r() - 0.5) * h * 0.12, from[1] + d[1] * 0.74 + h * rise * 0.18, from[2] + d[2] * 0.72 + (this.r() - 0.5) * h * 0.12];
    this.tube([from, mid, mid2, to], (t) => lerp(r0, r1, Math.pow(t, 0.85)), { sides, rings, swing, phase });
  }
}

const SKY_RAYS = [[[0, 1, 0], 1.3], ...[0, 1, 2, 3, 4].map((i) => [norm([Math.cos(i * TAU / 5), 0.9, Math.sin(i * TAU / 5)]), 1]),
  ...[0, 1, 2, 3].map((i) => [norm([Math.cos(i * TAU / 4 + 0.4), 0.12, Math.sin(i * TAU / 4 + 0.4)]), 0.6])];

const BARK = {
  oak: { layer: LAYER.barkOak, moss: 0.9, colour: hex('#8A7D6F'), tile: 0.95, stretch: 1.7 },
  birch: { layer: LAYER.barkBirch, moss: 0.25, colour: hex('#E9E4D6'), tile: 0.7, stretch: 1.3 },
  maple: { layer: LAYER.barkOak, moss: 0.7, colour: hex('#7C7169'), tile: 0.7, stretch: 1.8 },
  pine: { layer: LAYER.barkPine, moss: 0.5, colour: hex('#857062'), tile: 0.95, stretch: 1.1 },
  jungle: { layer: LAYER.barkSmooth, moss: 1, colour: hex('#A3978A'), tile: 1.7, stretch: 1.8 },
  acacia: { layer: LAYER.barkOak, moss: 0.1, colour: hex('#8F7A66'), tile: 0.6, stretch: 1.8 },
  willow: { layer: LAYER.barkOak, moss: 1, colour: hex('#786E66'), tile: 0.8, stretch: 1.6 },
  palm: { layer: LAYER.barkPalm, moss: 0.05, colour: hex('#A8957C'), tile: 0.8, stretch: 1.5 },
  snag: { layer: LAYER.barkOak, moss: 0.9, colour: hex('#A09687'), tile: 0.8, stretch: 2.2 },
};

/** Colours are sRGB as painted: deep in the crown, its body, and where the sun lands. */
const LEAF = {
  oak: { deep: hex('#4B716C'), body: hex('#80AB69'), tip: hex('#B8DA88') },
  oakWarm: { deep: hex('#526F61'), body: hex('#94AE6A'), tip: hex('#CEDB8C') },
  birch: { deep: hex('#6C8F6F'), body: hex('#A7C97C'), tip: hex('#D9EDA1') },
  mapleGreen: { deep: hex('#567762'), body: hex('#9BB86E'), tip: hex('#E2E68C') },
  mapleGold: { deep: hex('#9D7B5C'), body: hex('#E6B975'), tip: hex('#FFDF9B') },
  mapleRed: { deep: hex('#8B575B'), body: hex('#D48472'), tip: hex('#FDBD94') },
  pine: { deep: hex('#3B5E5A'), body: hex('#60896E'), tip: hex('#99B785') },
  snow: { deep: hex('#3B5C66'), body: hex('#5C8277'), tip: hex('#90AE95') },
  jungle: { deep: hex('#3A665D'), body: hex('#68A064'), tip: hex('#B3DA85') },
  acacia: { deep: hex('#677C5B'), body: hex('#A3B172'), tip: hex('#DFDF97') },
  willow: { deep: hex('#5E7964'), body: hex('#9BB77C'), tip: hex('#D1E2A3') },
  palm: { deep: hex('#4D7563'), body: hex('#86B36D'), tip: hex('#C4DA8F') },
  sapling: { deep: hex('#659266'), body: hex('#A2C97E'), tip: hex('#D2ED9E') },
  great: { deep: hex('#436C69'), body: hex('#79A96D'), tip: hex('#BFDF8E') },
  coral: { deep: hex('#EE7078'), body: hex('#FFA58E'), tip: hex('#FFE0C0') },
  moss: { deep: hex('#5A7352'), body: hex('#8DA168'), tip: hex('#B9C482') },
};

const ringed = (r, n, off, f) => Array.from({ length: n }, (_, i) => f(off + (i + (r() - 0.5) * 0.45) / n * TAU, i));

/** Limbs from the trunk's line to the under-heart of each mass, and a spray of twigs in it. */
function carry(t, line, { r = 0.16, from = [0.45, 0.95], twigs = 2, sides = 6, rise = 0.35, skip = () => false }) {
  t.masses.slice().forEach((b, i) => {
    if (skip(b, i)) return;
    const reach = Math.hypot(b.c[0], b.c[2]);
    const at = along(line, lerp(1 / (line.length - 1), 1, clamp01(lerp(from[0], from[1], clamp01((b.c[1] - reach * 0.55) / t.H * 1.25)))));
    if (at[1] > b.c[1] - 0.2) at[1] = Math.max(0.8, b.c[1] - 0.4 - reach * 0.4);
    const to = [b.c[0], b.c[1] - b.r[1] * 0.3, b.c[2]];
    const rr = r * (0.62 + 0.14 * b.r[0]);
    t.limb(at, to, rr, rr * 0.28, { sides, rings: 7, rise, phase: b.phase });
    if (t.level === 0) for (let k = 0; k < twigs; k++) {
      const a = t.r() * TAU, e = 0.25 + 0.6 * t.r();
      const start = mix3(at, to, 0.7);
      t.limb([start[0], start[1] + reach * rise * 0.1, start[2]], [b.c[0] + Math.cos(a) * b.r[0] * 0.72, b.c[1] + b.r[1] * (e - 0.45), b.c[2] + Math.sin(a) * b.r[2] * 0.72], rr * 0.42, 0.015, { sides: 4, rings: 3, rise: 0.2, swing: 0.8, phase: b.phase });
    }
  });
}

function maple(level, v, seed, H, leaf) {
  const t = new Tree(level, seed, BARK.maple), { r } = t;
  t.H = H;
  const lean = [(r() - 0.5) * 1.6, (r() - 0.5) * 1.6], off = r() * TAU;
  const shelves = [[0.42, 3.1, 4], [0.6, 2.7, 4], [0.78, 1.8, 3], [0.94, 0.4, 1]];
  shelves.forEach(([y, w, n], s) => ringed(r, n, off + s * 1.1, (a) => t.mass([lean[0] * y + Math.cos(a) * w * (0.75 + 0.35 * r()), H * y + (r() - 0.5) * 0.5, lean[1] * y + Math.sin(a) * w * (0.75 + 0.35 * r())], [1.55 + r() * 0.45, 0.52 + r() * 0.14, 1.55 + r() * 0.45], 1.1)));
  const line = t.trunk({ height: H * 0.82, r0: 0.3, r1: 0.07, lean, wander: 0.5, roots: 4, flare: 1.0 });
  carry(t, line, { r: 0.12, from: [0.26, 0.96], rise: 0.25 });
  if (leaf) t.crown({ layers: [LAYER.maple, LAYER.maple2], ...leaf, per: 2.5, size: 0.88, tilt: 0.45, bendTo: 0.3, through: 1.15 });
  return t;
}

const GROW = {
  // The broad oak: a stout leaning trunk, limbs from head height, a wide dome in cloud-like masses.
  oak(level, v) {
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
    t.crown({ layers: [LAYER.broad, LAYER.broad2], ...(v === 2 ? LEAF.oakWarm : LEAF.oak), per: 2.5, size: 0.98 });
    return t;
  },
  // The birch: slim pale stems, a tall loose crown the sky shows through, its sprays hanging.
  birch(level, v) {
    const t = new Tree(level, 211 + v * 23, BARK.birch), { r } = t;
    const stems = [[[0, 0, 11.5]], [[-0.25, 0.1, 10.6], [0.35, -0.2, 9.0]], [[0, 0, 12.6]], [[-0.3, -0.2, 9.8], [0.3, 0.1, 11.2], [0.05, 0.45, 8.0]]][v];
    t.H = Math.max(...stems.map((s) => s[2]));
    const lines = stems.map(([x, z, H], s) => {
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
      t.tube(line, (u) => lerp(0.2, 0.035, Math.pow(u, 0.9)) * k, { sides: 8, rings: 9, flare: (u, a) => 1 + 0.55 * Math.exp(-Math.max(0, along(line, u)[1]) / 0.35) * (0.6 + 0.4 * Math.cos(a * 4)), colour: (p) => mix3(hex('#4A4038'), BARK.birch.colour, smooth(0.05, 1.3, p[1] + 0.25 * Math.sin(p[0] * 9 + p[2] * 7))) });
    });
    const n = t.masses.length / lines.length;
    t.masses.slice().forEach((b, i) => {
      const line = lines[Math.floor(i / n)], at = along(line, 0.42 + 0.46 * ((i % n) / (n - 1)));
      t.limb(at, [b.c[0], b.c[1] + 0.1, b.c[2]], 0.055, 0.012, { sides: 4, rings: 3, rise: 0.7, phase: b.phase });
    });
    t.crown({ layers: [LAYER.birch], ...LEAF.birch, per: 2.1, size: 0.92, tilt: 0.7, inner: 0.4, through: 1.1, swing: 1.4 });
    return t;
  },
  // The maple: forked low, its leaves in wide level shelves with sky between.
  maple: (level, v) => maple(level, v, 307 + v * 29, [7.8, 8.8, 7.0, 8.2][v], [LEAF.mapleGold, LEAF.mapleGreen, LEAF.mapleRed, LEAF.mapleGold][v]),
  // The tree by a mended place, and the same one bare while the place is broken: limb for limb, so its leaves come onto it.
  coral: (level, v) => maple(level, v, 1301 + v * 29, [8.2, 7.6][v], LEAF.coral),
  coralbare: (level, v) => maple(level, v, 1301 + v * 29, [8.2, 7.6][v], null),
  pine: (level, v) => conifer(level, v, false),
  snowpine: (level, v) => conifer(level, v, true),
  // The rain forest's tall one: buttress roots, a clear pale trunk, a wide double-decked crown hung with vines.
  jungle(level, v) {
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
      t.tube([[Math.cos(a) * 0.25, h, Math.sin(a) * 0.25], [Math.cos(a) * 0.62, h * 0.42, Math.sin(a) * 0.62], [Math.cos(a + 0.08) * R * 0.75, 0.22, Math.sin(a + 0.08) * R * 0.75], [Math.cos(a + 0.14) * R * 1.25, -0.35, Math.sin(a + 0.14) * R * 1.25]], (u) => lerp(0.16, 0.13, u), { sides: 6, rings: 6 });
    });
    carry(t, line, { r: 0.17, from: [0.5, 0.99], rise: 0.4 });
    t.crown({ layers: [LAYER.jungle, LAYER.broad], ...LEAF.jungle, per: 1.5, size: 1.28, tilt: 0.55 });
    hangVines(t, level === 2 ? 4 : 12, 2.2, 5.5);
    return t;
  },
  // The acacia: a forked trunk opening like a hand under flat plates of leaf.
  acacia(level, v) {
    const t = new Tree(level, 601 + v * 41, BARK.acacia), { r } = t;
    const [H, W] = [[7.4, 3.4], [6.4, 3.9], [8.4, 3.0]][v];
    t.H = H;
    const off = r() * TAU, lean = [(r() - 0.5) * 1.6, (r() - 0.5) * 1.6];
    t.mass([lean[0], H - 0.45, lean[1]], [1.9, 0.48, 1.9]);
    ringed(r, 5, off, (a) => t.mass([lean[0] + Math.cos(a) * W * (0.65 + 0.25 * r()), H - 0.8 + (r() - 0.5) * 0.55, lean[1] + Math.sin(a) * W * (0.65 + 0.25 * r())], [1.65 + r() * 0.4, 0.42 + r() * 0.1, 1.65 + r() * 0.4]));
    ringed(r, 2, off + 2, (a) => t.mass([Math.cos(a) * W * 0.95, H * 0.68, Math.sin(a) * W * 0.95], [1.1, 0.34, 1.1]));
    const line = t.trunk({ height: H * 0.5, r0: 0.3, r1: 0.19, lean: [lean[0] * 0.5, lean[1] * 0.5], wander: 0.4, roots: 4, flare: 0.8, rings: 6 });
    carry(t, line, { r: 0.13, from: [0.8, 1], rise: 0.12, twigs: 3 });
    t.crown({ layers: [LAYER.acacia], ...LEAF.acacia, per: 2.3, size: 0.95, tilt: 0.42, bendTo: 0.2, hang: 0.3, through: 0.9 });
    return t;
  },
  // The willow: a bowed trunk and long curtains of leaves that brush the ground.
  willow(level, v) {
    const t = new Tree(level, 701 + v * 43, BARK.willow), { r } = t;
    const [H, W] = [[8.2, 3.2], [7.2, 3.6], [9.2, 3.0]][v];
    t.H = H;
    const lean = [(r() - 0.5) * 2.2, (r() - 0.5) * 2.2], off = r() * TAU;
    t.mass([lean[0], H - 1.5, lean[1]], [1.9, 1.35, 1.9]);
    ringed(r, 5, off, (a) => t.mass([lean[0] * 0.8 + Math.cos(a) * W * 0.68, H - 2.6 + r() * 0.6, lean[1] * 0.8 + Math.sin(a) * W * 0.68], [1.5 + r() * 0.3, 1.05, 1.5 + r() * 0.3]));
    const line = t.trunk({ height: H * 0.66, r0: 0.44, r1: 0.18, lean, wander: 0.55, roots: 6, flare: 1.3 });
    carry(t, line, { r: 0.17, from: [0.45, 0.98], rise: 0.5 });
    t.crown({ layers: [LAYER.birch, LAYER.broad], ...LEAF.willow, per: 1.1, size: 1.05, tilt: 0.6 });
    const n = [46, 26, 13][level], c = [lean[0] * 0.8, 0, lean[1] * 0.8];
    for (let i = 0; i < n; i++) {
      const a = (i + r() * 0.6) / n * TAU * (level === 2 ? 1 : 2), R = W * (i % 2 ? 1.12 : 0.72) + (r() - 0.5) * 0.7, y0 = H - 2.4 - (R / W) * 0.9 + r() * 1.1;
      const y1 = Math.max(0.9, y0 - 2.4 - r() * 3.4);
      hang(t, [c[0] + Math.cos(a) * R, y0, c[2] + Math.sin(a) * R], a, y0 - y1, (level === 2 ? 2.4 : 1.35) * (0.85 + 0.3 * r()), LAYER.willow, LEAF.willow, 0.25);
    }
    return t;
  },
  // The palm: a long bowed trunk and a fountain of fronds.
  palm(level, v) {
    const t = new Tree(level, 809 + v * 47, BARK.palm), { r } = t;
    const H = [7.6, 9.2, 6.2][v], a = r() * TAU, bow = [1.6, 2.4, 1.1][v];
    t.H = H;
    const top = [Math.cos(a) * bow, H, Math.sin(a) * bow];
    const line = [[-Math.cos(a) * 0.1, -0.6, -Math.sin(a) * 0.1], [0, 0, 0], [Math.cos(a) * bow * 0.22, H * 0.34, Math.sin(a) * bow * 0.22], [Math.cos(a) * bow * 0.6, H * 0.7, Math.sin(a) * bow * 0.6], top];
    t.tube(line, (u) => lerp(0.23, 0.13, u) + 0.16 * Math.exp(-Math.max(0, along(line, u)[1]) / 0.4), { sides: 9, rings: 11 });
    const n = [24, 15, 9][level];
    for (let i = 0; i < n; i++) {
      const b = i * 2.39996 + r() * 0.3, k = i / n, up = lerp(2.3, -0.1, k), L = 3.5 * (0.85 + 0.3 * r());
      const o = [Math.cos(b), 0, Math.sin(b)], reach = L * lerp(0.62, 0.86, k);
      const pts = [top, add(top, [o[0] * reach * 0.36, up * 0.62 + 0.3, o[2] * reach * 0.36]), add(top, [o[0] * reach * 0.76, up * 0.72 + 0.12, o[2] * reach * 0.76]), add(top, [o[0] * reach * 1.06, up * 0.5 - 0.85, o[2] * reach * 1.06])];
      const old = k > 0.86;
      t.strip(pts, cross(o, [0, 1, 0]), () => (level === 2 ? 1.6 : 1.2), {
        layer: LAYER.frond, rows: 5, fold: 0.42, phase: r(), swing: 1.2, flutter: 1.4,
        colour: (u) => mix3(mix3(LEAF.palm.deep, LEAF.palm.body, smooth(0, 0.35, u)), old ? hex('#B59A4C') : LEAF.palm.tip, old ? 0.7 : 0.55 * u),
        ao: (p, u) => clamp01(lerp(0.35, 1, smooth(0, 0.4, u)) * lerp(1, 0.62, k)), normal: (p, u, s, f) => norm(add([f[0], Math.abs(f[1]) + 0.5, f[2]], o, 0.5 + s * 0.1)),
      });
    }
    if (level < 2) for (let i = 0; i < 4; i++) {
      const b = i * 1.7, c = add(top, [Math.cos(b) * 0.24, -0.26, Math.sin(b) * 0.24]);
      t.tube([add(c, [0, 0.17, 0]), add(c, [0, 0.08, 0]), c, add(c, [0, -0.16, 0])], (u) => 0.02 + 0.14 * Math.sin(Math.PI * clamp01(u * 0.96 + 0.02)), { sides: 6, rings: 4, colour: () => hex('#7C5C38') });
    }
    return t;
  },
  // A dead tree, silver and broken, moss in its forks.
  snag(level, v) {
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
  sapling(level, v) {
    const t = new Tree(level, 1009 + v * 59, BARK.oak), { r } = t;
    const H = [3.1, 2.3, 3.8][v];
    t.H = H * 1.4;
    const n = [4, 5, 5][v], off = r() * TAU;
    t.mass([0, H - 0.55, 0], [0.62, 0.62, 0.62], 1.2);
    ringed(r, n, off, (a, i) => { const y = lerp(0.36, 0.72, i / (n - 1)); t.mass([Math.cos(a) * 0.62, H * y, Math.sin(a) * 0.62], [0.58 + r() * 0.16, 0.5 + r() * 0.1, 0.58 + r() * 0.16], 1.2); });
    const line = t.trunk({ height: H * 0.82, r0: 0.075, r1: 0.02, wander: 0.15, roots: 3, flare: 0.8, sides: 6, rings: 5 });
    carry(t, line, { r: 0.035, from: [0.2, 0.95], twigs: 0, sides: 4 });
    t.crown({ layers: [LAYER.broad, LAYER.birch], ...LEAF.sapling, per: 4.2, size: 0.62, inner: 0.45, through: 1.15, swing: 1.6 });
    return t;
  },
  // The great tree: one in a valley, seen across it, old as the hills.
  great(level, v) {
    const t = new Tree(level, 1103 + v * 61, { ...BARK.oak, tile: 2.1, colour: hex('#857362') }), { r } = t;
    const [H, W] = [[30, 11.5], [34, 10.5], [27, 13]][v];
    t.H = H;
    const lean = [(r() - 0.5) * 3, (r() - 0.5) * 3], off = r() * TAU;
    t.mass([lean[0], H - 4, lean[1]], [5.2, 3.8, 5.2]);
    ringed(r, 4, off, (a) => t.mass([lean[0] + Math.cos(a) * W * 0.5, H - 6.4 + r() * 1.6, lean[1] + Math.sin(a) * W * 0.5], [4.4 + r(), 3.2 + r() * 0.6, 4.4 + r()]));
    ringed(r, 7, off + 0.5, (a) => t.mass([Math.cos(a) * W * (0.85 + 0.2 * r()), H * 0.57 + (r() - 0.4) * 3.4, Math.sin(a) * W * (0.85 + 0.2 * r())], [3.3 + r() * 1.1, 2.2 + r() * 0.5, 3.3 + r() * 1.1]));
    ringed(r, 5, off + 1.4, (a) => t.mass([Math.cos(a) * W * 1.05, H * 0.4 + r() * 1.6, Math.sin(a) * W * 1.05], [2.1 + r() * 0.8, 1.4 + r() * 0.4, 2.1 + r() * 0.8]));
    const line = t.trunk({ height: H * 0.7, r0: 1.75, r1: 0.6, lean, wander: 1.1, roots: 6, flare: 0.75, flareH: 0.075, sides: 18, rings: 14 });
    ringed(r, 7, r() * TAU, (a, i) => {
      const R = 4.2 + r() * 2.6, h = 1.8 + r() * 1.6, s = (i % 2 ? 1 : -1) * 0.25;
      t.tube([[Math.cos(a) * 1.0, h, Math.sin(a) * 1.0], [Math.cos(a) * 2.3, h * 0.42, Math.sin(a) * 2.3], [Math.cos(a + s) * R * 0.75, 0.3, Math.sin(a + s) * R * 0.75], [Math.cos(a + s * 1.7) * R, -0.7, Math.sin(a + s * 1.7) * R]], (u) => lerp(0.62, 0.2, u), { sides: 8, rings: 8 });
    });
    carry(t, line, { r: 0.42, from: [0.36, 0.97], twigs: 3, sides: 9, rise: 0.4 });
    t.crown({ layers: [LAYER.broad, LAYER.broad2], ...LEAF.great, per: 0.62, size: 1.95, inner: 0.62 });
    hangVines(t, level === 2 ? 6 : 20, 3, 8);
    return t;
  },
};

/** A curtain of leaves hanging `drop` metres from `at`, facing out along `a`. */
function hang(t, at, a, drop, width, layer, leaf, inward = 0.1) {
  const { r } = t, o = [Math.cos(a), 0, Math.sin(a)], w = [-o[2] + (r() - 0.5) * 0.7, 0, o[0] + (r() - 0.5) * 0.7];
  const pts = [at, add(at, [o[0] * inward, -drop * 0.3, o[2] * inward]), add(at, [o[0] * inward, -drop * 0.65, o[2] * inward]), add(at, [o[0] * inward * 0.4, -drop, o[2] * inward * 0.4])];
  const dim = 0.72 + 0.28 * r();
  t.strip(pts, w, () => width, {
    layer, rows: 3, v0: 1, v1: 0, phase: r(), swing: 1.5, flutter: 1,
    colour: (u) => mix3(mix3(leaf.deep, leaf.body, 0.45 + 0.55 * u), leaf.tip, 0.55 * u * u), ao: (p, u) => lerp(0.5, 1, u) * dim, normal: () => norm([o[0], 0.35, o[2]]), through: 1,
  });
}

function hangVines(t, n, lo, hi) {
  const { r } = t;
  for (let i = 0; i < n; i++) {
    const b = t.masses[1 + Math.floor(r() * (t.masses.length - 1))], a = r() * TAU, k = 0.35 + 0.5 * r();
    const at = [b.c[0] + Math.cos(a) * b.r[0] * k, b.c[1] - b.r[1] * 0.55, b.c[2] + Math.sin(a) * b.r[2] * k];
    hang(t, at, a, Math.min(at[1] - 1.8, lo + r() * (hi - lo)), 0.95 + r() * 0.5, LAYER.vine, LEAF.moss, 0);
  }
}

// The conifer: a straight mast and whorls of drooping boughs, wide at the skirt and close at the spire. In the snow each
// bough carries a pillow of it.
function conifer(level, v, snow) {
  const t = new Tree(level, 401 + v * 31, { ...BARK.pine, moss: snow ? 0.15 : 0.5 }), { r } = t;
  const [H, W, skirt] = [[12.5, 2.7, 1.5], [15.5, 2.9, 2.6], [10.2, 2.9, 1.0], [8.4, 2.2, 0.9]][v];
  t.H = H;
  const leaf = snow ? LEAF.snow : LEAF.pine, S = hex('#EEF3FB'), SB = hex('#B9CBE8');
  const lean = [(r() - 0.5) * 0.5, (r() - 0.5) * 0.5];
  const line = t.trunk({ height: H * 0.97, r0: 0.3, r1: 0.03, lean, wander: 0.12, roots: 5, flare: 1.0, flareH: 0.045, sides: 9, rings: 9, colour: (p) => mix3(BARK.pine.colour, hex('#3B4438'), smooth(skirt, skirt + 2.5, p[1])) });
  // The dark heart of the boughs: far off, where needles are finer than a pixel, it is what keeps the tree whole.
  const heart = [0.34, 0.4, 0.43][level];
  t.tube([[lean[0] * 0.2, skirt + 0.5, lean[1] * 0.2], [lean[0] * 0.5, H * 0.55, lean[1] * 0.5], [lean[0] * 0.95, H * 0.97, lean[1] * 0.95]],
    (u) => W * heart * Math.pow(1 - u, 0.9) + 0.02, { sides: 9, rings: 6, colour: (p, u) => mix3(leaf.deep, leaf.body, 0.4 + 0.5 * u) });
  const whorls = Math.round((H - skirt) / [0.52, 0.76, 0.98][level]);
  for (let i = 0; i < whorls; i++) {
    const k = i / (whorls - 1 || 1), y = lerp(skirt + 0.45, H * 0.965, 1 - Math.pow(1 - k, 1.12));
    const c = along(line, 0.2 + 0.8 * (y / (H * 0.97)));
    // Uneven tiers: every few whorls reach further, so the outline steps like layered skirts.
    const tier = 0.86 + 0.2 * Math.sin(i * 1.9 + v * 2) + 0.1 * (r() - 0.5);
    const L = (W * Math.pow(1 - k, 0.82) * tier + 0.34) * (level === 2 ? 1.06 : 1);
    const n = Math.max(level === 2 ? 4 : 4, Math.round(lerp(8, 4, k) * [1, 0.8, 0.7][level])), off = i * 1.31 + r();
    for (let j = 0; j < n; j++) {
      const a = off + (j + (r() - 0.5) * 0.4) / n * TAU, o = [Math.cos(a), 0, Math.sin(a)], l = L * (0.84 + 0.3 * r());
      const drop = lerp(0.42, -0.35, smooth(0.35, 1, k)) * l + (snow ? 0.12 * l : 0), lift = l * 0.1;
      const from = add(c, o, 0.05);
      const pts = [from, add(from, [o[0] * l * 0.35, lift * 0.5 - drop * 0.18, o[2] * l * 0.35]), add(from, [o[0] * l * 0.7, -drop * 0.62, o[2] * l * 0.7]), add(from, [o[0] * l, -drop + l * 0.05, o[2] * l])];
      const wide = [-o[2], (r() - 0.5) * 0.3, o[0]], ph = r(), shade = 0.86 + 0.14 * r();
      const width = l * lerp(0.92, 0.95, k) * [1, 1.24, 1.6][level] + 0.16;
      const seen = (p, u) => clamp01((0.2 + 0.8 * Math.pow(u, 1.1)) * lerp(0.7, 1, k) * shade);
      t.strip(pts, wide, () => width, {
        layer: LAYER.spray, rows: 3, fold: 0.34, phase: ph, swing: 0.7, flutter: 0.6, through: 0.45,
        colour: (u, s) => mix3(mix3(leaf.deep, leaf.body, smooth(0.05, 0.75, u)), leaf.tip, smooth(0.55, 1.05, u) * (s === 0 ? 0.5 : 0.75)),
        ao: (p, u) => seen(p, u), normal: (p, u, s) => norm([o[0] * 0.8 + wide[0] * s * 0.35, 0.62 + 0.2 * k, o[2] * 0.8 + wide[2] * s * 0.35]),
      });
      if (snow) {
        const up = 0.05 + 0.03 * l;
        t.strip(pts.map((p, q) => add(p, [0, up + (q === 3 ? -0.03 : 0), 0])), wide, () => width * 0.74, {
          layer: LAYER.snow, rows: 3, fold: 0.3, phase: ph, swing: 0.7, flutter: 0, through: 0.35, v0: r() * 0.1, v1: 0.9 + r() * 0.12,
          colour: (u, s) => mix3(SB, S, s === 0 ? 1 : 0.55), ao: (p, u) => lerp(0.62, 1, u) * lerp(0.85, 1, k), normal: (p, u, s) => norm([o[0] * 0.42 + wide[0] * s * 0.5, 1, o[2] * 0.42 + wide[2] * s * 0.5]),
        });
      }
    }
  }
  return t;
}

/** Every kind that can be grown, and how many trees of each there are. */
export const VARIANTS = Object.freeze({ oak: 4, birch: 4, maple: 4, pine: 4, snowpine: 4, jungle: 3, acacia: 3, willow: 3, palm: 3, snag: 3, sapling: 3, great: 3, coral: 2, coralbare: 2 });

/** One tree's arrays (Mesh.arrays) and the space it takes: { place, look, index, height, reach }. */
export function growTree(kind, variant, level) {
  const t = GROW[kind](level, variant), a = t.m.arrays();
  let height = 0, reach = 0;
  for (let i = 0; i < a.place.length; i += 5) { height = Math.max(height, a.place[i + 1]); reach = Math.max(reach, Math.hypot(a.place[i], a.place[i + 2])); }
  return { ...a, height, reach };
}
