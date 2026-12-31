// villageChild.ts: Tansy (pets/childLife.ts) in the running world: the ground under her, who is about, what she sees them do and what she says.
// Drawn by VillageChildView.tsx, and there only while somebody of this page is near enough to see her.
import { emit, EVENTS } from '../game/eventBus.ts';
import { floorUnderPoint } from '../game/mobFloor.ts';
import { ownChild } from '../game/heroes.ts';
import { treasureTaken } from '../game/story.ts';
import { leaderNow, worldNow } from '../game/worldClock.ts';
import type { Line } from '../i18n/i18n.ts';
import { me, players } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { GameState } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import { cheering } from '../world/villageCheer.ts';
import { atHand } from './atHand.ts';
import { deedAt, DOOR, makeChild, sees, stepChild } from './childLife.ts';
import { cry, hidesAt, startGame, stepGame, type Game, type Told } from './hideSeek.ts';
import { playerFeet } from './petBrain.ts';
import { flagsAt } from './villageFloor.ts';
import type { Animal } from './villageLife.ts';

export const tansy = makeChild();
const NEAR_M = 62, GONE_M = 75, HEARD_M = 18, REACH_M = 2.9;
/** She is seen to come and go from no further than this; and she waits no longer than this at her door for you to look away, seconds. */
const SEEN_M = 26, WAITS_S = 4;
/** Up faster than this it is a leap, metres a second. */
const LEAPS_MPS = 3.5;
/** So long after she has spoken a press asks her to play, ms; and a game is over when its seeker leaves the village, metres. */
const ASKS_MS = 7000, SEEKS_M = 40;

let here = false, waited = 0, high = NaN, said = -1;
/** A game of hide and seek with this page's player; until when the next press asks for one, ms; and how often she was found today. */
let game: Game | null = null, asks = 0, finds = 0, findsDay = -1;
/** What a find pays, the first three of a day. */
const PAYS = [5, 8, 12];

/** Whether this page's player would see somebody of the house come or go: where they stand, or at the door while they are behind it. */
export function watched(s: GameState, who: Flat): boolean {
  const c = s.gameCamera, p = me();
  if (!c || Math.hypot(p.x - who.x, p.z - who.z) > SEEN_M) return false;
  const m = c.matrixWorld.elements, dx = who.x - m[12], dz = who.z - m[14];
  return -m[8] * dx - m[10] * dz > 0.35 * Math.hypot(dx, dz) * (Math.hypot(m[8], m[10]) || 1);
}

function heard() {
  const p = me();
  if (Math.hypot(p.x - tansy.x, p.z - tansy.z) < HEARD_M) useGameStore.getState().playSpatialSound?.('railKnock', [tansy.x, tansy.y + 0.7, tansy.z], 0.94 + Math.random() * 0.12, HEARD_M * 0.7);
}

/** The ground under one of them, eased as they go over a step. */
export function stand(s: GameState, who: Flat & { y: number }, dt: number): void {
  if (!s.getMobGroundLevel) return;
  const floor = floorUnderPoint(s.getMobFloor, s.getMobGroundLevel, who.x, who.z, Number.isFinite(who.y) ? who.y + 0.6 : 80);
  if (floor === null || !Number.isFinite(floor)) return;
  const y = floor + flagsAt(who.x, who.z);
  who.y = Number.isFinite(who.y) ? who.y + (y - who.y) * (1 - Math.exp(-12 * dt)) : y;
}

/** One frame of her, `dt` world seconds on; `animals` are those she runs after, and `called` is whether her father has called her in. */
export function stepTansy(dt: number, animals: readonly Animal[], called = false): void {
  const p = me(), far = Math.hypot(p.x, p.z), s = useGameStore.getState();
  here = !ownChild() && far < (here ? GONE_M : NEAR_M);
  if (!here) { tansy.out = false; high = NaN; return; }
  const indoors = called || s.isDay === false || !!s.siege || !!s.coach, feet = playerFeet().y;
  if (dt > 0) {
    if (Number.isFinite(high) && (feet - high) / dt > LEAPS_MPS && (feet - high) / dt < 30 && tansy.with === p.id) sees(tansy, 'leap');
    high = feet;
  }
  if (indoors || !tansy.out || far > SEEKS_M) game = null;
  const told = game && dt > 0 ? stepGame(game, { dt, at: tansy, by: p, seen: watched(s, tansy) }) : null;
  if (told) tells(told, s);
  waited = tansy.out && indoors && tansy.way.length === 0 ? waited + dt : 0;
  const abroad = animals.filter((a) => a.placed);
  stepChild(tansy, { t: leaderNow() / 1000, wnow: worldNow(), dt, indoors, watched: waited < WAITS_S && watched(s, tansy.out ? tansy : DOOR), people: players(), hens: abroad.filter((a) => a.kind === 'hen'), cat: abroad.find((a) => a.kind === 'cat') ?? null, hides: game ? hidesAt(game) : undefined, cheers: cheering(4), heard });
  if (tansy.out) stand(s, tansy, dt);
}

/** What comes of the game: she says so, and a find pays. */
function tells(told: Told, s: GameState) {
  const p = me(), heardBy = Math.hypot(p.x - tansy.x, p.z - tansy.z), say = (line: Line, vars?: { n: number }) => s.addNotification?.(line, 'quest', { each: true, ...(vars ? { vars } : null) });
  if (told === 'giggle') { if (heardBy < cry.far) s.playSpatialSound?.('giggle', [tansy.x, tansy.y + 0.6, tansy.z], 0.96 + Math.random() * 0.1, cry.far); return; }
  if (told === 'peeks') { say('hide.peeks'); return; }
  if (told === 'ready') { s.playSpatialSound?.('giggle', [tansy.x, tansy.y + 0.6, tansy.z], 1.1, cry.far * 1.6); say('hide.ready'); return; }
  game = null;
  asks = worldNow() + ASKS_MS;
  tansy.plays = 'leap'; tansy.playsFrom = worldNow(); tansy.busy = 1.75; tansy.doing = undefined;
  tansy.speaksUntil = worldNow() + 3600;
  if (told === 'gaveUp') { say('hide.gaveUp'); return; }
  if (findsDay !== s.nightCount) { findsDay = s.nightCount; finds = 0; }
  const n = PAYS[finds++] ?? 0;
  say(finds < 3 ? (finds === 1 ? 'hide.found' : 'hide.found2') : finds === 3 ? 'hide.found3' : 'hide.found4');
  s.playSpatialSound?.('giggle', [tansy.x, tansy.y + 0.8, tansy.z], 1.15, cry.far);
  if (n) { s.addCoins(n); say('notice.coins', { n }); }
  emit(EVENTS.verbUsed, 'seek');
}

/** Whether she is there to be drawn. */
export const tansyHere = () => tansy.out;

/** A blow of this page's player: she has a go at it too. */
export const tansySees = () => { if (here && tansy.with === me().id) sees(tansy, 'blow'); };

/** What she has to say, the newest thing first; each press says the next. */
function lines(s: GameState): Line[] {
  const all: Line[] = [];
  if (treasureTaken(s.missions)) all.push('tansy.won');
  if (s.pup) all.push('tansy.pup');
  if (s.nightCount > 1) all.push('tansy.night');
  else all.push('tansy.keeper');
  if (deedAt(leaderNow() / 1000) === 'cat') all.push('tansy.cat');
  all.push('tansy.hide', 'tansy.copy', 'tansy.hens');
  return all;
}

/** The line for what talkToTansy would do from here, or null. */
export const tansyOffer = (): Line | null => (tansy.out && !game && atHand(tansy, REACH_M) ? (worldNow() < asks ? 'act.hide' : 'act.tansy') : null);

/** The talk verb beside her. True when the press was hers. */
export function talkToTansy(): boolean {
  const offer = tansyOffer(), s = useGameStore.getState();
  if (!offer) return false;
  tansy.speaksUntil = worldNow() + 3600;
  if (offer === 'act.hide') {
    game = startGame(tansy, me(), Math.random);
    asks = 0;
    s.addNotification?.('hide.count', 'quest', { each: true });
    return true;
  }
  const all = lines(s);
  said = (said + 1) % all.length;
  s.addNotification?.(all[said], 'quest', { each: true });
  asks = worldNow() + ASKS_MS;
  return true;
}
/** Another world: she has it all to say again. */
export const forgetTansy = () => { said = -1; asks = 0; findsDay = -1; game = null; tansy.out = false; };
