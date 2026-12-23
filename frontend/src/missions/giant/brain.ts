// brain.ts — what the giant does next. Pure, and only the world's leader asks it (.claude/rules/coop.md 1): from who is where,
// the next act with its place, its aim and its length (moves.ts), so it can be fought through in a test.
//
// What a player learns of it: nothing strikes without a second's warning, and it never does one thing twice running. Close by
// it stamps, and then sits low. In a claw's reach it slams, and the claw sticks. Far off it spits, and later burns. With
// someone on its crown it shakes and swats, and between the two it stops for breath.
import { BEAT, LEASH, REACH, TURN_RPS, WALK_MPS, fromStance, knows, shoulder, stormLen, toStance, volleyLen, wrap, type Act, type Fight, type Flat, type Stand } from './moves.ts';
import { giantTier, type Trick } from './tiers.ts';
import { BARNACLES, CRYSTALS, footOf } from './plan.ts';

/** A living player as it sees them, in the arena's frame: `on` its back, and then how far out from the crown's middle and where. */
export interface Foe extends Flat { on: boolean; r: number; shell: Flat | null; mps?: { x: number; z: number } }

export const HOME: Stand = Object.freeze({ x: 0, z: 0, yaw: 0 });
/** What a crystal takes, in light blows of a plain sword: its crust, and itself; the great one last. */
export const CRUST = 4;
export const CRYSTAL_BLOWS = [13, 15, 17, 24] as const;
export const BARNACLE_BLOWS = 3, CLAW_BLOWS = 7;
/** Blows a swat costs the crystal it lands beside. */
export const OWN_GOAL = 4;
export const CROWN_R = 8;

/** A crystal's blows at a tier, for `n` players: a second pair of hands finds more to do. */
export const crystalBlows = (i: number, tier: number, n = 1): number => Math.round((CRYSTAL_BLOWS[Math.min(3, i)] ?? 13) * Math.sqrt(giantTier(tier).health) * (1 + 0.6 * (Math.max(1, n) - 1)));

export function wakeFight(now: number, tier: number, crystal: number, n = 1): Fight {
  const full = crystalBlows(crystal, tier, n);
  return {
    now, tier, speed: giantTier(tier).speed, n: 1, act: 'rise', from: now, len: BEAT.rise.len, at: HOME, to: HOME, aim: null, spots: [], arm: 0,
    crystal, crust: CRUST, hp: full, full, buds: BARNACLES.map(() => BARNACLE_BLOWS), claw: CLAW_BLOWS, wink: -9, held: false,
  };
}

/** 0 to 1, off the count of acts: the same fight plays the same way. */
const roll = (n: number, k: number): number => { const x = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const LAST: Partial<Record<Act, number>> = { rise: 0.5, buck: 1.7, swat: 1.5, slam: 0.5, stomp: 0.5, topple: 0.4, reel: 0.7, walk: 0.15, sweep: 0.7 };
const GROUND: readonly Act[] = ['slam', 'stomp', 'volley', 'beam', 'storm', 'sweep'];

type Next = Pick<Fight, 'act' | 'len'> & Partial<Fight>;
const rest = (f: Fight, s = 0.8): Next => ({ act: 'stand', len: s * (f.crystal > 1 ? 0.8 : 1) });

/** Where a player who keeps going as they go will be in `s` seconds, near enough. */
const ahead = (p: Foe, s: number): Flat => ({ x: p.x + (p.mps?.x ?? 0) * s, z: p.z + (p.mps?.z ?? 0) * s });
const inReach = (p: Flat, at: Stand, arm: 0 | 1): Flat => {
  // The claw's own shoulder, and no nearer than its fold allows.
  const q = toStance(p, at), { x: sx, z: sz } = shoulder(arm), dx = q.x - sx, dz = q.z - sz, d = Math.hypot(dx, dz) || 1, k = Math.min(REACH.claw, Math.max(22, d)) / d;
  return fromStance({ x: sx + dx * k, z: sz + dz * k }, at);
};

/** The act after the one that has just ended at `at`. `last` is the acts before it, newest first. */
export function nextAct(f: Fight, at: Stand, foes: readonly Foe[], last: readonly Act[]): Next {
  if (f.act !== 'stand') return rest(f, LAST[f.act] ?? 0.8);
  const n = f.n + 1, was = last.find((a) => a !== 'stand' && a !== 'walk') ?? 'rise';
  const { tricks } = giantTier(f.tier), knowsTrick = (t: Trick) => knows(tricks, t);
  const crown = foes.filter((p) => p.on && p.r < CROWN_R), aboard = foes.filter((p) => p.on), sand = foes.filter((p) => !p.on);
  const arm = (roll(n, 1) < 0.5 ? 0 : 1) as 0 | 1;

  if (crown.length) {
    const p = crown[Math.floor(roll(n, 2) * crown.length)]!;
    if (was !== 'swat' && (f.crystal > 0 || f.tier > 0) && (was === 'buck' || roll(n, 3) < 0.4) && p.shell) return { act: 'swat', len: BEAT.swat.len, aim: { ...p.shell }, arm: p.shell.x >= 0 ? 0 : 1 };
    return { act: 'buck', len: BEAT.buck.len, arm };
  }
  // Riders on their way up feel it shake now and then, and between two shakes it is on the move.
  if (aboard.length && was !== 'buck' && (!sand.length || roll(n, 4) < 0.5)) return { act: 'buck', len: BEAT.buck.len, arm };
  if (!sand.length) return walk(at, { x: -at.x * 0.6 + 6 * Math.sin(n * 2.4), z: -at.z * 0.6 + 6 * Math.cos(n * 2.4), yaw: at.yaw + (roll(n, 5) - 0.5) * 1.6 });

  let t = sand[0]!, best = Infinity;
  for (const p of sand) { const d = Math.hypot(p.x - at.x, p.z - at.z); if (d < best) { best = d; t = p; } }
  const off = wrap(Math.atan2(t.x - at.x, t.z - at.z) - at.yaw);
  /** It stamps, or steps back to have them in front of it. */
  const tooNear = (): Next => (was !== 'stomp' ? { act: 'stomp', len: BEAT.stomp.len } : walk(at, facing(at, t, 42)));
  if (best < REACH.sweepIn + 1) return tooNear();
  if (Math.abs(off) > 0.62) return walk(at, facing(at, t, 40));
  // A rematch opens with what it has learned since the last one, before anybody is on its back and past it.
  const learned = tricks.at(-1);
  if (was === 'rise' && (learned === 'storm' || learned === 'beam' || learned === 'spitfast')) return shoot(learned === 'spitfast' ? 'volley' : learned, f, at, sand, n);
  if (was === 'rise' && learned === 'spin' && best > REACH.sweepIn && best < REACH.sweepOut) return { act: 'sweep', len: BEAT.sweep.len };
  const near = best < 57, far: Act[] = [];
  if (f.crystal > 0 || knowsTrick('beam')) far.push('beam');
  if (knowsTrick('storm')) far.push('storm');
  far.push('volley');
  const slams = last.filter((a) => GROUND.includes(a)).slice(0, 2);
  // Never long without a claw in the sand: it is the easy way up.
  if (near && !(slams[0] === 'slam' && slams[1] === 'slam') && (slams[0] !== 'slam' || (knowsTrick('double') && roll(n, 6) < 0.7))) {
    const s = toStance(t, at), use = (s.x >= 0 ? 0 : 1) as 0 | 1, to = ahead(t, 0.45), aim = inReach(to, at, use);
    // Too near its shoulder the claw would come down behind them: as good as underfoot.
    if (best < 45 && Math.hypot(aim.x - to.x, aim.z - to.z) > 4) return tooNear();
    return { act: 'slam', len: BEAT.slam.len, arm: use, aim, claw: CLAW_BLOWS };
  }
  if (near && was !== 'sweep' && best > REACH.sweepIn && best < REACH.sweepOut && (knowsTrick('spin') || f.crystal >= 2) && roll(n, 7) < 0.5) return { act: 'sweep', len: BEAT.sweep.len };
  const pick = far.filter((a) => a !== was)[Math.floor(roll(n, 8) * far.filter((a) => a !== was).length)] ?? 'volley';
  if (!near && last[0] !== 'walk' && roll(n, 9) < 0.45) return walk(at, facing(at, t, 38));
  return shoot(pick, f, at, sand, n);
}

/** To stand `gap` metres off `p`, its face to them, its feet still on the flat. */
function facing(at: Stand, p: Flat, gap: number): Stand {
  let dx = p.x - at.x, dz = p.z - at.z;
  const d = Math.hypot(dx, dz) || 1;
  dx /= d; dz /= d;
  let x = p.x - dx * gap, z = p.z - dz * gap;
  const r = Math.hypot(x, z);
  if (r > LEASH) { x *= LEASH / r; z *= LEASH / r; }
  return { x, z, yaw: Math.atan2(p.x - x, p.z - z) };
}
function walk(at: Stand, to: Stand): Next {
  const len = Math.max(Math.hypot(to.x - at.x, to.z - at.z) / WALK_MPS, Math.abs(wrap(to.yaw - at.yaw)) / TURN_RPS) + 0.3;
  // One long walk is dull to watch and duller to wait out: it goes as far as it can in three seconds.
  const k = Math.min(1, 3.2 / len);
  return { act: 'walk', len: len * k, to: { x: at.x + (to.x - at.x) * k, z: at.z + (to.z - at.z) * k, yaw: at.yaw + wrap(to.yaw - at.yaw) * k } };
}

function shoot(act: Act, f: Fight, at: Stand, sand: readonly Foe[], n: number): Next {
  const out = (p: Flat): Flat => { const dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz) || 1, k = Math.max(d, 31) / d; return { x: at.x + dx * k, z: at.z + dz * k }; };
  if (act === 'beam') {
    const p = sand[Math.floor(roll(n, 11) * sand.length)]!, a = Math.atan2(p.x - at.x, p.z - at.z), side = roll(n, 12) < 0.5 ? 1 : -1, d = Math.hypot(p.x - at.x, p.z - at.z);
    // A line through where they stand, drawn on the sand before it burns: across their front, a little toward them.
    const q = (k: number, r: number): Flat => out({ x: at.x + Math.sin(a + k) * r, z: at.z + Math.cos(a + k) * r });
    return { act, len: BEAT.beam.len, spots: [q(-side * 0.42, d + 3), q(side * 0.34, d - 3)] };
  }
  const many = act === 'storm' ? 7 + Math.min(5, f.tier) : 4 + f.crystal + (f.tier > 1 ? 2 : 0), first = act === 'storm' ? BEAT.storm : BEAT.volley, fly = act === 'storm' ? 0 : BEAT.volley.fly;
  const spots = Array.from({ length: many }, (_, i) => {
    const p = sand[i % sand.length]!;
    // Every other one where they are going, the rest round about: one who keeps moving, and not in a line, is never struck.
    const q = i % 2 ? ahead(p, Math.min(1.1, first.first * 0.4 + i * first.every)) : p, a = roll(n, 20 + i) * 6.283, r = i === 0 ? 0 : (i % 2 ? 3 : 8) * roll(n, 40 + i) + 1.5;
    return out({ x: q.x + Math.cos(a) * r, z: q.z + Math.sin(a) * r });
  });
  return { act, spots, len: fly ? volleyLen(many) : stormLen(many) };
}

/** The state after `f` once `next` begins at `now` from `at`. */
export const begin = (f: Fight, next: Next, at: Stand, now: number): Fight => ({ ...f, now, n: f.n + 1, at, to: at, aim: null, spots: [], held: false, ...next, from: now });

/** Where the next crystal stands on the shell, and the great one. */
export const crystalFoot = (i: number): { x: number; y: number; z: number } => { const c = CRYSTALS[i]; return c ? footOf(c) : { x: 0, y: 16.4, z: 0 }; };
