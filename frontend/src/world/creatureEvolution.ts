import type { StoreApi } from 'zustand';
import type { Ally } from '../ecs/entity.ts';
import type { CreatureId } from '../game/creatureIds.ts';
import type { DamageKind } from '../GameMethods.ts';
import type { Element, GameState } from '../store/gameState.ts';
import { ecs, alliesQuery } from '../ecs/world.ts';
import { fireBindCeremony } from '../game/snareChannel.ts';
import { subscribeMobKill } from '../game/mobKillBus.ts';
import { MOB_TYPES, mobEntity } from '../game/mobTypes.ts';
import { RISES_M, SETTLES_MS, TURNS_MS, comesDown, hangs } from '../game/growing.ts';
import { rosterOf } from '../game/squadRoster.ts';
import { earnStep } from '../game/looks.ts';
import { useWords } from '../store/words.ts';
import { CREATURES, isCreature, evolutionAfter } from '../game/creatures.ts';
import { EVENTS, emit, heard } from '../game/eventBus.ts';
import { blockingSurfaceUp } from '../input/inputLive.ts';
import { getStance } from '../game/combatStance.ts';
import { isCalm } from '../game/vitality.ts';
import { worldNow } from '../game/worldClock.ts';

// The burst an evolution goes off in, by the creature's element (the beast forms' glows, render/beastForms.ts).
export const ELEMENT_SPARK: Readonly<Record<Element, string>> = { fire: '#FF6A2C', ice: '#6FC8FF', lightning: '#FFE066', arcane: '#B36BFF' };
/** What a creature of an element deals, which is also how its sparks fly (scatter/scatter.ts). */
export const HIT_TYPE: Readonly<Record<Element, DamageKind>> = { fire: 'fireball', ice: 'iceball', lightning: 'lightning', arcane: 'arcane' };

/**
 * The ally a squad creature becomes when it evolves into `next`: the evolved type's body and stats where it stood, whole,
 * with its count of victories begun again (what convertMobToAlly leaves a bound mob as, game/allegiance.ts).
 */
function evolvedAlly(ally: Ally, next: CreatureId): Ally {
  const e: Ally = mobEntity(next, ally.id, ally.position.clone(), ally.rotation ?? 0);
  delete e.isMob;
  e.isAlly = true;
  e.baseType = next;
  e.snapSync = true;
  e.givenName = ally.givenName;
  if (ally.starlit) e.starlit = true;
  return e;
}

/** How long after a starlit one has joined its player is told what else is theirs now: its own card comes first. */
const TOLD_MS = 9000;
/** How often it looks. */
const LOOK_MS = 100;
/** How long the new one is asked to grow into its size out of the size its elder had (render/MobModel.tsx). */
const GROWS_MS = 400;
const tallOf = (type: string) => MOB_TYPES[type]?.bodySize?.[1] ?? 1;

/**
 * Squad creatures earn their evolutions: every kill the player or the squad makes is a victory for each creature in the squad. One with enough
 * (game/creatures.ts EVOLVE_WINS) waits until nobody is left to fight and then becomes the next in front of the player (game/growing.ts): it leaves the ground,
 * turns to light, and comes down as what it has become. The count rides on the roster
 * (game/squadRoster.ts), so a save keeps it. Every creature that joins the squad, by a bind or an evolution, is marked bound in the Field Guide
 * (game/fieldGuide.ts). Returns the uninstall.
 */
export function installCreatureEvolution(store: Pick<StoreApi<GameState>, 'getState' | 'setState'>, calm: () => boolean = () => isCalm(getStance(), store.getState().lastHurtAt, worldNow())) {
  const offBound = alliesQuery.onEntityAdded.subscribe((e) => {
    if (isCreature(e.type) && !e.riseFor) store.getState().noteCreatures?.([], [e.type], e.starlit ? [e.type] : []);
    if (e.starlit && !e.riseFor && earnStep('starlit')) setTimeout(() => store.getState().addNotification?.('step.won.stars', 'quest'), TOLD_MS);
  });
  const own = () => alliesQuery.entities.filter((a) => a && a.health > 0 && !a.riseFor && isCreature(a.type));
  const offKill = subscribeMobKill((_type, _position, source) => {
    if (source !== 'player' && source !== 'ally') return;
    const squad = own();
    if (!squad.length) return;
    for (const a of squad) a.creatureWins = (a.creatureWins || 0) + 1;
    store.setState({ squad: rosterOf(alliesQuery.entities) });
  });
  let turning: { one: Ally; next: CreatureId; from: string } | null = null;
  const become = ({ one, next, from }: NonNullable<typeof turning>, now: number) => {
    const s = store.getState(), evolved = evolvedAlly(one, next), { x, y, z } = evolved.position, el = CREATURES[next].element, colour = ELEMENT_SPARK[el];
    evolved.missionSize = Math.min(0.85, Math.max(0.35, tallOf(from) / tallOf(next)));
    evolved.change = { at: now, colour, born: true };
    evolved.toss = comesDown(now, tallOf(next));
    evolved.happyUntil = now + SETTLES_MS + 1700;
    ecs.remove(one);
    ecs.add(evolved);
    fireBindCeremony(evolved.position, colour);
    s.playSpatialSound?.('fanfare', [x, y, z], 1.05, 40);
    s.triggerGPUSparks?.({ x, y: y + 0.8 + RISES_M, z }, colour, 160, HIT_TYPE[el]);
    store.setState({ squad: rosterOf(alliesQuery.entities) });
    emit(EVENTS.friendNews, { kind: 'grown', type: next, from, first: true, starlit: !!evolved.starlit });
  };
  const look = () => {
    const now = worldNow();
    let settles = false;
    for (const a of alliesQuery.entities) { // and what two were made into (world/squadChoices.ts)
      if (!a.change?.born) continue;
      if (now - a.change.at > GROWS_MS) delete a.missionSize;
      if (now - a.change.at < SETTLES_MS) settles = true; else delete a.change;
    }
    if (settles) return;
    if (turning) {
      const { one } = turning;
      if (!alliesQuery.entities.includes(one as (typeof alliesQuery.entities)[number]) || !(one.health > 0)) { delete one.change; turning = null; return; } // let go, or another game was loaded
      if (now - one.change!.at < TURNS_MS) return;
      const done = turning;
      turning = null;
      become(done, now);
      return;
    }
    const s = store.getState();
    if (!s.gameStarted || s.atTitle || s.isAlive === false || s.missionShot || !heard(EVENTS.friendTurns) || blockingSurfaceUp(s) || useWords.getState().taken || !calm()) return; // the camera comes with the missions, a while after the world
    for (const one of own()) {
      const next = evolutionAfter(one.type, one.creatureWins || 0);
      if (!next) continue;
      const { x, y, z } = one.position, colour = ELEMENT_SPARK[CREATURES[next].element];
      one.change = { at: now, colour };
      one.toss = hangs(now, tallOf(one.type));
      turning = { one, next, from: one.type };
      fireBindCeremony(one.position, colour);
      s.playSpatialSound?.('motifSoulbind', [x, y, z], 0.9, 40);
      emit(EVENTS.friendTurns, one.position, one.rotation ?? 0, next, Math.max(...(MOB_TYPES[next]?.bodySize ?? [1])));
      return; // one at a time, each its own moment
    }
  };
  const every = setInterval(look, LOOK_MS);
  return () => { offBound(); offKill(); clearInterval(every); };
}
