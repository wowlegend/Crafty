// shrineHold.ts: holding the light at a frontier shrine, pure. Talk at an unlit shrine starts it; the player keeps within HOLD.defendRadius
// of its crystal for HOLD.durationMs while two waves walk in. Held to the end, the shrine is lit for good (game/frontier.ts). Leaving the
// ring for longer than HOLD.graceMs, or falling, ends it and costs nothing. The grace is there because a hit's knockback carries the player
// outward.

import type { GameState, ShrineHold, ShrineKey } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import { SHRINE_START_M } from '../game/frontier.ts';

export const HOLD = Object.freeze({
  durationMs: 45000,
  /** How near the crystal the Talk press must be, metres on the ground plane (input/talk.ts reads the same). */
  startRadius: SHRINE_START_M,
  /** The ring the player holds, metres from the crystal. */
  defendRadius: 12,
  graceMs: 3000,
  /** When each wave walks in, as a share of the duration. */
  waveAt: Object.freeze([0, 0.44]),
  /** How far out a wave's members stand when they arrive, metres: past the ring, inside the streamed ground. */
  spawnRing: Object.freeze([16, 20]),
});

/** A frontier shrine: its key and its crystal. */
export interface ShrineSite extends Flat { key: ShrineKey; tier?: number }
/** A hold as its rules see it: the store's own, and how much of it has been sent. */
export interface Hold extends Readonly<Omit<ShrineHold, 'y'>> { readonly tier: number; readonly wavesSent: number }
export type Refusal = 'dead' | 'busy' | 'lit' | 'dragon' | 'far';
export interface HoldStep { ev: Hold; waves: number[]; outcome: 'lit' | 'failed' | null; reason: 'fell' | 'left' | null }

// The waves by zone tier, each at most 4, harder further out.
const WAVES = Object.freeze([
  Object.freeze([Object.freeze(['zombie', 'zombie', 'skitterling']), Object.freeze(['zombie', 'skeleton', 'duskhound', 'skitterling'])]),
  Object.freeze([Object.freeze(['zombie', 'emberhusk', 'skitterling']), Object.freeze(['emberhusk', 'skeleton', 'duskhound', 'spider'])]),
  Object.freeze([Object.freeze(['emberhusk', 'emberhusk', 'duskhound']), Object.freeze(['moss_brute', 'emberhusk', 'skeleton', 'duskhound'])]),
]);

/** The two waves at `tier` (0..4), each a list of mob types, leader first. */
export function shrineWaves(tier: number) {
  const t = Math.max(0, Math.min(WAVES.length - 1, Math.floor(Number(tier) || 0)));
  return WAVES[t];
}

// A 32-bit hash of a string, so a shrine's arrival points are the same on every hold of it (never Math.random).
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Where wave `waveIndex`'s `n` members stand round the shrine `key` at (x, z): spread evenly round the circle from a
 *  bearing the key and wave pick, each HOLD.spawnRing out. */
export function waveSpawnPoints(key: ShrineKey, waveIndex: number, n: number, x: number, z: number): Flat[] {
  const h = hash(`${key}#${waveIndex}`);
  const start = (h % 3600) / 3600 * Math.PI * 2;
  const [near, far] = HOLD.spawnRing;
  const out: Flat[] = [];
  for (let i = 0; i < n; i++) {
    const a = start + (i / n) * Math.PI * 2;
    const r = near + (((h >>> (i * 3)) & 7) / 7) * (far - near);
    out.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r });
  }
  return out;
}

/** Whether a hold can start at `site` for a player at (px, pz), and if not, why: 'busy' is a hold that is live, 'dragon' the dragon awake,
 *  whose fight is not to be split. */
export function canStartHold(state: Pick<GameState, 'isAlive' | 'shrineHold' | 'litShrines' | 'bossActive'>, site: ShrineSite, px: number, pz: number): { ok: true } | { ok: false; reason: Refusal } {
  if (state.isAlive === false) return { ok: false, reason: 'dead' };
  if (state.shrineHold) return { ok: false, reason: 'busy' };
  if ((state.litShrines || []).includes(site.key)) return { ok: false, reason: 'lit' };
  if (state.bossActive) return { ok: false, reason: 'dragon' };
  if (Math.hypot(px - site.x, pz - site.z) > HOLD.startRadius) return { ok: false, reason: 'far' };
  return { ok: true };
}

/** A new hold at `site` ({ key, x, z, tier }) begun at `now` (world ms). */
export function createHold(site: ShrineSite, now: number): Hold {
  return Object.freeze({ key: site.key, x: site.x, z: site.z, tier: site.tier ?? 0, startedAt: now,
    durationMs: HOLD.durationMs, outsideSince: null, wavesSent: 0 });
}

/** One step of the hold at `now` (world ms) with the player at (x, z): `waves` are the indices of the waves due this step, `outcome` null
 *  while it runs. */
export function stepHold(ev: Hold, { now, x, z, alive }: { now: number; x: number; z: number; alive: boolean }): HoldStep {
  if (!alive) return { ev, waves: [], outcome: 'failed', reason: 'fell' };
  const elapsed = now - ev.startedAt;
  const inside = Math.hypot(x - ev.x, z - ev.z) <= HOLD.defendRadius;
  const outsideSince = inside ? null : (ev.outsideSince ?? now);
  if (outsideSince !== null && now - outsideSince >= HOLD.graceMs) return { ev, waves: [], outcome: 'failed', reason: 'left' };
  // Held to the end, inside the ring or still within its grace: lit.
  if (elapsed >= ev.durationMs) return { ev: { ...ev, outsideSince }, waves: [], outcome: 'lit', reason: null };
  const waves: number[] = [];
  let sent = ev.wavesSent;
  while (sent < HOLD.waveAt.length && elapsed >= HOLD.waveAt[sent] * ev.durationMs) waves.push(sent++);
  return { ev: { ...ev, outsideSince, wavesSent: sent }, waves, outcome: null, reason: null };
}

/** The share of the hold done at `now`, 0..1, for the bar. */
export const holdProgress = (ev: Pick<ShrineHold, 'startedAt' | 'durationMs'>, now: number) => Math.max(0, Math.min(1, (now - ev.startedAt) / ev.durationMs));
