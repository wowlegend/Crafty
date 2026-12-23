// iceWalk.ts: Everfrost and the sea. With it in hand the water freezes under the player's feet as they walk, and closes
// behind them; its frost, and an ice spell called down (arms/cataclysm.ts), freeze a whole floe. Each slab is a fixed
// collider on a grid, so the player's controller stands on it as on ground; ArmsVfx.jsx draws `slabs`.
import type { useRapier } from '@react-three/rapier';
import type { Point } from '../types/place.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { surfaceBlockUnderfoot } from '../world/climate.ts';
import { worldNow } from '../game/worldClock.ts';
import { NOTE } from '../powers/notes.ts';
import { aside } from '../powers/stage.ts';

/** The ice's face stands a little out of the water, over the waves and past where travel/ calls a body wet. */
export const ICE_TOP = SEA_LEVEL + 0.95;
/** A slab's side, metres, and half its depth. */
export const SLAB_M = 1.6;
const HALF_DEEP = 0.4;
/** How far round the feet it freezes, how long that lasts, and how long a floe does. */
const STEP_M = 4.6;
const STEP_MS = 7000;
export const FLOE_MS = 30000;
/** In its last moments a slab shakes, then goes under. */
export const CRACK_MS = 1200;
const CAP = 260;

export interface Slab { x: number; z: number; at: number; until: number; seed: number; body: { handle: number } | null }
export const slabs = new Map<string, Slab>();
type Physics = Pick<ReturnType<typeof useRapier>, 'world' | 'rapier'>;
/** Freezes asked for before the next frame has the physics world to lay them in. */
const asked: { x: number; z: number; r: number; ms: number }[] = [];

const wet = new Map<string, boolean>();
/** Whether open water stands over the middle of the cell. Told once: the world's seed settles it. */
function isWater(key: string, x: number, z: number) {
  let w = wet.get(key);
  if (w === undefined) {
    if (wet.size > 4000) wet.clear();
    w = !!surfaceBlockUnderfoot(x, z).isWater;
    wet.set(key, w);
  }
  return w;
}

/** A player's height, metres, and how near a swimmer the ice comes: their half width, and the way they go in a slow frame. */
const TALL_M = 1.8, ROOM_M = 1.3;
/** Whether the slab over (x, z) comes within `gap` metres of a body whose feet are `below` metres or more under its face. */
function closesOn(feet: Point | null, x: number, z: number, gap: number, below: number) {
  if (!feet || feet.y > ICE_TOP - below || feet.y + TALL_M < ICE_TOP - 2 * HALF_DEEP + 0.02) return false;
  return Math.hypot(Math.max(0, Math.abs(feet.x - x) - SLAB_M / 2), Math.max(0, Math.abs(feet.z - z) - SLAB_M / 2)) < gap;
}

function lay({ world, rapier }: Physics, x: number, z: number, r: number, ms: number, feet: Point | null) {
  const now = worldNow();
  let made = 0;
  const reach = Math.ceil(r / (SLAB_M * 0.866)) + 1;
  // Six-sided slabs, every other row half a slab along, so no straight seam runs through the ice.
  const row = SLAB_M * 0.866;
  const cx = Math.round(x / SLAB_M), cz = Math.round(z / row);
  for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
    const ix = cx + i, iz = cz + j;
    const px = (ix + (iz & 1) / 2) * SLAB_M, pz = iz * row;
    const far = Math.hypot(px - x, pz - z);
    if (far > r) continue;
    const key = `${ix},${iz}`;
    const had = slabs.get(key);
    if (had) { had.until = Math.max(had.until, now + ms); continue; }
    // A hole is left round a swimmer: the controller cannot leave a solid that closes on it, and held them there.
    if (slabs.size >= CAP || !isWater(key, px, pz) || closesOn(feet, px, pz, ROOM_M, 0.02)) continue;
    const body = world.createCollider(rapier.ColliderDesc.cuboid(SLAB_M / 2 + 0.05, HALF_DEEP, SLAB_M / 2 + 0.05).setTranslation(px, ICE_TOP - HALF_DEEP, pz));
    // The frost runs outward from where it began.
    slabs.set(key, { x: px, z: pz, at: now + far * 22, until: now + ms + far * 30, seed: Math.abs(Math.sin(ix * 12.9 + iz * 78.2)), body });
    made++;
  }
  return made;
}

/** Freeze the water within `r` metres of (x, z) for `ms`. */
export function freezeSea(x: number, z: number, r: number, ms = FLOE_MS) {
  if (asked.length < 8) asked.push({ x, z, r, ms });
  aside(() => [NOTE.sea, x, z, r]);
}

/** One frame. `feet` the player's feet, `holds` whether the frost is in their hand, `friends` where those stand who hold it too. Returns how many
 *  slabs it made. */
export function stepIce(physics: Physics, feet: Point | null, holds: boolean, friends: readonly Point[] = []) {
  const now = worldNow();
  let made = 0;
  for (const a of asked.splice(0)) made += lay(physics, a.x, a.z, a.r, a.ms, feet);
  if (feet && holds && feet.y > ICE_TOP - 1.8 && feet.y < ICE_TOP + 5) made += lay(physics, feet.x, feet.z, STEP_M, STEP_MS, feet);
  for (const f of friends) if (f.y > ICE_TOP - 1.8 && f.y < ICE_TOP + 5) made += lay(physics, f.x, f.z, STEP_M, STEP_MS, feet);
  for (const [key, s] of slabs) {
    if (now < s.until && !closesOn(feet, s.x, s.z, 0.3, 0.45)) continue; // one a swimmer is in all the same gives way
    drop(physics, s);
    slabs.delete(key);
  }
  return made;
}

function drop({ world }: Physics, s: Slab) {
  const c = s.body && world.getCollider(s.body.handle);
  if (c) world.removeCollider(c, true);
}

export function resetIce(physics?: Physics) {
  if (physics) for (const s of slabs.values()) drop(physics, s);
  slabs.clear();
  asked.length = 0;
  wet.clear();
}
