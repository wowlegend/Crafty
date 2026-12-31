// rematch.ts — the bosses, called back. Once the game is won a stone stands in each fallen boss's own place; Talk at it and
// the boss rises again, stronger every time it falls. How often each has fallen again is the world's, kept in the missions'
// records as `rematch`.
import { blightHeartSite } from '../world/blightHeart.js';
import { bossNameKey } from '../game/bossTier.js';
import { act, leadsWorld, onAct } from '../net/role.js';
import { me } from '../net/players.js';
import { riding } from '../pets/ride.ts';
import type { GameState } from '../store/gameState.ts';
import type { Point } from '../types/place.ts';
import type { MissionDeps, MissionRun, Rematch } from './types.ts';

/** How near the stone Talk reaches, and how near its boss a player must be to be paid for it, metres. */
const USE_M = 3;
const PAID_M = 60;
/** Each time it comes back it has this much more of its first health, and hits this much harder. */
export const strength = (tier: number) => ({ health: 1 + 0.5 * tier, damage: 1 + 0.2 * tier });
/** What the `tier`th fall pays. */
export const prize = (tier: number) => ({ xp: 150 * tier, coins: 100 + 60 * tier });

/** What the player stands by: a boss to call, and how strong it would come. */
export interface CallStone { id: string; name: Rematch['name']; tier: number }

/** The dragon's stone stands on the way in to its lair, clear of the black tower. */
const LAIR_M = 14;
const dragonStone = ({ getState, setState }: MissionDeps<GameState>): Rematch => ({
  get name() { return bossNameKey(Math.max(1, getState().bossTier)); },
  at() {
    const lair = blightHeartSite(), k = 1 - LAIR_M / Math.hypot(lair.x, lair.z), x = lair.x * k, z = lair.z * k;
    const y = getState().getMobGroundLevel?.(x, z);
    return y == null ? null : { x, y, z };
  },
  live: () => getState().bossActive || getState().dragonCalled || getState().dragonDying,
  // The dragon's own watch at the lair wakes it (dragon/encounter.ts), at the strength its falls have earned it.
  start: () => setState({ dragonCalled: true }),
});

export function makeRematches(deps: MissionDeps<GameState>, runs: () => readonly MissionRun[]) {
  const { getState, setState } = deps;
  const dragon = dragonStone(deps);
  let paid: Record<string, number> = {}; // the falls this browser has told its player of
  let told = false; // and that the stones stand

  const falls = (id: string): number => {
    const n = record()?.[id];
    return Number.isInteger(n) && (n as number) > 0 ? n as number : 0;
  };
  const record = () => getState().missions?.rematch as Record<string, unknown> | undefined;
  const keep = (patch: object) => setState({ missions: { ...getState().missions, rematch: { ...record(), ...patch } } });
  const find = (id: string): Rematch | null => {
    // Once told of them they stand: a world its dragon won, before there was a giant, keeps its stones.
    if (!getState().gameWon && record()?.told !== true) return null;
    if (id === 'dragon') return getState().bossDefeated ? dragon : null;
    return getState().missions?.[id]?.done === true ? runs().find((r) => r.id === id)?.rematch ?? null : null;
  };
  const ids = () => ['dragon', ...runs().map((r) => r.id)];
  const near = (p: Point, q: Point | null, m: number) => !!q && Math.hypot(p.x - q.x, p.z - q.z) < m && Math.abs(p.y - q.y) < m + 2;

  /** The stones that stand now: none while their boss is up. */
  const stones = () => ids().flatMap((id) => {
    const boss = find(id), at = boss && !boss.live() ? boss.at() : null;
    return at && boss ? [{ id, at, name: boss.name, tier: (id === 'dragon' ? getState().bossTier : falls(id) + 1) }] : [];
  });

  onAct('missions.rematch', (args, by) => {
    const id = args?.id;
    if (typeof id !== 'string') return;
    const boss = find(id), at = boss?.at();
    // Whoever calls it stands by its stone; where the ground there is not loaded here, only their browser can say.
    if (at && !near(by, at, USE_M + 5)) return;
    if (boss && !boss.live()) boss.start(falls(id) + 1);
  });

  return {
    stones,
    /** Talk: call back the boss whose stone the player stands at. */
    use() { const n = getState().callStone; return !!n && act('missions.rematch', { id: n.id }); },
    /** Four times a second: which stone the player is by, for the line that says so. In the saddle none: Talk gets a rider down first. */
    tick() {
      const p = me(), by = p.alive && !riding() ? stones().find((s) => near(p, s.at, USE_M)) ?? null : null, was = getState().callStone;
      if (by?.id !== was?.id || by?.tier !== was?.tier) setState({ callStone: by && { id: by.id, name: by.name, tier: by.tier } });
      // Once in a world, after its win has been seen.
      if (leadsWorld() && !record()?.told && !getState().dragonDying && !getState().endingPending && !(getState().missions?.giant as { owed?: unknown } | undefined)?.owed && stones().length) keep({ told: true });
    },
    /** One called back has fallen again: the leader counts it. */
    beaten(id: string) {
      if (leadsWorld()) keep({ [id]: falls(id) + 1 });
    },
    /** The count moved, here or on the leader: pay this browser's player for the fight they were in. */
    changed() {
      if (record()?.told === true && !told) getState().addNotification?.('rematch.stones', 'quest');
      told = record()?.told === true;
      for (const { id, rematch } of runs()) {
        const n = falls(id);
        if (rematch && n > (paid[id] ?? 0) && near(me(), rematch.at(), PAID_M)) {
          const { xp, coins } = prize(n), s = getState();
          s.grantXP(xp, 'Quest');
          s.addCoins(coins);
          s.addNotification?.('rematch.won', 'quest', { vars: { boss: rematch.name, coins } });
        }
        paid[id] = n;
      }
    },
    reset() {
      told = record()?.told === true;
      paid = Object.fromEntries(runs().map((r) => [r.id, falls(r.id)]));
      setState({ callStone: null });
    },
  };
}
