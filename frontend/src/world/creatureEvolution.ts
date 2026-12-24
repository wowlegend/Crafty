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
import { t } from '../i18n/i18n.ts';

// The burst an evolution goes off in, by the creature's element (the beast forms' glows, render/beastForms.ts).
export const ELEMENT_SPARK: Readonly<Record<Element, string>> = { fire: '#FF6A2C', ice: '#6FC8FF', lightning: '#FFE066', arcane: '#B36BFF' };
/** What a creature of an element deals, which is also how its sparks fly (scatter/scatter.ts). */
export const HIT_TYPE: Readonly<Record<Element, DamageKind>> = { fire: 'fireball', ice: 'iceball', lightning: 'lightning', arcane: 'arcane' };

/**
 * The ally a squad creature becomes when it evolves into `next`: the evolved type's body and stats where it stood, whole,
 * with its count of victories begun again (what convertMobToAlly leaves a bound mob as, game/allegiance.js).
 */
export function evolvedAlly(ally: Ally, next: CreatureId): Ally {
  const e: Ally = mobEntity(next, ally.id, ally.position.clone(), ally.rotation ?? 0);
  delete e.isMob;
  e.isAlly = true;
  e.baseType = next;
  e.snapSync = true;
  return e;
}

/**
 * Squad creatures earn their evolutions: every kill the player or the squad makes is a victory for each creature in the
 * squad, and a creature with enough (game/creatures.js EVOLVE_WINS) evolves on the spot, in a burst of its element. The
 * count rides on the roster (game/squadRoster.js), so a save keeps it. Every creature that joins the squad, by a bind or
 * an evolution, is marked bound in the Field Guide (game/fieldGuide.js). Returns the uninstall.
 */
export function installCreatureEvolution(store: Pick<StoreApi<GameState>, 'getState' | 'setState'>) {
  const offBound = alliesQuery.onEntityAdded.subscribe((e) => {
    if (isCreature(e.type) && !e.riseFor) store.getState().noteCreatures?.([], [e.type]);
  });
  const offKill = subscribeMobKill((_type, _position, source) => {
    if (source !== 'player' && source !== 'ally') return;
    const squad = alliesQuery.entities.filter((a) => a && a.health > 0 && !a.riseFor && isCreature(a.type));
    if (!squad.length) return;
    for (const a of squad) {
      a.creatureWins = (a.creatureWins || 0) + 1;
      const next = evolutionAfter(a.type, a.creatureWins);
      if (!next) continue;
      const from = t(`mob.${a.type as CreatureId}.one`);
      const evolved = evolvedAlly(a, next);
      ecs.remove(a);
      ecs.add(evolved);
      const s = store.getState();
      s.addNotification?.('notice.creatureEvolved', 'reward', { vars: { from, to: t(`mob.${next}.one`) } });
      const el = CREATURES[next].element;
      fireBindCeremony(evolved.position);
      s.playSpatialSound?.('motifSoulbind', [evolved.position.x, evolved.position.y, evolved.position.z], 1.1, 40);
      s.triggerGPUSparks?.({ x: evolved.position.x, y: evolved.position.y + 0.8, z: evolved.position.z }, ELEMENT_SPARK[el], 60, HIT_TYPE[el]);
    }
    store.setState({ squad: rosterOf(alliesQuery.entities) });
  });
  return () => { offBound(); offKill(); };
}
