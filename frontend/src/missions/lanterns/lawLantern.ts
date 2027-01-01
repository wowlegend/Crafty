// lawLantern.ts: the pale lantern beside the one of the Lantern Road. It flies whoever takes its handle to their own valley under a law of its own (world/law.ts), a
// land a night until they have seen all twelve, and hangs at the same place there to fly them home, or on. A blow turns it to the next land. The hero and all that is theirs
// go along; the world at home waits as they left it (night/landVisit.ts). It is each player's own, and nobody flies out of a world that friends are in.
import { EYE_HEIGHT_M } from '../../combat/swingOrigin.ts';
import { settled, story } from '../../game/road.ts';
import { teleportPlayer } from '../../game/stanceState.ts';
import { goToWorld } from '../../game/worldSwitch.ts';
import type { Line } from '../../i18n/i18n.ts';
import { gameIsUp } from '../../input/inputLive.js';
import { getInput } from '../../input/inputState.js';
import { company } from '../../net/company.ts';
import { me } from '../../net/players.ts';
import { inSession, net } from '../../net/role.ts';
import { roomFor } from '../../night/landVisit.ts';
import { dismount, riding } from '../../pets/ride.ts';
import { owe } from '../../powers/book.ts';
import type { GameState } from '../../store/gameState.ts';
import type { Flat, Point, SavedSpot } from '../../types/place.ts';
import { landLaid } from '../../utils/turns.ts';
import { farWoods } from '../../world/beyondTrees.ts';
import { surfaceBlockAt } from '../../world/climate.ts';
import { LANDS, type Land } from '../../world/law.ts';
import { film, type Cut } from '../shot.ts';
import type { MissionDeps } from '../types.ts';
import { today } from './on.ts';

export const LAW_POST: Flat = Object.freeze({ x: -5.6, z: 16.2 }); // on the village's level ground, before it falls away to the other's
/** How near its handle one must come, and how near they are told of it; how near a blow finds it. */
const TAKES_M = 2.1, TOLD_M = 11, STRIKES_M = 3.6;
/** How long it carries them up before the land goes from under them, and how long the light takes to close about them, ms; how fast, m/s. */
export const RIDE_MS = 4600, CLOSES_MS = 1300;
const RISES = 11, DRIFTS = 2.2, SINKS = 5.5, FROM_M = 32, LANDS_M = 2.6, DOWN_MOST_MS = 21_000;
/** A page that is still here so long after it was to go, ms, will not: the browser asked them whether to leave, and they stayed. */
const STAYS_MS = 8000;
/** Where it takes them up and sets them down: a step before its post. */
const FOOT_M = 2;
const COINS = 150, XP = 150;
/** The first sight of a land: from high over the south of the valley, past the village to the mountain, and in to the hero as they hang under the lantern at `at`. The gate alone looks
 *  as it does at home in some of them. */
const FIRST_MS = 6400, /** The light opens on it once the woods, the mountain and the sky of that land are there, or after so long. */ SETTLES_MS = 900, LAYS_MS = 7500, CLEARS_MS = 1100;
const firstSight = (at: Point, law: Land): Cut[] => [{ from: { x: at.x + 27, y: at.y + 34, z: at.z + 128 }, to: { x: at.x + 4.5, y: at.y + 2.4, z: at.z + 10 }, look: { x: at.x - 20, y: at.y - 26, z: at.z - 90 }, lookTo: { x: at.x, y: at.y + 0.6, z: at.z }, ms: FIRST_MS, title: `law.${law}` }];

export type LawLantern = ReturnType<typeof makeLawLantern>;
export function makeLawLantern({ getState, setState, now }: Pick<MissionDeps<GameState>, 'getState' | 'setState' | 'now'>) {
  let ride: { at: number; up: boolean; law: Land | null; /** Since when its page is to go. */ gone?: number } | null = null, turned = 0, told = false, came = !story.flown, warned = false, /** They have just come to a land they never saw, and hang high up in the light: since when, looking at the game. */ hangs: number | null = null, /** Since when it opens again. */ clears = -1e9, aglow = -1e9;
  const vel = { x: 0, y: 0, z: 0 };
  const homeId = () => (story.away ? net.home?.() ?? null : getState()._sessionWorldId);
  /** Each player's own, and said in their hero's save with what it paid (travel/gear.ts). */
  const been = (): readonly Land[] => getState().travelGear.lands ?? [];
  const sound: NonNullable<GameState['playSpatialSound']> = (...args) => getState().playSpatialSound?.(...args);
  const post = (): Point => { const y = getState().getMobFloor?.(LAW_POST.x, LAW_POST.z, 70); return { x: LAW_POST.x, y: Number.isFinite(y) ? (y as number) : surfaceBlockAt(LAW_POST.x, LAW_POST.z).surfaceY + 1, z: LAW_POST.z }; };
  /** At its foot, half a metre over the floor, since a load stands them on the nearest clear spot. */
  const foot = (): SavedSpot => { const { x, y, z } = post(); return { x, y: y + 1.45, z: z + FOOT_M }; };
  /** Why nobody flies out of this world: friends are in it, or this page holds its door open to them, which goes shut when another world loads. */
  const kept = (): Line | null => (inSession() ? 'lawland.friends' : company.role === 'host' ? 'lawland.door' : null);
  /** It lets them down, and the light opens. */
  const sinks = (law: Land | null) => { ride = { at: now(), up: false, law }; clears = now(); };
  /** Not before the first night is behind them, nor while the fire is under attack, nor with friends about: it would carry them off from all three. */
  const open = () => { const s = getState(); return story.away ? true : story.told && !net.save && !!s._sessionWorldId && !inSession() && !s.coach && settled(s) && !(s.siege && !s.siege.broken); };
  /** Where it goes: the land of the day, or the next after it that they have not seen, and as many on as it was struck. In a land, home; and struck, on to another. */
  const next = (): Land | null => {
    const order = LANDS.map((_, i) => LANDS[(today() + i) % LANDS.length]!), first = Math.max(0, order.findIndex((law) => !been().includes(law)));
    const from = [...order.slice(first), ...order.slice(0, first)], ways = story.away ? [null, ...from.filter((law) => law !== story.away)] : from;
    return ways[turned % ways.length]!;
  };
  const sees = () => gameIsUp(getState(), getInput().active);
  const off = () => { const p = me(); return Math.hypot(p.x - LAW_POST.x, p.z - LAW_POST.z); };
  const near = (reach: number) => open() && !ride && getState().isAlive !== false && off() < reach && Math.abs(me().y - post().y) < 5;
  function flies() {
    const s = getState(), law = next(), home = homeId(), no = law && kept();
    if (no) { s.addNotification?.(no, 'warning'); sound('bowNote', [LAW_POST.x, post().y + 3, LAW_POST.z], 0.6, 40); return true; }
    if (riding()) dismount();
    s.exitBeastForm?.();
    if (!home) return false;
    ride = { at: now(), up: true, law };
    sound('riftRise', [LAW_POST.x, post().y + 2, LAW_POST.z], 0.9, 60);
    return true;
  }
  /** Off to the other land, or the lantern lets them down again and says why not. */
  function goes(on: NonNullable<typeof ride>) {
    const { law } = on, id = homeId()!, { resumeSpawn } = getState();
    on.gone = now(); // once: asked again, the page would begin its way anew each time
    // Saved at its foot and not up here: that is where they are to be when they come home under it, and when they load the page again.
    setState({ resumeSpawn: foot() });
    // Whoever cannot have the last of what they did in a land kept is told, and by a second flight leaves without it.
    const refused: Line | null = law && kept() || (law && !roomFor(id, law) ? 'save.failed' : goToWorld({ world: id, on: true, ...(law && { law }) }, warned));
    if (!refused) return;
    setState({ resumeSpawn });
    if (story.away) warned = true;
    getState().addNotification?.(story.away && refused === 'save.failed' ? 'lawland.full' : refused, 'warning');
    sinks(law);
  }
  /** The first time in a land it pays, and says which of the twelve it is. */
  function welcomes() {
    const law = story.away as Land, first = !been().includes(law), n = been().length + (first ? 1 : 0), s = getState();
    if (first) {
      s.addCoins(COINS); s.grantXP(XP, 'Quest');
      setState({ travelGear: { ...getState().travelGear, lands: [...been(), law] }, ...(n === LANDS.length && { runeBook: owe(getState().runeBook, getState().level) }) });
    }
    setState({ missionCard: { id: `law.${law}`, title: `law.${law}`, text: !first ? 'lawland.again' : n === LANDS.length ? 'lawland.all' : 'lawland.first', at: now(), vars: { n, most: LANDS.length, coins: COINS } } });
  }
  return {
    post, next, been: () => been().length, open: () => open(), home: () => !!story.away,
    ride: () => ride, aglow: () => aglow,
    /** How far the light has closed about them, 0 to 1: as they leave, and as they come. Never over a menu, which would lie behind it. */
    closed: () => (!sees() ? 0 : hangs !== null ? 1 : now() - clears < CLEARS_MS ? 1 - (now() - clears) / CLEARS_MS : ride?.up ? Math.min(1, Math.max(0, (now() - ride.at - (RIDE_MS - CLOSES_MS)) / CLOSES_MS)) : 0),
    /** Called once a frame, the paused ones too: whoever flew here comes down out of the sky, and the page opens on that. */
    frame() {
      const s = getState(), body = s.playerRigidBodyRef?.current;
      if (came || !body || s.resumeSpawn || !s.isSpawnChunkLoaded || !s.gameStarted) return;
      came = true;
      if (off() > 5) return; // this came late, and they are on their way
      const at = post();
      teleportPlayer(body, { x: at.x, y: at.y + FROM_M, z: at.z + FOOT_M });
      ride = { at: now(), up: false, law: null }; if (story.away && !been().includes(story.away as Land)) hangs = Infinity;
    },
    offer: (): Line | null => (near(TAKES_M) ? (next() ? `act.law.${next()!}` : 'act.lanterns.home') : null),
    use: () => near(TAKES_M) && flies(),
    /** Whoever strikes at it is turned to it, and steps no farther (fight/playerFight.ts). */
    struck: (): Flat | null => (near(STRIKES_M) ? LAW_POST : null),
    /** A blow turns it to the next land. */
    swing(at: Point, dir: Point) {
      if (!near(STRIKES_M)) return false;
      const dx = LAW_POST.x - at.x, dz = LAW_POST.z - at.z, d = Math.hypot(dx, dz) || 1;
      if ((dx * dir.x + dz * dir.z) / (d * (Math.hypot(dir.x, dir.z) || 1)) < 0.3) return false; // whoever stands at its sign with the post to one side means it too
      turned += 1; aglow = now();
      sound('bowNote', [LAW_POST.x, post().y + 3, LAW_POST.z], 1 + 0.12 * (turned % 5), 40);
      return true;
    },
    /** How it carries them, m/s, or null. */
    carry(p: Readonly<Point>) {
      if (!ride) return null;
      if (hangs !== null) { ride.at = now(); vel.x = vel.y = vel.z = 0; return vel; }
      const t = now() - ride.at;
      if (ride.gone) { vel.x = vel.y = vel.z = 0; return vel; } // at its foot, where the save has them
      if (ride.up) {
        const k = Math.min(1, t / 1400);
        vel.x = 0; vel.y = RISES * k * k; vel.z = DRIFTS * k;
        return vel;
      }
      const over = p.y - EYE_HEIGHT_M - (getState().getMobFloor?.(p.x, p.z, p.y) ?? surfaceBlockAt(p.x, p.z).groundY);
      if (over < LANDS_M || t > DOWN_MOST_MS) { ride = null; sound('riftLand', [p.x, p.y, p.z], 1.1, 40); return null; }
      vel.x = 0; vel.y = -Math.min(SINKS, 1.6 + over * 0.45); vel.z = 0;
      return vel;
    },
    /** Four times a second. */
    tick() {
      if (hangs !== null && sees()) {
        hangs = Math.min(hangs, now());
        if (now() - hangs > (landLaid() && farWoods.stand ? SETTLES_MS : LAYS_MS)) { hangs = null; clears = now(); film(firstSight(me(), story.away as Land), true); }
      }
      if (ride?.up) {
        if (!ride.gone) { if (now() - ride.at > RIDE_MS) goes(ride); } else if (now() - ride.gone > STAYS_MS) sinks(ride.law);
        return;
      }
      if (story.away && came && !ride && !told) { told = true; welcomes(); return; }
      if (!story.away && !told && !been().length && near(TOLD_M)) { told = true; getState().addNotification?.('lawland.heard', 'quest', { holds: () => !story.away }); }
    },
    reset() { ride = null; turned = 0; told = false; hangs = null; },
  };
}
