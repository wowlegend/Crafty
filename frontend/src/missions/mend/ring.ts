// ring.ts: the great broken ring before the Hearth. A piece of it rises and joins for each part of the story that is done, the
// next time the player is home to see it, once whatever came for the fire that night is beaten; the giant's treasure closes it, and
// with that the story is told: the ending comes as its film ends.
// Before it lie five stones with the same signs: Talk on one whose mission is done goes there, and Talk by a mended place comes home.
//
// Which pieces have joined is the world's, in the missions' records' `mend`, as `ring`. Going somewhere is each player's own.
import { GameMethods } from '../../GameMethods.ts';
import { act, leadsWorld, onAct } from '../../net/role.ts';
import { me } from '../../net/players.ts';
import { lightRunsHome } from '../../game/fireOut.ts';
import { STORY, stepDone } from '../../game/story.ts';
import { SHRINE_RISE_M, shrinePoint } from '../../game/frontier.ts';
import { surfaceBlockAt } from '../../world/climate.ts';
import { HOME_RING } from '../../world/hubLayout.ts';
import { wayToCrown } from '../../world/crown.ts';
import { blockingSurfaceUp } from '../../input/inputLive.ts';
import type { GameState } from '../../store/gameState.ts';
import type { MissionDeps } from '../types.ts';
import type { Line } from '../../i18n/i18n.ts';
import { busy, film } from '../shot.ts';
import { clearRound, type Mend } from './mend.ts';
import { MIDDLE, PARTS, STEPS, wayAt, type Part } from './ringShapes.ts';
import { stepHeight } from './shards.ts';
import { riding } from '../../pets/ride.ts';
import { type Point } from '../../types/place.ts';

/** The five with a stone before the ring; the giant's place needs none. */
type Stone = Exclude<Part, 'giant'>;
/** From the ring's own frame, +z its front, to the world. */
export const byRing = (x: number, y: number, z: number): Point => { const c = Math.cos(HOME_RING.yaw), s = Math.sin(HOME_RING.yaw); return { x: HOME_RING.x + c * x + s * z, y: HOME_RING.y + y, z: HOME_RING.z - s * x + c * z }; };
/** A piece's joining, ms from its own start; `each` between one's and the next's. */
export const JOIN = Object.freeze({ rise: 1700, gold: 1400, full: 3000, each: 1100, over: 4800 });

/** How long the film stays on the mountain: a piece takes five seconds to come home, and has begun before; then its dust, and its thunder. */
const CROWN_MS = 6600;
const HOME_M = 32, NEAR_M = 1.2, SEAL_M = 5.2, LEAVE_MS = 420;

export function makeRing({ getState, setState, now, mobs, remove }: MissionDeps<GameState>, mend: Mend) {
  let began: { at: number; ids: Part[] } | null = null;
  let since: number | null = null;
  let leaving: { x: number; y: number; z: number; yaw: number } | null = null;
  let closes = false; // this browser's film of the last piece runs, and the ending comes after it
  let missed = false; // it closed in a friend's world while they were away or fought: the ending waits here until they are home
  let onWhole: (() => void) | null = null;

  const missions = () => getState().missions ?? {};
  const joined = () => (missions().mend?.ring ?? {}) as Record<string, unknown>;
  const done = (id: Part) => missions()[id]?.done === true;
  const waits = () => PARTS.filter((id) => done(id) && joined()[id] !== true);
  /** From the world to the ring's own frame, +z its front, and back. */
  const local = (x: number, z: number) => { const c = Math.cos(HOME_RING.yaw), s = Math.sin(HOME_RING.yaw), dx = x - HOME_RING.x, dz = z - HOME_RING.z; return { x: c * dx - s * dz, z: s * dx + c * dz }; };
  const p = () => ({ ...local(me().x, me().z), y: me().y - HOME_RING.y });
  const home = () => { const q = p(); return Math.hypot(q.x, q.z) < HOME_M && Math.abs(q.y) < 12; };

  onAct('missions.ring', (args) => {
    const id = args?.id as Part;
    if (!PARTS.includes(id) || !done(id) || joined()[id] === true) return;
    setState({ missions: { ...missions(), mend: { ...missions().mend, ring: { ...joined(), [id]: true } } } });
    clearRound(HOME_RING, mobs, remove);
  });

  /** The whole of the story is behind them, and every piece stands: what is left of it is the ending, which a world owes until it is answered. */
  const told = () => STORY.every((id) => stepDone(getState(), id)) && PARTS.every((id) => joined()[id] === true || began?.ids.includes(id));
  const owes = () => (missions().giant as { owed?: unknown } | undefined)?.owed === true;

  const show = (ids: Part[]) => {
    began = { at: now(), ids };
    closes = told();
    const ms = JOIN.over + (ids.length - 1) * JOIN.each, n = PARTS.filter((id) => done(id)).length, mid = byRing(0, MIDDLE, 0), far = wayToCrown(Math.max(0, n - 1)).map((v) => v * 60) as [number, number, number];
    film([
      // From inside the village's banners, its flower beds and its fire (world/hubDressing.js).
      { from: byRing(-5.8, 1.3, 7.4), to: byRing(-2.8, 1.9, 8.6), look: byRing(0, 1.8, 0), lookTo: mid, ms: ms * 0.5 },
      { from: byRing(2.6, 2, 9.2), to: byRing(0.8, 2.9, 10.2), look: mid, lookTo: byRing(0, MIDDLE + 0.3, 0), ms: ms * 0.5, title: `ring.${n as 1 | 2 | 3 | 4 | 5 | 6}` },
      // And over it, where the same piece of the great mountain comes home (world/crownFall.ts).
      { from: byRing(0.8, 2.9, 10.2), to: byRing(0.2, 3.7, 11.4), look: byRing(0, MIDDLE + 0.3, 0), lookTo: { x: HOME_RING.x + far[0], y: HOME_RING.y + 3.3 + far[1], z: HOME_RING.z + far[2] }, ms: CROWN_MS },
    ]);
    getState().playSpatialSound?.('stoneRoll', [mid.x, mid.y, mid.z], 0.6, 80);
  };

  /** Where Talk would take the player from here: a part's place, or 'home'. */
  const way = (): Stone | 'home' | null => {
    if (getState().missionShot || getState().journey || getState().lightCarried || riding()) return null; // Talk gets a rider down, and a light in hand is walked home
    if (home()) {
      const q = p(), i = PARTS.findIndex((_, k) => { if (k > 4) return false; const w = wayAt(k); return Math.hypot(q.x - w.x, q.z - w.z) < NEAR_M && q.y < 4; });
      return i >= 0 && done(PARTS[i]) && mend.places().some((k) => k.id === PARTS[i]) ? PARTS[i] as Stone : null;
    }
    const m = me();
    return mend.places().some((at) => done(at.id as Part) && Math.hypot(m.x - at.x, m.z - at.z) < SEAL_M && Math.abs(m.y - at.y) < 5) && lightRunsHome(getState()) ? 'home' : null;
  };

  return {
    way,
    /** Standing on a stone that leads away, which nobody does by chance: it comes before the pup at their heels. */
    onWay: () => { const to = way(); return to !== null && to !== 'home'; },
    stepsAt(x: number, z: number) {
      if (Math.hypot(x - HOME_RING.x, z - HOME_RING.z) > STEPS.ends[0]) return null;
      const at = local(x, z), dx = Math.abs(at.x), dz = at.z, r = Math.hypot(dx, dz);
      // Through the ring there is a way, and beside it the two pieces that stand in the steps.
      return Math.abs(dz) < 0.7 && dx > 1.7 && dx < 3.8 ? Infinity : HOME_RING.y + stepHeight(r, STEPS.ends, STEPS.rise);
    },
    age: (id: Part) => { const i = began?.ids.indexOf(id) ?? -1; return i >= 0 ? now() - began!.at - i * JOIN.each : joined()[id] === true ? Infinity : -1; },
    done,
    offer(): Line | null { const to = way(); return to && `act.go.${to}`; },
    use() {
      const to = way();
      if (!to) return false;
      return this.go(to);
    },
    /** Off to a place with the old light in it: home, a mended place, or a lit shrine by its key. */
    go(to: string) {
      const shrine = shrinePoint(to);
      if (to === 'home') { const at = byRing(0, 1.2, 9); leaving = { ...at, yaw: HOME_RING.yaw }; } else if (shrine) {
        const { x } = shrine, z = shrine.z + SHRINE_RISE_M;
        leaving = { x, y: surfaceBlockAt(x, z).groundY + 1.2, z, yaw: 0 };
      } else {
        const at = mend.front(to);
        if (!at) return false;
        leaving = at;
      }
      if (getState().beastFormActive) getState().exitBeastForm(); // the landing fits a person
      GameMethods.powers?.rest();
      setState({ journey: { to: to === 'home' ? 'go.home' : shrine ? 'go.shrine' : `mission.${to as Stone}.title`, at: now() } });
      getState().playSpatialSound?.('riftRise', [me().x, me().y, me().z], 1.3, 20);
      return true;
    },
    tick() {
      const s = getState(), j = s.journey;
      if (j && s.isAlive === false) { leaving = null; setState({ journey: null }); return; }
      if (j && leaving && now() - j.at > LEAVE_MS) {
        const { yaw, ...at } = leaving;
        leaving = null;
        // The load's own way to stand a player somewhere far off: held there until its ground has come (player/place.ts).
        setState({ resumeSpawn: at });
        s.gameCamera?.rotation.set(0, yaw, 0, 'YXZ');
      } else if (j && !leaving && !s.resumeSpawn) setState({ journey: null });
      const ids = waits(), ends = !ids.length && !s.endingPending && told() && (closes || missed || (leadsWorld() && owes())) && !s.atTitle && s.gameStarted !== false;
      // Its film is over; or the page was shut on it, and they are home again.
      if (ends && closes && !s.missionShot && now() - began!.at > 1500 && s.isAlive !== false && onWhole) { closes = missed = false; onWhole(); return; }
      if (!(ids.length || ends) || !home() || busy(s) || s.missionShot || j || s.resumeSpawn || (s.siege && !s.siege.broken) || blockingSurfaceUp(s) || s.isAlive === false || me().away) { since = null; return; }
      since ??= now();
      if (now() - since < 1100) return;
      if (ends) { if (!closes && onWhole) { missed = false; onWhole(); } since = null; return; }
      show(ids);
      for (const id of ids) act('missions.ring', { id });
    },
    /** The record moved: a friend's screen shows what the leader's began. */
    changed(before: { ring?: Record<string, unknown> } | undefined) {
      const ids = PARTS.filter((id) => joined()[id] === true && before?.ring?.[id] !== true && !began?.ids.includes(id));
      if (ids.length && home() && !busy(getState()) && !getState().missionShot && getState().isAlive !== false) show(ids);
      else if (ids.length && told() && owes()) missed = true; // owed: whoever joins a world that was finished long ago has missed nothing
    },
    /** What shows the ending (RingView.tsx). */
    onWhole(show: (() => void) | null) { onWhole = show; },
    reset() { began = null; since = null; leaving = null; closes = missed = false; if (getState().journey) setState({ journey: null }); },
  };
}
export type HomeRing = ReturnType<typeof makeRing>;
