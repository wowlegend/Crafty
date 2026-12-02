import { ecs, alliesQuery } from '../ecs/world';
import { subscribeMobKill } from '../game/mobKillBus.js';
import { mobEntity } from '../game/mobTypes.js';
import { rosterOf } from '../game/squadRoster.js';
import { CREATURES, isCreature, evolutionAfter } from '../game/creatures.js';
import { t } from '../i18n/i18n.js';

// The burst an evolution goes off in, by the creature's element (the beast forms' glows, render/beastAvatarParts.js).
export const ELEMENT_SPARK = Object.freeze({ fire: '#FF6A2C', ice: '#6FC8FF', lightning: '#FFE066', arcane: '#B36BFF' });

/**
 * The ally a squad creature becomes when it evolves into `next`: the evolved type's body and stats where it stood, whole,
 * with its count of victories begun again (what convertMobToAlly leaves a bound mob as, game/allegiance.js).
 */
export function evolvedAlly(ally, next) {
  const e = mobEntity(next, ally.id, ally.position.clone ? ally.position.clone() : { ...ally.position }, ally.rotation ?? 0);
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
 * @param {{ getState: () => object, setState: (p: object) => void }} store
 */
export function installCreatureEvolution(store) {
  const offBound = alliesQuery.onEntityAdded.subscribe((e) => {
    if (isCreature(e.type)) store.getState().noteCreatures?.([], [e.type]);
  });
  const offKill = subscribeMobKill((_type, _position, source) => {
    if (source !== 'player' && source !== 'ally') return;
    const squad = alliesQuery.entities.filter((a) => a && a.health > 0 && isCreature(a.type));
    if (!squad.length) return;
    for (const a of squad) {
      a.creatureWins = (a.creatureWins || 0) + 1;
      const next = evolutionAfter(a.type, a.creatureWins);
      if (!next) continue;
      const from = t(`mob.${a.type}.one`);
      const evolved = evolvedAlly(a, next);
      ecs.remove(a);
      ecs.add(evolved);
      const s = store.getState();
      s.addNotification?.('notice.creatureEvolved', 'reward', { vars: { from, to: t(`mob.${next}.one`) } });
      const el = CREATURES[next].element;
      s.triggerGPUSparks?.({ x: evolved.position.x, y: evolved.position.y + 0.8, z: evolved.position.z }, ELEMENT_SPARK[el], 60, el);
    }
    store.setState({ squad: rosterOf(alliesQuery.entities) });
  });
  return () => { offBound(); offKill(); };
}
