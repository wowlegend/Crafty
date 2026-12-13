// talk.js — the talk verb: G on a keyboard, the tray's Talk button on touch (ui/touchTray.js). One routine for both, so a
// tablet reaches every villager a keyboard does.
import { mobsQuery } from '../ecs/world.js';
import { notifyDenied } from '../ui/denyToast.js';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { loadNight } from '../night/nightLoader.js';
import { useGameStore } from '../store/useGameStore';
import { isCalm } from '../game/vitality.js';
import { getStance } from '../game/combatStance.js';
import { worldNow } from '../game/worldClock.js';
import { playerPoint } from '../game/playerPoint.js';

/** How near a villager must stand, in metres on the ground plane, to be talked to. */
export const TALK_RANGE = 4;
/** How near the cold brazier the talk verb kindles it instead, metres on the ground plane (W3-A D2). */
export const KINDLE_RANGE = 3;

let kindling = false;

/**
 * The kindle, when the Hearth is cold (or doused, and the player calm) and the player stands within KINDLE_RANGE of its
 * brazier: it wins over a villager and a chest. The beat lives in the night chunk, so this awaits it (night/nightLoader.js, which installs it once): a
 * press before the chunk arrives kindles once it does, and a second press meanwhile starts nothing more. True when the
 * press was the kindle's.
 */
export function kindleIfNear(store) {
  const cold = store.hearthLit === false;
  // A doused Hearth (W3-A H1) relights the same way, but only when calm: not with the siege still on the brazier.
  const doused = store.hearthLit === true && !(store.hearthFlame > 0);
  if (!cold && !doused) return false;
  const p = playerPoint(store.gameCamera?.position);
  if (!p || Math.hypot(p.x - HEARTH_BRAZIER.x, p.z - HEARTH_BRAZIER.z) > KINDLE_RANGE) return false;
  if (doused && !isCalm(getStance(), store.lastHurtAt, worldNow())) return false;
  if (!kindling) {
    kindling = true;
    loadNight()
      .then(() => { const s = useGameStore.getState(); return cold ? s.kindleHearth?.() : s.relightHearth?.(); })
      .catch(() => {})
      .finally(() => { kindling = false; });
  }
  return true;
}

/** The nearest living villager within TALK_RANGE of (x, z), read live from the ECS, or null. */
export function nearestVillager(x, z) {
  let nearest = null;
  let best = TALK_RANGE;
  for (const e of mobsQuery.entities) {
    if (e.type !== 'villager' || !(e.health > 0)) continue;
    const d = Math.hypot(e.position.x - x, e.position.z - z);
    if (d < best) { nearest = e; best = d; }
  }
  return nearest;
}

/**
 * Talk to the nearest villager, routed by role: the smith opens Mara's Forge, the healer heals on the spot, the warden
 * gives a hint, and the merchant (and any role-less villager) opens trading. With nobody in range it opens a chest
 * beside the player instead. Returns what happened: 'kindle' (the cold or doused Hearth, W3-A D2 and H1) | 'forge' | 'trade' (a panel opened) | 'heal' |
 * 'busy' (the healer, mid-fight) | 'hint' | 'chest' | null (nothing near).
 */
export function talkToNearest(store) {
  if (kindleIfNear(store)) return 'kindle';
  const cam = store.gameCamera;
  const villager = cam ? nearestVillager(cam.position.x, cam.position.z) : null;
  if (!villager) return store.openNearbyChest?.() ? 'chest' : null;
  const p = villager.position;
  // A snapshot, not the live entity: the selection is store state, and the entity's fields are the frame loop's.
  store.setSelectedVillager({ id: villager.id, type: villager.type, role: villager.role, npcName: villager.npcName, position: [p.x, p.y, p.z] });
  const who = villager.npcName || 'The villager';
  if (villager.role === 'smith') {
    store.setShowForge(true);
    return 'forge';
  }
  if (villager.role === 'healer') {
    // The healer mends only when calm (the rule regeneration keeps, game/vitality.js): a free full heal a short walk
    // from the Hearth would refill every siege fight.
    if (!isCalm(getStance(), store.lastHurtAt, worldNow())) {
      // The line is the night chunk's (night/nightStrings.js), fetched once the world is built.
      loadNight().then(() => store.addNotification?.('notice.healerBusy', 'warning', { vars: { who } })).catch(() => {});
      return 'busy';
    }
    store.healPlayer?.(store.maxHealth || 100);
    store.restoreMana?.(store.maxMana || 100);
    store.addNotification?.(`${who} mends your wounds — health and mana restored.`, 'reward');
    return 'heal';
  }
  if (villager.role === 'guide') {
    store.addNotification?.(`${who}: the frontier shrine lies ahead — follow the light on the horizon.`, 'quest');
    return 'hint';
  }
  store.setShowTradingInterface(true);
  return 'trade';
}

/** Did talking open a panel (so the caller yields input to it)? */
export const talkOpenedPanel = (result) => result === 'forge' || result === 'trade';

/** The talk verb as a player presses it: talkToNearest, and a notice when nobody and nothing was in reach. */
export function talk(store) {
  const result = talkToNearest(store);
  if (!result) notifyDenied('no-talk');
  return result;
}
