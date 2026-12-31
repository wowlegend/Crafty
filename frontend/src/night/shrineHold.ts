// shrineHold.ts: relighting a frontier shrine (W3-B "Relight the frontier", R2), pure.
//
// The player stands at an unlit shrine (a type-0 landmark, world/shrines.ts) and presses Talk. Three short waves of the Blight walk in from
// the ring HOLD.spawnRing out, and with the last of them the one that has kept the shrine dark: it has a name, a bar and a hide in plates
// (game/greatOnes.ts). Nobody watches a bar fill: the next wave comes when the one before is down, or nearly, and when the keeper has
// fallen the light takes the rest and the shrine is lit for good (game/frontier.ts, game/lights.ts). Leaving the ring for longer than HOLD.graceMs, or falling, ends it and
// costs nothing: the shrine stays unlit and can be tried again. The grace is there because a blow carries the player outward.
//
// This module is the rules; night/shrineHoldRun.ts runs them on the world clock and places the waves through the spawn
// door, which keeps them within the mob cap.

import type { GameState, ShrineHold, ShrineKey } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import { inDragonFight } from '../game/bossCombat.ts';
import { SHRINE_START_M } from '../game/frontier.ts';
import type { Line } from '../i18n/i18n.ts';

export const HOLD = Object.freeze({
  /** How near the crystal the Talk press must be, metres on the ground plane (input/talk.js reads the same). */
  startRadius: SHRINE_START_M,
  /** The ring the player holds, metres from the crystal. */
  defendRadius: 14,
  /** And once its keeper has come, which walks in from outside the ring and is followed wherever the blows throw it. */
  huntRadius: 32,
  graceMs: 5000,
  waves: 3,
  /** The next wave comes a breath after no more than this many of the last still stand, or this long after it whoever does. */
  thinned: 1, breathMs: 1600, longestMs: 26000,
  /** How far out a wave's members stand when they arrive, metres: past the ring, inside the streamed ground. */
  spawnRing: Object.freeze([17, 21]),
});

/** A frontier shrine: its key and its crystal. */
export interface ShrineSite extends Flat { key: ShrineKey; tier?: number }
/** A hold as its rules see it: the store's own, and how much of it has been sent. */
export interface Hold extends Readonly<Omit<ShrineHold, 'y'>> { readonly tier: number; /** When the last wave came, and since when it is thinned out. */ readonly waveAt: number; readonly thinnedAt: number | null }
export type Refusal = 'dead' | 'busy' | 'lit' | 'dragon' | 'far';
export interface HoldStep { ev: Hold; waves: number[]; outcome: 'lit' | 'failed' | null; reason: 'fell' | 'left' | null }

// The waves by zone tier, each at most 4: hostile registry types only (game/mobTypes.ts), harder further out. The last wave walks in beside
// the shrine's keeper.
const WAVES = Object.freeze([
  Object.freeze([Object.freeze(['zombie', 'zombie', 'skitterling']), Object.freeze(['duskhound', 'zombie', 'skeleton']), Object.freeze(['skitterling', 'skitterling'])]),
  Object.freeze([Object.freeze(['emberhusk', 'zombie', 'skitterling']), Object.freeze(['duskhound', 'duskhound', 'skeleton']), Object.freeze(['spider', 'zombie'])]),
  Object.freeze([Object.freeze(['emberhusk', 'emberhusk', 'duskhound']), Object.freeze(['moss_brute', 'skeleton', 'spider']), Object.freeze(['duskhound', 'emberhusk'])]),
]);
const tierAt = (tier: number) => Math.max(0, Math.min(WAVES.length - 1, Math.floor(Number(tier) || 0)));

/** The waves at `tier` (0..4), each a list of mob types, leader first. */
export const shrineWaves = (tier: number) => WAVES[tierAt(tier)];

/** Who keeps a shrine dark: a kind, a name of its own and a size. */
export interface Keeper { readonly type: string; readonly nameKey: Line; readonly size: number }
const KEEPERS: readonly (readonly Keeper[])[] = [
  [{ type: 'emberhusk', nameKey: 'mission.keeper.cinder', size: 1.45 }, { type: 'duskhound', nameKey: 'mission.keeper.hound', size: 1.7 }, { type: 'zombie', nameKey: 'mission.keeper.warden', size: 1.55 }],
  [{ type: 'spider', nameKey: 'mission.keeper.spider', size: 1.7 }, { type: 'emberhusk', nameKey: 'mission.keeper.cinder', size: 1.5 }, { type: 'moss_brute', nameKey: 'mission.keeper.moss', size: 1.25 }],
  [{ type: 'moss_brute', nameKey: 'mission.keeper.toll', size: 1.4 }, { type: 'duskhound', nameKey: 'mission.keeper.hound', size: 2 }, { type: 'spider', nameKey: 'mission.keeper.spider', size: 2 }],
];
/** The one at the shrine `key`: the same every time it is tried. */
export const keeperOf = (key: ShrineKey, tier: number): Keeper => { const row = KEEPERS[tierAt(tier)]; return row[hash(`${key}!`) % row.length]; };
/** How long it lasts, in light blows of whoever is here, and what its plainest blow costs them of their health. */
export const keeperStrength = (tier: number) => ({ blows: 34 + 6 * tierAt(tier), share: 0.11 + 0.01 * tierAt(tier) });
/** And the others: times their kind's own health and damage, before players this strong (night/might.ts metBy). */
export const waveStrength = (tier: number) => ({ tough: 1.15 + 0.2 * tierAt(tier), fierce: 1.05 + 0.1 * tierAt(tier) });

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

/**
 * Whether a hold can start at `site` ({ key, x, z }) for a player at (px, pz) in `state` (the store's). The reasons:
 * 'dead', 'busy' (a hold is live), 'lit' (already lit), 'dragon' (it fights there:
 * its fight is not to be split), 'far'.
 */
export function canStartHold(state: Pick<GameState, 'isAlive' | 'shrineHold' | 'litShrines' | 'bossActive'>, site: ShrineSite, px: number, pz: number): { ok: true } | { ok: false; reason: Refusal } {
  if (state.isAlive === false) return { ok: false, reason: 'dead' };
  if (state.shrineHold) return { ok: false, reason: 'busy' };
  if ((state.litShrines || []).includes(site.key)) return { ok: false, reason: 'lit' };
  if (state.bossActive && inDragonFight(site.x, site.z)) return { ok: false, reason: 'dragon' };
  if (Math.hypot(px - site.x, pz - site.z) > HOLD.startRadius) return { ok: false, reason: 'far' };
  return { ok: true };
}

/** A new hold at `site` ({ key, x, z, tier }) begun at `now` (world ms). */
export function createHold(site: ShrineSite, now: number): Hold {
  return Object.freeze({ key: site.key, x: site.x, z: site.z, tier: site.tier ?? 0, startedAt: now, wave: 0, left: 0, outsideSince: null, waveAt: now, thinnedAt: null });
}

/**
 * One step of the hold at `now` (world ms) with the player at (x, z), `alive` or not, `standing` of its monsters up or still to come, and its
 * `keeper` among them or not.
 * Returns { ev, waves, outcome, reason }: `waves` the indices of the waves due this step (the runtime places them), `outcome` null while it
 * runs, 'lit' when the keeper has fallen (the light takes whoever is left), or 'failed' with reason 'fell' or 'left'. Never mutates `ev`.
 */
export function stepHold(ev: Hold, { now, x, z, alive, standing, keeper }: { now: number; x: number; z: number; alive: boolean; standing: number; keeper: boolean }): HoldStep {
  if (!alive) return { ev, waves: [], outcome: 'failed', reason: 'fell' };
  const inside = Math.hypot(x - ev.x, z - ev.z) <= (ev.wave === HOLD.waves ? HOLD.huntRadius : HOLD.defendRadius);
  const outsideSince = inside ? null : (ev.outsideSince ?? now);
  if (ev.wave === HOLD.waves && !keeper) return { ev: { ...ev, outsideSince, left: 0 }, waves: [], outcome: 'lit', reason: null };
  if (outsideSince !== null && now - outsideSince >= HOLD.graceMs) return { ev, waves: [], outcome: 'failed', reason: 'left' };
  const thinnedAt = ev.wave > 0 && standing <= (ev.wave === HOLD.waves - 1 ? 0 : HOLD.thinned) ? ev.thinnedAt ?? now : null; // the keeper comes to an empty ring
  const due = ev.wave === 0 || ev.wave < HOLD.waves && (thinnedAt !== null && now - thinnedAt >= HOLD.breathMs || now - ev.waveAt >= HOLD.longestMs);
  if (!due) return { ev: { ...ev, outsideSince, thinnedAt, left: standing }, waves: [], outcome: null, reason: null };
  return { ev: { ...ev, outsideSince, thinnedAt: null, wave: ev.wave + 1, waveAt: now, left: standing }, waves: [ev.wave], outcome: null, reason: null };
}
