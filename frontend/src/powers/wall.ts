// wall.ts: the ice and the stone a power stands up out of the ground stop whoever comes: a box for the player, and its cells in the
// land's index, by which every monster walks and a blow, an arrow and a spell are stopped (world/placedCellColliders.ts shut).
import type { useRapier } from '@react-three/rapier';
import type { Mob } from '../ecs/entity.ts';
import { alliesQuery, mobsQuery } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods.ts';
import { bodyRadius } from '../game/mobSlide.ts';
import { worldNow } from '../game/worldClock.ts';
import { players } from '../net/players.ts';
import type { Point, Triple } from '../types/place.ts';
import { pillars, type Pillar } from './fields.ts';
import { spikes, type Spike } from './spells.ts';

type Physics = Pick<ReturnType<typeof useRapier>, 'world' | 'rapier'>;
type Stood = Spike | Pillar;
const HALF_M = 0.5, PLAYER_M = 0.45, PILLAR_TALL_M = 2.4;
/** Its last moments, when it is on its way back into the ground. */
const SINKS_MS = 300;

const walls = new Map<Stood, { box: { handle: number }; open(): void }>();
const isMatter = (p: Pillar) => p.el === 'frost' || p.el === 'steel' || p.el === 'dust';
const tallOf = (s: Stood) => ('h' in s ? s.h : PILLAR_TALL_M);

function cellsOf(s: Stood): Triple[] {
  const lo = Math.floor(s.y + 0.5), hi = Math.max(lo + 1, Math.floor(s.y + tallOf(s) - 0.4)), cells = new Map<string, Triple>();
  // A ridge's ice stands a little over a metre apart: halfway to the next one too, or a column between two would be a door.
  for (const m of 'yaw' in s ? [-0.58, 0, 0.58] : [0]) {
    const x = Math.floor(s.x + ('yaw' in s ? Math.sin(s.yaw) : 0) * m), z = Math.floor(s.z + ('yaw' in s ? Math.cos(s.yaw) : 0) * m);
    for (let y = lo; y <= hi; y++) cells.set(`${x} ${y} ${z}`, [x, y, z]);
  }
  return [...cells.values()];
}
/** Whether nobody is where it stands: it closes on no body, since none could leave it. */
function isClear(s: Stood, cells: readonly Triple[]) {
  const off = (p: Point, x: number, z: number) => Math.hypot(Math.max(0, Math.abs(p.x - x) - HALF_M), Math.max(0, Math.abs(p.z - z) - HALF_M));
  const apart = (p: Point, r: number) => Math.abs(p.y - s.y) > tallOf(s) + 1.2 || (off(p, s.x, s.z) > r && cells.every(([x, , z]) => off(p, x + 0.5, z + 0.5) > r));
  const free = (e: Mob) => apart(e.position, bodyRadius(e));
  return players().every((p) => apart(p, PLAYER_M)) && mobsQuery.entities.every(free) && (alliesQuery.entities as Mob[]).every(free);
}
function drop({ world }: Physics, s: Stood) {
  const w = walls.get(s)!, box = world.getCollider(w.box.handle);
  if (box) world.removeCollider(box, true);
  w.open();
  walls.delete(s);
}

/** Every frame, after what stands was stepped. */
export function stepWalls(physics: Physics) {
  if (!walls.size && !spikes.length && !pillars.length) return;
  const now = worldNow(), stands = (s: Stood) => now < s.until - SINKS_MS;
  for (const s of walls.keys()) if (!stands(s) || !(spikes.includes(s as Spike) || pillars.includes(s as Pillar))) drop(physics, s);
  for (const s of [...spikes, ...pillars.filter(isMatter)]) {
    if (walls.has(s) || !stands(s)) continue;
    const cells = cellsOf(s), half = tallOf(s) / 2;
    if (!isClear(s, cells)) continue;
    const box = physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(HALF_M, half, HALF_M).setTranslation(s.x, s.y + half, s.z));
    walls.set(s, { box, open: GameMethods.placedCells?.shut(cells) ?? (() => {}) });
  }
}
export function dropWalls(physics: Physics) { for (const s of [...walls.keys()]) drop(physics, s); }
