// squadChoices.ts: what the player decides about their squad, on its page (ui/SquadPage.tsx): who comes along and who stays at home, one of them let
// go, or two made one. The last two are for good, so the page asks once more before it calls these.
import type { StoreApi } from 'zustand';
import type { Ally } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import type { Ally as Member, GameState } from '../store/gameState.ts';
import { alliesQuery, ecs } from '../ecs/world.ts';
import { bound } from '../game/allegiance.ts';
import { applyFusion, lookupHybrid, type Hybrid } from '../game/hybrids.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { RISES_M, SETTLES_MS, TURNS_MS, comesDown, hangs } from '../game/growing.ts';
import { SOULBIND_JADE, clearSnareState, fireBindCeremony, writeSnareState } from '../game/snareChannel.ts';
import { HOME_MOST, whoStays } from '../game/homeRoster.ts';
import { squadCap } from '../game/soulbind.ts';
import { rosterOf } from '../game/squadRoster.ts';
import { adoptCreature } from './squadPersistence.ts';
import { worldNow } from '../game/worldClock.ts';
import type { Line } from '../i18n/i18n.ts';

type Store = Pick<StoreApi<GameState>, 'getState' | 'setState'>;
/** The name of a type as a notice says it, in the player's language. */
export const named = (type: string) => ({ key: `mob.${type}.one` as Line });

/** The squad as its page counts it: the bodies of the store's roster, in its order. */
const members = (): Ally[] => bound(alliesQuery.entities).filter((a) => rosterOf([a]).length > 0);

/** The body of the one in place `at` of the roster. Not by its place among the bodies: when one leaves, the last body takes its place there. */
function bodyOf(store: Store, at: number, type: string): Ally | undefined {
  const entry = store.getState().squad?.[at], wins = entry?.wins || 0, all = members();
  return all.find((a) => a.type === type && (a.creatureWins || 0) === wins && (a.givenName || '') === (entry?.name ?? '') && !!a.starlit === !!entry?.starlit) ?? all.find((a) => a.type === type);
}

/** Which creature a name is for: a place of the squad, or of those at home. */
type Named = NonNullable<GameState['naming']>;
/** What that one is called, once its player has said. */
export const nameOf = (s: Pick<GameState, 'squad' | 'home'>, { at, home }: Named) => (home ? s.home : s.squad)[at]?.name;
/** It is called `name` (pets/names.ts has judged it) from now on. */
export function callIt(store: Store, { type, at, home }: Named, name: string) {
  if (home) { store.setState({ home: store.getState().home.map((m, i) => (i === at && m.type === type ? { ...m, name } : m)) }); return; }
  const one = bodyOf(store, at, type);
  if (!one) return;
  one.givenName = name;
  store.setState({ squad: store.getState().squad.map((m, i) => (i === at && m.type === type ? { ...m, name } : m)) });
}

/** Whether one more can live in the village. */
export const roomAtHome = (s: Pick<GameState, 'home'>): boolean => s.home.length < HOME_MOST;

/** Who went home last and from where, for whoever shows them there (pets/homeCreatures.ts). */
export const wentHome: { type: string; at: Point | null } = { type: '', at: null };
/** The last few that went, by the body they had: a friend can still turn out to have bound the same one first (net/mobSync.ts). */
const lately: { id: Ally['id']; entry: Member }[] = [];
/** `one` leaves the player's side for the village. False when there is no room. */
export function goesHome(store: Store, one: Ally): boolean {
  const s = store.getState(), [entry] = rosterOf([one]);
  if (!entry || !roomAtHome(s)) return false;
  ecs.remove(one);
  const { x, y, z } = one.position;
  Object.assign(wentHome, { type: entry.type, at: { x, y, z } });
  store.setState({ home: [...s.home, entry] });
  lately.push({ id: one.id, entry });
  if (lately.length > 8) lately.shift();
  fireBindCeremony(one.position);
  return true;
}
/** Whoever the body `id` became at home, if it went there lately. */
export const sentHome = (id: Ally['id']): Member | undefined => lately.find((l) => l.id === id)?.entry;
/** The body `id` was a friend's catch after all: whoever it became at home goes. False where none is there. */
export function leavesHome(store: Store, id: Ally['id']): boolean {
  const at = lately.findIndex((l) => l.id === id), { home } = store.getState();
  if (at < 0) return false;
  const [{ entry }] = lately.splice(at, 1);
  if (!home.includes(entry)) return false;
  store.setState({ home: home.filter((m) => m !== entry) });
  return true;
}

/** The one in place `at` of the roster stays at home. */
export function stayHome(store: Store, at: number, type: string): boolean {
  const one = bodyOf(store, at, type);
  if (!one) return false;
  if (!goesHome(store, one)) { store.getState().addNotification?.('notice.squad.full', 'info'); return false; }
  store.getState().playSpatialSound?.('bind', [one.position.x, one.position.y, one.position.z], 0.8, 25);
  return true;
}

/** The one in place `at` of those at home comes along, from where it stands in the village (`from`) or straight to the player's side; with no room at their
 *  side somebody else stays instead. Who that is, or null where nobody has to; undefined when it cannot come. */
export function comesAlong(store: Store, at: number, from?: Point | null): Member | null | undefined {
  const s = store.getState(), entry = s.home[at];
  if (!entry) return undefined;
  const all = members(), left = s.home.filter((_, i) => i !== at);
  let stays: Member | null = null;
  if (all.length >= squadCap(s.binds)) {
    // Whom the page and the card name: they go by the roster, and the bodies stand in another order.
    const place = whoStays(s.squad), one = s.squad[place] && bodyOf(store, place, s.squad[place].type) || all[whoStays(rosterOf(all))];
    if (!one) return undefined;
    [stays] = rosterOf([one]);
    if (!adoptCreature(store, entry, from)) return undefined;
    ecs.remove(one);
    const { x, y, z } = one.position;
    Object.assign(wentHome, { type: stays.type, at: { x, y, z } });
    left.push(stays);
  } else if (!adoptCreature(store, entry, from)) return undefined;
  store.setState({ home: left });
  s.playSpatialSound?.('bind', from ? [from.x, from.y, from.z] : [s.playerPosition?.x ?? 0, s.playerPosition?.y ?? 0, s.playerPosition?.z ?? 0], 1.15, 25);
  return stays;
}

/** The one in place `at` of those at home goes back to the wild. */
export function letGoFromHome(store: Store, at: number): boolean {
  const s = store.getState(), entry = s.home[at];
  if (!entry) return false;
  store.setState({ home: s.home.filter((_, i) => i !== at) });
  s.addNotification?.('notice.squad.gone', 'info', { vars: { name: named(entry.type) }, each: true });
  return true;
}

/** The one in place `at` of the roster goes back to the wild. False when nobody of that `type` stands there any more. */
export function letGo(store: Store, at: number, type: string): boolean {
  const s = store.getState(), one = bodyOf(store, at, type);
  if (!one) return false;
  ecs.remove(one);
  fireBindCeremony(one.position);
  s.playSpatialSound?.('bind', [one.position.x, one.position.y, one.position.z], 0.6, 25);
  s.addNotification?.('notice.squad.gone', 'info', { vars: { name: named(type) }, each: true });
  return true;
}

/** How long the two take to become one, seconds: long enough to see them turn to light. */
export const BRAID_SEC = TURNS_MS / 1000;
let braid: { a: Ally; b: Ally; since: number | null; from: { x: number; z: number }[] } | null = null;

/** The first two of the squad that make `def` begin to. False without them. */
export function beginFusion(def: Hybrid): boolean {
  const all = members(), a = all.find((m) => m.type === def.of[0]), b = all.find((m) => m.type === def.of[1]);
  if (!a || !b) return false;
  braid = { a, b, since: null, from: [a, b].map(({ position: { x, z } }) => ({ x, z })) };
  return true;
}

/** Each frame of the player's: the thread between the two, and at its end the one they are. True while it runs. `now` in seconds of the play clock. */
export function stepFusion(store: Store, now: number): boolean {
  if (!braid) return false;
  const { a, b } = braid, def = lookupHybrid(a.type, b.type);
  if (!def || !alliesQuery.has(a) || !alliesQuery.has(b)) { delete a.change; delete b.change; braid = null; clearSnareState(); return false; } // another world, or let go
  if (braid.since === null) {
    for (const one of [a, b]) { one.change = { at: worldNow(), colour: SOULBIND_JADE }; one.toss = hangs(worldNow(), 1); }
    emit(EVENTS.friendTurns, { x: (a.position.x + b.position.x) / 2, y: Math.max(a.position.y, b.position.y), z: (a.position.z + b.position.z) / 2 }, a.rotation ?? 0, def.id, Math.max(...def.bodySize, Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) * 0.7));
  }
  const progress = Math.min(1, (now - (braid.since ??= now)) / BRAID_SEC);
  if (progress < 1) {
    // All light by now, they are drawn into each other.
    const near = Math.max(0, (progress - 0.45) / 0.55) ** 2 * 0.5, [p, q] = braid.from;
    a.position.x = p.x + (q.x - p.x) * near; a.position.z = p.z + (q.z - p.z) * near;
    b.position.x = q.x + (p.x - q.x) * near; b.position.z = q.z + (p.z - q.z) * near;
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
  one.change = { at: worldNow(), colour: SOULBIND_JADE, born: true };
  one.toss = comesDown(worldNow(), 1);
  one.happyUntil = worldNow() + SETTLES_MS + 1700;
  const at = [one.position.x, one.position.y, one.position.z] as const, s = store.getState();
  s.triggerGPUSparks?.({ x: at[0], y: at[1] + 0.8 + RISES_M, z: at[2] }, SOULBIND_JADE, 140, 'arcane');
  s.playSpatialSound?.('bind', at, 0.7, 25);
  s.playSpatialSound?.('motifSoulbind', at, 1, 40);
  fireBindCeremony(one.position);
  emit(EVENTS.friendNews, { kind: 'fused', type: def.id, first: true });
  return true;
}
