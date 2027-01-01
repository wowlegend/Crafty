// talk.ts: the talk verb: G on a keyboard, the prompt itself under a finger (ui/hud/ActPrompt.tsx).
import type { Camera } from 'three';
import { mobsQuery } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import type { GameState, ShrineKey } from '../store/gameState.ts';
import type { NeighbourRole } from '../world/hubLayout.ts';
import type { CallStone } from '../missions/rematch.ts';
import { GameMethods } from '../GameMethods.ts';
import { notifyDenied } from '../store/denyToast.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { lightHere } from '../game/fireOut.ts';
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
import { pikeSays } from '../game/hearsay.ts';
import { goalOf, story } from '../game/road.ts';
import { nightAwaits, roadLine } from '../world/roadLine.ts';
import { act, worldHears } from '../net/role.ts';
import { fallenBy } from '../net/players.ts';
import type { Flat, Point } from '../types/place.ts';
import { chestInReach, nearestChest } from '../game/chestBoard.ts';
import { setActive } from './inputState.ts';
import { isTouchDevice } from './touchDevice.ts';
import { chunkOf } from '../world/chunkLayout.ts';

/** How near a villager must stand, in metres on the ground plane, to be talked to. */
export const TALK_RANGE = 4;
/** How near the cold brazier it is lit instead. */
export const KINDLE_RANGE = 3;
const BESIDE_M = 2.2;
/** So far over or under what stands on the ground at `y`, metres, somebody is still with it: from the back of the Isleback, or under a kite, nobody down there is meant. */
const LEVEL_M = 7;
const level = (p: Readonly<Point>, y: number) => Math.abs(p.y - y) < LEVEL_M;
const byFire = (p: Readonly<Point>, within: number) => level(p, HEARTH_Y) && Math.hypot(p.x - HEARTH_BRAZIER.x, p.z - HEARTH_BRAZIER.z) <= within;
/** What is ahead has to be this near the middle of the view, as the cosine of an angle on the ground plane; what is underfoot is ahead anyway. */
const AHEAD = 0.72, UNDERFOOT_M = 1.4;
/** Whether the fire is what the player at it means. The village sits on the benches round it by day, an arm's length from whoever comes to it as they were
 *  told: only a neighbour they turn to is who they mean. */
function meansFire(store: GameState, p: Point): boolean {
  if (!byFire(p, KINDLE_RANGE + 1)) return false;
  const by = villagerMeant(store)?.position, camera = store.gameCamera;
  if (!by || !camera?.updateWorldMatrix) return true;
  const way = looks(camera), dx = by.x - p.x, dz = by.z - p.z, d = Math.hypot(dx, dz);
  return d > Math.min(Math.hypot(p.x - HEARTH_BRAZIER.x, p.z - HEARTH_BRAZIER.z), BESIDE_M) || dx * way.x + dz * way.z < d * AHEAD;
}
/** Whether they stand at the fire with nothing left to do but wait for the first night (game/road.ts). */
const waitsForNight = (store: GameState, p: Point | null | undefined): boolean => !!p && nightAwaits(store) && meansFire(store, p);
/** Whether they stand at it by day, once there has been a night: what a night asks is theirs to say (ui/DarkPage.tsx). */
const asksHowDeep = (store: GameState, p: Point | null | undefined): boolean => !!p && store.isDay && !store.dawnRush && !store.vigil && !!store.lordViews && store.nightCount > 0 && !fought(store)
  && store.hearthLit === true && store.hearthFlame > 0 && worldHears('night.dark') && meansFire(store, p);
/** Whether the player stands at a Hearth that has gone out. */
function atDoused(store: GameState): boolean {
  const p = playerPoint(store.gameCamera?.position);
  return store.hearthLit === true && !(store.hearthFlame > 0) && !!p && byFire(p, KINDLE_RANGE);
}
/** A new player's first husk is on its way, and its fire is what lights the Hearth (night/firstFight.ts). */
const huskFirst = (store: GameState): boolean => store.coach === 'coach.husk' || store.coach === 'coach.light';

/** The friend who fell and lies in reach, where this world lets one be helped up (net/lift.ts). */
const fallenHere = (store: GameState) => { const p = playerPoint(store.gameCamera?.position); return p && worldHears('coop.lift') ? fallenBy(p) : null; };

/** Whether the lit shrine they stand at has a light for a fire that is out. */
function takesLight(store: GameState, p: Point | null | undefined): boolean {
  const from = p && store.takeLight && worldHears('night.bringLight') && !chestInReach(store.treasureChestsList, store.playerPosition) ? lightHere(store, p) : null;
  const site = from && landmarkAt(chunkOf(from.x), chunkOf(from.z));
  return !!site && level(p!, site.surfaceY);
}

let kindling = false;

/** Lights the Hearth from beside it, cold or doused. What is seen of it is the night's (night/nightLoader.ts), so a press before that has loaded waits
 *  for it, and a second one starts nothing more. True when the press was the fire's. */
function kindleIfNear(store: GameState): boolean {
  const cold = store.hearthLit === false;
  // One the siege put out is lit again only when calm: not with them still at it.
  const doused = store.hearthLit === true && !(store.hearthFlame > 0);
  if ((!cold && !doused) || huskFirst(store)) return false;
  const p = playerPoint(store.gameCamera?.position);
  if (!p || !byFire(p, KINDLE_RANGE)) return false;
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

/** The unlit shrine out in the land (a landmark of type 0) whose crystal stands near `p`, `y` the ground its ring lies on. */
export function unlitShrineNear(p: Readonly<Point>, lit: readonly ShrineKey[] = []): { key: ShrineKey; x: number; y: number; z: number } | null {
  if (!worldHears('night.holdShrine')) return null;
  const { x, z } = p, pcx = chunkOf(x), pcz = chunkOf(z);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const site = landmarkAt(pcx + dx, pcz + dz);
      if (!site || site.type !== 0 || Math.hypot(site.worldX - x, site.worldZ - z) > SHRINE_START_M || !level(p, site.surfaceY)) continue;
      const key = `${site.cx}_${site.cz}`;
      if (!lit.includes(key)) return { key, x: site.worldX, y: site.surfaceY + 0.15, z: site.worldZ };
    }
  }
  return null;
}

/** Begins the hold at an unlit shrine in reach, once the night's part is here. */
function holdIfNear(store: GameState): boolean {
  const p = playerPoint(store.gameCamera?.position);
  const site = p ? unlitShrineNear(p, store.litShrines) : null;
  if (!site) return false;
  loadNight().then(() => useGameStore.getState().holdShrine?.()).catch(() => {});
  return true;
}

/** In the air she is over somebody's head or comes from wherever she is, so nearly everywhere: whatever else a press there may be for, it is for that. */
const shipLast = (store: GameState): boolean => store.shipState === 'sky' || store.shipState === 'aloft';
/** And then it is hers, but not beside whoever has no word for them in a fight, nor at a fire that waits for its end: there a press says so. */
const takesShip = (store: GameState): boolean => { const p = playerPoint(store.gameCamera?.position); return shipLast(store) && !atDoused(store) && !(p && nearestVillager(p)); };
/** Whether the ship's word is the press's: on a shore she can be called from nearly everywhere, and she lies by the dock, so to look
 *  down at the water in reach of a cast is to mean the water, and to look up, or at her, is to mean her. */
const shipFirst = (store: GameState): boolean => !shipLast(store) && store.shipState !== 'call' && (['wheel', 'near', 'gun', 'man'].includes(store.shipState ?? '') || !GameMethods.fishing?.eyed());

/** From a beach she can be called, with the eyes up and not on the water: and since that is every shore there is, after whatever else lies, stands or waits on it. */
const shipCalled = (store: GameState): boolean => store.shipState === 'call' && !GameMethods.fishing?.eyed();

/** The nearest living villager within TALK_RANGE of `p`, read live from the ECS, or null. */
function nearestVillager(p: Readonly<Point>): Mob | null {
  let nearest: Mob | null = null;
  let best = TALK_RANGE;
  for (const e of mobsQuery.entities) {
    if (e.type !== 'villager' || !(e.health > 0) || !level(p, e.position.y)) continue;
    const d = Math.hypot(e.position.x - p.x, e.position.z - p.z);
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
  if (!p || !camera?.updateWorldMatrix) return p ? nearestVillager(p) : null;
  const { x: vx, z: vz } = looks(camera), eye = camera.position; // seen from behind, the view is the camera's and not the body's
  let meant: Mob | null = null, best = Infinity;
  for (const e of mobsQuery.entities) {
    if (e.type !== 'villager' || !(e.health > 0) || !level(p, e.position.y)) continue;
    const dx = e.position.x - p.x, dz = e.position.z - p.z, d = Math.hypot(dx, dz);
    if (d >= TALK_RANGE) continue;
    const off = dx * vx + dz * vz > 0 ? Math.abs((e.position.x - eye.x) * vz - (e.position.z - eye.z) * vx) : d;
    if (off + d * 0.2 < best) { meant = e; best = off + d * 0.2; }
  }
  return meant;
}

/** Whether somebody is after them now. Nobody but the healer has a word for them then: a hand that looks for the talk key in a fight once opened Mara's shop
 *  in the middle of a siege, and in a lord's face (players who saw only the screen, 31 Dec 2026). `fightSize` is no word for it: that goes on for seconds
 *  after the last one has fallen, for the music. */
const fought = (store: GameState): boolean => store.bossActive || !!store.giantFight || !isCalm(getStance(), store.lastHurtAt, worldNow());
/** Whom a press would talk to now. */
const listens = (store: GameState): Mob | null => { const v = villagerMeant(store); return v && v.role !== 'healer' && fought(store) ? null : v; };

type Told = 'lift' | 'kindle' | 'night' | 'deep' | 'forge' | 'trade' | 'heal' | 'busy' | 'mission' | 'ship' | 'hint' | 'chest' | 'hold' | 'spine' | 'fish' | 'rune' | 'light' | 'vigil' | 'carry' | 'crate';
/** The talk key beside a weapon crate is a blow on it, like the attack key's own (night/crateBreak.ts). With a block in hand the attack key digs, and the crate has it straight. */
function strikesCrate(store: GameState): 'crate' {
  const c = GameMethods.crateNear?.(), { x, z } = store.playerPosition, way = store.gameCamera && looks(store.gameCamera);
  const dx = (c?.position.x ?? x) - x, dz = (c?.position.z ?? z) - z, far = Math.hypot(dx, dz);
  // Beside them or behind, the attack key would dig what they look at (input/aimContext.ts): the crate has it straight then too.
  if (!store.building && store.pressPrimary && way && far < 2.6 && dx * way.x + dz * way.z > far * 0.82) { store.pressPrimary(0, 'key'); setTimeout(() => store.releasePrimary?.('key'), 60); } else if (c) GameMethods.strikeCrates?.(x, z, Math.atan2(c.position.x - x, c.position.z - z));
  return 'crate';
}
/**
 * Talk to the villager who is looked at, or the nearest, routed by role: the smith opens Mara's Forge, the healer heals on the spot, the warden
 * says what to do next, as the screen does, and the merchant (and any role-less villager) opens trading. With nobody in range it opens a chest
 * beside the player instead. Returns what happened: 'lift' (a friend who fell) | 'kindle' (the cold or doused Hearth, W3-A D2 and H1) | 'deep' | 'forge' | 'trade' (a panel opened) | 'heal' |
 * 'busy' (the healer, mid-fight) | 'mission' (a mission's chest) | 'ship' (her wheel, taken or let go, or aboard) | 'hint' | 'chest' | 'hold' (an unlit shrine, its chest taken first) | 'spine' (the quest spine's
 * beat, night/questSpineRun.js) | 'fish' (water in reach, or a line already in it) | null (nothing near).
 */
export function talkToNearest(store: GameState): Told | null {
  if (GameMethods.fishing?.out()) return GameMethods.fishing.use() ? 'fish' : null; // a line in the water has the hands
  const down = fallenHere(store); // before all else: they lie there and wait
  if (down) return act('coop.lift', { id: down.id }) ? 'lift' : null;
  if (GameMethods.shoulders?.full()) return GameMethods.shoulders.use() ? 'carry' : null;
  if (GameMethods.vigil?.use()) return 'vigil';
  if (kindleIfNear(store)) return 'kindle';
  if (takesLight(store, playerPoint(store.gameCamera?.position)) && store.takeLight?.()) return 'light';
  if (waitsForNight(store, playerPoint(store.gameCamera?.position))) { store.startDuskRush?.(); return 'night'; }
  // The wheel in hand is let go before anything else is reached for; what stands on the shore comes before boarding.
  if (GameMethods.ship?.steering() && GameMethods.ship.use()) return 'ship';
  // A stone that rose for them and is looked at is what they mean.
  if (GameMethods.stones?.here()) return GameMethods.stones.take() ? 'rune' : null;
  if (GameMethods.mission?.use()) return 'mission';
  if (shipFirst(store) && GameMethods.ship?.use()) return 'ship';
  if (GameMethods.crateNear?.(true)) return strikesCrate(store);
  if (store.coach) return store.openNearbyChest?.() ? 'chest' : null; // a new player's first fight: nobody stops to chat
  if (asksHowDeep(store, playerPoint(store.gameCamera?.position))) { store.setShowDark(true); return 'deep'; }
  const villager = listens(store);
  // One of their own creatures, nearer the middle of their view than any neighbour (pets/creaturePat.ts).
  if (villager && GameMethods.mission?.pat?.use()) return 'mission';
  if (!villager) {
    if (store.openNearbyChest?.()) return 'chest';
    if (holdIfNear(store)) return 'hold';
    if (shipCalled(store) && GameMethods.ship?.use()) return 'ship';
    if (GameMethods.fishing?.use()) return 'fish';
    if (GameMethods.mission?.pat?.use()) return 'mission';
    return GameMethods.shoulders?.use() ? 'carry' : takesShip(store) && GameMethods.ship?.hail() ? 'ship' : null;
  }
  villager.speaksUntil = worldNow() + 2800;
  const p = villager.position;
  // A snapshot, not the live entity: the selection is store state, and the entity's fields are the frame loop's.
  store.setSelectedVillager({ id: villager.id, type: villager.type, role: villager.role, npcName: villager.npcName, position: [p.x, p.y, p.z] });
  const who = npcName(t, villager.role, villager.npcName, villager.id);
  // The story answers first where it stands at this villager's beat (night/questSpineRun.ts), and then a story of their own
  // that ends at a statue.
  if (store.spineTalk?.(villager.role, who) === 'took' || GameMethods.mission?.tell?.(villager.role)) return 'spine';
  if (villager.role === 'smith') {
    store.setShowForge(true);
    return 'forge';
  }
  if (villager.role === 'healer') {
    // Only when calm, as health comes back (game/vitality.ts): a free heal a short walk from the Hearth would refill every fight of a siege.
    if (!isCalm(getStance(), store.lastHurtAt, worldNow())) {
      // The line is among the night's (night/nightStrings.ts).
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
    if (goal === 'free' && story.told) store.addNotification?.('notice.guideThanks', 'quest', { vars: { who }, each: true });
    else store.addNotification?.('notice.guideHint', 'quest', { vars: { who, line: { key: pikeSays(store, roadLine(store) ?? (goal === 'free' ? 'mission.sleeps' : goal ? 'path.fire' : 'notice.tip.goal')) } }, each: true });
    return 'hint';
  }
  store.setShowTradingInterface(true);
  return 'trade';
}

/** `act` is what a press does, a mission's own word for it among them; `line` the words that say it, where it is no villager's. */
interface Offer { act: string; line?: string; vars?: { boss: CallStone['name']; n: number }; role?: NeighbourRole; who?: string; called?: string; id?: Mob['id'] }
/** What a press would do from here, in talkToNearest's own order; null when it would do nothing. */
export function actNear(store: GameState): Offer | null {
  const p = playerPoint(store.gameCamera?.position);
  if (!p || store.fishing) return null; // a line in the water has the hands, and its own words
  if (fallenHere(store)) return { act: 'lift', line: 'coop.lift' };
  if (GameMethods.shoulders?.full()) return { act: 'carry', ...GameMethods.shoulders.offer()! };
  const load = GameMethods.vigil?.offer();
  if (load) return { act: 'vigil', line: load };
  const out = (store.hearthLit === false && !huskFirst(store)) || (store.hearthLit === true && !(store.hearthFlame > 0) && isCalm(getStance(), store.lastHurtAt, worldNow()));
  if (out && byFire(p, KINDLE_RANGE)) return { act: 'kindle' };
  if (takesLight(store, p)) return { act: 'light', line: 'act.light' };
  if (waitsForNight(store, p)) return { act: 'night' };
  if (GameMethods.stones?.here()) return { act: 'rune', line: 'act.rune' };
  // A mission's chest, mirror or beast (missions/types.ts offer): on a thumb screen this prompt is the only way to press it.
  const line = GameMethods.ship?.steering() ? null : GameMethods.mission?.offer(), called = GameMethods.mission?.pat?.offer();
  if (line) return { act: line.slice('act.'.length), line, ...(line === 'act.mate' && called && { called }) };
  if (store.callStone) return { act: 'stone', line: 'rematch.ask', vars: { boss: store.callStone.name, n: store.callStone.tier } };
  if (store.shipState && shipFirst(store)) return { act: 'ship', line: `ship.word.${store.shipState}` };
  if (GameMethods.crateNear?.(true)) return { act: 'crate' };
  if (store.coach) return chestInReach(store.treasureChestsList, store.playerPosition) ? { act: 'chest' } : null;
  if (asksHowDeep(store, p)) return { act: 'deep' };
  const v = listens(store), pat: Offer | null = called ? { act: 'mate', line: 'act.mate', called } : null;
  if (v) return pat ?? { act: 'talk', role: v.role, who: v.npcName, id: v.id };
  if (chestInReach(store.treasureChestsList, store.playerPosition)) return { act: 'chest' };
  if (!store.shrineHold && unlitShrineNear(p, store.litShrines)) return { act: 'hold' };
  if (shipCalled(store)) return { act: 'ship', line: 'ship.word.call' };
  if (store.fishPrompt) return { act: 'fish' };
  if (pat) return pat;
  const mate = GameMethods.shoulders?.offer();
  if (mate) return { act: 'carry', ...mate };
  if (atDoused(store)) return { act: 'kindle' }; // mid-fight, where a press says why not yet (talk below)
  return takesShip(store) ? { act: 'ship', line: store.shipState === 'sky' ? 'ship.word.sky' : 'ship.word.aloft' } : null;
}

/** Whether a press here is somebody's already, before the water's (fishing/fishing.ts). */
export const talkIsTaken = (store: GameState): boolean => {
  if (!playerPoint(store.gameCamera?.position)) return true;
  const a = actNear(store)?.act ?? 'fish';
  return a === 'carry' ? !!GameMethods.shoulders?.full() : a !== 'fish' && a !== 'mate' && !(a === 'ship' && shipLast(store)); // a friend beside them, or a creature of theirs, waits for the water as for a chest
};

/** Whether talking opened a panel, which then has the input. */
export const talkOpenedPanel = (result: Told | null): boolean => result === 'forge' || result === 'trade' || result === 'deep';

/** The talk verb as a player presses it: talkToNearest, and why nothing came of it when nothing did. */
export function talk(store: GameState): Told | null {
  const result = talkToNearest(store);
  if (result) return result;
  const p = playerPoint(store.gameCamera?.position);
  notifyDenied(atDoused(store) ? 'fire-later' : !p || !nearestVillager(p) ? 'no-talk' : store.coach ? 'talk-later' : 'talk-fight');
  return null;
}

/** A mission's things that the button takes too. Not a mirror: the spell it throws turns whichever mirror is aimed at. */
const HANDS = new Set(['hoard', 'glass', 'captain', 'hand', 'stroke', 'tansy', 'hide', 'fern', 'odo']);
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
  else if (!HANDS.has(near.act) && !near.act.startsWith('little.')) return false; // a fire, a shrine's fight, a way to travel: those are asked for by their own key
  if (at) {
    const way = looks(camera), dx = at.x - p.x, dz = at.z - p.z, far = Math.hypot(dx, dz);
    if (far > UNDERFOOT_M && (dx * way.x + dz * way.z) / far < AHEAD) return false;
  }
  if (talkOpenedPanel(talk(store)) && isTouchDevice()) setActive(false);
  return true;
}
