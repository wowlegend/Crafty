// fishing.js: the root of the fishing chunk: finds the water in front of the player, runs the cast (line.js) on the world's
// clock, pays for the catch and keeps the book. The game's door to it is GameMethods.fishing.
//
// Anyone may fish any sea or river from its bank; the deep, where the great ones are, takes a ship. What a friend catches is
// theirs: nothing here is shared (.claude/rules/coop.md rule 3).
import { GameMethods } from '../GameMethods';
import { useGameStore } from '../store/useGameStore';
import { registerVoices } from '../SoundManager.jsx';
import { mergeStrings } from '../night/nightStrings.js';
import { emit, EVENTS } from '../game/eventBus.js';
import { isCalm } from '../game/vitality.js';
import { deeds } from '../game/playerDeeds.js';
import { talkIsTaken } from '../input/talk.js';
import { getStance } from '../game/combatStance.js';
import { worldNow } from '../game/worldClock.js';
import { getInput } from '../input/inputState.js';
import { isCaptureMode } from '../devtest/captureMode';
import { registerTestHook } from '../devtest/testBridge.ts';
import { riding } from '../pets/ride.ts';
import { travelPose } from '../travel/travel.js';
import { loadedChunkSet, chunkOf } from '../world/loadedChunks.js';
import { surfaceBlockAt } from '../world/climate.js';
import { SEA_LEVEL } from '../world/oceanProfile.js';
import { takeBait } from './fish.js';
import { writeCatch } from './book.js';
import { cast as castLine, pressLine, stepLine } from './line.js';
import { fishPose } from './fishPose.js';
import { castSpot } from './castSpot.js';
import { FISHING_STRINGS } from './strings.js';
import { FISHING_VOICES } from './voices.js';
import { FishingAir, FishingView } from './scene.jsx';
import { CatchCard, FishingPrompt, LineGauge } from './hud.jsx';

const STRAY_M = 5; // walking this far from where the cast was made pulls the line in
const CARD_MS = 5200;
const LOOK_S = 0.25;
const SLAM_HURT = 14;
const SUPPER = 0.15, SUPPER_XP = 2;
const XP = Object.freeze({ common: 4, uncommon: 10, rare: 25, epic: 40, legendary: 90, mythic: 200 });

/** The water under (x, z): { depth, fresh }, or null for land or land not here yet. */
function waterAt(x, z) {
  if (!loadedChunkSet().has(`${chunkOf(x)}_${chunkOf(z)}`)) return null;
  const s = surfaceBlockAt(Math.floor(x), Math.floor(z));
  if (!s.isWater || SEA_LEVEL - s.surfaceY < 1) return null;
  return { depth: SEA_LEVEL - s.surfaceY, fresh: (s.river?.strength ?? 0) > 0.35 };
}

let line = null; // the cast that is out
let at = null; // where it was made from, and which way: { x, y, z, dx, dz }
let held = false, keyHeld = false, looked = 0;
let spot = null;

const state = () => useGameStore.getState();
const say = (voice, where, rate = 1, reach = 30) => state().playSpatialSound?.(voice, where, rate, reach);
const floatPlace = () => [fishPose.fx, fishPose.fy, fishPose.fz];

const _dir = { x: 0, y: 0, z: 0 };
function gaze(cam) {
  const e = cam.matrixWorld.elements;
  _dir.x = -e[8]; _dir.y = -e[9]; _dir.z = -e[10];
  return _dir;
}
function clear(eye, to) {
  const dx = to.x - eye.x, dy = to.y - eye.y, dz = to.z - eye.z, d = Math.hypot(dx, dy, dz);
  const hit = GameMethods.castWorldRay?.({ x: eye.x, y: eye.y, z: eye.z }, { x: dx / d, y: dy / d, z: dz / d }, d);
  return !hit || hit.toi > d - 0.5;
}

/** Whether the player has the hands to fish, and (free) the peace. */
const hands = (s) => s.isAlive !== false && !s.beastFormActive && !s.beastCharging && !s.voidhandHeld && !riding() && !travelPose.mode && travelPose.line === 0;
const free = (s) => hands(s) && isCalm(getStance(), s.lastHurtAt, worldNow());

function look() {
  const s = state(), cam = s.gameCamera;
  return cam && free(s) && deeds.grounded ? castSpot(cam.position, gaze(cam), waterAt, clear) : null;
}

function throwLine(where) {
  const s = state(), cam = s.gameCamera;
  const water = { depth: where.depth, fresh: where.fresh, night: !s.isDay, storm: (s.weatherMoodBoost ?? 0) > 0.2 };
  line = castLine(where.dist, takeBait(water, Math.random), Math.random);
  const dx = where.x - cam.position.x, dz = where.z - cam.position.z, d = Math.hypot(dx, dz) || 1;
  at = { x: cam.position.x, y: cam.position.y, z: cam.position.z, dx: dx / d, dz: dz / d };
  fishPose.cast = line;
  fishPose.from = at;
  useGameStore.setState({ fishing: true, fishPrompt: false, fishCard: null });
  emit(EVENTS.verbUsed, 'fish');
  say('splashCast', [cam.position.x, cam.position.y, cam.position.z], 1, 12);
}

function stop() {
  line = null;
  at = null;
  held = false;
  fishPose.cast = null;
  useGameStore.setState({ fishing: false, fishMonster: false });
}

function pay(caught) {
  const s = state();
  const { book, first, record } = writeCatch(s.fishBook, caught);
  // The find is what pays: the twentieth of a kind is supper, or a beach would out-earn the nights.
  const news = first || record || caught.monster;
  const coins = news ? caught.coins : Math.max(1, Math.round(caught.coins * SUPPER));
  useGameStore.setState({ fishBook: book, fishCard: { id: caught.id, rarity: caught.rarity, cm: caught.cm ?? 0, coins, first, record, flotsam: !!caught.flotsam } });
  s.addCoins?.(coins);
  s.grantXP?.(news ? XP[caught.rarity] ?? 4 : SUPPER_XP, 'Fishing');
  const p = s.gameCamera.position;
  say(['common', 'uncommon'].includes(caught.rarity) ? 'catchSmall' : 'catchGreat', [p.x, p.y, p.z], 1, 12);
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

const HEARD = { splash: 'splash', nibble: 'nibble', bite: 'biteDown', run: 'fishRun', snapped: 'lineSnap', land: 'fishCatch', rear: 'wyrmRear', slam: 'wyrmSlam', away: 'lineIn' };
const TOLD = { snapped: 'fish.snapped', away: 'fish.away' };

/** One frame of world time. */
function step(dt) {
  const s = state(), cam = s.gameCamera;
  if (!cam || dt <= 0) return;
  if (!line) {
    looked -= dt;
    if (looked <= 0) {
      looked = LOOK_S;
      spot = getInput().active && !s.fishCard && !talkIsTaken(s) ? look() : null;
      if (!!spot !== !!s.fishPrompt) useGameStore.setState({ fishPrompt: !!spot });
    }
    return;
  }
  const p = cam.position;
  // A fish already out of the water is caught, whatever comes at its angler.
  if (line.phase !== 'land' && (Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) > STRAY_M || !(line.prey.monster && line.phase === 'fight' ? hands(s) : free(s)))) { say('lineIn', floatPlace()); stop(); return; }
  const what = stepLine(line, held || keyHeld, dt, Math.random);
  if (what && HEARD[what]) say(HEARD[what], floatPlace(), 1, 34);
  if (what && TOLD[what]) s.addNotification?.(TOLD[what], 'info');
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
    step,
  };
  // The use key held is the rod's button held: its verb is a press alone (input/talk.js).
  window.addEventListener('keydown', (e) => { if (e.code === 'KeyG') keyHeld = !!line; });
  window.addEventListener('keyup', (e) => { if (e.code === 'KeyG') keyHeld = false; });
  window.addEventListener('blur', () => { keyHeld = held = false; });
  let loadedAt = state().worldLoadedAt;
  useGameStore.subscribe((s) => { if (s.worldLoadedAt !== loadedAt) { loadedAt = s.worldLoadedAt; if (line) stop(); } });
  if (!isCaptureMode()) useGameStore.setState({ fishViews: { Air: FishingAir, View: FishingView, Card: CatchCard, Prompt: FishingPrompt, Gauge: LineGauge } });
  registerTestHook('fishing', () => ({ line, look, throwLine, spot }));
}
