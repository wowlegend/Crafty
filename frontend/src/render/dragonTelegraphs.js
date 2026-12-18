// dragonTelegraphs.js — what the dragon's ground decals show for each windup (DECISIONS 2026-10-30 item 124). Pure; the
// pool of decal meshes is render/BossEntity.jsx's, shown and hidden from its one frame loop. Every size and angle comes
// from the move machine (game/dragonMoves.js), so a decal covers exactly the ground its move lands on.
import { windupRamp } from '../game/attackTelegraph.js';
import { DRAGON_MOVES } from '../game/dragonMoves.js';

/** The unit geometry of each decal shape (scaled by the decal's radius), as RingGeometry argument lists (inner, outer,
 *  theta segments, rings, theta start, theta length), shared by the meshes and the gate that proves them: the roar's and
 *  the summons' ring an outline a tenth of its radius wide, the fireball's mark a filled disc, the bite's a filled sector
 *  of its arc from the dragon out, centred on its local +X. The filled shapes are rings from the centre in eight bands,
 *  not three's CircleGeometry fan, so the vertices they drape over the ground (placeDecal) lie inside them too. */
export const DECAL_GEOMETRY = Object.freeze({
  ring: Object.freeze([0.9, 1, 64, 1]),
  disc: Object.freeze([0, 1, 40, 8]),
  arc: Object.freeze([0, 1, 32, 8, -DRAGON_MOVES.bite.arc / 2, DRAGON_MOVES.bite.arc]),
  // The tail sweep's: a sector of its (wider) arc, centred the same way.
  sweep: Object.freeze([0, 1, 48, 8, -DRAGON_MOVES.tailSweep.arc / 2, DRAGON_MOVES.tailSweep.arc]),
});

/** How far above the ground a decal is drawn. */
export const DECAL_LIFT = 0.06;
/** How far from the decal's own height the ground under one of its points may lie and still be draped: a bite reaches
 *  3.5 m up (game/dragonMoves.js BITE_REACH_Y), so a player on a step inside it stands on red, while a canopy or a cliff
 *  top over the mark (the ground probe reads a column's topmost face) leaves that point at the decal's height. */
export const DRAPE_REACH = 4;

/**
 * The decal for a windup event from game/dragonMoves.js windUp, with the dragon at `boss` ({ x, z }): the bite and
 * dive-bite a sector of their reach about their heading, the roar and the summons a ring of their radius on the dragon,
 * the fireball a disc of the radius it hits within on its mark. The lava gets none: its zone's own forming ring is its
 * tell.
 */
export function decalFor(ev, boss) {
  switch (ev.move) {
    case 'bite':
    case 'diveBite':
      return { shape: 'arc', x: boss.x, z: boss.z, radius: ev.radius, heading: ev.heading };
    case 'roar':
    case 'summon':
      return { shape: 'ring', x: boss.x, z: boss.z, radius: ev.radius };
    case 'tailSweep':
      return { shape: 'sweep', x: boss.x, z: boss.z, radius: ev.radius, heading: ev.heading };
    case 'fireball':
    case 'diveBomb':
      return { shape: 'disc', x: ev.at.x, z: ev.at.z, radius: ev.radius };
    default:
      return null;
  }
}

/** The decal's opacity at `now`: 0.25 when the windup starts, rising to 0.75 at the strike. */
export function decalOpacity(now, until, windupMs) {
  return 0.25 + 0.5 * windupRamp(now, until, windupMs);
}

/**
 * The z rotation that points a flat sector (three's Ring- or CircleGeometry, centred on its local +X, laid flat by an x
 * rotation of -PI/2) along `heading` (world radians: 0 is +Z, PI/2 is +X, the dragon's own convention).
 */
export function decalSpin(heading) {
  return Math.atan2(-Math.cos(heading), Math.sin(heading));
}

/**
 * Lay decal `d` (decalFor's) at height `y` (its centre's ground plus DECAL_LIFT): `obj` is any three Object3D carrying
 * DECAL_GEOMETRY. With `groundAt(x, z)` (the store's getMobGroundLevel) each vertex of `obj`'s geometry is lifted onto the
 * ground under it, so on smooth hills and on a step the decal lies on the ground the move lands on instead of passing
 * under it, where the depth test hid it; without it every vertex lies flat at `y`. A mesh is reused across windups, so
 * every call writes every vertex.
 */
export function placeDecal(obj, d, y, groundAt) {
  obj.position.set(d.x, y, d.z);
  obj.scale.setScalar(d.radius);
  const spin = d.shape === 'arc' || d.shape === 'sweep' ? decalSpin(d.heading) : 0;
  obj.rotation.set(-Math.PI / 2, 0, spin);
  const pos = obj.geometry?.attributes?.position;
  if (!pos) return;
  // Local (u, v, w) lies at world (x + r(u cos - v sin), y + r w, z - r(u sin + v cos)) under the x turn of -PI/2.
  const c = Math.cos(spin), s = Math.sin(spin), r = d.radius;
  const seen = new Map();
  const heightAt = (wx, wz) => {
    const key = `${Math.round(wx * 4)},${Math.round(wz * 4)}`;
    let h = seen.get(key);
    if (h === undefined) {
      const g = groundAt(wx, wz);
      h = Number.isFinite(g) && Math.abs(g + DECAL_LIFT - y) <= DRAPE_REACH ? g + DECAL_LIFT : y;
      seen.set(key, h);
    }
    return h;
  };
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i), v = pos.getY(i);
    pos.setZ(i, groundAt ? (heightAt(d.x + r * (u * c - v * s), d.z - r * (u * s + v * c)) - y) / r : 0);
  }
  pos.needsUpdate = true;
  obj.geometry.computeBoundingSphere?.();
}
