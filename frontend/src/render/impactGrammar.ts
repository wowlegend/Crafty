// impactGrammar.js — what a spell's impact leaves behind (feedback-grammar plan M6): a mark on the ground under it, a
// ring that runs out across the ground, and a handful of chunky voxel debris thrown up and falling back. The shock ring
// and the flash in spellVfx.jsx stay; this is the ground's half of the contact. PURE: no React, no three, no store, no
// Math.random. render/ImpactPools.tsx owns the instanced draws and reads every number here.
import type { SpellId } from '../game/spells.ts';
import { MAGIC } from '../theme/tokens.js';

/** The pools' caps: a mark and a ring each take a slot, so 12 impacts can stand at once; the debris pool holds 16. */
export const MARK_CAP = 24;
export const DEBRIS_CAP = 160;
/** Debris falls under this, in m/s², harder than the sparks' 14: matter, not embers. */
export const DEBRIS_GRAVITY = 20;
/** An impact this far above the ground under it marks nothing: a bolt that met a mob in the air leaves no scorch 4 m
 *  below, where the eye would never tie it to the hit. */
export const MARK_MAX_DROP = 3;
/** The mark sits this far over the floor, so it is drawn over the ground it lies on, not inside it. */
export const MARK_LIFT = 0.01;

type Range = readonly [from: number, to: number];
/** What is thrown up: how many, the colours to choose from, edge lengths in m, launch speeds in m/s, life in ms. */
interface Debris { readonly count: number; readonly colors: readonly string[]; readonly size: Range; readonly speed: Range; readonly ms: number }
interface Impact {
  readonly mark: string; readonly markColor: string; readonly markMs: number;
  /** How wide it is, in m. */
  readonly markSize: number;
  readonly ringColor: string; readonly ringMs: number;
  /** How far it runs, in m. */
  readonly ringSize: number;
  readonly debris: Debris;
}
/**
 * Fire and ice throw 10, arcane 8, lightning 6 (the plan's M6): lightning is a strike, not a blast.
 */
export const IMPACT_GRAMMAR: Readonly<Record<SpellId, Impact>> = {
  fireball: {
    mark: 'scorch', markColor: '#2b1b12', markMs: 6000, markSize: 2.4,
    ringColor: MAGIC.fire, ringMs: 450, ringSize: 3.6,
    debris: { count: 10, colors: ['#4a3426', '#5b4030', '#ff7a2a'], size: [0.12, 0.22], speed: [3.5, 6.5], ms: 1500 },
  },
  iceball: {
    mark: 'frost', markColor: '#dcf2ff', markMs: 5000, markSize: 2.2,
    ringColor: MAGIC.ice, ringMs: 450, ringSize: 3.2,
    debris: { count: 10, colors: ['#bfe8ff', '#e8f7ff', '#8fd0f5'], size: [0.1, 0.2], speed: [3, 5.5], ms: 1500 },
  },
  lightning: {
    mark: 'violet', markColor: '#2c1a3a', markMs: 4000, markSize: 1.6,
    ringColor: MAGIC.lightning, ringMs: 320, ringSize: 2.8,
    debris: { count: 6, colors: ['#3b3140', '#4a3a52'], size: [0.1, 0.18], speed: [4.5, 7.5], ms: 1200 },
  },
  arcane: {
    mark: 'void', markColor: '#160a26', markMs: 4500, markSize: 2.0,
    ringColor: MAGIC.arcane, ringMs: 500, ringSize: 3.4,
    debris: { count: 8, colors: ['#6b3fa0', '#3c2160', '#b36bff'], size: [0.1, 0.2], speed: [3, 5.5], ms: 1400 },
  },
};

/** The grammar for `element`, fireball's for one it does not know (a new spell still marks the ground). */
export function impactOf(element: SpellId) {
  return IMPACT_GRAMMAR[element] ?? IMPACT_GRAMMAR.fireball;
}

/** A pool of `cap` slots, each with a birth time and a life (ms). A slot is live while now < born + life. */
export interface Pool { readonly cap: number; readonly born: Float64Array; readonly life: Float64Array }
export function makePool(cap: number): Pool {
  return { cap, born: new Float64Array(cap).fill(-Infinity), life: new Float64Array(cap) };
}

/**
 * `n` slots for things born at `now`: free ones first, then the oldest live ones, which the new impact replaces. The
 * slots are returned in a fresh array; their births and lives are the caller's to write (poolWrite).
 */
export function poolAlloc(pool: Pool, n: number, now: number) {
  const out: number[] = [];
  const taken = new Set<number>();
  for (let i = 0; i < pool.cap && out.length < n; i++) {
    if (now >= pool.born[i] + pool.life[i]) { out.push(i); taken.add(i); }
  }
  while (out.length < Math.min(n, pool.cap)) {
    let oldest = -1;
    for (let i = 0; i < pool.cap; i++) {
      if (taken.has(i)) continue;
      if (oldest < 0 || pool.born[i] < pool.born[oldest]) oldest = i;
    }
    out.push(oldest);
    taken.add(oldest);
  }
  return out;
}

/** Stamp slot `i` born at `now` for `life` ms. */
export function poolWrite(pool: Pool, i: number, now: number, life: number) {
  pool.born[i] = now;
  pool.life[i] = life;
}

/** How many slots are live at `now`. */
export function poolLive(pool: Pool, now: number) {
  let n = 0;
  for (let i = 0; i < pool.cap; i++) if (now < pool.born[i] + pool.life[i]) n++;
  return n;
}

/** A mark's opacity at `age` of `life` ms: whole for its first 60 %, then fading to nothing. */
export function markAlpha(age: number, life: number) {
  if (!(age >= 0) || age >= life) return 0;
  const k = age / life;
  return k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
}

/** The ground ring at `age` of `life` ms: its radius as a share of the quad's half width (0.15 out to 1, eased out),
 *  and its opacity (fading as it runs). */
export function ringAt(age: number, life: number, out: { radius: number; alpha: number }) {
  if (!(age >= 0) || age >= life) { out.radius = 0; out.alpha = 0; return out; }
  const k = age / life;
  const ease = 1 - (1 - k) * (1 - k);
  out.radius = 0.15 + 0.85 * ease;
  out.alpha = 1 - k;
  return out;
}

/** The store's getMobFloor, before it is there too. */
export type MobFloor = ((x: number, z: number, feet: number) => number | null) | null | undefined;
/** Where a mark lies for an impact at (x, y, z): MARK_LIFT over the floor under it (`getMobFloor(x, z, y + 0.5)`, the
 *  call the mobs' feet use), at the impact's own height where no floor answers, and null where the floor is more than
 *  MARK_MAX_DROP below the impact. */
export function markFloorY(getMobFloor: MobFloor, x: number, y: number, z: number) {
  const floor = typeof getMobFloor === 'function' ? getMobFloor(x, z, y + 0.5) : null;
  if (typeof floor !== 'number' || !Number.isFinite(floor)) return y + MARK_LIFT;
  if (y - floor > MARK_MAX_DROP) return null;
  return floor + MARK_LIFT;
}

/**
 * The launch of `spec.count` debris from a seeded stream `rnd` (makeSeededRandom; never Math.random, so a capture
 * frame and a replay throw the same cubes): each an upward cone, its edge length, spin rates, colour index and life.
 */
export interface Launch { vx: number; vy: number; vz: number; size: number; spinX: number; spinY: number; color: number; ms: number }
export function debrisLaunch(rnd: () => number, spec: Debris) {
  const out: Launch[] = [];
  for (let i = 0; i < spec.count; i++) {
    const a = ((i + rnd() * 0.8) / spec.count) * Math.PI * 2;
    const speed = spec.speed[0] + rnd() * (spec.speed[1] - spec.speed[0]);
    const up = 0.55 + rnd() * 0.35;
    const flat = Math.sqrt(1 - up * up);
    out.push({
      vx: Math.cos(a) * flat * speed, vy: up * speed, vz: Math.sin(a) * flat * speed,
      size: spec.size[0] + rnd() * (spec.size[1] - spec.size[0]),
      spinX: (rnd() - 0.5) * 14, spinY: (rnd() - 0.5) * 14,
      color: Math.floor(rnd() * spec.colors.length) % spec.colors.length,
      ms: spec.ms * (0.8 + rnd() * 0.4),
    });
  }
  return out;
}

/**
 * One debris cube at `t` seconds of its flight from (x0, y0, z0) with launch `d`, resting on `floorY` once it lands
 * (no bounce: chunky matter thuds), and shrinking away over the last 30 % of its `life` seconds. Fills `out`
 * ({ x, y, z, rx, ry, scale }) and returns it.
 */
export function debrisPose(d: Launch, x0: number, y0: number, z0: number, floorY: number, t: number, life: number, out: { x: number; y: number; z: number; rx: number; ry: number; scale: number }) {
  const g = DEBRIS_GRAVITY;
  const rest = floorY + d.size / 2;
  // When it reaches the floor on the way down: y0 + vy t - g t^2 / 2 = rest.
  const disc = d.vy * d.vy + 2 * g * (y0 - rest);
  const land = disc >= 0 ? (d.vy + Math.sqrt(disc)) / g : Infinity;
  const tf = Math.min(t, land);
  out.x = x0 + d.vx * tf;
  out.z = z0 + d.vz * tf;
  out.y = t >= land ? rest : y0 + d.vy * tf - 0.5 * g * tf * tf;
  out.rx = d.spinX * tf;
  out.ry = d.spinY * tf;
  const k = life > 0 ? t / life : 1;
  out.scale = k >= 1 ? 0 : (k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3) * d.size;
  return out;
}
