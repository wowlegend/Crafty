// starfall.ts: THE NIGHT THE STARS FALL. On the second night of a world, and every seventh from there, hundreds of shooting stars run out over the land from one
// place in the sky, high over the broken mountain: fine ones all the time, bright ones now and then, and every few seconds one that burns green and leaves its
// way glowing behind it. Each is a share of the sky about that place, its own time and its own reach, worked out where it is seen from the clock alone: no picture,
// no list, nothing for a frame to do, and friends see the same one fall. `?starfall` on the page's address gives every night one.
import { Vector3 } from 'three';
import { If, acos, atan, clamp, dot, exp, floor, fract, max, sin, smoothstep, step, uniform, vec2, vec3 } from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';
import { CYCLE_UNITS, GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { smoothstep as ease } from '../utils/maths.ts';
import { lawHere } from '../world/climate.ts';

const FIRST_NIGHT = 1, EVERY = 7;
const forced = () => typeof location !== 'undefined' && /[?&]starfall\b/.test(location.search ?? '');

/** How thick they fall at `gameTime`, 0 to 1: from an hour after dusk till the first grey. */
export function starfallAt(gameTime: number, always = forced()): number {
  const day = Math.floor(gameTime / CYCLE_UNITS), share = gameTime / CYCLE_UNITS - day;
  if (!(gameTime >= 0) || !(always || (day >= FIRST_NIGHT && (day - FIRST_NIGHT) % EVERY === 0))) return 0;
  return ease(0.57, 0.62, share) * (1 - ease(0.9, 0.95, share));
}

const much = uniform(0), clock = uniform(0);
let falling = false;
/** One frame of it: `clear` 0 to 1 says how much of the sky one sees. Returns whether it has just begun. */
export function starsFall(gameTime: number, clear: number): boolean {
  const law = lawHere(), now = law === 'deep' || law === 'above' ? 0 : starfallAt(gameTime), was = falling; // a sea or a valley hangs before them there (world/law.ts)
  much.value = now * clear;
  clock.value = (gameTime / GAME_UNITS_PER_SECOND) % 4096;
  falling = now > 0.02;
  return falling && !was && now < 0.5;
}

/** Where they come from, and two ways across it. */
const FROM = new Vector3(-0.44, 0.72, -0.64).normalize(), ACROSS = new Vector3(0, 1, 0).cross(FROM).normalize(), UPWARD = FROM.clone().cross(ACROSS);
/** The kinds: how many ways round, how long from one to the next on each, how many of them do come, how wide it is, how bright, how long it runs. */
const KINDS = [[89, 2.6, 0.55, 0.0016, 0.7, 0.55], [47, 3.4, 0.5, 0.0021, 1.5, 0.8], [23, 6.1, 0.5, 0.003, 2.6, 1.2]] as const;
const chance = (a: Float, b: Float | number, k: number) => fract(sin(a.mul(127.1).add(typeof b === 'number' ? b * 311.7 : b.mul(311.7)).add(k * 74.7)).mul(43758.5453)) as unknown as Float;

/** Their light from `dir`; `soft` times as wide, as in water that is never still; never thinner than `px`, a point of the picture as one sees it: under that
 *  they were there and nobody saw them. */
export function starfall(dir: Vec3, px: Float, soft = 1): Vec3 {
  const light = vec3(0).toVar();
  If(much.greaterThan(0.004).and(dir.y.greaterThan(0)), () => {
    const away = acos(clamp(dot(dir, vec3(...FROM.toArray())), -1, 1)).toVar(), round = (atan(dot(dir, vec3(...ACROSS.toArray())), dot(dir, vec3(...UPWARD.toArray()))) as unknown as Float).div(Math.PI * 2).add(0.5).toVar(), aside = sin(away).toVar();
    for (const [i, [ways, wait, share, wide, bright, runs]] of KINDS.entries()) {
      const at = round.mul(ways).add(i * 0.37).toVar(), way = floor(at).toVar(), t = clock.div(wait).add(chance(way, 0, i + 1)).toVar(), turn = floor(t).mod(977).toVar(), s = fract(t).mul(wait / runs).toVar();
      const lot = vec2(chance(way, turn, i + 11), chance(way, turn, i + 23)).toVar(), comes = step(chance(way, turn, i + 37), much.mul(share));
      If(comes.greaterThan(0.5).and(s.lessThan(i === 2 ? 4 : 1.3)), () => {
        // The nearer to where they come from, the more it runs at one's eye and the shorter it looks.
        const from = lot.x.mul(1.3).add(0.1).toVar(), long = from.mul(0.55).add(0.16).mul(lot.y.mul(0.8).add(0.6)).toVar(), head = from.add(long.mul(s.min(1))).toVar(), behind = head.sub(away).toVar();
        const side = fract(at).sub(0.5).add(lot.y.sub(0.5).mul(0.7)).mul(aside.mul(Math.PI * 2 / ways)).toVar();
        const tail = smoothstep(long.mul(0.7), 0, behind).mul(smoothstep(-0.0025 * soft, 0.001, behind)).toVar(), w = tail.mul(0.7).add(0.3).mul(max(px.mul(1.3), wide * soft));
        const burns = smoothstep(0, 0.25, s).mul(smoothstep(1.25, 0.85, s)).mul(s.mul(0.7).add(0.5));
        const seen = exp(side.mul(side).div(w.mul(w)).negate()).mul(tail.mul(tail)).mul(burns).mul(bright / soft).toVar();
        light.addAssign((i === 2 ? vec3(0.62, 1.12, 1.02) : vec3(0.8, 0.95, 1.2)).mul(seen));
        // The brightest burns green about its head and its way glows on, wider and fainter.
        if (i === 2) {
          light.addAssign(vec3(0.3, 1.2, 0.8).mul(exp(side.mul(side).add(behind.mul(behind)).div(-0.00009 * soft)).mul(burns).mul(1.1 / soft)));
          const way2 = smoothstep(from, from.add(long.mul(0.3)), away).mul(smoothstep(from.add(long), from.add(long.mul(0.8)), away)).mul(step(away, head)), w2 = s.mul(0.0011).add(0.0014).mul(soft);
          light.addAssign(vec3(0.42, 0.75, 1.05).mul(exp(side.mul(side).div(w2.mul(w2)).negate())).mul(way2).mul(exp(max(s.sub(0.4), 0).mul(-1.1))).mul(smoothstep(4, 3, s)).mul(0.45 / soft));
        }
      });
    }
    light.mulAssign(smoothstep(0.01, 0.12, dir.y));
  });
  return light as unknown as Vec3;
}
