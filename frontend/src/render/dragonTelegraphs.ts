// dragonTelegraphs.js — what the dragon's ground decals show for each windup (DECISIONS 2026-10-30 item 124). Pure; the
// pool of decal meshes is render/BossEntity.jsx's, shown and hidden from its one frame loop. Every size and angle comes
// from the move machine (game/dragonMoves.js), so a decal covers exactly the ground its move lands on.
import type { BufferGeometry, Object3D } from 'three';
import type { Flat } from '../types/place.ts';
import { windupRamp } from '../game/attackTelegraph.ts';
import { DRAGON_MOVES, type DragonMove } from '../game/dragonMoves.ts';

/** The unit geometry of each decal shape (scaled by the decal's radius), as RingGeometry argument lists (inner, outer,
 *  theta segments, rings, theta start, theta length), shared by the meshes and the gate that proves them: the roar's and
 *  the summons' ring an outline a tenth of its radius wide, the fireball's mark a filled disc, the bite's a filled sector
 *  of its arc from the dragon out, centred on its local +X. The filled shapes are rings from the centre in eight bands,
 *  not three's CircleGeometry fan, so the vertices they drape over the ground (placeDecal) lie inside them too. */
const sector = (arc: number, segments: number) => [0, 1, segments, 8, -arc / 2, arc] as const;
/** A lane's width over its length: a dash's reach to either side of its line. */
const LANE = (DRAGON_MOVES.charge.touch * 2) / DRAGON_MOVES.charge.length;
export const DECAL_GEOMETRY = {
  ring: [0.9, 1, 64, 1],
  disc: [0, 1, 40, 8],
  arc: sector(DRAGON_MOVES.bite.arc, 32),
  sweep: sector(DRAGON_MOVES.tailSweep.arc, 48),
  cone: sector(DRAGON_MOVES.breath.arc, 24),
  // A plane, not a ring: length, width, and its segments along and across, from the dragon out along local +X.
  lane: [1, LANE, 26, 2],
} as const;

/** One mark on the ground: its middle, or for a sector the dragon, and how big; a sector and a lane point along `heading`. */
export interface Decal extends Flat { shape: keyof typeof DECAL_GEOMETRY; radius: number; heading?: number }

/** How far above the ground a decal is drawn: over the grass, which hid it. */
export const DECAL_LIFT = 0.32;
/** How far the ground may rise or fall between two drape samples beyond the samples' own spacing (two blocks and a
 *  little): a step inside a bite reads red on its top, while a canopy or a cliff top over the mark (the ground probe
 *  reads a column's topmost face) is a jump past it and leaves that point at the last ground walked. A slope of any
 *  length is followed, since each sample is held to the one before it toward the centre, not to the centre's height. */
export const DRAPE_STEP = 2.2;
/** Samples a drape walks from a decal's centre to its rim; the filled shapes' rings fall on them. */
const DRAPE_SAMPLES = 8;

/** The decal for a windup event from game/dragonMoves.js windUp, with the dragon at `boss` ({ x, z }), or null. */
export function decalFor(ev: { move: DragonMove; at: Flat; radius: number; heading?: number }, boss: Flat | null): Decal | null {
  const { x, z } = boss ?? ev.at, at = { x, z, radius: ev.radius };
  switch (ev.move) {
    case 'bite': return { shape: 'arc', ...at, heading: ev.heading };
    case 'tailSweep': return { shape: 'sweep', ...at, heading: ev.heading };
    case 'breath': return { shape: 'cone', ...at, heading: ev.heading };
    case 'swoop':
    case 'charge': return { shape: 'lane', ...at, heading: ev.heading };
    case 'roar': case 'summon': case 'takeoff': case 'rage': return { shape: 'ring', ...at };
    case 'fireball': case 'diveBomb': return { shape: 'disc', x: ev.at.x, z: ev.at.z, radius: ev.radius };
    // The lava's own forming ring is its tell, and each ember of the rain shows its own mark.
    default: return null;
  }
}

/** The decal's opacity at `now`: 0.25 when the windup starts, rising to 0.75 at the strike. */
export function decalOpacity(now: number, until: number, windupMs: number) {
  return 0.25 + 0.5 * windupRamp(now, until, windupMs);
}

/**
 * The z rotation that points a flat sector (three's Ring- or CircleGeometry, centred on its local +X, laid flat by an x
 * rotation of -PI/2) along `heading` (world radians: 0 is +Z, PI/2 is +X, the dragon's own convention).
 */
export function decalSpin(heading: number) {
  return Math.atan2(-Math.cos(heading), Math.sin(heading));
}

/**
 * Lay decal `d` (decalFor's) at height `y` (its centre's ground plus DECAL_LIFT): `obj` is any three Object3D carrying
 * DECAL_GEOMETRY. With `groundAt(x, z)` (the store's getMobGroundLevel) each vertex of `obj`'s geometry is lifted onto the
 * ground under it, so on smooth hills and on a step the decal lies on the ground the move lands on instead of passing
 * under it, where the depth test hid it; without it every vertex lies flat at `y`. A mesh is reused across windups, so
 * every call writes every vertex.
 */
export function placeDecal(obj: Object3D & { geometry?: BufferGeometry }, d: Decal, y: number, groundAt?: ((x: number, z: number) => number | null) | null) {
  obj.position.set(d.x, y, d.z);
  obj.scale.setScalar(d.radius);
  const spin = d.heading === undefined ? 0 : decalSpin(d.heading);
  obj.rotation.set(-Math.PI / 2, 0, spin);
  const pos = obj.geometry?.attributes?.position;
  if (!pos) return;
  // Local (u, v, w) lies at world (x + r(u cos - v sin), y + r w, z - r(u sin + v cos)) under the x turn of -PI/2.
  const c = Math.cos(spin), s = Math.sin(spin), r = d.radius;
  const probe = (u: number, v: number) => {
    const g = groundAt?.(d.x + r * (u * c - v * s), d.z - r * (u * s + v * c)) ?? NaN;
    return Number.isFinite(g) ? g + DECAL_LIFT : NaN;
  };
  const next = (prev: number, u: number, v: number, spacing: number) => {
    const h = probe(u, v);
    return Math.abs(h - prev) <= spacing + DRAPE_STEP ? h : prev;
  };
  // One walk per bearing from the centre out, each sample held to the last one accepted, shared by the vertices on it.
  const walks = new Map<string, number[]>();
  const heightAt = (u: number, v: number) => {
    const rad = Math.hypot(u, v);
    if (rad < 1e-9) return y;
    const a = Math.atan2(v, u), ca = Math.cos(a), sa = Math.sin(a);
    const key = a.toFixed(6);
    let walk = walks.get(key);
    if (!walk) { walk = [y]; walks.set(key, walk); }
    const at = rad * DRAPE_SAMPLES, k = Math.round(at);
    const last = Math.abs(at - k) < 1e-6 ? k : Math.floor(at);
    while (walk.length <= last) {
      const j = walk.length;
      walk.push(next(walk[j - 1], (j / DRAPE_SAMPLES) * ca, (j / DRAPE_SAMPLES) * sa, r / DRAPE_SAMPLES));
    }
    return last === k && Math.abs(at - k) < 1e-6 ? walk[k] : next(walk[last], u, v, r * (rad - last / DRAPE_SAMPLES));
  };
  for (let i = 0; i < pos.count; i++) pos.setZ(i, groundAt ? (heightAt(pos.getX(i), pos.getY(i)) - y) / r : 0);
  pos.needsUpdate = true;
  obj.geometry?.computeBoundingSphere?.();
}
