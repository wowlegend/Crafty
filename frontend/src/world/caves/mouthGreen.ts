// mouthGreen.ts: what has grown on the walls of the way into a cave, up to where its roof begins. The ground cover grows by a map of heights, and a wall cut
// through the land is not on it: the first cave a player meets was a pit of bare earth. Damp comes out of a hillside there, so it is the greenest place on it:
// ivy hangs from the edge all along and over the way in, and ferns stand at the foot. Pure; world/coverProps.ts lays it down.
import { COVER_KIND as K } from '../coverKinds.ts';
import type { LandAt } from '../worldNoise.ts';
import { mix } from '../../utils/maths.ts';
import { diceOf, rockAlong } from './growth.ts';
import { floorAt, insideOf, outOf } from './shape.ts';
import type { Cave } from './where.ts';
import type { Point } from '../../types/place.ts';

export interface Green extends Point { kind: number; scale: number; yaw: number; /** Out of the wall it hangs on, level; 0, 0 for what stands on the ground. */ nx: number; nz: number; /** Its own dice, 0 to 1. */ own: number }

/** The face of the rock met from `from` along `way`: rockAlong goes into it by as much as half a metre, and what is hung there is seen from outside. */
function face(cave: Cave, from: Point, way: Point): Point | null {
  const p = rockAlong(cave, from, way, 9);
  for (let k = 0; p && k < 40 && insideOf(cave, p.x, p.y, p.z) < 0; k++) { p.x -= way.x * 0.04; p.y -= way.y * 0.04; p.z -= way.z * 0.04; }
  return p;
}

function grow(cave: Cave, land: LandAt): Green[] {
  const roll = diceOf(cave, 7), out: Green[] = [], { nodes, roof, into } = cave;
  const hang = (kind: number, p: Point, low: number, high: number) => {
    const n = outOf(cave, p.x, p.y, p.z), flat = Math.hypot(n.x, n.z);
    if (flat < 0.5) return;
    const nx = n.x / flat, nz = n.z / flat;
    out.push({ kind, x: p.x + nx * 0.06, y: p.y, z: p.z + nz * 0.06, scale: mix(low, high, roll()), yaw: Math.atan2(nx, nz) + (roll() - 0.5) * 0.3, nx, nz, own: roll() });
  };
  /** The highest place on the wall met from over (x, z) that is still under the land's own edge. */
  const lip = (x: number, z: number, from: number, way: Point): Point | null => {
    let best: Point | null = null;
    for (let y = from; y < from + 12; y += 0.3) {
      const p = face(cave, { x, y, z }, way);
      if (!p || land(p.x, p.z) < y + 0.25) break;
      best = p;
    }
    return best;
  };
  for (let i = 1; i <= roof; i++) {
    const a = nodes[i - 1]!, b = nodes[i]!, l = Math.hypot(b.x - a.x, b.z - a.z) || 1, sx = -(b.z - a.z) / l, sz = (b.x - a.x) / l;
    for (const side of [-1, 1]) for (let k = 0; k < Math.max(1, Math.round(l / 1.1)); k++) {
      const t = (k + roll()) / Math.max(1, Math.round(l / 1.1)), x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, way = { x: sx * side, y: 0, z: sz * side }, floor = floorAt(cave, x, mix(a.y, b.y, t) + 1.6, z);
      const top = lip(x, z, floor + 0.7, way);
      if (!top) continue;
      const tall = top.y - floor;
      const what = roll();
      if (what < 0.68) hang(K.ivy, top, 0.6, 1.25); else if (what < 0.84) hang(K.cushion, top, 0.8, 1.4);
      // A high wall has more of it half way down, and cress between.
      if (tall > 2.6 && roll() < 0.6) { const p = face(cave, { x, y: floor + tall * mix(0.45, 0.7, roll()), z }, way); if (p) hang(roll() < 0.6 ? K.ivy : K.cushion, p, 0.6, 0.95); }
      if (roll() < 0.6) {
        const foot = face(cave, { x, y: floor + 0.5, z }, way);
        if (foot) { const fx = foot.x - way.x * 0.35, fz = foot.z - way.z * 0.35; out.push({ kind: K.fern, x: fx, y: floorAt(cave, fx, floor + 1, fz) - 0.03, z: fz, scale: mix(0.55, 1.05, roll()), yaw: roll() * Math.PI * 2, nx: 0, nz: 0, own: roll() }); }
      }
    }
  }
  // Over the way in it hangs from the land's edge, and from the edge of the roof in front of the dark: long at the sides, short in the middle, where one walks.
  const m = nodes[roof]!, before = nodes[Math.max(0, roof - 1)]!, arch = floorAt(cave, m.x, m.y + 1.6, m.z) + (nodes[roof + 1] ?? m).h;
  for (let k = -4; k <= 4; k++) {
    const u = (k + (roll() - 0.5) * 0.6) / 4, x = before.x - into.z * u * m.w * 1.25, z = before.z + into.x * u * m.w * 1.25, top = lip(x, z, arch + 0.35, { x: into.x, y: 0, z: into.z });
    if (top) hang(K.ivy, top, 0.8, 1.25);
    const over = face(cave, { x, y: arch + mix(0.25, 0.7, roll()), z }, { x: into.x, y: 0, z: into.z });
    if (over && land(over.x, over.z) > over.y + 0.3) hang(K.ivy, over, 0.4 + 0.35 * Math.abs(u), 0.55 + 0.5 * Math.abs(u));
  }
  return out;
}

const grown = new WeakMap<Cave, readonly Green[]>();
export function mouthGreen(cave: Cave, land: LandAt): readonly Green[] {
  let list = grown.get(cave);
  if (!list) grown.set(cave, list = grow(cave, land));
  return list;
}
