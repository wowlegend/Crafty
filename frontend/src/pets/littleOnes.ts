// littleOnes.ts: a new player's first creature. Once their first fight is over, three young ones trot out of the wild, sit down before the fire and look at them; the one they
// stroke stays for good, and the others go home. It was a line of text that pointed at a page before, and nobody found it. They come again each day until one is kept. A boy of ten was
// off on the kite before they came, and met his first creature in a menu that night: so they come to who is out in the land as well, and trot after them. Drawn as
// the squad is (systems/SimplifiedNPCSystem.tsx), on the page of whoever leads the world; a friend sees the one that stays.
import type { Ally } from '../ecs/entity.ts';
import { ecs } from '../ecs/world.ts';
import { emit, EVENTS } from '../game/eventBus.ts';
import { starterOffered } from '../game/fieldGuide.ts';
import { floorUnderPoint } from '../game/mobFloor.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { fireBindCeremony } from '../game/snareChannel.ts';
import { worldNow } from '../game/worldClock.ts';
import type { Line } from '../i18n/i18n.ts';
import { blockingSurfaceUp } from '../input/inputLive.ts';
import { me } from '../net/players.ts';
import { leadsWorld } from '../net/role.ts';
import type { GameState } from '../store/gameState.ts';
import { inviteIn } from '../store/invites.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Flat } from '../types/place.ts';
import { HUB_FIRE } from '../world/hubLayout.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { adoptCreature } from '../world/squadPersistence.ts';
import { wayBetween } from '../world/villageGround.ts';
import { atHand } from './atHand.ts';
import { bodyFor } from './homeCreatures.ts';
import { goes, heads, roomAround, type Resident } from './homeLife.ts';
import { playerFeet } from './petBrain.ts';

/** The four first stages, one of each element: three of them come to any one world. */
const YOUNG = ['scorchnewt', 'rimelet', 'coilet', 'runekit'] as const;
type Young = (typeof YOUNG)[number];
/** They come from so far off, one after the other, and sit so far from the fire and from each other. */
const COME = Object.freeze({ out: 17, mps: 3.3, gapS: 0.7, fire: 3.1, apart: 0.62, off: 1.25 });
const GO = Object.freeze({ mps: 4.2, out: 21, mostS: 9 });
const NEAR_M = 34, REACH_M = 2.4, QUIET_S = 2.5;
/** Out in the land: after so long with nobody to fight they come from `out` off, sit `sit` before the player, run after one who is `after` off, and give up at `lost`. So long until they try again. */
const WILD = Object.freeze({ quietS: 7, out: 15, sit: 2.9, after: 5.5, lost: 40, mps: 5.8, restS: 50 });
/** The ground they run over there: no step higher, and no water. */
const STEP_M = 1.7;
/** Each says something, and hops with it, every so many seconds. */
const ASKS_S = 4.6;

interface Little { r: Resident; type: Young; body: Ally | null; seat: Flat; wait: number; asks: number }
let phase: 'none' | 'come' | 'sit' | 'go' = 'none', all: Little[] = [], quiet = 0, gone = 0, wanted = false, unnamed: Young | null = null;
const from: Flat = { x: 0, z: 0 };
/** What they sit round: the fire, or whoever is out in the land. */
const hub: Flat & { wild: boolean } = { x: HUB_FIRE.x, z: HUB_FIRE.z, wild: false };
let told = false;

/** Whether this is a player who has fought their first fight, and has nobody yet. */
const due = (s: GameState) => leadsWorld() && s.gameStarted && !s.atTitle && s.isAlive !== false && starterOffered(s.fieldGuide, s.squad) && !s.home.length && s.hearthLit !== false && !s.crates?.first;
const calm = (s: GameState) => s.isDay !== false && !s.siege && !(s.fightSize ?? 0) && !s.missionShot && !s.showCrates && !s.coach;
/** They wait for the creatures' own chunk (creatures/creatureChunk.ts). */
export const littleWait = () => wanted && !MOB_TYPES.scorchnewt;
/** @internal */
export const littleOnes = () => ({ phase, all });

const round = (turn: number, r: number): Flat => ({ x: hub.x + Math.sin(turn) * r, z: hub.z + Math.cos(turn) * r });
/** Open land near the height the player stands at, and dry. */
function dryAt(p: Flat, s: GameState): boolean {
  const { y } = playerFeet(), floor = floorUnderPoint(s.getMobFloor, s.getMobGroundLevel, p.x, p.z, y + STEP_M + 0.5);
  return floor !== null && Number.isFinite(floor) && floor > SEA_LEVEL + 0.3 && Math.abs(floor - y) < STEP_M;
}
/** The player stands on the land itself: not in a cave, on a roof, on a flying island, in the sea or under a kite. */
function inTheOpen(s: GameState): boolean {
  const p = playerFeet(), top = s.getMobGroundLevel?.(p.x, p.z);
  return typeof top === 'number' && Math.abs(top - p.y) < 1 && dryAt(p, s);
}
/** The way the player looks. */
function looks(s: GameState): number { const m = s.gameCamera?.matrixWorld.elements; return m ? Math.atan2(-m[8], -m[10]) : 0; }
/** The place nearest `turn` about the fire, `r` out, with room for one of them. */
function room(turn: number, r: number, half: number): Flat | null {
  for (let i = 0; i < 24; i++) { const p = round(turn + Math.ceil(i / 2) * (i % 2 ? 0.13 : -0.13), r); if (hub.wild ? dryAt(p, useGameStore.getState()) : roomAround(p, half)) return p; }
  return null;
}

function comeNow(s: GameState, wild: boolean) {
  const p = me();
  hub.wild = wild; hub.x = wild ? p.x : HUB_FIRE.x; hub.z = wild ? p.z : HUB_FIRE.z;
  const turn = wild ? looks(s) : Math.atan2(p.x - hub.x, p.z - hub.z), fire = wild ? WILD.sit : COME.fire, leaves = Math.abs(s.worldSeed ?? 0) % YOUNG.length;
  // From the side, so that they are seen to come, whichever way the player looks at the fire.
  const start = [COME.off, -COME.off, COME.off * 1.6, -COME.off * 1.6].map((a) => room(turn + a * (wild ? 0.5 : 1), wild ? WILD.out : COME.out, 0.8)).find((at) => at && (wild || wayBetween(at, round(turn, fire)).length));
  if (!start) return;
  from.x = start.x; from.z = start.z;
  all = YOUNG.filter((_, i) => i !== leaves).map((type, i) => {
    const half = (MOB_TYPES[type]?.bodySize?.[0] ?? 0.6) / 2, seat = seatOf(i, turn, fire, half);
    const r: Resident = { key: `little_${type}`, type, half, spot: seat, post: seat, x: start.x, y: NaN, z: start.z, yaw: Math.atan2(seat.x - start.x, seat.z - start.z), way: [], goal: null, struckAt: -Infinity, upAt: -Infinity };
    return { r, type, body: null, seat, wait: i * COME.gapS, asks: 1 + i * 1.4 };
  });
  phase = 'come';
}
/** The i-th of the three sits here: out in the land one this side of the hero's back and two beyond it, for the eye looks over their right shoulder. */
const seatOf = (i: number, turn: number, r: number, half: number) => { const at = turn + (hub.wild ? [0.7, -0.25, -0.8][i] : (i - 1) * COME.apart); return room(at, r, half) ?? round(at, r); };
/** They run after whoever goes on, and sit down before them again. */
function follow(s: GameState) {
  const p = me(), turn = looks(s);
  hub.x = p.x; hub.z = p.z; phase = 'come';
  all.forEach((l, i) => { l.seat = seatOf(i, turn, WILD.sit, l.r.half); });
}
/** In the village by a way round its walls, in the land straight over it. */
function runs(r: Resident, to: Flat) {
  if (!hub.wild) heads(r, to);
  else if (!r.goal || Math.hypot(to.x - r.goal.x, to.z - r.goal.z) > 0.25) { r.goal = { x: to.x, z: to.z }; r.way = [{ x: to.x, z: to.z }]; }
}
function part(l: Little) { if (l.body) ecs.remove(l.body); l.body = null; }
export function forgetLittle() { for (const l of all) part(l); all = []; phase = 'none'; quiet = hub.wild ? -WILD.restS : 0; gone = 0; wanted = told = hub.wild = false; }
/** The rest go back where they came from. */
function goHome() { phase = 'go'; gone = 0; }

const says = (l: Little, what: 'littleChirp' | 'littleGlad') => {
  useGameStore.getState().playSpatialSound?.(what, [l.r.x, l.r.y + 0.3, l.r.z], { scorchnewt: 0.9, rimelet: 0.78, coilet: 1.22, runekit: 1.1 }[l.type], 26);
  if (!l.body) return;
  l.body.happyUntil = worldNow() + (what === 'littleGlad' ? 3000 : 1500);
  l.body.toss = { at: worldNow(), h: what === 'littleGlad' ? 0.55 : 0.28, ms: 420 };
};

/** Once its film is over, and nothing else is up, it is asked what it is called; not again, for its page asks too (ui/SquadPage.tsx). */
function askName(s: GameState) {
  const at = s.squad.findIndex((m) => m.type === unnamed);
  if (s.missionShot || blockingSurfaceUp(s)) return;
  if (at >= 0 && !(s.fightSize ?? 0)) s.setShowPupName(true, { type: unnamed!, at });
  unnamed = null;
}

/** One frame of them, `dt` world seconds on. */
export function stepLittle(dt: number): void {
  const s = useGameStore.getState();
  if (unnamed) askName(s);
  const p = me(), far = Math.hypot(p.x - HUB_FIRE.x, p.z - HUB_FIRE.z), near = far < NEAR_M, is = due(s);
  if (phase === 'none') {
    const may = is && calm(s) && (near || inTheOpen(s));
    quiet = may || quiet < 0 ? quiet + dt : 0;
    wanted = is && (near || may);
    // Somebody new who has just been asked to something else has that first.
    if (may && quiet > (near ? QUIET_S : WILD.quietS) && !littleWait() && !inviteIn(s)) comeNow(s, !near);
    return;
  }
  // One is chosen from the Journal, night is near or a fight breaks out: they are off, and come again another time.
  if (phase !== 'go' && (!is || s.isDay === false || s.siege || (s.fightSize ?? 0) > 0)) goHome();
  // Whoever flies off from the fire has them come after another time; out in the land they keep up for a while.
  const off = Math.hypot(p.x - hub.x, p.z - hub.z);
  if (phase !== 'go' && off > (hub.wild ? WILD.lost : NEAR_M * 1.3)) goHome();
  else if (phase !== 'go' && hub.wild && off > WILD.after && inTheOpen(s)) follow(s);
  if (phase === 'go' && (gone += dt) > GO.mostS) { forgetLittle(); return; }
  let sat = 0;
  for (const l of all) {
    const { r } = l;
    if ((l.wait -= dt) > 0) continue;
    runs(r, phase === 'go' ? from : l.seat);
    goes(r, dt, phase === 'go' ? GO.mps : hub.wild ? WILD.mps : COME.mps, Math.atan2(p.x - r.x, p.z - r.z), 6);
    if (phase === 'go' && !r.way.length) { part(l); continue; }
    if (phase !== 'go' && !r.way.length) sat++;
    const floor = floorUnderPoint(s.getMobFloor, s.getMobGroundLevel, r.x, r.z, Number.isFinite(r.y) ? r.y + 0.6 : 80);
    if (floor === null || !Number.isFinite(floor)) continue;
    r.y = Number.isFinite(r.y) ? r.y + (floor - r.y) * (1 - Math.exp(-12 * dt)) : floor;
    if (!l.body) { l.body = bodyFor(r); l.body.position.y = r.y + 0.5; ecs.add(l.body); }
    l.body.position.set(r.x, r.y + 0.5, r.z);
    l.body.rotation = r.yaw;
    if (phase === 'sit' && (l.asks -= dt) < 0) { l.asks = ASKS_S * (0.8 + 0.5 * Math.random()); says(l, 'littleChirp'); }
  }
  if (phase === 'come' && sat === all.length) { phase = 'sit'; if (!told) s.addNotification?.(hub.wild ? 'little.found' : 'little.come', 'success', { holds: () => phase === 'sit' || phase === 'come' }); told = true; }
  if (phase === 'go' && all.every((l) => !l.body)) forgetLittle();
}

function atTheHand(): Little | null {
  if (phase !== 'sit' && phase !== 'come') return null;
  const p = me();
  return all.filter((l) => l.body && atHand(l.r, REACH_M, true)).sort((a, b) => Math.hypot(p.x - a.r.x, p.z - a.r.z) - Math.hypot(p.x - b.r.x, p.z - b.r.z))[0] ?? null;
}
/** The line for what strokeLittle would do from here, or null. */
export const littleOffer = (): Line | null => { const l = atTheHand(); return l && `act.little.${l.type}`; };

/** The talk verb by one of them: it stays. True when the press was its. */
export function strokeLittle(): boolean {
  const l = atTheHand();
  if (!l) return false;
  const { r } = l, at = { x: r.x, y: r.y + 0.5, z: r.z };
  part(l);
  const ally = adoptCreature(useGameStore, { type: l.type }, at);
  if (!ally) return false;
  all = all.filter((o) => o !== l);
  ally.rotation = r.yaw;
  const s = useGameStore.getState();
  s.noteCreatures?.([], [l.type]);
  says({ ...l, body: ally }, 'littleGlad');
  fireBindCeremony(ally.position);
  s.triggerGPUSparks?.({ x: at.x, y: at.y + 0.3, z: at.z }, '#FF9BC2', 16, 'arcane');
  goHome();
  unnamed = l.type;
  emit(EVENTS.friendNews, { kind: 'joined', type: l.type, home: false, first: true });
  return true;
}
