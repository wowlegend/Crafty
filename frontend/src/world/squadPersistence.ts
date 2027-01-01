import { Vector3 } from 'three';
import type { StoreApi } from 'zustand';
import type { Ally } from '../ecs/entity.ts';
import type { GameState, Ally as Member } from '../store/gameState.ts';
import { ecs, alliesQuery } from '../ecs/world.ts';
import { squadCap } from '../game/soulbind.ts';
import { bound } from '../game/allegiance.ts';
import { rosterOf } from '../game/squadRoster.ts';
import { HOME_MOST } from '../game/homeRoster.ts';
import { HYBRIDS, hybridAlly, type Hybrid } from '../game/hybrids.ts';
import { MOB_TYPES, mobEntity } from '../game/mobTypes.ts';
import { FOLLOW_RING } from '../game/squadAI.ts';
import { groundForMover } from '../game/mobFloor.ts';
import { BASE_CAPSULE } from '../game/beasts.ts';
import type { Line } from '../i18n/i18n.ts';

/** Where a rebuilt creature stands: just outside the squad's follow ring round the player, spread by its place in the roster, so that its first steps walk
 *  it in, and half a block over the floor there; where no floor is known yet, over the player's feet. */
const REBUILD_M = FOLLOW_RING.max + 1;
const CENTRE_OVER_FEET = BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius;
let minted = 0;

/** Whether two rosters hold the same creatures in the same order, with the same victories and names. */
const sameRoster = (a: readonly Member[], b: readonly Member[] | undefined) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((e, i) => e.type === b[i].type && (e.wins || 0) === (b[i].wins || 0) && e.name === b[i].name && e.starlit === b[i].starlit);

// Whether a roster entry's body can be made yet: a creature's type joins MOB_TYPES only once the creature chunk is in
// (creatures/creatureChunk.ts), which comes after the world's first chunk, so a loaded squad of creatures waits for it.
const hybridOf = (type: string): Hybrid | undefined => HYBRIDS[type as keyof typeof HYBRIDS];
const buildable = (entry: Member) => Boolean(hybridOf(entry.type) || MOB_TYPES[entry.type]);

/**
 * The ally entity for a roster entry at `position` (a THREE.Vector3, the spawn contract MobModel reads): a hybrid as its
 * fusion makes it, a mob type as a bind leaves the mob the spawner made (game/mobTypes.ts mobEntity, then what
 * convertMobToAlly does to it: an ally, whole, not aggroed, its type its fusion key).
 */
function allyFor(entry: Member, id: string, position: Vector3): Ally {
  const def = hybridOf(entry.type);
  if (def) return { ...hybridAlly(def, id, position, 0), givenName: entry.name };
  const e: Ally = mobEntity(entry.type, id, position);
  delete e.isMob;
  e.isAlly = true;
  e.baseType = entry.type;
  if (entry.wins) e.creatureWins = entry.wins;
  e.givenName = entry.name;
  if (entry.starlit) e.starlit = true;
  return e;
}

/** Where a squad member stands at `turn` (0 to 1) of the way round the player, as `state` (the store's) has them. */
function standing(state: GameState, turn: number) {
  const { playerPosition, getMobFloor, getMobGroundLevel } = state;
  const p = playerPosition || { x: 0, y: 18, z: 0 };
  const feet = p.y - CENTRE_OVER_FEET;
  const angle = turn * Math.PI * 2;
  const x = p.x + Math.cos(angle) * REBUILD_M, z = p.z + Math.sin(angle) * REBUILD_M;
  const floor = groundForMover(getMobFloor, getMobGroundLevel, x, z, feet, true);
  return new Vector3(x, (floor !== null && Number.isFinite(floor) ? floor : feet) + 0.5, z);
}

/** Those there was no more room for at the player's side, whose bodies are gone already, live in the village from now on, as far as there is room. */
export function housed(store: Pick<StoreApi<GameState>, 'getState' | 'setState'>, gone: readonly Ally[]): void {
  if (!gone.length) return;
  const s = store.getState(), all = [...s.home, ...rosterOf(gone)];
  store.setState({ home: all.slice(0, HOME_MOST) });
  for (const { type } of all.slice(HOME_MOST)) s.addNotification?.('notice.squad.gone', 'info', { vars: { name: { key: `mob.${type}.one` as Line } }, each: true });
}

/** A creature joins the squad, as a bind would leave it: `at` a place, or at the player (the starter a new world offers, or one called from home).
 *  Null for a type not known yet. */
export function adoptCreature(store: Pick<StoreApi<GameState>, 'getState'>, entry: Member, at?: { x: number; y: number; z: number } | null) {
  if (!buildable(entry)) return null;
  return ecs.add(allyFor(entry, `ally_${++minted}`, at ? new Vector3(at.x, at.y, at.z) : standing(store.getState(), 0)));
}

/** What has fallen stands up again on the player's side until `until`, on the world's clock (the rune Rise). It is not bound: no save
 *  holds it, and it takes no place in the squad. */
export function raiseFallen(type: string, at: { x: number; y: number; z: number }, until: number) {
  if (!MOB_TYPES[type]) return null;
  const e = allyFor({ type }, `risen_${++minted}`, new Vector3(at.x, at.y, at.z));
  e.riseFor = until;
  return ecs.add(e);
}

/**
 * The squad's two owners, kept as one: the store's `squad` is the roster a save writes, the ECS's allies are its bodies. Every add or remove on the allies
 * writes the roster; a world load rebuilds the bodies from it at the player. One whose type is not known yet waits on the roster and joins when the store's
 * creaturesReady turns on; `onWaiting` is called when a rebuild leaves any, to fetch what they wait for. Returns the uninstall.
 */
export function installSquadPersistence(store: StoreApi<GameState>, { onWaiting }: { onWaiting?: () => void } = {}) {
  let rebuilding = false;
  let waiting: Member[] = [];
  let rebuilt = new Set<Ally>();
  // A remove is announced before the entity leaves the query (miniplex 2.0), so the one leaving is left out here.
  const sync = (leaving: Ally | null = null) => {
    if (rebuilding) return;
    const roster = [...rosterOf(alliesQuery.entities.filter((e) => e !== leaving)), ...waiting];
    if (!sameRoster(roster, store.getState().squad)) store.setState({ squad: roster });
  };
  const place = (entries: Member[]) => {
    rebuilding = true;
    try {
      const state = store.getState();
      entries.forEach((entry, i) => ecs.add(allyFor(entry, `ally_${++minted}`, standing(state, i / entries.length))));
    } finally {
      rebuilding = false;
    }
  };
  const rebuild = () => {
    rebuilding = true;
    try {
      for (const a of [...alliesQuery.entities]) ecs.remove(a);
    } finally {
      rebuilding = false;
    }
    const { squad } = store.getState();
    waiting = squad.filter((e) => !buildable(e));
    place(squad.filter(buildable));
    rebuilt = new Set(alliesQuery.entities);
    if (waiting.length) onWaiting?.();
  };
  // The cap (the snare gate, player/snare.ts, and the release, game/allegiance.ts releaseOverCap) counts bodies, so a
  // bind made while saved creatures waited could fill their slots, and the release would then take the weakest, often
  // the saved creatures. The saved squad comes first: the binds made since, newest first, go home.
  const joinWaiting = () => {
    const ready = waiting.filter(buildable);
    if (!ready.length) return;
    waiting = waiting.filter((e) => !buildable(e));
    const mine = bound(alliesQuery.entities), since = mine.filter((e) => !rebuilt.has(e));
    const over = mine.length + ready.length - squadCap(store.getState().binds);
    if (over > 0) {
      const back = since.slice(-over);
      for (const e of back) ecs.remove(e);
      housed(store, back);
    }
    place(ready);
    sync();
  };
  rebuild();
  const offAdded = alliesQuery.onEntityAdded.subscribe(() => sync());
  const offRemoved = alliesQuery.onEntityRemoved.subscribe((e) => sync(e));
  const offLoad = store.subscribe((s, prev) => {
    if (s.worldLoadedAt !== prev.worldLoadedAt) rebuild();
    else if (s.creaturesReady && !prev.creaturesReady) joinWaiting();
  });
  return () => { offAdded(); offRemoved(); offLoad(); };
}
