// wayIn.ts: the shape of what is seen of a cave through its mouth, for where the cave's own rock is not drawn (MouthRock.tsx): a sleeve down its
// way in, a metre out in the rock from the true wall, shut at its far end. Pure; it faces inward.
import * as THREE from 'three';
import { BRIGHT } from '../world/caves/light.ts';
import type { Cave } from '../world/caves/where.ts';
import { insideOf } from '../world/caves/shape.ts';
import { CAVE_FLOOR, MOUTH, hollow } from './maps/cave.ts';
import type { Point } from '../types/place.ts';

/** What a sleeve is made round: points down the middle of the way, breast high and `STEP` m apart, how many of them lie under the open sky, whether a
 *  place is in the cave's air, and the height of the hill over it. All in one frame. */
export interface Way { points: readonly Point[]; day: number; open: (x: number, y: number, z: number) => boolean; hill: (x: number, z: number) => number }

const STEP = 1.5, SIDES = 12, BREAST = 1.6;
/** How far out from the true wall it stands, how far under the hill, over how many rings past the sky's, and the widest room it looks for. */
const OUT = 1, UNDER = 0.35, NEAR = 5, WIDEST = 9;

/** The sleeve, each corner with the share of the day that comes to it (`day`). */
export function sleeve({ points, day, open, hill }: Way): THREE.BufferGeometry {
  const at: number[] = [], share: number[] = [], index: number[] = [], tops = new Map<string, number>();
  const column = (x: number, z: number) => { const key = `${x},${z}`; let y = tops.get(key); if (y === undefined) tops.set(key, y = hill(x, z)); return y; };
  /** The hill's top round a place, by whole metres: it slopes. */
  const top = (x: number, z: number) => { const a = Math.floor(x), b = Math.floor(z); return Math.min(column(a, b), column(a + 1, b), column(a, b + 1), column(a + 1, b + 1), column(a - 1, b), column(a, b - 1)); };
  const corner = (x: number, y: number, z: number, ring: number) => {
    // Only near the mouth can it come out of the hill.
    at.push(x, ring < day + NEAR ? Math.min(y, top(x, z) - UNDER) : y, z);
    share.push(BRIGHT[Math.max(0, Math.round(BRIGHT.length - 1 - Math.max(0, ring - day) * STEP))]);
  };
  let rings = 0, was: number[] = [];
  points.forEach((p, ring) => {
    const a = points[Math.max(0, ring - 1)], b = points[Math.min(points.length - 1, ring + 1)], l = Math.hypot(b.x - a.x, b.z - a.z), fx = (b.x - a.x) / l, fz = (b.z - a.z) / l;
    const out = Array.from({ length: SIDES }, (_, k) => {
      const across = Math.cos((k / SIDES) * Math.PI * 2), up = Math.sin((k / SIDES) * Math.PI * 2);
      let d = 0;
      while (d < WIDEST && open(p.x - fz * across * d, p.y + up * d, p.z + fx * across * d)) d += 0.25;
      return d + OUT;
    });
    // The open cut ends at a face with the mouth in it: the sleeve goes on past that as it was, and steps down to the way in behind it.
    const roofed = ring === day, x = p.x + (roofed ? fx * OUT : 0), z = p.z + (roofed ? fz * OUT : 0);
    for (const wide of roofed && ring > 0 ? [was, out] : [out]) {
      wide.forEach((d, k) => { const across = Math.cos((k / SIDES) * Math.PI * 2) * d; corner(x - fz * across, p.y + Math.sin((k / SIDES) * Math.PI * 2) * d, z + fx * across, ring); });
      const o = rings++ * SIDES;
      for (let k = 0; o > 0 && k < SIDES; k++) { const n = (k + 1) % SIDES; index.push(o + k, o - SIDES + k, o - SIDES + n, o + k, o - SIDES + n, o + n); }
    }
    was = out;
  });
  const end = points[points.length - 1], last = (rings - 1) * SIDES;
  corner(end.x, end.y, end.z, points.length - 1);
  for (let k = 0; k < SIDES; k++) index.push(rings * SIDES, last + k, last + ((k + 1) % SIDES));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('day', new THREE.Float32BufferAttribute(share, 1));
  g.setIndex(index);
  return g;
}

/** Points of a cave's line past the one its roof begins at: round the bend, to the wall that is looked at from across the valley. */
const BENDS = 7;
/** A hill's cave, in the frame of its mouth. `ground` is the hill's height in the world. */
export function wayInto(cave: Cave, ground: (x: number, z: number) => number): Way {
  const { nodes, roof, mouth: m } = cave, points: Point[] = [];
  for (let i = 1; i < Math.min(nodes.length, roof + BENDS); i++) for (const t of [0, 0.5]) {
    const a = nodes[i], b = nodes[i + 1] ?? a;
    points.push({ x: a.x + (b.x - a.x) * t - m.x, y: a.y + (b.y - a.y) * t + BREAST - m.y, z: a.z + (b.z - a.z) * t - m.z });
  }
  return { points, day: (roof - 1) * 2, open: (x, y, z) => insideOf(cave, x + m.x, y + m.y, z + m.z) > 0, hill: (x, z) => ground(x + m.x, z + m.z) - m.y };
}

/** Skull Rock's, in the island's own frame (maps/cave.ts); `ground` is its height in that. */
export function wayIntoSkull(ground: (u: number, v: number) => number): Way {
  const points = Array.from({ length: 17 }, (_, i) => ({ x: 0, y: CAVE_FLOOR + BREAST, z: MOUTH.v - 0.5 - i * STEP }));
  return { points, day: 2, open: hollow, hill: ground };
}
