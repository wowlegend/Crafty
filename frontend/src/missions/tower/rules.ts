// rules.ts — the Upside-Down Tower's story as a record, pure, as missions/bell/rules.js is: every event may come at any time,
// and sets what it proves. A hatch once freed stays free, so no turn of the tower can shut the way back.
//
// The record: { heard, seen, turned, library, stone, works, hall, keeper, done, turns, from }. `turned` once the tower has
// been turned at all; `library` and `works` once their hatches are free; `stone` the places of the works' stone along its two
// rails. `turns` counts the turns and `from` is the copy the last one turned: each browser moves its own player by them.
import { RAIL, type Copy } from './plan.ts';
import type { Line } from '../../i18n/i18n.ts';

const FLAGS = ['heard', 'seen', 'turned', 'library', 'works', 'hall', 'keeper', 'done'] as const;
type Flag = typeof FLAGS[number];
export type TowerStory = Readonly<Record<Flag, boolean> & { stone: { readonly ix: number; readonly iz: number }; turns: number; from: Copy }>;

export const FRESH: TowerStory = Object.freeze({
  ...Object.fromEntries(FLAGS.map((f) => [f, false])) as Record<Flag, false>,
  stone: Object.freeze({ ix: 0, iz: 0 }), turns: 0, from: 'up',
});

const placeOn = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= RAIL.steps ? v as number : 0);
/** The stone stands where both rails could have brought it: along the first, or past its end along the second. */
const onRails = (ix: number, iz: number) => iz === 0 || ix === RAIL.steps;
export const stoneHome = (s: TowerStory) => s.stone.ix === RAIL.steps && s.stone.iz === RAIL.steps;

/** A story from a save or a friend: anything may stand in it. */
export function sanitize(raw: { readonly [K in keyof TowerStory]?: unknown } | null | undefined): TowerStory {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...FRESH };
  const s = {} as { -readonly [K in keyof TowerStory]: TowerStory[K] };
  for (const f of FLAGS) s[f] = raw[f] === true;
  const stone = (raw.stone ?? {}) as { ix?: unknown; iz?: unknown };
  const ix = placeOn(stone.ix), iz = placeOn(stone.iz);
  s.stone = onRails(ix, iz) ? { ix, iz } : { ix, iz: 0 };
  s.turns = Number.isInteger(raw.turns) && (raw.turns as number) > 0 ? raw.turns as number : 0;
  s.from = raw.from === 'down' ? 'down' : 'up';
  if (s.done) s.keeper = true;
  if (s.keeper) { s.works = true; s.hall = true; }
  if (s.works) s.library = true;
  if (s.library || s.turns) s.turned = true;
  if (s.turned) s.seen = true;
  return s;
}

const set = (s: TowerStory, flag: Flag): TowerStory => (s[flag] ? s : { ...s, [flag]: true });

/** `push` is +1 or -1 along the rail of the copy the pusher stands in: { copy, by }. */
export function step(s: TowerStory, event: string, arg?: unknown): TowerStory {
  switch (event) {
    case 'heard': case 'seen': case 'hall': case 'keeper': return set(s, event);
    case 'library': return set(s, 'library');
    case 'works': return s.works ? s : { ...s, works: true, library: true };
    case 'turn': return arg === 'up' || arg === 'down' ? { ...s, seen: true, turned: true, turns: s.turns + 1, from: arg } : s;
    case 'push': {
      const { copy, by } = (arg ?? {}) as { copy?: unknown; by?: unknown };
      if (by !== 1 && by !== -1) return s;
      const ix = s.stone.ix + (copy === 'down' ? by : 0), iz = s.stone.iz + (copy === 'up' ? by : 0);
      // Each rail lies on its own face: along x with the stone at the start of the other, along z at the end of it.
      if (copy === 'down' ? s.stone.iz !== 0 : copy !== 'up' || s.stone.ix !== RAIL.steps) return s;
      return placeOn(ix) === ix && placeOn(iz) === iz ? { ...s, stone: { ix, iz } } : s;
    }
    case 'treasure': return s.keeper ? set(s, 'done') : s;
    default: return s;
  }
}

/** The next step's line key by the room the player is in, or null once the mission is done. */
export function objective(s: TowerStory, room: string | null, copy: Copy): Line | null {
  if (s.done) return null;
  if (!s.seen) return 'mission.tower.go.find';
  if (s.keeper) return copy === 'down' ? 'mission.tower.go.treasure' : 'mission.tower.go.turnback';
  if (!s.turned || (room === 'attic' && copy === 'up')) return 'mission.tower.go.turn';
  if (room === 'attic') return 'mission.tower.go.drop';
  if (room === 'library') {
    if (!s.library) return 'mission.tower.go.plate';
    return copy === 'up' ? 'mission.tower.go.turnback' : 'mission.tower.go.hatch';
  }
  if (room === 'works') {
    if (!s.works) {
      if (stoneHome(s)) return copy === 'up' ? 'mission.tower.go.stone3' : null;
      // Each rail is on its own face: the stone is hit where it lies on the one it is to follow.
      const first = s.stone.ix < RAIL.steps;
      return first === (copy === 'down') ? 'mission.tower.go.stone' : first ? 'mission.tower.go.turnback' : 'mission.tower.go.stone2';
    }
    return copy === 'up' ? 'mission.tower.go.turnback' : 'mission.tower.go.hall';
  }
  return room === 'hall' ? 'mission.tower.go.keeper' : 'mission.tower.go.back';
}
