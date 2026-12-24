// beam.ts — a beam of light through a mission's rooms, pure: where it runs, what it turns at and what it falls on. Local
// frame (missions/sites.ts); `solid(x, h, z)` says whether a cell stops light, so a block the player puts in its way does.

import type { Local } from '../types.ts';

/** Whether a cell stops the light. */
export type Solid = (x: number, h: number, z: number) => boolean;
type P = Readonly<Local>;
/** What the light can meet or fall on, by its name. */
export interface Lit { id: string; at: P; r?: number }
export interface Mirror { id: string; at: P; turn: number }
/** The player with the mirror in hand, who sends the light on along `look`. */
export interface Holder { at: P; look: P; r?: number }
/** What stands in the light's way: `eyes` stop it and are lit, `bodies` are lit in passing. `others`: the friends who hold a mirror in it. */
export interface Hall { mirrors?: Mirror[]; eyes?: Lit[]; holder?: Holder | null; others?: Holder[]; bodies?: Lit[]; solid: Solid }
export interface Beam {
  segments: { from: P; to: P }[];
  /** The eyes and the bodies it fell on, and those that light out of a hand did. */
  lit: Set<string>;
  bodies: Set<string>;
  thrown: Set<string>;
  /** The holder caught it. */
  held: boolean;
  /** The mirrors it met. */
  turned: Set<string>;
}

/** A mirror's glass stands in one of four ways, an eighth of a turn apart; the beam turns at the slanted two, runs along the
 *  third and comes straight back off the fourth. */
export const TURNS = 4;
/** How far from a mirror's, an eye's or a player's middle the beam still meets it, metres. */
const TOUCH = 0.55;
const EYE_DEPTH = 0.4;
const MAX_BOUNCES = 12;
const MAX_LENGTH = 80;
const BODY_M = 0.7;

/** The unit normal of a mirror standing at `turn` (0 to 3), on the ground plane. */
export function mirrorNormal(turn: number): Local {
  const a = (turn * Math.PI) / 4;
  return { x: Math.cos(a), h: 0, z: Math.sin(a) };
}

const dot = (a: P, b: P) => a.x * b.x + a.h * b.h + a.z * b.z;
export function reflect(d: P, n: P): Local {
  const k = 2 * dot(d, n);
  return { x: d.x - k * n.x, h: d.h - k * n.h, z: d.z - k * n.z };
}

/** How far along a ray from `o` in unit direction `d` the first solid cell lies, up to `max` (a walk over the cells). */
export function clearRun(o: P, d: P, solid: Solid, max = MAX_LENGTH): number {
  let x = Math.floor(o.x), h = Math.floor(o.h), z = Math.floor(o.z);
  const step = (v: number) => (v > 0 ? 1 : -1);
  const first = (p: number, c: number, v: number) => (v === 0 ? Infinity : ((v > 0 ? c + 1 - p : p - c) / Math.abs(v)));
  const each = (v: number) => (v === 0 ? Infinity : 1 / Math.abs(v));
  let tx = first(o.x, x, d.x), th = first(o.h, h, d.h), tz = first(o.z, z, d.z);
  let t = 0;
  while (t <= max) {
    if (solid(x, h, z)) return t;
    if (tx <= th && tx <= tz) { t = tx; tx += each(d.x); x += step(d.x); }
    else if (th <= tz) { t = th; th += each(d.h); h += step(d.h); }
    else { t = tz; tz += each(d.z); z += step(d.z); }
  }
  return max;
}

/** Where along the ray it passes nearest `p`, and how far off, if that is ahead and within `r`. */
export function passes(o: P, d: P, p: P, r: number): { t: number; off: number } | null {
  const v = { x: p.x - o.x, h: p.h - o.h, z: p.z - o.z };
  const t = dot(v, d);
  if (t <= 0.05) return null;
  const off = Math.sqrt(Math.max(0, dot(v, v) - t * t));
  return off <= r ? { t, off } : null;
}

/** Trace the light from `source` through the hall. */
export function traceBeam(source: { at: P; dir: P }, { mirrors = [], eyes = [], holder = null, others = [], bodies = [], solid }: Hall): Beam {
  const out: Beam = { segments: [], lit: new Set(), bodies: new Set(), thrown: new Set(), held: false, turned: new Set() };
  let o = source.at, d = source.dir;
  const hands = holder ? [holder, ...others] : others;
  let left = MAX_LENGTH;
  let skip: Mirror | Holder | null = null; // what the beam has just left: it does not meet it again at once
  for (let i = 0; i <= MAX_BOUNCES && left > 0.1; i++) {
    let end = Math.min(left, clearRun(o, d, solid, left));
    // The nearest thing on its way, as what it does to the light there.
    let met: (() => boolean) | null = null;
    const nearer = (hit: { t: number } | null, then: () => boolean) => { if (hit && hit.t < end) { end = hit.t; met = then; } };
    for (const m of mirrors) {
      if (m === skip) continue;
      // Edge-on, the glass is a line and the light goes by it.
      if (Math.abs(dot(d, mirrorNormal(m.turn))) < 0.05) continue;
      nearer(passes(o, d, m.at, TOUCH), () => { out.turned.add(m.id); skip = m; o = { ...m.at }; d = reflect(d, mirrorNormal(m.turn)); return true; });
    }
    // An eye lies flat in its wall, so a slanted beam reaches the stone beside its middle first: that is still the eye.
    for (const e of eyes) { const hit = passes(o, d, e.at, e.r ?? TOUCH); if (hit) nearer({ t: hit.t - EYE_DEPTH }, () => { out.lit.add(e.id); return false; }); }
    for (const h of hands) if (h !== skip) nearer(passes(o, d, h.at, h.r ?? BODY_M), () => { if (h === holder) out.held = true; skip = h; o = { ...h.at }; d = h.look; return true; });
    const to = { x: o.x + d.x * end, h: o.h + d.h * end, z: o.z + d.z * end };
    for (const b of bodies) { const hit = passes(o, d, b.at, b.r ?? BODY_M); if (hit && hit.t < end + 0.5) { out.bodies.add(b.id); if (hands.some((h) => h === skip)) out.thrown.add(b.id); } }
    out.segments.push({ from: o, to });
    left -= end;
    if (!(met as (() => boolean) | null)?.()) break;
  }
  return out;
}

/** The way from `hand` to what the eye at `eye` looks at along `look`: the light goes where the crosshair is, though the
 *  mirror is held below the eye. */
export function aimFrom(hand: P, eye: P, look: P, { bodies = [], solid }: Pick<Hall, 'bodies' | 'solid'>): Local {
  let t = clearRun(eye, look, solid);
  for (const b of bodies) { const hit = passes(eye, look, b.at, b.r ?? BODY_M); if (hit && hit.t < t) t = hit.t; }
  t = Math.max(t, 1.5);
  const d = { x: eye.x + look.x * t - hand.x, h: eye.h + look.h * t - hand.h, z: eye.z + look.z * t - hand.z };
  const len = Math.hypot(d.x, d.h, d.z);
  return { x: d.x / len, h: d.h / len, z: d.z / len };
}
