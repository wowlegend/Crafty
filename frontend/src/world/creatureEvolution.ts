import type { StoreApi } from 'zustand';
import type { Ally } from '../ecs/entity.ts';
import type { CreatureId } from '../game/creatureIds.ts';
import type { DamageKind } from '../GameMethods.ts';
import type { Element, GameState } from '../store/gameState.ts';
import { ecs, alliesQuery } from '../ecs/world.ts';
import { fireBindCeremony } from '../game/snareChannel.ts';
import { subscribeMobKill } from '../game/mobKillBus.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { rosterOf } from '../game/squadRoster.ts';
import { CREATURES, isCreature, evolutionAfter } from '../game/creatures.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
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
  return e;
}

/** So small it comes out of its light, and grows into its size in a breath (render/MobModel.tsx). */
const NEWBORN = 0.35, LOOK_MS = 400;

/**
 * Squad creatures earn their evolutions: every kill the player or the squad makes is a victory for each creature in the squad. One with enough
 * (game/creatures.ts EVOLVE_WINS) waits until nobody is left to fight and then becomes the next in front of the player, in a burst of its element: in the
 * middle of a fight nobody saw it, and a line of text was all that was left (playtest, 31 Dec 2026). The count rides on the roster
 * (game/squadRoster.ts), so a save keeps it. Every creature that joins the squad, by a bind or an evolution, is marked bound in the Field Guide
 * (game/fieldGuide.ts). Returns the uninstall.
 */
export function installCreatureEvolution(store: Pick<StoreApi<GameState>, 'getState' | 'setState'>, calm: () => boolean = () => isCalm(getStance(), store.getState().lastHurtAt, worldNow())) {
  const offBound = alliesQuery.onEntityAdded.subscribe((e) => {
    if (isCreature(e.type) && !e.riseFor) store.getState().noteCreatures?.([], [e.type]);
  });
  const own = () => alliesQuery.entities.filter((a) => a && a.health > 0 && !a.riseFor && isCreature(a.type));
  const offKill = subscribeMobKill((_type, _position, source) => {
    if (source !== 'player' && source !== 'ally') return;
    const squad = own();
    if (!squad.length) return;
    for (const a of squad) a.creatureWins = (a.creatureWins || 0) + 1;
    store.setState({ squad: rosterOf(alliesQuery.entities) });
  });
  let young: Ally | null = null;
  const look = () => {
    if (young) { delete young.missionSize; young = null; }
    const s = store.getState();
    if (!s.gameStarted || s.atTitle || s.isAlive === false || s.missionShot || !calm()) return;
    for (const a of own()) {
      const next = evolutionAfter(a.type, a.creatureWins || 0);
      if (!next) continue;
      const from = a.type, evolved = evolvedAlly(a, next), { x, y, z } = evolved.position, el = CREATURES[next].element;
      evolved.missionSize = NEWBORN;
      young = evolved;
      ecs.remove(a);
      ecs.add(evolved);
      fireBindCeremony(evolved.position);
      s.playSpatialSound?.('motifSoulbind', [x, y, z], 1.1, 40);
      s.playSpatialSound?.('fanfare', [x, y, z], 1.05, 40);
      s.triggerGPUSparks?.({ x, y: y + 0.8, z }, ELEMENT_SPARK[el], 110, HIT_TYPE[el]);
      store.setState({ squad: rosterOf(alliesQuery.entities) });
      emit(EVENTS.friendNews, { kind: 'grown', type: next, from, first: true });
      return; // one at a time, each its own moment
    }
  };
  const every = setInterval(look, LOOK_MS);
  return () => { offBound(); offKill(); clearInterval(every); };
}
