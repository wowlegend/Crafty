// eclipse.ts: THE MOON BEFORE THE SUN. On the third day of a world, and every seventh from there, the moon walks over the sun at noon, where it stands over
// the great mountain. For the better part of a minute a bite grows in the sun and the light goes thin and silver; then it is gone: a black disc with a
// white crown, the stars at midday, an evening's red all the way round the edge of the land, every lamp and every flower alight. Then one bead of sun, and the
// day comes back. All of it follows from the clock, so friends see it together. `?eclipse` on the page's address gives every day one.
import { Color } from 'three';
import { If, abs, cross, dot, exp, float, length, max, mix, normalize, smoothstep, step, uniform, vec2, vec3 } from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';
import { CYCLE_UNITS, GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { lawHere } from '../world/climate.ts';
import { smoothstep as ease } from '../utils/maths.ts';
import { billowNode } from './cloudFieldNode.ts';
import type { SkyFrame } from './mood.ts';

/** Seconds from the first bite to darkness, and half as long as the darkness lasts. */
export const BITES_S = 24, HALF_DARK_S = 13;
/** The moon's width over the sun's: how far their middles may be apart while none of the sun is seen. */
const WIDER = 1.06, LAST = WIDER + 1;
const FIRST_DAY = 2, EVERY = 7;
const forced = () => typeof location !== 'undefined' && /[?&]eclipse\b/.test(location.search ?? '');

export interface Eclipse { /** The moon's middle from the sun's, in half widths of the sun: from past 2 on one side through nought to the other. */ off: number; /** The share of the sun it hides. */ hides: number; /** 0 until the last bead goes to 1 in the dark. */ dark: number }
const NONE: Eclipse = { off: 9, hides: 0, dark: 0 };

/** The share of a disc one wide that another, WIDER wide and `d` from it, lies over. */
function hidden(d: number) {
  const R = WIDER;
  if (d >= 1 + R) return 0;
  if (d <= R - 1) return 1;
  const a = Math.acos((d * d + 1 - R * R) / (2 * d)), b = Math.acos((d * d + R * R - 1) / (2 * d * R));
  return (a + R * R * b - 0.5 * Math.sqrt((-d + 1 + R) * (d + 1 - R) * (d - 1 + R) * (d + 1 + R))) / Math.PI;
}

/** What stands before the sun at `gameTime`. */
export function eclipseAt(gameTime: number, always = forced()): Eclipse {
  const day = Math.floor(gameTime / CYCLE_UNITS);
  if (!(gameTime >= 0) || !(always || (day >= FIRST_DAY && (day - FIRST_DAY) % EVERY === 0))) return NONE;
  const s = (gameTime - (day + 0.25) * CYCLE_UNITS) / GAME_UNITS_PER_SECOND, away = Math.abs(s);
  if (away > HALF_DARK_S + BITES_S) return NONE;
  // It crawls over the middle, so that the dark lasts long enough to look round in.
  const d = away < HALF_DARK_S ? (WIDER - 1) * 0.92 * (away / HALF_DARK_S) : (WIDER - 1) * 0.92 + ((away - HALF_DARK_S) / BITES_S) * (LAST - (WIDER - 1) * 0.92);
  const hides = hidden(d);
  return { off: Math.sign(s) * d, hides, dark: ease(0.955, 1, hides) };
}

/** This frame's, for whoever asks on the page (mood.ts nightAt) and on the card. */
export const eclipseNow = { ...NONE };
const off = uniform(9), large = uniform(0), dark = uniform(0), bead = uniform(0);
/** 1 while the sun is gone: the lamps burn and the flowers shine as they do at night. */
export const noonDark = dark;

const c = (hex: string, k = 1) => new Color(hex).multiplyScalar(k), _c = new Color();
const DARK = {
  skyTop: c('#0D1338'), skyMid: c('#262C66'), skyHorizon: c('#EE8650', 0.7), fog: c('#5B4A72', 0.8), hemiSky: c('#5468B8'), hemiGround: c('#8A5A4A'), ambient: c('#5A64A8'), keyColor: c('#B9CBFF'), sunColor: c('#FFFFFF'),
} as const;
const BANDS = { near0: c('#FF9A58', 0.62), near1: c('#A85A6E', 0.42), near2: c('#141B4A', 0.8), far1: c('#B8605C', 0.46), far2: c('#10163C', 0.8), sunlit: c('#A9B9EE', 0.34), shade: c('#1A2048', 0.8) } as const;

/** Under two of the laws nobody sees the sun: the night that never ends, and the land at the bottom of the sea. */
const sunless = () => lawHere() === 'night' || lawHere() === 'deep';

/** One frame of it, laid over the hour's own sky. Returns whether it has just begun. */
export function eclipseSky(m: SkyFrame, gameTime: number, boss = 0): boolean {
  const was = eclipseNow.hides, now = sunless() ? NONE : eclipseAt(gameTime), left = 1 - now.hides, much = 1 - boss;
  Object.assign(eclipseNow, now, { dark: now.dark * much });
  off.value = now.off; dark.value = eclipseNow.dark; large.value = ease(LAST, 0.9, Math.abs(now.off)); bead.value = ease(0, 0.004, left) * (1 - ease(0.008, 0.05, left)) * much;
  if (now.hides <= 0) return false;
  // What is left of the light goes slowly at first: an eye makes up for the half of it.
  const light = 1 - (1 - left ** 0.62) * 0.97 * much, soft = 1 - (1 - left ** 0.5) * 0.6 * much, d = eclipseNow.dark;
  m.keyIntensity = m.keyIntensity * light + 0.62 * d;
  m.ambientIntensity *= soft + 0.24 * d; m.hemiIntensity *= soft + 0.3 * d;
  for (const k of ['skyTop', 'skyMid', 'skyHorizon', 'fog'] as const) m[k].multiplyScalar(0.35 + 0.65 * soft);
  for (const k in DARK) m[k as keyof typeof DARK].lerp(DARK[k as keyof typeof DARK], d);
  m.stars = Math.max(m.stars, d * 0.9); m.daylight *= 1 - 0.86 * d; m.motes *= 1 - d;
  m.grade.contrast += 0.05 * d; m.grade.saturation += 0.05 * d;
  return was <= 0;
}
/** The sky's own bands and its clouds, which skyDriver.ts has just set for the hour. */
export function eclipseBands(u: Readonly<Record<keyof typeof BANDS | 'halo', { value: Color }>>) {
  const { hides, dark: d } = eclipseNow;
  if (hides <= 0) return;
  const soft = 0.4 + 0.6 * (1 - hides) ** 0.5;
  for (const k in BANDS) { const at = k as keyof typeof BANDS; u[at].value.multiplyScalar(soft).lerp(_c.copy(BANDS[at]), d); }
  u.halo.value.multiplyScalar((1 - hides) ** 0.7);
}

/** The crown's streamers: which way each goes, how far, in half widths of the sun, and how broad its foot is. */
const STREAMERS = [[0.3, 1.9, 0.62], [0.95, 0.9, 0.42], [1.75, 0.6, 0.36], [2.62, 1.5, 0.5], [3.35, 2.2, 0.66], [4.05, 0.8, 0.4], [4.8, 0.65, 0.36], [5.75, 1.3, 0.48]] as const;
/** The sun's own half width meanwhile, radians: it swells before the eye as a thing one stares at does. */
const SWOLLEN = 0.058;
/** 1 on any other day, when the sun is drawn as it always is. */
export const sunWhole = step(LAST, off.abs());
/** `col`, the sky with no sun in it, with the sun as the moon leaves it: `face` its light, `dir` and `sun` unit vectors, `plain` half its width on any other day. Returns where the dark moon stands, which no thin cloud may veil. */
export const eclipsedSun = (col: Vec3, dir: Vec3, sun: Vec3, face: Vec3, plain: number, over: Float) => {
  const moonThere = float(0).toVar();
  If(off.abs().lessThan(LAST), () => {
    const wide = mix(float(plain), float(SWOLLEN), large), right = normalize(cross(sun, vec3(0, 1, 0))).toVar(), top = cross(right, sun);
    const p = vec2(dot(dir, right), dot(dir, top)).div(wide).toVar(), r = length(p).add(step(0, dot(dir, sun)).oneMinus().mul(99)).toVar();
    If(r.lessThan(14), () => {
      // The moon comes from the upper right.
      const moon = p.sub(vec2(0.82, 0.57).mul(off.negate())).toVar(), m = length(moon).toVar(), px = float(0.03), bare = smoothstep(float(WIDER).sub(px), float(WIDER).add(px), m);
      col.assign(mix(col, face, smoothstep(float(1).add(px), float(1).sub(px), r).mul(bare).mul(over)));
      If(dark.greaterThan(0.001), () => {
        // The crown: a thin bright ring, a soft glow that sinks away in it, and out of that the streamers, broad at their foot and drawn out to a point, no two as long; all
        // of it combed into fine threads, and rose where it is hottest.
        const way = p.div(max(r, 0.001)).toVar(), out = max(r.sub(WIDER), 0).toVar(), threads = billowNode(vec3(way.mul(2.9), 0.77).add(vec3(0.4, 0, r.mul(0.02)))).x.toVar();
        const crown = exp(out.mul(-5.5)).mul(1.7).add(exp(out.mul(-1.5)).mul(0.34)).toVar();
        for (const [turn, long, foot] of STREAMERS) {
          const along = way.x.mul(Math.cos(turn)).add(way.y.mul(Math.sin(turn))), aside = max(float(1).sub(along), 0).mul(2).sqrt().mul(r.pow(1.25)).div(foot); // how far off its middle line, wider and wider as it narrows
          crown.addAssign(exp(aside.mul(aside).negate().sub(out.div(long))).mul(step(0, along)).mul(0.5));
        }
        crown.mulAssign(threads.mul(0.95).add(0.4).mul(smoothstep(11, 6, r)));
        col.addAssign(vec3(0.86, 0.93, 1.1).mul(crown).add(vec3(1.5, 0.35, 0.5).mul(exp(out.mul(-24))).mul(smoothstep(0.45, 0.8, billowNode(vec3(way.mul(1.1), 0.12)).x))).mul(dark).mul(bare).mul(over));
        // And the moon itself, with a breath of the earth's light on it.
        col.assign(mix(vec3(0.004, 0.005, 0.013), col, max(bare, dark.oneMinus())));
        moonThere.assign(bare.oneMinus().mul(dark));
      });
      // The last bead of it, and the first.
      const at = vec2(0.82, 0.57).mul(off.sign()), b = length(p.sub(at.mul(0.985))).toVar(), beam = exp(abs(dot(p.sub(at), vec2(0.57, -0.82))).mul(-9)).add(exp(abs(dot(p.sub(at), vec2(0.82, 0.57))).mul(-9))).mul(exp(b.mul(-0.7)));
      col.addAssign(vec3(1.25, 1.15, 1).mul(exp(b.mul(b).mul(-14)).mul(9).add(exp(b.mul(-1.9)).mul(1.1)).add(beam.mul(0.5))).mul(bead).mul(over));
    });
  });
  return moonThere;
};
