// timbers.ts: the frames of timber somebody propped a cave's way with: where each stick stands, for the picture (CavesView.tsx) and for whoever
// walks into one. A monster keeps to the ground's own columns, which these leave free, so none is shut in.
import type RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { me } from '../../net/players.ts';
import { cellHash } from '../../world/caves/ore.ts';
import { floorAt } from '../../world/caves/shape.ts';
import { inWall, wallCollider, type Wall } from '../../world/structureColliders.ts';
import type { Cave } from '../../world/caves/where.ts';
import type { Triple } from '../../types/place.ts';

/** A prop's two posts stand this share of the way's half width from its middle, as high as this share of its roof. */
export const ASIDE = 0.8, UP = 0.74;
const POST_M = 0.3;

export interface Stick { size: Triple; at: Vector3; turn: number; lean: number }

/** The sticks of a cave's frames, in the world: its posts, and what lies over them. */
export function timbersOf(cave: Cave): { posts: Stick[]; beams: Stick[] } {
  const posts: Stick[] = [], beams: Stick[] = [];
  for (let i = cave.roof; i < cave.hall - 1; i += 2) {
    const n = cave.nodes[i], b = cave.nodes[i + 1];
    if (n.w > 3.2) continue; // the rooms stand by themselves
    const dx = b.x - n.x, dz = b.z - n.z, l = Math.hypot(dx, dz) || 1, sx = -dz / l, sz = dx / l, turn = Math.atan2(dx, dz), off = n.w * ASIDE, roll = (k: number) => cellHash(i, k, 7, 3) - 0.5;
    const feet = [-1, 1].map((s) => floorAt(cave, n.x + sx * off * s, n.y + 1.6, n.z + sz * off * s)), top = Math.max(...feet) + n.h * UP;
    [-1, 1].forEach((s, k) => {
      const h = top - feet[k] + 0.35;
      posts.push({ size: [POST_M, h, POST_M], at: new Vector3(n.x + sx * off * s, feet[k] - 0.3 + h / 2, n.z + sz * off * s), turn: turn + roll(k) * 0.4, lean: roll(k + 2) * 0.06 });
    });
    beams.push({ size: [off * 2 + 0.9, 0.32, 0.34], at: new Vector3(n.x, top + 0.16, n.z), turn, lean: roll(5) * 0.05 });
    if (i === cave.roof) beams.push({ size: [off * 2 + 1.5, 0.12, 0.5], at: new Vector3(n.x, top + 0.38, n.z), turn: turn + 0.02, lean: roll(6) * 0.04 });
  }
  return { posts, beams };
}

const UPRIGHT = new Vector3(0, 1, 0), walls = new WeakMap<Cave, Wall[]>();
function wallsOf(cave: Cave): Wall[] {
  let w = walls.get(cave);
  if (!w) walls.set(cave, w = timbersOf(cave).posts.map(({ size, at, turn }) => ({ p: at, q: new Quaternion().setFromAxisAngle(UPRIGHT, turn), half: [size[0] / 2, size[1] / 2, size[2] / 2] })));
  return w;
}

/** How near the player a post is solid, metres. */
const SOLID_M = 40;
/** Keeps the posts about the player solid. One waits for a player it would close on: a save can stand them in it. */
export function solidPosts(world: RAPIER.World, rapier: typeof RAPIER, near: () => readonly Cave[]) {
  const solid = new Map<Wall, RAPIER.Collider>();
  const gone = (w: Wall, c: RAPIER.Collider) => { solid.delete(w); if (world.getCollider(c.handle)) world.removeCollider(c, false); };
  return {
    /** A few times a second. */
    step() {
      const p = me(), by = new Set(near().flatMap(wallsOf).filter((w) => Math.hypot(w.p.x - p.x, w.p.z - p.z) < SOLID_M));
      for (const [w, c] of solid) if (!by.has(w)) gone(w, c);
      for (const w of by) if (!solid.has(w) && !inWall(w, p)) solid.set(w, wallCollider(world, rapier, w));
    },
    end() { for (const [w, c] of solid) gone(w, c); },
  };
}
