// beam.js — a beam of light through a mission's rooms, pure: where it runs, what it turns at and what it falls on. Local
// frame (missions/sites.js); `solid(x, h, z)` says whether a cell stops light, so a block the player puts in its way does.

/** A mirror's glass stands in one of four ways, an eighth of a turn apart; the beam turns at the slanted two, runs along the
 *  third and comes straight back off the fourth. */
export const TURNS = 4;
/** How far from a mirror's, an eye's or a player's middle the beam still meets it, metres. */
const TOUCH = 0.55;
const EYE_DEPTH = 0.4;
const MAX_BOUNCES = 12;
const MAX_LENGTH = 80;

/** The unit normal of a mirror standing at `turn` (0 to 3), on the ground plane. */
export function mirrorNormal(turn) {
  const a = (turn * Math.PI) / 4;
  return { x: Math.cos(a), h: 0, z: Math.sin(a) };
}

const dot = (a, b) => a.x * b.x + a.h * b.h + a.z * b.z;
export function reflect(d, n) {
  const k = 2 * dot(d, n);
  return { x: d.x - k * n.x, h: d.h - k * n.h, z: d.z - k * n.z };
}

/** How far along a ray from `o` in unit direction `d` the first solid cell lies, up to `max` (a walk over the cells). */
export function clearRun(o, d, solid, max = MAX_LENGTH) {
  let x = Math.floor(o.x), h = Math.floor(o.h), z = Math.floor(o.z);
  const step = (v) => (v > 0 ? 1 : -1);
  const first = (p, c, v) => (v === 0 ? Infinity : ((v > 0 ? c + 1 - p : p - c) / Math.abs(v)));
  const each = (v) => (v === 0 ? Infinity : 1 / Math.abs(v));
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

/** Where along the ray it passes nearest `p`, if that is ahead and within `r`: { t, off } or null. */
export function passes(o, d, p, r) {
  const v = { x: p.x - o.x, h: p.h - o.h, z: p.z - o.z };
  const t = dot(v, d);
  if (t <= 0.05) return null;
  const off = Math.sqrt(Math.max(0, dot(v, v) - t * t));
  return off <= r ? { t, off } : null;
}

/**
 * Trace the light from `source` ({ at, dir }). `mirrors` is [{ id, at, turn }]; `eyes` [{ id, at, r? }] stop it and are lit;
 * `holder` is the player with the mirror in hand, { at, look, r }, who sends it on along `look`; `bodies` [{ id, at, r }] are
 * lit in passing. Returns { segments: [{ from, to }], lit: Set of eye ids, bodies: Set of ids, thrown: those the holder's
 * own light fell on, held: whether the holder caught it, turned: Set of mirror ids it met }.
 */
export function traceBeam(source, { mirrors = [], eyes = [], holder = null, bodies = [], solid }) {
  const out = { segments: [], lit: new Set(), bodies: new Set(), thrown: new Set(), held: false, turned: new Set() };
  let o = source.at, d = source.dir;
  let left = MAX_LENGTH;
  let skip = null; // what the beam has just left: it does not meet it again at once
  for (let i = 0; i <= MAX_BOUNCES && left > 0.1; i++) {
    let end = Math.min(left, clearRun(o, d, solid, left));
    let met = null;
    const nearer = (hit, kind, thing) => { if (hit && hit.t < end) { end = hit.t; met = { kind, thing }; } };
    for (const m of mirrors) {
      if (m === skip) continue;
      // Edge-on, the glass is a line and the light goes by it.
      if (Math.abs(dot(d, mirrorNormal(m.turn))) < 0.05) continue;
      nearer(passes(o, d, m.at, TOUCH), 'mirror', m);
    }
    // An eye lies flat in its wall, so a slanted beam reaches the stone beside its middle first: that is still the eye.
    for (const e of eyes) { const hit = passes(o, d, e.at, e.r ?? TOUCH); if (hit) nearer({ t: hit.t - EYE_DEPTH }, 'eye', e); }
    if (holder && holder !== skip) nearer(passes(o, d, holder.at, holder.r ?? 0.7), 'holder', holder);
    const to = { x: o.x + d.x * end, h: o.h + d.h * end, z: o.z + d.z * end };
    for (const b of bodies) { const hit = passes(o, d, b.at, b.r); if (hit && hit.t < end + 0.5) { out.bodies.add(b.id); if (skip === holder) out.thrown.add(b.id); } }
    out.segments.push({ from: o, to });
    left -= end;
    if (!met) break;
    if (met.kind === 'eye') { out.lit.add(met.thing.id); break; }
    skip = met.thing;
    if (met.kind === 'holder') {
      out.held = true;
      o = { x: holder.at.x, h: holder.at.h, z: holder.at.z };
      d = holder.look;
    } else {
      out.turned.add(met.thing.id);
      o = { x: met.thing.at.x, h: met.thing.at.h, z: met.thing.at.z };
      d = reflect(d, mirrorNormal(met.thing.turn));
    }
  }
  return out;
}

/** The way from `hand` to what the eye at `eye` looks at along `look`: the light goes where the crosshair is, though the
 *  mirror is held below the eye. */
export function aimFrom(hand, eye, look, { bodies = [], solid }) {
  let t = clearRun(eye, look, solid);
  for (const b of bodies) { const hit = passes(eye, look, b.at, b.r); if (hit && hit.t < t) t = hit.t; }
  t = Math.max(t, 1.5);
  const d = { x: eye.x + look.x * t - hand.x, h: eye.h + look.h * t - hand.h, z: eye.z + look.z * t - hand.z };
  const len = Math.hypot(d.x, d.h, d.z);
  return { x: d.x / len, h: d.h / len, z: d.z / len };
}
