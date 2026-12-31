// fishing.js: the root of the fishing chunk: finds the water in front of the player, runs the cast (line.js) on the world's
// clock, pays for the catch and keeps the book. The game's door to it is GameMethods.fishing.
//
// Anyone may fish any sea or river from its bank; the deep, where the great ones are, takes a ship. What a friend catches is
// theirs: nothing here is shared (.claude/rules/coop.md rule 3).
import { Vector3 } from 'three';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { GameState } from '../store/gameState.ts';
import type { Flat, Point, Triple } from '../types/place.ts';
import type { VoiceName } from '../audio/voiceNames.ts';
import { registerVoices } from '../audio/SoundManager.jsx';
import { mergeStrings } from '../night/nightStrings.js';
import { emit, EVENTS } from '../game/eventBus.ts';
import { playerFight } from '../fight/playerFight.ts';
import { isCalm } from '../game/vitality.ts';
import { deeds } from '../game/playerDeeds.ts';
import { keyOf } from '../input/bindings.ts';
import { talkIsTaken } from '../input/talk.js';
import { getStance } from '../game/combatStance.js';
import { worldNow } from '../game/worldClock.js';
import { getInput } from '../input/inputState.js';
import { onAway } from '../input/letGo.ts';
import { cm, tellsWay } from '../net/ways.ts';
import { eyeOf, gazeOf } from '../render/playerEye.ts';
import { thunders } from '../render/skyWeather.ts';
import { riding } from '../pets/ride.ts';
import { BOW_Z, HALF_BEAM, STERN_Z } from '../ship/shipShape.ts';
import { reshaped } from '../powers/form.ts';
import { travelPose } from '../travel/travel.ts';
import { loadedChunkSet, chunkOf } from '../world/loadedChunks.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { takeBait, type Catch, type Water } from './fish.ts';
import { writeCatch } from './book.ts';
import { cast as castLine, doesOf, pressLine, stepLine, type Cast, type LineWord } from './line.ts';
import { fishPose } from './fishPose.ts';
import { castSpot, type Spot } from './castSpot.ts';
import { FISHING_STRINGS, type FishingLine } from './strings.ts';
import { FISHING_VOICES } from './voices.ts';
import { FishingAir, FishingView } from './scene.tsx';
import { CatchCard, LineGauge } from './hud.tsx';

const STRAY_M = 5; // walking this far from where the cast was made pulls the line in
const CARD_MS = 5200;
const LOOK_S = 0.25;
const SLAM_HURT = 14;
const SUPPER = 0.15, SUPPER_XP = 2;
const XP = Object.freeze({ common: 4, uncommon: 10, rare: 25, epic: 40, legendary: 90, mythic: 200 });

/** The water under (x, z): { depth, fresh }, or null for land or land not here yet. */
function waterAt(x: number, z: number): Water | null {
  if (!loadedChunkSet().has(`${chunkOf(x)}_${chunkOf(z)}`)) return null;
  const s = surfaceBlockAt(Math.floor(x), Math.floor(z));
  if (!s.isWater || SEA_LEVEL - s.surfaceY < 1) return null;
  return { depth: SEA_LEVEL - s.surfaceY, fresh: (s.river?.strength ?? 0) > 0.35 };
}

let line: Cast | null = null; // the cast that is out
let at: (Point & { dx: number; dz: number }) | null = null; // where it was made from, and which way: { x, y, z, dx, dz }
/** The same on her deck, in the ship's own space, for a cast made aboard: the line goes where she goes, and trolls behind her. */
let deck: { place: Vector3; turn: number } | null = null;
let held = false, keyHeld = false, looked = 0;
let spot: Spot | null = null;
/** Whether the player looks down at the water a cast would reach, and how far down, a sine: let go of a little higher than it is taken up. */
let eyed = false;
const DOWN = -0.24, UP = -0.16;
/** Line come in since the reel last clicked, metres. */
let wound = 0;
const CLICK_M = 0.3;

const state = () => useGameStore.getState();
const say = (voice: VoiceName, where: Triple, rate = 1, reach = 30) => state().playSpatialSound?.(voice, where, rate, reach);
const floatPlace = (): Triple => [fishPose.fx, fishPose.fy, fishPose.fz];

const _dir = new Vector3(), _on = new Vector3();
/** The hero's eye, wherever the picture is taken from. */
const eyeNow = () => { const cam = state().gameCamera; return cam && eyeOf(cam); };
function clear(eye: Point, to: Point) {
  const dx = to.x - eye.x, dy = to.y - eye.y, dz = to.z - eye.z, d = Math.hypot(dx, dy, dz);
  const hit = GameMethods.castWorldRay?.({ x: eye.x, y: eye.y, z: eye.z }, { x: dx / d, y: dy / d, z: dz / d }, d);
  return !hit || hit.toi > d - 0.5;
}

/** Whether the ship lies between the angler and the water at `to`: then she is what they look at. */
function shipOn(from: Point, to: Flat) {
  const ship = GameMethods.ship;
  for (let k = 0.05; ship && k <= 1; k += 0.05) {
    ship.fromShip({ x: from.x + (to.x - from.x) * k, y: SEA_LEVEL, z: from.z + (to.z - from.z) * k }, _on);
    if (Math.abs(_on.x) < HALF_BEAM && _on.z > BOW_Z && _on.z < STERN_Z) return true;
  }
  return false;
}

/** Whether the player has the hands to fish, and (free) the peace. */
const hands = (s: GameState) => s.isAlive !== false && playerFight.doing !== 'swim' && !s.beastFormActive && !s.beastCharging && !reshaped() && !riding() && !travelPose.mode && travelPose.line === 0;
const free = (s: GameState) => hands(s) && isCalm(getStance(), s.lastHurtAt, worldNow());

function look() {
  const s = state(), eye = eyeNow();
  return eye && free(s) && deeds.grounded ? castSpot(eye.position, gazeOf(eye, _dir), waterAt, clear) : null;
}

function throwLine(where: Spot) {
  const s = state(), eye = eyeNow()?.position;
  if (!eye) return;
  const water = { depth: where.depth, fresh: where.fresh, night: !s.isDay, storm: thunders() };
  line = castLine(where.dist, takeBait(water, Math.random), Math.random);
  const dx = where.x - eye.x, dz = where.z - eye.z, d = Math.hypot(dx, dz) || 1;
  at = { x: eye.x, y: eye.y, z: eye.z, dx: dx / d, dz: dz / d };
  const ship = GameMethods.ship;
  deck = ship?.aboard() ? { place: ship.fromShip(at, new Vector3()), turn: Math.atan2(at.dx, at.dz) - ship.hull().yaw } : null;
  fishPose.cast = line;
  fishPose.from = at;
  useGameStore.setState({ fishing: true, fishPrompt: false, fishCard: null });
  emit(EVENTS.verbUsed, 'fish');
  say('splashCast', [eye.x, eye.y, eye.z], 1, 12);
}

function stop() {
  line = null;
  at = deck = null;
  held = false;
  fishPose.cast = null;
  useGameStore.setState({ fishing: false, fishMonster: false });
}

function pay(caught: Catch) {
  const s = state();
  const { book, first, record } = writeCatch(s.fishBook, caught);
  // The find is what pays: the twentieth of a kind is supper, or a beach would out-earn the nights.
  const news = first || record || caught.monster;
  const coins = news ? caught.coins : Math.max(1, Math.round(caught.coins * SUPPER));
  useGameStore.setState({ fishBook: book, fishCard: { id: caught.id, rarity: caught.rarity, cm: caught.cm ?? 0, coins, first, record, flotsam: !!caught.flotsam } });
  s.addCoins?.(coins);
  s.grantXP?.(news ? XP[caught.rarity] ?? 4 : SUPPER_XP, 'Fishing');
  const p = s.gameCamera?.position;
  if (p) say(['common', 'uncommon'].includes(caught.rarity) ? 'catchSmall' : 'catchGreat', [p.x, p.y, p.z], 1, 12);
  const shown = state().fishCard;
  setTimeout(() => { if (state().fishCard === shown) useGameStore.setState({ fishCard: null }); }, CARD_MS);
}

/** The rod's button. True when the press was fishing's. `hold`: the button stays down until `release`. */
function press(hold = true) {
  if (!line) return false;
  if (hold) held = true;
  const did = pressLine(line, Math.random);
  if (did === 'hooked') { say('strike', floatPlace()); if (line.prey.monster) useGameStore.setState({ fishMonster: true }); }
  if (did === 'in') { say('lineIn', floatPlace()); stop(); }
  return true;
}

const HEARD: Partial<Record<LineWord, VoiceName>> = { splash: 'splash', nibble: 'nibble', bite: 'biteDown', run: 'fishRun', snapped: 'lineSnap', land: 'fishCatch', rear: 'wyrmRear', slam: 'wyrmSlam', away: 'lineIn' };
const TOLD: Partial<Record<LineWord, FishingLine>> = { snapped: 'fish.snapped', away: 'fish.away' };

/** Where the angler stands on her now, or false: she has carried the float ashore. */
function troll(from: NonNullable<typeof at>) {
  const ship = GameMethods.ship;
  if (!deck || !ship?.aboard()) { deck = null; return true; }
  const { x, y, z } = ship.onShip(deck.place, _on), turn = deck.turn + ship.hull().yaw;
  Object.assign(from, { x, y, z, dx: Math.sin(turn), dz: Math.cos(turn) });
  return line?.phase !== 'wait' || !!waterAt(fishPose.fx, fishPose.fz);
}

/** One frame of world time. */
function step(dt: number) {
  const s = state(), p = eyeNow()?.position;
  if (!p || dt <= 0) return;
  if (!line || !at) {
    looked -= dt;
    if (looked <= 0) {
      looked = LOOK_S;
      spot = getInput().active ? look() : null;
      eyed = !!spot && _dir.y < (eyed ? UP : DOWN) && !shipOn(p, spot);
      const offers = !!spot && !s.fishCard && !talkIsTaken(s);
      if (offers !== !!s.fishPrompt) useGameStore.setState({ fishPrompt: offers });
    }
    return;
  }
  // A fish already out of the water is caught, whatever comes at its angler.
  if (line.phase !== 'land' && (!troll(at) || Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) > STRAY_M || !(line.prey.monster && line.phase === 'fight' ? hands(s) : free(s)))) { say('lineIn', floatPlace()); stop(); return; }
  const out = line.dist;
  const what = stepLine(line, held || keyHeld, dt, Math.random);
  // The reel under the hand: quick while line comes in, a crawl against a run, and higher as the line tightens.
  if (line.phase === 'fight') wound += Math.max(0, out - line.dist);
  if (wound >= CLICK_M) { wound = 0; say('reelClick', [p.x, p.y - 0.5, p.z], 0.85 + 0.5 * line.tension); }
  const heard = what && HEARD[what], told = what && TOLD[what];
  if (heard) say(heard, floatPlace(), 1, 34);
  if (told) s.addNotification?.(told, 'info');
  if (what === 'slam' && deeds.grounded) { // the wave it throws goes under a jump
    line.tension = Math.min(0.95, line.tension + 0.2);
    s.damagePlayer?.(SLAM_HURT, 'tidewyrm', { x: fishPose.fx, y: fishPose.fy, z: fishPose.fz });
  }
  if (what === 'caught') pay(line.prey);
  if (line.phase === 'done') stop();
}

export function installFishing() {
  mergeStrings(FISHING_STRINGS);
  registerVoices(FISHING_VOICES);
  tellsWay('wyrm', () => (line && at && state().fishMonster ? [cm(fishPose.fx), cm(fishPose.fz), cm(Math.atan2(at.dx, at.dz)), doesOf(line)] : null));
  GameMethods.fishing = {
    press: () => press(),
    release: () => { held = false; },
    /** The use key, or the prompt's button: the line's while it is out, and else a cast when water is in reach. */
    use: () => {
      if (line) return press(false); // held down, the key itself is watched below
      const where = look();
      if (!where) return false;
      throwLine(where);
      return true;
    },
    out: () => !!line,
    eyed: () => eyed,
    step,
  };
  // The use key held is the rod's button held: its verb is a press alone (input/talk.js).
  window.addEventListener('keydown', (e) => { if (keyOf(e) === 'KeyG') keyHeld = !!line; });
  window.addEventListener('keyup', (e) => { if (keyOf(e) === 'KeyG') keyHeld = false; });
  onAway(() => { keyHeld = held = false; });
  let loadedAt = state().worldLoadedAt;
  useGameStore.subscribe((s) => { if (s.worldLoadedAt !== loadedAt) { loadedAt = s.worldLoadedAt; if (line) stop(); } });
  useGameStore.setState({ fishViews: { Air: FishingAir, View: FishingView, Card: CatchCard, Gauge: LineGauge } });
}
