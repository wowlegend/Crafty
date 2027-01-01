// littleOnes.ts: a new player's first creature. Once their first fight is over, three young ones trot out of the wild, sit down before the fire and look at them; the one they
// stroke stays for good, and the others go home. It was a line of text that pointed at a page before, and nobody found it. They come again each day until one is kept. Drawn as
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
import { useGameStore } from '../store/useGameStore.tsx';
import type { Flat } from '../types/place.ts';
import { HUB_FIRE } from '../world/hubLayout.ts';
import { adoptCreature } from '../world/squadPersistence.ts';
import { wayBetween } from '../world/villageGround.ts';
import { atHand } from './atHand.ts';
import { bodyFor } from './homeCreatures.ts';
import { goes, heads, roomAround, type Resident } from './homeLife.ts';

/** The four first stages, one of each element: three of them come to any one world. */
const YOUNG = ['scorchnewt', 'rimelet', 'coilet', 'runekit'] as const;
type Young = (typeof YOUNG)[number];
/** They come from so far off, one after the other, and sit so far from the fire and from each other. */
const COME = Object.freeze({ out: 17, mps: 3.3, gapS: 0.7, fire: 3.1, apart: 0.62, off: 1.25 });
const GO = Object.freeze({ mps: 4.2, out: 21, mostS: 9 });
const NEAR_M = 34, REACH_M = 2.4, QUIET_S = 2.5;
/** Each says something, and hops with it, every so many seconds. */
const ASKS_S = 4.6;

interface Little { r: Resident; type: Young; body: Ally | null; seat: Flat; wait: number; asks: number }
let phase: 'none' | 'come' | 'sit' | 'go' = 'none', all: Little[] = [], quiet = 0, gone = 0, wanted = false, unnamed: Young | null = null;
const from: Flat = { x: 0, z: 0 };

/** Whether this is a player who has fought their first fight, and has nobody yet. */
const due = (s: GameState) => leadsWorld() && s.gameStarted && !s.atTitle && s.isAlive !== false && starterOffered(s.fieldGuide, s.squad) && !s.home.length && s.hearthLit !== false && !s.crates?.first;
const calm = (s: GameState) => s.isDay !== false && !s.siege && !(s.fightSize ?? 0) && !s.missionShot && !s.showCrates && !s.coach;
/** They wait for the creatures' own chunk (creatures/creatureChunk.ts). */
export const littleWait = () => wanted && !MOB_TYPES.scorchnewt;
/** @internal */
export const littleOnes = () => ({ phase, all });

const round = (turn: number, r: number): Flat => ({ x: HUB_FIRE.x + Math.sin(turn) * r, z: HUB_FIRE.z + Math.cos(turn) * r });
/** The place nearest `turn` about the fire, `r` out, with room for one of them. */
function room(turn: number, r: number, half: number): Flat | null {
  for (let i = 0; i < 24; i++) { const p = round(turn + Math.ceil(i / 2) * (i % 2 ? 0.13 : -0.13), r); if (roomAround(p, half)) return p; }
  return null;
}

function comeNow(s: GameState) {
  const p = me(), turn = Math.atan2(p.x - HUB_FIRE.x, p.z - HUB_FIRE.z), leaves = Math.abs(s.worldSeed ?? 0) % YOUNG.length;
  // From the side, so that they are seen to come, whichever way the player looks at the fire.
  const start = [COME.off, -COME.off, COME.off * 1.6, -COME.off * 1.6].map((a) => room(turn + a, COME.out, 0.8)).find((at) => at && wayBetween(at, round(turn, COME.fire)).length);
  if (!start) return;
  from.x = start.x; from.z = start.z;
  all = YOUNG.filter((_, i) => i !== leaves).map((type, i) => {
    const half = (MOB_TYPES[type]?.bodySize?.[0] ?? 0.6) / 2, seat = room(turn + (i - 1) * COME.apart, COME.fire, half) ?? round(turn + (i - 1) * COME.apart, COME.fire);
    const r: Resident = { key: `little_${type}`, type, half, spot: seat, post: seat, x: start.x, y: NaN, z: start.z, yaw: Math.atan2(seat.x - start.x, seat.z - start.z), way: [], goal: null, struckAt: -Infinity, upAt: -Infinity };
    return { r, type, body: null, seat, wait: i * COME.gapS, asks: 1 + i * 1.4 };
  });
  phase = 'come';
}
function part(l: Little) { if (l.body) ecs.remove(l.body); l.body = null; }
export function forgetLittle() { for (const l of all) part(l); all = []; phase = 'none'; quiet = gone = 0; wanted = false; }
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
  const p = me(), near = Math.hypot(p.x - HUB_FIRE.x, p.z - HUB_FIRE.z) < NEAR_M, is = due(s);
  if (phase === 'none') {
    quiet = is && near && calm(s) ? quiet + dt : 0;
    wanted = is && near;
    if (quiet > QUIET_S && !littleWait()) comeNow(s);
    return;
  }
  // One is chosen from the Journal, night is near or a fight breaks out: they are off, and come again another time.
  if (phase !== 'go' && (!is || s.isDay === false || s.siege || (s.fightSize ?? 0) > 0)) goHome();
  if (phase === 'go' && (gone += dt) > GO.mostS) { forgetLittle(); return; }
  let sat = 0;
  for (const l of all) {
    const { r } = l;
    if ((l.wait -= dt) > 0) continue;
    if (phase === 'go') heads(r, from); else heads(r, l.seat);
    goes(r, dt, phase === 'go' ? GO.mps : COME.mps, Math.atan2(p.x - r.x, p.z - r.z), 6);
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
  if (phase === 'come' && sat === all.length) { phase = 'sit'; s.addNotification?.('little.come', 'success'); }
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
