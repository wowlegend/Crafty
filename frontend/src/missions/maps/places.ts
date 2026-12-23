// places.ts — where everything of the Three Maps stands in this world: the pirate sea's own places (sea/pirateSea.js) and what
// the mission sets down on them, in world metres. A yaw turns a thing whose front is along -z.
import { SEA_LEVEL } from '../../world/oceanProfile.js';
import { surfaceBlockAt } from '../../world/climate.js';
import { CAVE_FLOOR, CHAMBER, MOUTH } from './cave.ts';

export interface Vec { x: number; y: number; z: number }
export interface Flat { x: number; z: number }
export interface Berth extends Flat { yaw: number }
export interface Isle extends Flat { id: string; r: number; top: number; land: Berth & { shore: Vec }; spots: Record<string, Vec> }
/** The mission's ground: the whole sea, its floor the still water. */
export interface MapsSite extends Flat { seal: Flat; turn: number; floor: number; yaw: number; cove: Vec & { yaw: number; berth: Berth; oldMan: Vec; tavern: Vec & { yaw: number }; dock: { to: Flat } }; islands: readonly Isle[] }

export interface Stand extends Vec { yaw: number }
export interface Places {
  isle(id: string): Isle;
  captain: Stand; tavern: Stand;
  wreck: Stand; kegs: Vec; wreckBox: Stand;
  eyes: readonly [Stand, Stand]; gate: Stand; caveBox: Stand; caveMiddle: Vec;
  /** The trodden way from the beach to the ledge under the jaw, corner by corner. */
  climb: readonly Vec[];
  /** The skull's middle, for its face. */
  skull: Stand;
  x: Stand;
  hoards: readonly Stand[];
  /** Where a bottle floats when nobody knows where she sank. */
  drift: Flat;
}

const known = new WeakMap<MapsSite, Places>();
/** The places of `site`, worked out once for each world. */
export function placesOf(site: MapsSite): Places {
  let p = known.get(site);
  if (p) return p;
  const isle = (id: string) => site.islands.find((i) => i.id === id)!;
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  /** A step in the sea's frame from a place, on the ground there or `up` over the sea. */
  const from = (a: Flat, u: number, v: number, up?: number): Vec => {
    const x = a.x + u * c + v * s, z = a.z - u * s + v * c;
    return { x, y: up === undefined ? (surfaceBlockAt(x, z).groundY as number) + 0.5 : SEA_LEVEL + up, z };
  };
  const to = (v: Vec, yaw = 0): Stand => ({ ...v, yaw: site.yaw + yaw });
  const wreck = isle('wreck').spots.hull, skull = isle('skull'), reef = isle('reef'), gap = reef.spots.gap1;
  p = {
    isle,
    captain: to(site.cove.oldMan), tavern: to(site.cove.tavern, Math.PI),
    // Her keel is to the sea and the powder against it (props/wreckShape.ts), where a gun can find it; the box is in her hold.
    wreck: to(from(wreck, 0, 0), Math.PI), kegs: from(wreck, 0.3, 4.4), wreckBox: to(from(wreck, -1.3, -1.3), Math.PI),
    eyes: [to(from(skull, -7.9, 5.6)), to(from(skull, 7.9, 5.6))],
    gate: to(from(skull, 0, MOUTH.v - 2.2, CAVE_FLOOR), Math.PI), caveBox: to(from(skull, 0, CHAMBER.v - 5, CAVE_FLOOR), Math.PI), caveMiddle: from(skull, 0, CHAMBER.v, CAVE_FLOOR),
    climb: [skull.spots.turn, skull.spots.bend, skull.spots.ledge],
    skull: to({ x: skull.x, y: SEA_LEVEL, z: skull.z }),
    x: to(isle('sleeper').spots.treasure),
    hoards: [1, 2, 3, 4, 5].map((n) => to(isle(`secret${n}`).spots.hoard, Math.PI)),
    drift: { x: reef.x + ((gap.x - reef.x) * 86) / 52, z: reef.z + ((gap.z - reef.z) * 86) / 52 },
  };
  known.set(site, p);
  return p;
}
