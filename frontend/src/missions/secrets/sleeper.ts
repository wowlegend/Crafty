// sleeper.ts: the great head that fell asleep. Its breath goes up from its mouth as a wind a kite can ride, and its dreams
// hang in it: five small lights, one above another round the column. Catch all five in one flight and it talks in its sleep.
// Touch the ground and they drift back. The wind stays after: a place to take off from.
import { GameMethods } from '../../GameMethods.ts';
import { me } from '../../net/players.ts';
import { travelPose } from '../../travel/travel.ts';
import { hasPower } from '../../travel/powers.ts';
import { worldNow } from '../../game/worldClock.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import type { Point } from '../../types/place.ts';
import { fromStatue, OPEN, type Kind, type Shared } from './kind.ts';
import type { Statue } from './statues.ts';

/** Its mouth, and the middle of the air it breathes, in the statue's frame: metres right, up, front. */
export const MOUTH = Object.freeze({ x: 4, up: 3, z: -4 });
export const AIR = Object.freeze({ x: 6, z: 9, r: 15, top: 38, climb: 6.4, breath: 7000 });
/** The dreams: how many, how far from the air's middle, how high the first and how far apart, how near is caught. */
export const DREAMS = Object.freeze({ n: 5, r: 8, up: 8, apart: 4, turn: 1.25, catch: 5 });
const HEAR_M = 24, SNORE_M = 45, DOWN_MS = 1200;

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
/** How hard it breathes out at `now`, 0 to 1: out for half its breath, and never quite still, so a kite is never dropped. */
export const breathAt = (now: number) => Math.max(0, Math.sin((now / AIR.breath) * Math.PI * 2));
/** How fast the air rises at `p`, m/s. */
export function airAt(s: Statue, p: Point, now: number): number {
  const c = fromStatue(s, AIR), d = Math.hypot(p.x - c.x, p.z - c.z), h = p.y - s.y;
  if (d >= AIR.r || h > AIR.top || h < -4) return 0;
  return AIR.climb * (0.72 + 0.28 * breathAt(now)) * smooth((AIR.r - d) / 4) * smooth((AIR.top - h) / 12);
}
/** Where dream `i` hangs, in the world. */
export function dreamAt(s: Statue, i: number): Point {
  const a = i * DREAMS.turn, p = fromStatue(s, { x: AIR.x + Math.sin(a) * DREAMS.r, z: AIR.z + Math.cos(a) * DREAMS.r });
  return { ...p, y: s.y + DREAMS.up + i * DREAMS.apart };
}
/** How near the way from `a` to `b` comes to `p`. */
function passes(p: Point, a: Point, b: Point) {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, k = Math.min(1, Math.max(0, ((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / (x * x + y * y + z * z || 1)));
  return Math.hypot(a.x + x * k - p.x, a.y + y * k - p.y, a.z + z * k - p.z);
}

/** How near its dreams are caught, and seen caught. */
const DREAM_M = 60;
export function makeSleeper({ found, ask, last, away, sees, say, sound, once, later }: Shared) {
  const flights = new Map<string, { caught: Set<number>; was: Point | null }>(); // through each one's dreams: two may stand in reach
  let flew = -1e9, snored = -1;
  const run: Kind = {
    kind: 'head',
    prizeIn: 2600,
    prize: { rune: 'secret.head.rune', coins: 'secret.head.coins' },
    tick(s, d) {
      const now = worldNow(), p = me(), mouth = { ...fromStatue(s, MOUTH), y: s.y + MOUTH.up }, breath = Math.floor(now / AIR.breath);
      if (d < SNORE_M && breath !== snored) { snored = breath; sound('stoneSnore', mouth, 1, 45); }
      if (found(s.key) >= OPEN) return;
      if (d < HEAR_M && once(`${s.key} heard`)) say(hasPower('glider') ? 'secret.head.breath' : 'secret.head.kite');
      if (d > SNORE_M + 20) { flights.delete(s.key); return; }
      const flying = travelPose.mode === 'glide' || GameMethods.powers?.body() === 'dragon';
      if (flying) flew = now;
      let flight = flights.get(s.key);
      if (!flight) flights.set(s.key, flight = { caught: new Set(), was: null });
      const { caught } = flight, from = flight.was ?? p, was = flight.was = { x: p.x, y: p.y, z: p.z };
      if (flying) {
        for (let i = 0; i < DREAMS.n; i++) {
          const at = dreamAt(s, i);
          if (caught.has(i) || passes(at, from, was) > DREAMS.catch) continue;
          caught.add(i);
          sound('rune', at, 0.8 + 0.14 * caught.size, 60);
        }
        if (caught.size === DREAMS.n) ask(s, 'dream');
      } else if (caught.size && now - flew > DOWN_MS) { caught.clear(); say('secret.head.fade'); }
    },
    changed(s, n, here) {
      if (n < OPEN) return;
      flights.delete(s.key);
      if (!here) return;
      later(700, () => {
        sound('stoneVoice', { ...fromStatue(s, MOUTH), y: s.y + MOUTH.up }, 0.78, 60);
        if (sees(s, DREAM_M)) useGameStore.setState({ missionCard: { id: 'secret.head.won', at: worldNow() } });
      });
    },
    asked: (s, n, by, what) => (n < OPEN && what === 'dream' && away(by, s) < DREAM_M ? last('head') : null),
  };
  return { ...run, caught: (key: string, i: number) => !!flights.get(key)?.caught.has(i) };
}
