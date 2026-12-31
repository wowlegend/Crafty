// feast.ts: the nights on which the village lights fireworks: New Year's Eve and New Year's Day, and the first two nights of the Lunar New Year, by the
// calendar of whoever plays; and in any world the night after its first ten, and every tenth from there. Which shell goes up when follows from the night's
// number alone, so friends see one show. Pure: render/Feast.tsx draws it and lets it be heard.
import { hash01 } from '../game/grassVariation.ts';
import { GAME_UNITS_PER_SECOND, HALF_CYCLE_UNITS, CYCLE_UNITS } from '../game/dayNight.ts';

/** The Lunar New Year's first day, by year. */
const LUNAR: Readonly<Record<number, readonly [month: number, day: number]>> = { 2027: [2, 6], 2028: [1, 26], 2029: [2, 13], 2030: [2, 3], 2031: [1, 23], 2032: [2, 11], 2033: [1, 31], 2034: [2, 19], 2035: [2, 8], 2036: [1, 28] };
export type Feast = 'newYear' | 'lunar' | 'tenth';

/** `?feast` on the page's address makes every night one. */
const forced = () => typeof location !== 'undefined' && /[?&]feast\b/.test(location.search ?? '');

/** The feast that night `night` of a world is, on this day; null on most. */
export function feastOn(night: number, today: Date): Feast | null {
  const m = today.getMonth() + 1, d = today.getDate(), lunar = LUNAR[today.getFullYear()];
  if ((m === 12 && d === 31) || (m === 1 && d === 1) || forced()) return 'newYear';
  if (lunar) { const days = Math.round((Date.UTC(today.getFullYear(), m - 1, d) - Date.UTC(today.getFullYear(), lunar[0] - 1, lunar[1])) / 864e5); if (days === -1 || days === 0) return 'lunar'; }
  return night > 10 && night % 10 === 1 ? 'tenth' : null;
}

/** Seconds since the night fell at `gameTime`, below nought by day. */
export const intoNight = (gameTime: number) => (((gameTime % CYCLE_UNITS) + CYCLE_UNITS) % CYCLE_UNITS - HALF_CYCLE_UNITS) / GAME_UNITS_PER_SECOND;

export const KINDS = ['peony', 'willow', 'ring', 'crackle', 'palm', 'heart'] as const;
export interface Shell {
  /** When it leaves the ground, seconds into the night, and how long it climbs. */ at: number; climbs: number;
  /** Where it leaves from, metres from the Hearth, and how high over the Hearth it bursts. */ x: number; z: number; high: number;
  kind: number; /** Its two colours, 0 to 5 (render/feastLook.ts). */ hues: readonly [number, number]; /** How wide it opens, metres. */ wide: number; turn: number;
}
/** The show: when its first shell goes up and when its last has gone out, and when the great end of it begins, seconds into the night. */
export const SHOW = { from: 9, until: 128, finale: 98 } as const;
/** The longest a burst burns, seconds. */
export const BURNS_S = 4.6;
/** Where they are lit: beyond the Hearth from the way a player comes to it, three places side by side. */
const LIT = [[-34, -88], [4, -102], [40, -84]] as const;

/** Night `night`'s shells, in the order they go up. */
export function shellsOf(night: number): Shell[] {
  const all: Shell[] = [];
  let n = 0;
  const roll = (k: number) => hash01(night * 31 + 7, n, k);
  const put = (at: number, kind: number, more: { wide?: number; high?: number; from?: number; hue?: number } = {}) => {
    const from = LIT[more.from ?? Math.floor(roll(1) * 3)]!, wide = more.wide ?? 27 + roll(2) * 18, first = more.hue ?? Math.floor(roll(6) * 6);
    all.push({ at, climbs: 1.9 + roll(3) * 0.5, x: from[0] + (roll(4) - 0.5) * 16, z: from[1] + (roll(5) - 0.5) * 12, high: more.high ?? 58 + roll(7) * 34, kind, hues: [first, (first + 1 + Math.floor(roll(8) * 4)) % 6], wide, turn: roll(9) * 6.283 });
    n++;
  };
  // One by one at first, then in pairs and threes with a breath between, and at the end all of it.
  for (let t = SHOW.from; t < 42; t += 2.6 + roll(20) * 1.6) put(t, Math.floor(roll(21) * 5));
  put(44, KINDS.indexOf('heart'), { wide: 30, high: 82, from: 1, hue: 0 });
  for (let t = 48; t < 94; t += 3.8 + roll(22) * 1.6) { const kind = Math.floor(roll(23) * 5), many = 2 + (roll(24) > 0.6 ? 1 : 0); for (let k = 0; k < many; k++) put(t + k * 0.28, kind, { from: many === 3 ? k : k * 2 }); }
  for (let t = SHOW.finale; t < 116; t += 0.62) put(t, Math.floor(roll(25) * 5), { high: 48 + roll(26) * 52 });
  for (let k = 0; k < 3; k++) put(118.5, 1, { from: k, wide: 44, high: 96 });
  return all;
}

/** How long what still flies takes to go out once the night is over, seconds. */
export const GOES_OUT_S = 9;
/**
 * A feast's own time, in seconds since its night fell. It is taken from the game's clock when the night begins and then goes by itself: that clock stands while a night is
 * held, runs faster in Hold the night and races to the dawn once a night is won, and nothing that flies can do any of these. `night`: which one it is, and whether it is a
 * feast is asked once, as it falls, so no midnight begins or ends one. `over`: seconds since it was won or lost, null while it lasts.
 */
export interface FeastTime { night: number; kind: Feast | null; at: number; over: number | null; into: number }
export const noFeast = (): FeastTime => ({ night: -1, kind: null, at: 0, over: null, into: 0 });
/** Moves `f` on by `dt` seconds of the world. `into`: how many seconds the night has lasted by the game's clock, at the pace that clock goes; `dark`: it is night, and nobody has won or lost it yet. */
export function stepFeast(f: FeastTime, { night, into, dark, today }: { night: number; into: number; dark: boolean; today: () => Date }, dt: number): FeastTime {
  if (dark && into > 0 && f.night !== night) return Object.assign(f, { night, kind: feastOn(night, today()), at: into, over: null, into });
  f.at += dt;
  // Another game, or a night that was slept through: the game's clock has leapt.
  if (dark && Math.abs(into - f.into) > 3) f.at = into;
  f.into = into;
  f.over = dark ? null : (f.over ?? 0) + dt;
  return f.over !== null && f.over >= GOES_OUT_S ? Object.assign(f, noFeast()) : f;
}
