// villageAnimals.ts: the hens and the cat (pets/villageLife.ts) in the running world: the ground under them, their voices, and the hand held
// out to the cat. Drawn by VillageAnimalsView.tsx. Alive only while somebody of this page is near enough to see them.
import { registerVoices } from '../audio/SoundManager.tsx';
import type { VoiceName } from '../audio/voiceNames.ts';
import { mobsQuery } from '../ecs/world.ts';
import { emit, EVENTS, on } from '../game/eventBus.ts';
import { chestInReach } from '../game/chestBoard.ts';
import { floorUnderPoint } from '../game/mobFloor.ts';
import { leaderNow, worldNow } from '../game/worldClock.ts';
import type { Line } from '../i18n/i18n.ts';
import { villagerMeant } from '../input/talk.ts';
import type { PlayerId } from '../net/messages.ts';
import { me, players } from '../net/players.ts';
import { act, onAct, worldHears } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { HUB_BUILDINGS } from '../world/hubLayout.ts';
import type { Flat, Point } from '../types/place.ts';
import { playerFeet } from './petBrain.ts';
import { dodge, makeAnimals, stepAnimals, type Animal, type Person } from './villageLife.ts';
import { ANIMAL_VOICES } from './voices.ts';

export const animals = makeAnimals();
const cat = animals.find((a) => a.kind === 'cat')!;

/** So near the village they are there, metres; and a little further before they are gone again. */
const NEAR_M = 62, GONE_M = 75;
/** Whoever strokes the cat stands in the village. The leader's own cat is no judge of it: they may be far off, or their page asleep. */
const VILLAGE_M = 26;
const HEARD_M = 15;
const VOICE = { cluck: ['henCluck', 0.45], squawk: ['henSquawk', 0.8], mew: ['catMew', 0.6], peck: ['henCluck', 0.7] } as const satisfies Record<string, readonly [VoiceName, number]>;

/** How long the cat is glad of a hand, ms. */
const GLAD_MS = 2700;
/** In reach of a hand, and near the middle of the view, as the cosine of an angle on the ground. */
const REACH_M = 2.1, AHEAD = 0.72, UNDERFOOT_M = 0.7;

let here = false;
const passers: Person[] = [];

/** How far the drawn flags of the square and of the houses' terraces stand over the floor a body walks on (scripts/art/build-building.py plaza,
 *  terrace): nothing to a boot, and a third of a hen's legs. */
function flagsAt(x: number, z: number): number {
  const dx = Math.abs(x - 0.5), dz = Math.abs(z - 0.5);
  if (Math.max(dx, dz) < 7.4 && dx + dz < 13.4) return 0.09;
  return HUB_BUILDINGS.some((b) => Math.max(Math.abs(x - b.pos[0] - 0.5), Math.abs(z - b.pos[1] - 0.5)) < 3.6) ? 0.08 : 0;
}

// A blade never meets a hen, but they keep count.
/** So many misses in so long, seconds, and all of them are after whoever it was, for so long; and what a peck costs, never the last of it. */
const PATIENCE = 6, COUNTED_S = 30, AFTER_MS = 14000, PECK = 2, SPARES = 12;
const BLADE_M = 2.9;
const vexed = new Map<PlayerId, number[]>();
let after: PlayerId | null = null, until = 0;

/** A blow of this player's: `at` its hand, `dir` its way. A fight that goes on among them is no fault of anybody's. */
export function swingAtHens(at: Point, dir: Point) {
  const flat = Math.hypot(dir.x, dir.z), s = useGameStore.getState();
  if (!here || !flat || s.isDay === false || s.siege || s.sparring || Math.abs(at.y - 1.2 - animals[0].y) > 3) return;
  const missed = dodge(animals, at, { x: dir.x / flat, z: dir.z / flat }, BLADE_M, { t: leaderNow() / 1000 });
  if (!missed.length || (after !== null && worldNow() < until)) return;
  for (const a of missed) {
    say('squawk', a);
    s.triggerGPUSparks?.({ x: a.x, y: a.y + 0.35, z: a.z }, '#F3C98B', 12, 'physical');
  }
  if (worldHears('pets.vex')) act('pets.vex');
}

/** One try of player `by`, on the leader. */
function vex(by: PlayerId) {
  const now = worldNow(), tries = (vexed.get(by) ?? []).filter((t) => now - t < COUNTED_S * 1000);
  tries.push(now);
  if (tries.length >= PATIENCE) { tries.length = 0; emit(EVENTS.hensTurn, by); }
  vexed.set(by, tries);
}

/** Another world: nobody there has done them any harm. */
export const forgetHens = () => { after = null; vexed.clear(); };

/** Whether they are there to be drawn. */
export const animalsHere = () => here;

function say(what: keyof typeof VOICE, a: Animal) {
  const p = me(), [name, loud] = VOICE[what];
  if (what === 'peck' && after === p.id) {
    if (Math.abs(playerFeet().y - a.y) > 1.4) return; // out of their reach, up on something
    // Not a blow: it breaks no guard, stops no swing and ends no friendly battle.
    useGameStore.setState((s) => (s.isAlive && s.playerHealth > SPARES ? { playerHealth: Math.max(SPARES, s.playerHealth - PECK) } : s));
    useGameStore.getState().triggerGPUSparks?.({ x: a.x, y: a.y + 0.4, z: a.z }, '#F3C98B', 6, 'physical');
  }
  if (Math.hypot(p.x - a.x, p.z - a.z) > HEARD_M) return;
  // Each hen has a throat of her own.
  useGameStore.getState().playSpatialSound?.(name, [a.x, a.y + 0.3, a.z], 0.92 + 0.06 * a.id, HEARD_M * loud);
}

/** One frame of them, `dt` world seconds on. */
export function stepVillageAnimals(dt: number): void {
  const p = me(), far = Math.hypot(p.x, p.z);
  if (far > (here ? GONE_M : NEAR_M)) { if (here) for (const a of animals) a.placed = false; here = false; return; }
  here = true;
  const s = useGameStore.getState();
  passers.length = 0;
  for (const e of mobsQuery.entities) if (e.isNPC && e.role) passers.push({ id: e.role, x: e.position.x, z: e.position.z });
  if (after !== null && worldNow() > until) after = null;
  stepAnimals(animals, { t: leaderNow() / 1000, wnow: worldNow(), dt, isDay: s.isDay !== false, alarm: !!s.siege, people: players(), passers, heard: say, after });
  if (!s.getMobGroundLevel) return;
  for (const a of animals) {
    const floor = floorUnderPoint(s.getMobFloor, s.getMobGroundLevel, a.x, a.z, Number.isFinite(a.y) ? a.y + 0.4 : 80);
    if (floor === null || !Number.isFinite(floor)) continue;
    const y = floor + flagsAt(a.x, a.z);
    a.y = Number.isFinite(a.y) ? a.y + (y - a.y) * (1 - Math.exp(-14 * dt)) : y;
  }
}

/** Whether the cat is under the player's hand, and what they mean by it: a neighbour nearer the middle of their view, a chest beside them or a
 *  new player's first fight comes first. */
function catAtHand(): boolean {
  if (!here || !cat.placed || !Number.isFinite(cat.y) || cat.happyUntil > worldNow()) return false;
  const p = playerFeet(), d = Math.hypot(cat.x - p.x, cat.z - p.z), s = useGameStore.getState();
  if (!p.alive || d > REACH_M || Math.abs(cat.y - p.y) > 1.4 || s.coach || chestInReach(s.treasureChestsList, s.playerPosition)) return false;
  const c = s.gameCamera;
  if (!c) return true;
  const m = c.matrixWorld.elements, flat = Math.hypot(m[8], m[10]) || 1;
  /** How near the middle of the view it stands. */
  const ahead = (to: Flat) => (-m[8] * (to.x - p.x) - m[10] * (to.z - p.z)) / flat / (Math.hypot(to.x - p.x, to.z - p.z) || 1);
  const villager = villagerMeant(s);
  return (d < UNDERFOOT_M || ahead(cat) >= AHEAD) && !(villager && ahead(villager.position) >= ahead(cat));
}

/** The line for what strokeCat would do from here, or null. */
export const catOffer = (): Line | null => (catAtHand() ? 'act.stroke' : null);

function glad() {
  if (!cat.placed || !Number.isFinite(cat.y) || cat.happyUntil > worldNow()) return;
  cat.happyUntil = worldNow() + GLAD_MS;
  cat.stays = Math.max(cat.stays, 9);
  const s = useGameStore.getState();
  s.playSpatialSound?.('catPurr', [cat.x, cat.y + 0.2, cat.z], 1, HEARD_M);
  s.triggerGPUSparks?.({ x: cat.x, y: cat.y + 0.45, z: cat.z }, '#FF9BC2', 10, 'arcane');
}

/** The talk verb by the cat. True when the press was its. */
export function strokeCat(): boolean {
  if (!catAtHand()) return false;
  glad();
  if (worldHears('pets.stroke')) act('pets.stroke'); // and it is glad of it on everyone's page
  return true;
}

/** Called once a page, with the missions (missions/missions.ts). */
export function installAnimals(): void {
  registerVoices(ANIMAL_VOICES);
  onAct('pets.stroke', (_args, by) => { if (Math.hypot(by.x, by.z) < VILLAGE_M) emit(EVENTS.catStroked); });
  onAct('pets.vex', (_args, by) => { if (Math.hypot(by.x, by.z) < VILLAGE_M) vex(by.id); });
  on(EVENTS.hensTurn, (by) => {
    after = by; until = worldNow() + AFTER_MS;
    if (by === me().id) useGameStore.getState().addNotification?.('hens.turn', 'warning');
  });
  on(EVENTS.catStroked, () => { if (here) glad(); });
}
