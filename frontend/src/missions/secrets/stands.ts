// stands.ts: the seven stands behind the great ring at home, one for each kind of statue in the land. An empty one gives a hint
// at where its statue is; once a statue's secret is out, a small one like it comes up on its stand, the next time a player is home to see
// it. All seven together watch over everyone in the world: once a day the blow that would fell a player does not.
//
// Which have come is the world's, in the missions' records' `stands`. The rescue is each player's own, and a new one comes with the dawn.
import { act, onAct } from '../../net/role.ts';
import { me } from '../../net/players.ts';
import { HOME_RING } from '../../world/hubLayout.ts';
import { surfaceBlockAt } from '../../world/climate.ts';
import { blockingSurfaceUp } from '../../input/inputLive.ts';
import type { GameState } from '../../store/gameState.ts';
import type { MissionDeps } from '../types.ts';
import type { Line } from '../../i18n/i18n.ts';
import type { Flat, Point } from '../../types/place.ts';
import { busy, film } from '../shot.ts';
import { OPEN, foundOf, type Shared } from './kind.ts';
import { statueAt } from './statues.ts';

/** From one side of the arc to the other, the knight in its middle. */
export const SEVEN = Object.freeze(['gate', 'owl', 'king', 'guardian', 'head', 'spirit', 'skull'] as const);
export type Small = typeof SEVEN[number];
/** The arc behind the ring, metres from its middle, inside the ground world/ringSpot.ts keeps clear of what a player built; and a
 *  stand's own measures. */
export const ARC = Object.freeze({ r: 8.85, step: 0.385 }), STAND = Object.freeze({ r: 0.62, h: 0.62 });
/** One coming up, ms, and the time between one's start and the next's. */
export const COME = Object.freeze({ rise: 1900, gold: 1300, over: 3600, each: 800 });
const HOME_M = 30, NEAR_M = 2.2;
/** How much of a player's health the seven leave them with, and how long nothing touches them after, ms (the store's 5 s stamp). */
const LEFT = 0.5, SAFE_MS = 2500;

/** Where the stand `i` is, the way it looks, and the ground under it. */
export function standAt(i: number): Point & { yaw: number } {
  const a = Math.PI + (i - 3) * ARC.step + HOME_RING.yaw, x = HOME_RING.x + Math.sin(a) * ARC.r, z = HOME_RING.z + Math.cos(a) * ARC.r;
  return { x, y: surfaceBlockAt(x, z).groundY + 0.5, z, yaw: a + Math.PI };
}

export function makeStands({ getState, setState, now }: Pick<MissionDeps<GameState>, 'getState' | 'setState' | 'now'>, { say, sound }: Pick<Shared, 'say' | 'sound'>) {
  let came: { at: number; ids: Small[] } | null = null, since: number | null = null;
  let laid = '', at: ReturnType<typeof standAt>[] = [];

  const missions = () => getState().missions ?? {};
  const up = (id: Small) => (missions().stands as Record<string, unknown> | undefined)?.[id] === true;
  const all = () => SEVEN.every(up);
  const places = () => { const key = `${HOME_RING.x},${HOME_RING.y},${HOME_RING.z}`; if (key !== laid) { laid = key; at = SEVEN.map((_, i) => standAt(i)); } return at; };
  /** The kinds whose secret is out somewhere in this world. */
  const out = () => {
    const record = (missions().secrets ?? {}) as Record<string, unknown>, kinds = new Set<string | undefined>();
    for (const key of Object.keys(record)) if (foundOf(record[key]) >= OPEN) kinds.add(statueAt(key)?.kind);
    return SEVEN.filter((id) => kinds.has(id));
  };
  let waits: Small[] = [], asked = true;
  const day = () => { const { nightCount = 0, isDay } = getState(); return isDay === false ? nightCount - 1 : nightCount; };
  const home = () => { const p = me(); return Math.hypot(p.x - HOME_RING.x, p.z - HOME_RING.z) < HOME_M && Math.abs(p.y - HOME_RING.y) < 12; };
  // In a new player's first fight a notice waits its turn (ui/notifications.ts), so a hint would come with nothing to say it of.
  const nearest = () => { const p = me(), i = home() && !getState().coach ? places().findIndex((s) => Math.hypot(p.x - s.x, p.z - s.z) < NEAR_M && Math.abs(p.y - s.y) < 3) : -1; return i < 0 ? null : SEVEN[i]; };

  onAct('missions.stands', () => {
    const ids = out().filter((id) => !up(id));
    if (ids.length) setState({ missions: { ...missions(), stands: { ...missions().stands, ...Object.fromEntries(ids.map((id) => [id, true])) } } });
  });

  /** They come up one after another, filmed from inside the arc. */
  const show = (ids: Small[]) => {
    came = { at: now(), ids };
    const n = SEVEN.filter(up).length, ms = COME.over + (ids.length - 1) * COME.each, first = places()[SEVEN.indexOf(ids[0])], last = places()[SEVEN.indexOf(ids[ids.length - 1])], back = places()[3];
    const from = (s: Flat, far: number, up: number, aside: number): Point => {
      const dx = HOME_RING.x - s.x, dz = HOME_RING.z - s.z, d = Math.hypot(dx, dz) || 1;
      return { x: s.x + (dx / d) * far - (dz / d) * aside, y: HOME_RING.y + up, z: s.z + (dz / d) * far + (dx / d) * aside };
    };
    const look = (s: Point): Point => ({ x: s.x, y: s.y + 1.25, z: s.z }), title = `stands.${n as 1 | 2 | 3 | 4 | 5 | 6 | 7}` as const;
    film([
      { from: from(first, 3.8, 2.7, 1.2), to: from(last, 3.3, 1.9, -0.4), look: look(first), lookTo: look(last), ms, title },
      // The last of them: all seven, from over the ring's foot, as they wake.
      ...(n === SEVEN.length ? [{ from: from(back, 7.6, 3.4, -1.2), to: from(back, 8.6, 4.2, 1.2), look: look(back), ms: 4200, title: 'stands.watch' as const }] : []),
    ]);
    sound('stoneRoll', { ...first, y: first.y + 1 }, 0.8, 60);
    if (n === SEVEN.length) say('stands.gift');
  };

  return {
    up, all, places,
    /** How long ago one began to come up, ms: Infinity for one that stood before, -1 for an empty stand. */
    age: (id: Small) => { const i = came?.ids.indexOf(id) ?? -1; return i >= 0 ? now() - came!.at - i * COME.each : up(id) ? Infinity : -1; },
    /** Whether the seven would hold this player up today. */
    ready: () => all() && getState().sevenHeld !== day(),
    offer(): Line | null { const id = nearest(); return id && (up(id) ? `act.stand.${id}` : 'act.stand'); },
    use() {
      const id = nearest();
      if (!id) return false;
      say(up(id) ? `stands.${id}` : `stands.${id}.hint`);
      if (all()) say(getState().sevenHeld === day() ? 'stands.rest' : 'stands.ready');
      return true;
    },
    /** The blow that would fell this player: once a day the seven take it. */
    catches() {
      if (!all() || getState().sevenHeld === day()) return false;
      setState({ sevenHeld: day(), playerHealth: Math.max(1, Math.round((getState().maxHealth || 100) * LEFT)), _spawnTime: Date.now() - (5000 - SAFE_MS) });
      say('stands.held');
      sound('riftRise', me(), 0.8, 40);
      return true;
    },
    /** A creature walks round them: Infinity on one, null elsewhere. */
    stepsAt: (x: number, z: number) => (Math.hypot(x - HOME_RING.x, z - HOME_RING.z) < ARC.r + 1 && places().some((s) => Math.hypot(x - s.x, z - s.z) < STAND.r + 0.1) ? Infinity : null),
    tick() {
      const s = getState();
      if (asked) { asked = false; waits = out().filter((id) => !up(id)); }
      if (!waits.length || !home() || busy(s) || s.missionShot || s.journey || s.resumeSpawn || s.siege || blockingSurfaceUp(s) || s.isAlive === false) { since = null; return; }
      since ??= now();
      if (now() - since < 1400) return;
      since = null;
      act('missions.stands', {});
    },
    /** The missions' records moved, here or on the leader; `before` is what they were. */
    changed(before: GameState['missions'] | undefined) {
      asked = true;
      const was = before?.stands as Record<string, unknown> | undefined, ids = SEVEN.filter((id) => up(id) && was?.[id] !== true && !came?.ids.includes(id));
      if (ids.length && home() && !busy(getState()) && !getState().missionShot && getState().isAlive !== false) show(ids);
    },
    reset() { came = null; since = null; asked = true; laid = ''; },
  };
}
export type Stands = ReturnType<typeof makeStands>;
