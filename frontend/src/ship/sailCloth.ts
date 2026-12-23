// sailCloth.ts: her four cloths (mainsail, jib, topsail, flag), each a grid whose corners are rewritten every frame from how
// far it is raised (`set`), how full of wind it stands (`fill`), the side the wind presses it to (`lee`, -1..1) and the
// clock. Pure: numbers in, a position array out, nothing allocated. The mainsail's space is the boom's (its origin on the
// mast's middle at the waterline, +z along the boom); the others hang in the ship's own (shipShape.ts).
//
// A lowered sail is a roll, not a squashed sheet: the part of the cloth that no longer hangs winds up on its spar, so half
// raised is half a sail standing over a half-sized roll.
import { MAST } from './shipShape.ts';
import { RIG } from './shipRig.ts';

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const { sin, cos, PI, sqrt, abs } = Math;

type Kind = 'main' | 'jib' | 'top' | 'flag';
type Box = readonly [x0: number, y0: number, x1: number, y1: number];
type Pair = readonly [across: number, up: number];
/** The arrays of one cloth: `nu` + 1 by `nv` + 1 corners, uv on the picture of sails, uv1 on the weave. */
interface Cloth { kind: Kind; nu: number; nv: number; pos: Float32Array<ArrayBuffer>; nrm: Float32Array<ArrayBuffer>; uv: Float32Array<ArrayBuffer>; uv1: Float32Array<ArrayBuffer>; index: Uint16Array<ArrayBuffer> }
/** Rewrites a cloth: how far it is raised, how full it stands, the side the wind presses it to, seconds. */
type Move = (c: Cloth, set: number, fill: number, lee: number, t: number) => void;

/** Where each cloth lies on the one picture of sails (scripts/art/ship/textures.py BOX), of 1024. */
const BOX: Record<Kind, Box> = { main: [0, 0, 1024, 608], jib: [0, 616, 340, 1024], top: [348, 616, 748, 1024], flag: [756, 616, 1024, 760] };
/** Metres of cloth to one tile of the weave. */
const WEAVE = 1.5;
const GRID: Record<Kind, Pair> = { main: [22, 20], jib: [12, 18], top: [16, 16], flag: [20, 5] };
const METRES: Record<Kind, Pair> = { main: [9, 7], jib: [6, 9], top: [4.6, 2.9], flag: [3.1, 0.95] };

export function makeCloth(kind: Kind): Cloth {
  const [nu, nv] = GRID[kind], n = (nu + 1) * (nv + 1), [x0, y0, x1, y1] = BOX[kind], [mu, mv] = METRES[kind];
  const uv = new Float32Array(n * 2), uv1 = new Float32Array(n * 2), index = new Uint16Array(nu * nv * 6);
  let q = 0;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, q += 2) {
    const u = i / nu, v = j / nv;
    uv[q] = mix(x0 + 1.5, x1 - 1.5, u) / 1024; uv[q + 1] = mix(y1 - 1.5, y0 + 1.5, v) / 1024;
    uv1[q] = u * mu / WEAVE; uv1[q + 1] = -v * mv / WEAVE;
  }
  q = 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    index[q++] = a; index[q++] = b; index[q++] = d; index[q++] = a; index[q++] = d; index[q++] = c;
  }
  return { kind, nu, nv, pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), uv, uv1, index };
}

/** How high the gaff's jaws stand and how steep it lies, with the mainsail `set` up. */
export function gaffAt(set: number, out: { y: number; slope: number }) {
  out.y = mix(RIG.boom.y + 0.5, RIG.gaff.y, set);
  out.slope = mix(0.02, RIG.gaff.slope, smooth(set * 1.15));
  return out;
}
const TWIST = 0.13;
/** How much further to leeward than the boom the gaff swings, radians. */
export const gaffTwist = (set: number, fill: number, lee: number) => TWIST * fill * lee * smooth(set);

const ga = { y: 0, slope: 0 };
const FOOT0 = 0.36, FOOT1 = RIG.boom.length - 0.32, HEAD1 = RIG.gaff.length - 0.28;

/** The roll a lowered cloth winds into, at `a` turns round it and `u` along it, as [out, up] in `roll`. */
const roll = { x: 0, y: 0 };
function wind(a: number, r: number, u: number, ties: number) {
  const s = sin(u * ties * PI);
  const R = r * (0.72 + 0.28 * sqrt(abs(s))) * (1 - 0.32 * a / 2.6) * (1 + 0.07 * sin(a * 9 + u * 31) + 0.05 * sin(u * 57 + a * 3));
  roll.x = sin(a * 2 * PI) * R;
  roll.y = r * 0.86 - cos(a * 2 * PI) * R - r * 0.1 * abs(s);
}

function main(c: Cloth, set: number, fill: number, lee: number, t: number) {
  const { nu, nv, pos } = c;
  gaffAt(set, ga);
  const tw = gaffTwist(set, fill, lee), up = sin(ga.slope), aft = cos(ga.slope), hx = sin(tw), hz = cos(tw);
  const by = RIG.boom.y + 0.13, down = 1 - set, r = 0.22 * sqrt(down), flog = (1 - fill) * set;
  let q = 0;
  for (let j = 0; j <= nv; j++) {
    const v = j / nv, wound = v < down;
    const k = wound ? 0 : set > 0 ? (v - down) / set : 0;
    for (let i = 0; i <= nu; i++, q += 3) {
      const u = i / nu, f = mix(FOOT0, FOOT1, u), g = mix(FOOT0, HEAD1, u);
      if (wound) {
        wind((1 - v / down) * 2.6, r, u, 9);
        pos[q] = roll.x; pos[q + 1] = by + roll.y; pos[q + 2] = mix(f, mix(FOOT0, FOOT1, u * 0.94), v);
        continue;
      }
      const x1 = hx * aft * g, z1 = hz * aft * g, y1 = ga.y + up * g - 0.1, y0 = by + r * 1.6;
      // Deepest a third of the way back from the mast, and the free edge falls off to leeward.
      const bell = sin(PI * Math.pow(u, 0.62)) * sin(PI * mix(0.06, 1, Math.pow(k, 0.85)));
      const edge = u * u * sin(PI * Math.pow(k, 0.9));
      const shake = flog * (0.05 + 0.2 * u) * sin(PI * k) * (sin(u * 9 - t * 9 + k * 4) + 0.5 * sin(u * 17 - t * 14.3 - k * 7));
      const live = 0.035 * fill * sin(t * 1.7 + u * 3 - k * 2) * bell;
      pos[q] = x1 * k + lee * fill * (1.3 * bell + 0.42 * edge) * mix(0.3, 1, set) + shake + live * lee;
      pos[q + 1] = mix(y0, y1, k) - 0.1 * edge * (1 - fill);
      pos[q + 2] = mix(f, z1, k) - 0.22 * fill * edge + 0.1 * bell * fill;
    }
  }
}

const J = RIG.jib, JX = J.head[0] - J.tack[0], JY = J.head[1] - J.tack[1], JZ = J.head[2] - J.tack[2];
const SPRIT_Y = (RIG.sprit.root[1] - RIG.sprit.tip[1]) / (RIG.sprit.root[2] - RIG.sprit.tip[2]);
/** Where the jib's loose corner is, for its sheets. */
export function jibClew(set: number, fill: number, lee: number, out: number[]) {
  const k = set, x = lee * (0.35 + 0.75 * fill), lie = 3.0;
  out[0] = mix(0, x, k);
  out[1] = mix(J.tack[1] + SPRIT_Y * lie * 0.9, J.clew[1], k);
  out[2] = mix(J.tack[2] + lie, J.clew[2], k);
  return out;
}
const clew = [0, 0, 0];
function jib(c: Cloth, set: number, fill: number, lee: number, t: number) {
  const { nu, nv, pos } = c, down = 1 - set, r = 0.17 * sqrt(down), flog = (1 - fill) * set;
  jibClew(set, fill, lee, clew);
  let q = 0;
  for (let j = 0; j <= nv; j++) {
    const v = j / nv, wound = v < down, k = wound ? 0 : set > 0 ? (v - down) / set : 0;
    for (let i = 0; i <= nu; i++, q += 3) {
      const u = i / nu;
      if (wound) {
        // along the bowsprit, thickest where the most cloth is
        const l = u * 3.1 * mix(1, 0.75, v);
        wind((1 - v / down) * 2.6, r * (1.1 - 0.35 * u), u * 0.9 + 0.05, 5);
        pos[q] = roll.x; pos[q + 1] = J.tack[1] + SPRIT_Y * l + roll.y - 0.02; pos[q + 2] = J.tack[2] + l;
        continue;
      }
      const w = u * (1 - k), hook = set * k;
      const bell = sin(PI * Math.pow(u, 0.7)) * sin(PI * mix(0.12, 0.98, Math.pow(k, 0.7))) * (1 - k * 0.35);
      const shake = flog * u * (1 - k) * 0.22 * (sin(u * 7 - t * 10 + k * 5) + 0.5 * sin(t * 15.1 + k * 9));
      pos[q] = J.tack[0] + JX * hook + clew[0] * w + lee * fill * bell * 1.05 * set + shake;
      // the foot sweeps down in a curve, the leech is hollow
      pos[q + 1] = J.tack[1] + 0.06 + JY * hook + (clew[1] - J.tack[1]) * w - 0.28 * sin(PI * u) * (1 - k) * (1 - k) * set;
      pos[q + 2] = J.tack[2] + JZ * hook + (clew[2] - J.tack[2]) * w - 0.35 * u * sin(PI * k) * set;
    }
  }
}

const T = RIG.top;
function topsail(c: Cloth, set: number, fill: number, lee: number, t: number) {
  const { nu, nv, pos } = c, r = 0.15 * sqrt(1 - set), flog = (1 - fill) * set, h = T.y1 - T.y0;
  let q = 0;
  for (let j = 0; j <= nv; j++) {
    const d = 1 - j / nv;                                // down from the yard
    for (let i = 0; i <= nu; i++, q += 3) {
      const u = i / nu, s = u * 2 - 1, hang = Math.min(d, set);
      const w = mix(T.w1, T.w0, Math.pow(hang, 0.9)) * (1 - 0.05 * sin(PI * hang) * fill);
      const drop = hang * h - T.roach * (1 - s * s) * hang * hang;
      const bell = sin(PI * mix(0.02, 0.93, hang / Math.max(0.3, set))) * (1 - s * s * s * s * 0.9);
      const shake = flog * hang * 0.16 * (sin(u * 8 - t * 8.3) + 0.6 * sin(u * 5 + t * 12 + hang * 6));
      pos[q] = s * w + lee * 0.12 * fill * bell;
      pos[q + 1] = T.y1 - drop;
      pos[q + 2] = T.z - fill * 0.85 * bell * mix(0.35, 1, set) - shake - 0.05 * sin(PI * hang);
      if (d > set) {
        wind((d - set) / (1 - set) * 2.6, r, u, 6);
        pos[q + 1] += -roll.y * 0.9 + r * 0.25; pos[q + 2] -= roll.x + r * 0.4;
      }
    }
  }
}

function flag(c: Cloth, set: number, fill: number, lee: number, t: number) {
  const { nu, nv, pos } = c, F = RIG.flag, wind0 = mix(0.35, 1, fill);
  // It streams aft and to leeward, and droops when the wind dies.
  const yaw = lee * 0.75, dx = sin(yaw), dz = cos(yaw), sag = 0.5 * (1 - wind0);
  let q = 0;
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++, q += 3) {
      const u = i / nu, l = u * F.length * (1 - 0.06 * wind0), k = u * 7.5 - t * (4 + 3.5 * wind0), a = (0.03 + 0.26 * u) * (0.6 + 0.4 * wind0);
      const w = a * (sin(k + v * 0.7) + 0.35 * sin(k * 1.9 + 1.3 - v));
      const tail = F.height * (1 - 0.35 * u);             // it narrows to the fly
      pos[q] = MAST.x + dx * (l + 0.04) - dz * w;
      pos[q + 1] = F.top - F.height / 2 + (v - 0.5) * tail - sag * l * (0.5 + u * 0.5) + 0.07 * u * sin(k * 0.8 + 2);
      pos[q + 2] = MAST.z + dz * (l + 0.04) + dx * w;
    }
  }
}

const MOVE: Record<Kind, Move> = { main, jib, top: topsail, flag };

/** The smooth normals of a grid, from its neighbours' slopes. */
function shade(c: Cloth) {
  const { nu, nv, pos: p, nrm } = c, W = (nu + 1) * 3;
  let q = 0;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, q += 3) {
    const a = i ? q - 3 : q, b = i < nu ? q + 3 : q, d = j ? q - W : q, e = j < nv ? q + W : q;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    let vx = p[e] - p[d], vy = p[e + 1] - p[d + 1], vz = p[e + 2] - p[d + 2];
    // At a point where a row has shrunk to nothing its neighbours still know the way.
    if (ux * ux + uy * uy + uz * uz < 1e-9) { nrm[q] = nrm[d]; nrm[q + 1] = nrm[d + 1]; nrm[q + 2] = nrm[d + 2]; continue; }
    if (vx * vx + vy * vy + vz * vz < 1e-9) vy = 1;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = 1 / (sqrt(x * x + y * y + z * z) || 1);
    nrm[q] = x * l; nrm[q + 1] = y * l; nrm[q + 2] = z * l;
  }
}

/** Rewrite one cloth for this frame. `t` in seconds. */
export function moveCloth(c: Cloth, set: number, fill: number, lee: number, t: number) {
  MOVE[c.kind](c, clamp01(set), clamp01(fill), lee, t);
  shade(c);
}
