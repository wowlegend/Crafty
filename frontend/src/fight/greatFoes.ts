// greatFoes.ts: whom of the great ones (game/greatOnes.ts) this player is fighting now, for the bar at the top; and the count of their falls
// to each, which makes one that has beaten them again and again a little gentler, and goes when they win.
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { me } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.tsx';

/** How far off one is still being fought, metres. */
const FIGHT_M = 34;

/** The nearest that is awake; with `lords` a lord of the night too, whose bar is its own (night/lords/hud.tsx). */
export function greatNear(far = FIGHT_M, lords = false): Mob | null {
  const p = me();
  let best: Mob | null = null, least = far;
  for (const e of mobsQuery.entities) {
    if (!(e.great ? e.isAggro : lords && e.missionLord) || e.missionSleeps || !(e.health > 0) || e.dyingUntil) continue;
    const d = Math.hypot(e.position.x - p.x, e.position.z - p.z);
    if (d < least && Math.abs(e.position.y - p.y) < 14) { least = d; best = e; }
  }
  return best;
}

/** The one this player last fell to, and how many times it has been now: none for any other fall. `by` is whose blow it was, as the screen names them. */
export const lastFall: { to: string | null; times: number; by: Mob | null } = { to: null, times: 0, by: null };
/** Whose the last blow was: a blow's key ends in the number of the one who struck it (game/mobDamage.ts, game/mobHazards.ts). */
export function strikerOf(key: string): Mob | null {
  const id = /^\w+:(\d+)/.exec(key)?.[1];
  if (id !== undefined) for (const e of mobsQuery.entities) if (String(e.id) === id) return { ...e };
  return null;
}

const count = (key: string, n: number) => useGameStore.setState((s) => {
  const { [key]: was = 0, ...rest } = s.fellTo;
  if (n === 0) return was ? { fellTo: rest } : s;
  return { fellTo: { ...rest, [key]: Math.min(9, was + n) } };
});
/** Counts while the page lives; returns what ends it. */
export function countFalls() {
  let by: Mob | null = null;
  const offHurt = on(EVENTS.playerHurt, (key) => { by = strikerOf(key); });
  const offDeath = useGameStore.subscribe((s, was) => {
    if (s.isAlive || !was.isAlive) return;
    const key = greatNear()?.great ?? (s.bossActive ? 'dragon' : null);
    if (key) count(key, 1);
    lastFall.to = key;
    lastFall.by = by;
    lastFall.times = key ? useGameStore.getState().fellTo[key] ?? 1 : 0;
  });
  const offKill = on(EVENTS.mobKill, (_type, _at, _source, e) => { if (e?.great) count(e.great, 0); });
  const offDragon = on(EVENTS.dragonSlain, () => count('dragon', 0));
  return () => { offDeath(); offHurt?.(); offKill?.(); offDragon?.(); };
}
