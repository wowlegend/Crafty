// squadChoices.ts: what the player decides about their squad, on its page (ui/squad/SquadPage.tsx): one of them let go, or two made one.
// Both are for good, so the page asks once more before it calls these.
import type { StoreApi } from 'zustand';
import type { Ally } from '../ecs/entity.ts';
import type { GameState } from '../store/gameState.ts';
import { alliesQuery, ecs } from '../ecs/world.ts';
import { bound } from '../game/allegiance.ts';
import { applyFusion, lookupHybrid, type Hybrid } from '../game/hybrids.ts';
import { clearSnareState, fireBindCeremony, writeSnareState } from '../game/snareChannel.ts';
import { rosterOf } from '../game/squadRoster.ts';
import type { Line } from '../i18n/i18n.ts';

type Store = Pick<StoreApi<GameState>, 'getState'>;
/** The name of a type as a notice says it, in the player's language. */
export const named = (type: string) => ({ key: `mob.${type}.one` as Line });

/** The squad as its page counts it: the bodies of the store's roster, in its order. */
const members = (): Ally[] => bound(alliesQuery.entities).filter((a) => rosterOf([a]).length > 0);

/** The one in place `at` of the roster goes back to the wild. False when nobody of that `type` stands there any more. */
export function letGo(store: Store, at: number, type: string): boolean {
  const s = store.getState(), wins = s.squad?.[at]?.wins || 0;
  // Not by its place among the bodies: when one leaves, the last body takes its place there.
  const one = members().find((a) => a.type === type && (a.creatureWins || 0) === wins) ?? members().find((a) => a.type === type);
  if (!one) return false;
  ecs.remove(one);
  fireBindCeremony(one.position);
  s.playSpatialSound?.('bind', [one.position.x, one.position.y, one.position.z], 0.6, 25);
  s.addNotification?.('notice.squad.gone', 'info', { vars: { name: named(type) }, each: true });
  return true;
}

/** How long the two take to become one, seconds: long enough to see it. */
export const BRAID_SEC = 1.4;
let braid: { a: Ally; b: Ally; since: number | null } | null = null;

/** The first two of the squad that make `def` begin to. False without them. */
export function beginFusion(def: Hybrid): boolean {
  const all = members(), a = all.find((m) => m.type === def.of[0]), b = all.find((m) => m.type === def.of[1]);
  if (!a || !b) return false;
  braid = { a, b, since: null };
  return true;
}

/** Each frame of the player's: the thread between the two, and at its end the one they are. True while it runs. `now` in seconds of the play clock. */
export function stepFusion(store: Store, now: number): boolean {
  if (!braid) return false;
  const { a, b } = braid, def = lookupHybrid(a.type, b.type);
  if (!def || !alliesQuery.has(a) || !alliesQuery.has(b)) { braid = null; clearSnareState(); return false; } // another world, or let go
  const progress = Math.min(1, (now - (braid.since ??= now)) / BRAID_SEC);
  if (progress < 1) {
    writeSnareState({
      channeling: true, targetId: a.id, progress,
      from: { x: a.position.x, y: a.position.y + 0.4, z: a.position.z }, to: { x: b.position.x, y: b.position.y + 0.4, z: b.position.z },
    });
    return true;
  }
  braid = null;
  clearSnareState();
  const one = applyFusion(ecs, a, b);
  if (!one) return false;
  const at = [one.position.x, one.position.y, one.position.z] as const, s = store.getState();
  s.playSpatialSound?.('bind', at, 0.7, 25);
  s.playSpatialSound?.('motifSoulbind', at, 1, 40);
  fireBindCeremony(one.position);
  s.addNotification?.('notice.squad.fused', 'reward', { vars: { a: named(def.of[0]), b: named(def.of[1]), name: named(def.id) }, each: true });
  return true;
}
