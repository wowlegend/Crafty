// talk.js — the talk verb: G on a keyboard, the prompt itself on touch (ui/hud/ActPrompt.jsx). One routine for both, so a
// tablet reaches every villager a keyboard does.
import type { Camera } from 'three';
import { mobsQuery } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import type { GameState, ShrineKey } from '../store/gameState.ts';
import type { NeighbourRole } from '../world/hubLayout.ts';
import type { CallStone } from '../missions/rematch.ts';
import { GameMethods } from '../GameMethods.ts';
import { notifyDenied } from '../store/denyToast.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import { loadNight } from '../night/nightLoader.ts';
import { useGameStore } from '../store/useGameStore';
import { isCalm } from '../game/vitality.ts';
import { getStance } from '../game/combatStance.ts';
import { worldNow } from '../game/worldClock.ts';
import { playerPoint } from '../game/playerPoint.ts';
import { npcName } from '../i18n/npcName.js';
import { t } from '../i18n/i18n.ts';
import { landmarkAt } from '../world/shrines.js';
import { SHRINE_START_M } from '../game/frontier.ts';
import { goalOf } from '../game/road.ts';
import { roadLine } from '../world/roadLine.ts';
import { inSession, leadsWorld, worldHears } from '../net/role.ts';
import type { Flat } from '../types/place.ts';
import { chestInReach, nearestChest } from '../game/chestBoard.ts';
import { setActive } from './inputState.ts';
import { isTouchDevice } from './touchDevice.ts';
import { chunkOf } from '../world/chunkLayout.ts';

/** How near a villager must stand, in metres on the ground plane, to be talked to. */
export const TALK_RANGE = 4;
/** How near the cold brazier the talk verb kindles it instead, metres on the ground plane (W3-A D2). */
export const KINDLE_RANGE = 3;
const BESIDE_M = 2.2;
/** Whether the player stands at the fire with nothing left to do but wait for the first night (game/road.ts). */
function waitsForNight(store: GameState, p: Flat | null | undefined): boolean {
  if (!p || goalOf(store) !== 'night' || !store.isDay || store.dawnRush || !leadsWorld() || inSession()) return false;
  const fire = Math.hypot(p.x - HEARTH_BRAZIER.x, p.z - HEARTH_BRAZIER.z), by = fire <= KINDLE_RANGE + 1 ? nearestVillager(p.x, p.z) : null;
  return fire <= KINDLE_RANGE + 1 && !(by && Math.hypot(by.position.x - p.x, by.position.z - p.z) < Math.min(fire, BESIDE_M)); // someone right beside them is who they mean
}
/** Whether the player stands at a Hearth that has gone out. */
function atDoused(store: GameState): boolean {
  const p = playerPoint(store.gameCamera?.position);
  return store.hearthLit === true && !(store.hearthFlame > 0) && !!p && Math.hypot(p.x - HEARTH_BRAZIER.x, p.z - HEARTH_BRAZIER.z) <= KINDLE_RANGE;
}
/** A new player's first husk is on its way, and its fire is what lights the Hearth (night/firstFight.ts). */
const huskFirst = (store: GameState): boolean => store.coach === 'coach.husk' || store.coach === 'coach.light';

let kindling = false;

/**
 * The kindle, when the Hearth is cold (or doused, and the player calm) and the player stands within KINDLE_RANGE of its
 * brazier: it wins over a villager and a chest. The beat lives in the night chunk, so this awaits it (night/nightLoader.js, which installs it once): a
 * press before the chunk arrives kindles once it does, and a second press meanwhile starts nothing more. True when the
 * press was the kindle's.
 */
export function kindleIfNear(store: GameState): boolean {
  const cold = store.hearthLit === false;
  // A doused Hearth (W3-A H1) relights the same way, but only when calm: not with the siege still on the brazier.
  const doused = store.hearthLit === true && !(store.hearthFlame > 0);
  if ((!cold && !doused) || huskFirst(store)) return false;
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

/** The unlit frontier shrine (a type-0 landmark, world/shrines.js) whose crystal stands within SHRINE_START_M of (x, z),
 *  as { key, x, y, z } with y the ground its ring lies on, or null. */
export function unlitShrineNear(x: number, z: number, lit: readonly ShrineKey[] = []): { key: ShrineKey; x: number; y: number; z: number } | null {
  if (!worldHears('night.holdShrine')) return null;
  const pcx = chunkOf(x), pcz = chunkOf(z);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const site = landmarkAt(pcx + dx, pcz + dz);
      if (!site || site.type !== 0 || Math.hypot(site.worldX - x, site.worldZ - z) > SHRINE_START_M) continue;
      const key = `${site.cx}_${site.cz}`;
      if (!lit.includes(key)) return { key, x: site.worldX, y: site.surfaceY + 0.15, z: site.worldZ };
    }
  }
  return null;
}

/** The hold at an unlit shrine in reach (W3-B): the rules and the waves live in the night chunk, so this awaits it.
 *  True when the press was the hold's. */
function holdIfNear(store: GameState): boolean {
  const p = playerPoint(store.gameCamera?.position);
  const site = p ? unlitShrineNear(p.x, p.z, store.litShrines) : null;
  if (!site) return false;
  loadNight().then(() => useGameStore.getState().holdShrine?.()).catch(() => {});
  return true;
}

/** Whether the ship's word is the press's: on a shore she can be called from nearly everywhere, and she lies by the dock, so to look
 *  down at the water in reach of a cast is to mean the water, and to look up, or at her, is to mean her. */
const shipFirst = (store: GameState): boolean => store.shipState === 'wheel' || store.shipState === 'near' || !GameMethods.fishing?.eyed();

/** The nearest living villager within TALK_RANGE of (x, z), read live from the ECS, or null. */
function nearestVillager(x: number, z: number): Mob | null {
  let nearest: Mob | null = null;
  let best = TALK_RANGE;
  for (const e of mobsQuery.entities) {
    if (e.type !== 'villager' || !(e.health > 0)) continue;
    const d = Math.hypot(e.position.x - x, e.position.z - z);
    if (d < best) { nearest = e; best = d; }
  }
  return nearest;
}

/** Where a camera looks, on the ground plane and a metre long, read off its matrix: this file comes with the title, which waits for no three. */
function looks(camera: Camera): Flat {
  camera.updateWorldMatrix(true, false);
  const m = camera.matrixWorld.elements, flat = Math.hypot(m[8], m[10]) || 1;
  return { x: -m[8] / flat, z: -m[10] / flat };
}
/** Whom the player means: of the villagers in reach the one nearest the middle of their view, for two who stand and talk are both an arm's length away; one behind the
 *  player by how far off they are. */
export function villagerMeant(store: GameState): Mob | null {
  const p = playerPoint(store.gameCamera?.position), camera = store.gameCamera;
  if (!p || !camera?.updateWorldMatrix) return p ? nearestVillager(p.x, p.z) : null;
  const { x: vx, z: vz } = looks(camera), eye = camera.position; // seen from behind, the view is the camera's and not the body's
  let meant: Mob | null = null, best = Infinity;
  for (const e of mobsQuery.entities) {
    if (e.type !== 'villager' || !(e.health > 0)) continue;
    const dx = e.position.x - p.x, dz = e.position.z - p.z, d = Math.hypot(dx, dz);
    if (d >= TALK_RANGE) continue;
    const off = dx * vx + dz * vz > 0 ? Math.abs((e.position.x - eye.x) * vz - (e.position.z - eye.z) * vx) : d;
    if (off + d * 0.2 < best) { meant = e; best = off + d * 0.2; }
  }
  return meant;
}

type Told = 'kindle' | 'night' | 'forge' | 'trade' | 'heal' | 'busy' | 'mission' | 'ship' | 'hint' | 'chest' | 'hold' | 'spine' | 'fish' | 'rune';
/**
 * Talk to the villager who is looked at, or the nearest, routed by role: the smith opens Mara's Forge, the healer heals on the spot, the warden
 * says what to do next, as the screen does, and the merchant (and any role-less villager) opens trading. With nobody in range it opens a chest
 * beside the player instead. Returns what happened: 'kindle' (the cold or doused Hearth, W3-A D2 and H1) | 'forge' | 'trade' (a panel opened) | 'heal' |
 * 'busy' (the healer, mid-fight) | 'mission' (a mission's chest) | 'ship' (her wheel, taken or let go, or aboard) | 'hint' | 'chest' | 'hold' (an unlit shrine, its chest taken first) | 'spine' (the quest spine's
 * beat, night/questSpineRun.js) | 'fish' (water in reach, or a line already in it) | null (nothing near).
 */
export function talkToNearest(store: GameState): Told | null {
  if (GameMethods.fishing?.out()) return GameMethods.fishing.use() ? 'fish' : null; // a line in the water has the hands
  if (kindleIfNear(store)) return 'kindle';
  if (waitsForNight(store, playerPoint(store.gameCamera?.position))) { store.startDuskRush?.(); return 'night'; }
  // The wheel in hand is let go before anything else is reached for; what stands on the shore comes before boarding.
  if (GameMethods.ship?.steering() && GameMethods.ship.use()) return 'ship';
  // A stone that rose for them and is looked at is what they mean.
  if (GameMethods.stones?.here()) return GameMethods.stones.take() ? 'rune' : null;
  if (GameMethods.mission?.use()) return 'mission';
  if (shipFirst(store) && GameMethods.ship?.use()) return 'ship';
  if (store.coach) return store.openNearbyChest?.() ? 'chest' : null; // a new player's first fight: nobody stops to chat
  const villager = villagerMeant(store);
  if (!villager) {
    if (store.openNearbyChest?.()) return 'chest';
    if (holdIfNear(store)) return 'hold';
    return GameMethods.fishing?.use() ? 'fish' : null;
  }
  villager.speaksUntil = worldNow() + 2800;
  const p = villager.position;
  // A snapshot, not the live entity: the selection is store state, and the entity's fields are the frame loop's.
  store.setSelectedVillager({ id: villager.id, type: villager.type, role: villager.role, npcName: villager.npcName, position: [p.x, p.y, p.z] });
  const who = npcName(t, villager.role, villager.npcName);
  // The story answers first where it stands at this villager's beat (night/questSpineRun.ts), and then a story of their own
  // that ends at a statue.
  if (store.spineTalk?.(villager.role, who) === 'took' || GameMethods.mission?.tell?.(villager.role)) return 'spine';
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
    store.addNotification?.('notice.healed', 'reward', { vars: { who }, each: true });
    return 'heal';
  }
  if (villager.role === 'guide') {
    const goal = goalOf(store);
    if (goal === 'free') store.addNotification?.('notice.guideThanks', 'quest', { vars: { who }, each: true });
    else store.addNotification?.('notice.guideHint', 'quest', { vars: { who, line: { key: roadLine(store) ?? (goal ? 'path.fire' : 'notice.tip.goal') } }, each: true });
    return 'hint';
  }
  store.setShowTradingInterface(true);
  return 'trade';
}

/** `act` is what a press does, a mission's own word for it among them; `line` the words that say it, where it is no villager's. */
interface Offer { act: string; line?: string; vars?: { boss: CallStone['name']; n: number }; role?: NeighbourRole; who?: string }
/** What the talk verb would do from here, in talkToNearest's own order, without doing it: { act: 'kindle' | 'talk' | 'chest' |
 *  'hold' | 'fish' | 'ship' | 'stone' | a mission's own, who, line, vars }, or null when a press would do nothing. */
export function actNear(store: GameState): Offer | null {
  const p = playerPoint(store.gameCamera?.position);
  if (!p || store.fishing) return null; // a line in the water has the hands, and its own words
  const out = (store.hearthLit === false && !huskFirst(store)) || (store.hearthLit === true && !(store.hearthFlame > 0) && isCalm(getStance(), store.lastHurtAt, worldNow()));
  if (out && Math.hypot(p.x - HEARTH_BRAZIER.x, p.z - HEARTH_BRAZIER.z) <= KINDLE_RANGE) return { act: 'kindle' };
  if (waitsForNight(store, p)) return { act: 'night' };
  if (GameMethods.stones?.here()) return { act: 'rune', line: 'act.rune' };
  // A mission's chest, mirror or beast (missions/types.ts offer): on a thumb screen this prompt is the only way to press it.
  const line = GameMethods.ship?.steering() ? null : GameMethods.mission?.offer();
  if (line) return { act: line.slice('act.'.length), line };
  if (store.callStone) return { act: 'stone', line: 'rematch.ask', vars: { boss: store.callStone.name, n: store.callStone.tier } };
  if (store.shipState && shipFirst(store)) return { act: 'ship', line: `ship.word.${store.shipState}` };
  if (store.coach) return chestInReach(store.treasureChestsList, store.playerPosition) ? { act: 'chest' } : null;
  const v = villagerMeant(store);
  if (v) return { act: 'talk', role: v.role, who: v.npcName };
  if (chestInReach(store.treasureChestsList, store.playerPosition)) return { act: 'chest' };
  if (!store.shrineHold && unlitShrineNear(p.x, p.z, store.litShrines)) return { act: 'hold' };
  if (store.fishPrompt) return { act: 'fish' };
  return atDoused(store) ? { act: 'kindle' } : null; // mid-fight, where a press says why not yet (talk below)
}

/** Whether a press of the talk verb here is already somebody's, before the water's (fishing/fishing.js). */
export const talkIsTaken = (store: GameState): boolean => !playerPoint(store.gameCamera?.position) || (actNear(store)?.act ?? 'fish') !== 'fish';

/** Did talking open a panel (so the caller yields input to it)? */
export const talkOpenedPanel = (result: Told | null): boolean => result === 'forge' || result === 'trade';

/** The talk verb as a player presses it: talkToNearest, and why nothing came of it when nothing did. */
export function talk(store: GameState): Told | null {
  const result = talkToNearest(store);
  if (result) return result;
  const p = playerPoint(store.gameCamera?.position);
  notifyDenied(atDoused(store) ? 'fire-later' : store.coach && p && nearestVillager(p.x, p.z) ? 'talk-later' : 'no-talk');
  return null;
}

/** A mission's things that the button takes too. Not a mirror: the spell it throws turns whichever mirror is aimed at. */
const HANDS = new Set(['hoard', 'glass', 'captain', 'hand']);
/** What is ahead has to be this near the middle of the view, as the cosine of an angle on the ground plane; what is underfoot is ahead anyway. */
const AHEAD = 0.72, UNDERFOOT_M = 1.4;
/**
 * The second button on what the talk key would open or greet, where the player looks at it: a chest, a neighbour, a mission's own chest. A
 * press meant for a chest once put blocks of grass on it, eight in a row, and the chest never said why (playtest, 24 Dec 2026). True when it was that.
 */
export function takeAhead(store: GameState, camera: Camera): boolean {
  const near = actNear(store), p = playerPoint(null);
  if (!near || !p || (store.coach && near.act !== 'chest')) return false;
  let at: Flat | null = null;
  if (near.act === 'chest') { const c = nearestChest(store.treasureChestsList, p); at = c && { x: c.position[0], z: c.position[2] }; }
  else if (near.act === 'talk') at = villagerMeant(store)?.position ?? null;
  else if (!HANDS.has(near.act)) return false; // a fire, a shrine's fight, a way to travel: those are asked for by their own key
  if (at) {
    const way = looks(camera), dx = at.x - p.x, dz = at.z - p.z, far = Math.hypot(dx, dz);
    if (far > UNDERFOOT_M && (dx * way.x + dz * way.z) / far < AHEAD) return false;
  }
  if (talkOpenedPanel(talk(store)) && isTouchDevice()) setActive(false);
  return true;
}
