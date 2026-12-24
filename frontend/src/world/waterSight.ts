// waterSight.ts: whether any water can be seen from where the eye is, by the lie of the land alone. The sheet of the sea (render/WaterSurface.tsx) is drawn
// from under the eye to the horizon, and the whole picture is copied for what shines through it, so in a wood behind a hill it is left out. Every way round
// the eye is followed over the maps the water has of the ground, and as the eye only turns nothing is worked out again. In doubt there is water: the land
// counts as lower than it is, trees and houses do not count, and an eye under the land's own height, in a cave or a shaft, sees it.
import type { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { WATER_MAP_SIZE } from './waterMap.ts';

const WAYS = 120, WAY = (2 * Math.PI) / WAYS;
/** The first step along a way and how the next ones grow, metres; the last way out, where the sheet ends. */
const FIRST = 2, STEP = 1.5, GROWS = 0.03, END = 2900;
/** How far the waves stand over the still water, and ground so low is their shore. */
const WAVE = 1.5, SHORE = 0.5;
/** The land may be this much lower than the maps say, and more the further off, where the ways lie apart. */
const LOWER = 1.5, LOWER_FAR = 0.01;
/** The eye goes this far, over the ground and up or down, before all is looked at again, some of the ways a frame; put somewhere else, it looks at all of them at once. */
const MOVES = 1.5, RISES = 0.5, AT_ONCE = 20, LEAP = 8;

/** Heights of the ground over the still water, in tenths of a metre, `step` metres apart from (originX, originZ) on. */
export interface Tops { tops: Int16Array; originX: number; originZ: number; step: number }

/** The ground at (x, z) over the still water, metres, by the first of `maps` that holds it, or null past them all. */
export function topOf(maps: readonly (Tops | null)[], x: number, z: number): number | null {
  for (const m of maps) {
    if (!m) continue;
    const u = (x - m.originX) / m.step, v = (z - m.originZ) / m.step, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= WATER_MAP_SIZE - 1 || j >= WATER_MAP_SIZE - 1) continue;
    const k = j * WATER_MAP_SIZE + i, a = u - i, b = v - j, t = m.tops;
    return ((t[k]! * (1 - a) + t[k + 1]! * a) * (1 - b) + (t[k + WATER_MAP_SIZE]! * (1 - a) + t[k + WATER_MAP_SIZE + 1]! * a) * b) / 10;
  }
  return null;
}

export class WaterSight {
  /** The fine map and the wide one. */
  private maps: (Tops | null)[] = [null, null];
  private readonly wet = new Uint8Array(WAYS);
  private at = { x: NaN, y: NaN, z: NaN };
  /** How many of the ways are still to be looked at from there. */
  private left = 0;

  take(level: 'near' | 'far', map: Tops | null) { this.maps[level === 'near' ? 0 : 1] = map; this.at.x = NaN; }

  /** Whether water is seen along the way (dx, dz) from an eye `up` metres over it. */
  private along(x: number, up: number, z: number, dx: number, dz: number): boolean {
    let over = -Infinity; // the slope under which the land hides everything further on
    const far = (WAVE - up) / END;
    for (let d = FIRST; ; d += Math.max(STEP, d * GROWS)) {
      if (over >= Math.max(far, (WAVE - up) / d)) return false; // no water further on stands higher in the view than that
      const top = d < END ? topOf(this.maps, x + dx * d, z + dz * d) : null;
      if (top === null) return far > over;
      if (top < SHORE) { if ((WAVE - up) / d > over) return true; }
      else over = Math.max(over, (top - LOWER - LOWER_FAR * d - up) / d);
    }
  }

  /** Whether `camera` may see any, the still water lying at `level`. */
  seen({ position: { x, y, z }, quaternion, projectionMatrix: { elements: p } }: Pick<PerspectiveCamera, 'position' | 'quaternion' | 'projectionMatrix'>, level: number): boolean {
    const { maps, wet, at } = this, up = y - level;
    if (!maps[0] || !maps[1]) return true;
    const under = topOf(this.maps, x, z);
    if (under === null || under > up) return true;
    const went = Math.hypot(x - at.x, y - at.y, z - at.z), leapt = !(went < LEAP);
    if (leapt || this.left === 0 && (went > MOVES || Math.abs(y - at.y) > RISES)) { at.x = x; at.y = y; at.z = z; this.left = WAYS; }
    for (let n = leapt ? WAYS : Math.min(AT_ONCE, this.left); n > 0; n--) { const i = --this.left; wet[i] = Number(this.along(x, up, z, Math.sin(i * WAY), Math.cos(i * WAY))); }
    const [from, wide] = spread(quaternion, 1 / p[0]!, 1 / p[5]!);
    for (let i = Math.floor((from - wide) / WAY); i <= Math.ceil((from + wide) / WAY); i++) if (wet[((i % WAYS) + WAYS) % WAYS]) return true;
    return false;
  }
}

const _way = { x: 0, y: 0, z: 0 } as Vector3;
const turned = ({ x, y, z, w }: Quaternion, a: number, b: number) => { // (a, b, -1) turned by it
  const tx = 2 * (-y - z * b), ty = 2 * (z * a + x), tz = 2 * (x * b - y * a);
  _way.x = a + w * tx + y * tz - z * ty; _way.y = b + w * ty + z * tx - x * tz; _way.z = -1 + w * tz + x * ty - y * tx;
  return _way;
};
/** The way a camera looks, as an angle over the ground, and how far to each side its picture reaches: all round when it looks well up or down. */
function spread(q: Quaternion, across: number, high: number): [from: number, wide: number] {
  const ahead = turned(q, 0, 0), fx = ahead.x, fz = ahead.z, from = Math.atan2(fx, fz);
  let wide = 0;
  for (let c = 0; c < 4; c++) {
    const { x, z } = turned(q, c & 1 ? across : -across, c & 2 ? high : -high), on = x * fx + z * fz;
    if (on <= 1e-3) return [from, Math.PI];
    wide = Math.max(wide, Math.atan2(Math.abs(x * fz - z * fx), on));
  }
  return [from, Math.min(Math.PI, wide + 0.1)];
}
