// bringLight.ts: a shrine's light carried home to a fire that is out (game/fireOut.ts). Talk at a lit shrine takes one, and it goes with the player, seen by every
// monster on the way; whoever falls loses it. At the brazier it needs no press: the fire stands up whole, and the dark round it is thrown back.
//
// Who carries is each browser's own; the fire is the leader's.
import { Vector3 } from 'three';
import type { StoreApi } from 'zustand';
import type { Mob } from '../ecs/entity.ts';
import type { GameState } from '../store/gameState.ts';
import type { Point } from '../types/place.ts';
import { lightFor, lightHere } from '../game/fireOut.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';

/** How near the brazier it is given, metres. */
export const GIVE_M = 4.6;
/** How far the light reaches as the fire takes it, and what it does there: this share of what they have, and never the last of a great one. */
export const WAVE_M = 24;
const BURNS = 0.6, BURNS_GREAT = 0.12;
/** Whoever carries it is seen from this far, metres. */
const SEEN_M = 28;
/** What it is worth to whoever brings it home, and how long after one the leader takes no other, ms. */
const PAYS = { xp: 90, coins: 25 }, AGAIN_MS = 45_000;

type Store = Pick<StoreApi<GameState>, 'getState' | 'setState'>;
export interface LightDeps {
  store: Store;
  me: () => Point & { alive: boolean };
  mobs: () => Iterable<Mob>;
  hostile: (e: Mob) => boolean;
  /** Ask the leader for the fire. */
  ask: () => void;
  hurt: (e: Mob, damage: number) => void;
  /** It is done: told to every page, and the siege's marchers run from it (night/siegeRun.ts). */
  done: () => void;
  now: () => number;
}

export const byBrazier = (p: Point, m: number): boolean => Math.hypot(p.x - HEARTH_BRAZIER.x, p.z - HEARTH_BRAZIER.z) < m && Math.abs(p.y - HEARTH_Y) < 6;

export function makeBringLight({ store, me, mobs, hostile, ask, hurt, done, now }: LightDeps) {
  let askedAt = -Infinity, wholeAt: number | null = null, gaveAt = -Infinity;
  const put = (lightCarried: boolean) => { wholeAt = null; store.setState({ lightCarried }); };
  return {
    take(): boolean {
      const p = me();
      if (!lightHere(store.getState(), p)) return false;
      put(true);
      const s = store.getState();
      s.triggerGPUSparks?.(new Vector3(p.x, p.y + 1, p.z), '#FFC24A', 50, 'fireball');
      s.playSpatialSound?.('ignite', [p.x, p.y, p.z], 1.2, 30);
      return true;
    },
    /** Four times a second, on every browser. */
    tick() {
      const s = store.getState();
      if (!s.lightCarried) return;
      const p = me();
      if (!p.alive) { put(false); s.addNotification?.(s.isDay ? 'light.lost.day' : 'light.lost', 'warning'); return; }
      if (s.hearthFlame === 1) { // by this light, which is told in a moment, or by somebody quicker, or the morning
        wholeAt ??= now();
        if (now() - wholeAt > 1500) { put(false); s.addNotification?.('light.spent', 'quest'); }
        return;
      }
      wholeAt = null;
      for (const e of mobs()) if (hostile(e) && !e.isAggro && !e.missionSleeps && Math.hypot(e.position.x - p.x, e.position.z - p.z) < SEEN_M) e.isAggro = true;
      if (byBrazier(p, GIVE_M) && now() - askedAt > 1000) { askedAt = now(); ask(); }
    },
    /** The fire took a light, on every page: whoever still has theirs in hand brought it. */
    home() {
      const s = store.getState();
      if (!s.lightCarried) return;
      put(false);
      s.grantXP?.(PAYS.xp, 'Quest');
      s.addCoins?.(PAYS.coins);
    },
    /** On the leader: somebody stands at the brazier with a light. */
    give(by: Point): boolean {
      const s = store.getState();
      if (!byBrazier(by, GIVE_M + 5) || s.hearthLit === false || !((s.hearthFlame ?? 1) < 1) || !lightFor(s.litShrines, HEARTH_BRAZIER) || now() - gaveAt < AGAIN_MS) return false;
      gaveAt = now();
      store.setState({ hearthFlame: 1 });
      for (const e of [...mobs()]) {
        if (!hostile(e) || !(e.health > 0) || e.missionSleeps || Math.hypot(e.position.x - HEARTH_BRAZIER.x, e.position.z - HEARTH_BRAZIER.z) > WAVE_M) continue;
        const great = !!(e.missionLord || e.missionBoss || e.keeper || e.great);
        hurt(e, Math.ceil((e.maxHealth ?? e.health) * (great ? BURNS_GREAT : BURNS)));
      }
      done();
      return true;
    },
  };
}
