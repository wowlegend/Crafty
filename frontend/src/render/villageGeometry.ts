// villageGeometry.ts: where everything in the village (world/hubLayout.ts) stands, its walls, its smoke and its trodden ways. Pure but for three's math: the
// ground is handed in. What stands there is laid from its models by render/villageLaid.ts.
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { SMALL } from './small.ts';
import type { Point, Triple } from '../types/place.ts';
import { HUB_BUILDINGS, HUB_FIRE, HUB_FOOT_Y, WATCHTOWER, standsAt, type BuildingKind } from '../world/hubLayout.ts';
import { STONE_CORNERS, type Ground } from './villageGround.ts';
import { FLAT } from './villageLaid.ts';
import { HUB_PROPS, HUB_WALLS, HUB_PROP_WALLS, HUB_SMOKE, type Box, type PropKind } from '../world/hubDressing.ts';
import { HEARTH_Y } from '../world/homeAnchor.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import { bodyInStone, inWall, modelCollider, roofCollider, wallCollider, wallColumns, type Wall } from '../world/structureColliders.ts';

/** What stands in the village, by name: each a mesh of the props or a building. */
export type ThingKind = BuildingKind | PropKind | 'bunting' | 'plaza' | 'hearth' | 'terrace';
export interface Thing { kind: ThingKind; matrix: THREE.Matrix4 }

/** The height of the stone on the square and the terraces: a cell at y covers [y, y + 1). */
export const PAD_TOP = HEARTH_Y + 1;
/** The drawn ground at (x, z): a column's height lies at its middle and the surface half a cell over it; the mesh sags
 *  a few centimetres under that. */
export const landDrawn: Ground = (x, z) => surfaceBlockAt(x - 0.5, z - 0.5).groundY + 0.45;

const Y = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const FLAGS_LONG = 7; // building-props.glb's bunting, end to end, metres
/** Flowers, straw and the grass between the stones are drawn as such within this of a house. */
const GREEN_M = SMALL ? 22 : 40;

/** Everything that stands in the village.
 *  `ground(x, z)` is the drawn ground's height; `top` the stone's, on the square and the terraces. */
export function villageThings(ground: Ground, top: number) {
  const out: Thing[] = [];
  const stand = (kind: ThingKind, x: number, y: number, z: number, yaw: number) => out.push({ kind, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y, yaw), ONE) });
  stand('plaza', HUB_FIRE.x, top, HUB_FIRE.z, 0);
  stand('hearth', HUB_FIRE.x, top + 0.02, HUB_FIRE.z, 0);
  for (const b of HUB_BUILDINGS) {
    const { x, z } = standsAt(b);
    stand('terrace', b.pos[0] + 0.5, top, b.pos[1] + 0.5, 0);
    stand(b.kind, x, b.kind === 'watchtower' ? HUB_FOOT_Y : top + 0.04, z, b.rot);
  }
  for (const p of HUB_PROPS) {
    if (p.kind === 'bunting') {
      const a = new THREE.Vector3(p.from[0], ground(p.from[0], p.from[1]) + p.from[2], p.from[1]);
      const b = new THREE.Vector3(p.to[0], ground(p.to[0], p.to[1]) + p.to[2], p.to[1]);
      const d = b.clone().sub(a);
      const x = d.clone().normalize();
      const zAxis = new THREE.Vector3().crossVectors(x, Y).normalize();
      const yAxis = new THREE.Vector3().crossVectors(zAxis, x);
      const m = new THREE.Matrix4().makeBasis(x.multiplyScalar(d.length() / FLAGS_LONG), yAxis, zAxis);
      m.setPosition(a.add(b).multiplyScalar(0.5));
      out.push({ kind: p.kind, matrix: m });
    } else {
      const [x, z] = p.at;
      stand(p.kind, x, ground(x, z), z, p.yaw || 0);
      if (!FLAT.has(p.kind)) continue;
      // A stone in the path lies with the slope: level, its downhill edge would stand out of the grass.
      const up = new THREE.Vector3(ground(x - 0.5, z) - ground(x + 0.5, z), 1, ground(x, z - 0.5) - ground(x, z + 0.5)).normalize();
      const { matrix } = out[out.length - 1];
      matrix.premultiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, up)));
      // The earth is not as flat as it is: it lies as high as the highest of that under its rim, or it would be half buried.
      let over = 0;
      for (let k = 0; k < 16; k++) { const r = k % 2 ? 0.62 : 0.3, dx = r * Math.cos(k * 0.3927), dz = r * Math.sin(k * 0.3927); over = Math.max(over, ground(x + dx, z + dz) - ground(x, z) + (up.x * dx + up.z * dz) / up.y); }
      matrix.setPosition(x, ground(x, z) + 0.07 + Math.min(0.2, over), z);
    }
  }
  return out;
}

/** The stepping stones in the village's laid `floor`, where they lie last of all: what it answers takes up those whose ground `blocks` (the player's edits) says is dug
 *  away, for they would hang over the hole. */
export function steppingStones(things: readonly Thing[], floor: THREE.BufferGeometry) {
  const at = floor.getAttribute('position') as THREE.BufferAttribute, stones = things.filter(({ kind }) => kind === 'step' || kind === 'step2'), first = at.count - stones.length * STONE_CORNERS;
  let lie = stones.map(({ matrix: { elements: e } }, i) => { const x = Math.floor(e[12]), z = Math.floor(e[14]); return { cell: `${x}_${surfaceBlockAt(x, z).surfaceY}_${z}`, from: (first + i * STONE_CORNERS) * 3 }; });
  return (blocks: ReadonlyMap<string, number>) => {
    lie = lie.filter(({ cell, from }) => {
      if (blocks.get(cell) !== 0) return true;
      at.array.fill(0, from, from + STONE_CORNERS * 3); // all its corners in one place, it has no face
      at.addUpdateRange(from, STONE_CORNERS * 3);
      at.needsUpdate = true;
      return false;
    });
  };
}

/** Draws of a merged geometry what is for whoever stands `off` metres from it. */
export function drawFor(g: THREE.BufferGeometry, off: number) {
  const { from, simple } = g.userData.grown as { from: number; simple: number };
  if (off < GREEN_M) g.setDrawRange(from, Infinity); else g.setDrawRange(0, simple);
}

/** The chimneys' mouths, in the world. */
export const villageSmoke = (things: readonly Thing[]) => things.flatMap(({ kind, matrix }) => {
  const from = HUB_SMOKE[kind as BuildingKind];
  return from ? [{ p: new THREE.Vector3(...from.at).applyMatrix4(matrix), size: from.size }] : [];
});

const wallsOf: Partial<Record<ThingKind, readonly Box[]>> = { ...HUB_PROP_WALLS, ...HUB_WALLS };
/** The village's walls as boxes in the world. */
export function villageWalls(ground: Ground, top: number) {
  const out: Wall[] = [];
  const q0 = new THREE.Quaternion(), s = new THREE.Vector3(), t = new THREE.Vector3();
  for (const { kind, matrix } of villageThings(ground, top)) {
    const boxes = wallsOf[kind];
    if (!boxes || kind === 'watchtower') continue; // the tower is climbed: its own shape is its walls (HubModels)
    matrix.decompose(t, q0, s);
    for (const b of boxes) out.push({ p: new THREE.Vector3(...b.at).applyMatrix4(matrix), q: q0.clone(), half: b.half });
  }
  // The fire: a ring of stone to the knee, and its three horns.
  const c = new THREE.Vector3(HUB_FIRE.x, top, HUB_FIRE.z);
  for (let i = 0; i < 4; i++) out.push({ p: c.clone().setY(top + 0.15), q: new THREE.Quaternion().setFromAxisAngle(Y, (i * Math.PI) / 4), half: [1.3, 0.36, 0.55] });
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + (i * 2 * Math.PI) / 3;
    out.push({ p: new THREE.Vector3(c.x + Math.cos(a) * 1.42, top + 0.8, c.z - Math.sin(a) * 1.42), q: new THREE.Quaternion(), half: [0.26, 1.05, 0.26] });
  }
  return out;
}

/** What makes the village solid: each part with whether it would close on a body at `p`, whom it waits for (HubModels.tsx). */
export function villageSolids(world: RAPIER.World, rapier: typeof RAPIER, { tower, roofs }: { tower: THREE.BufferGeometry | null; roofs: THREE.BufferGeometry | null }, ground: Ground, top: number) {
  const at: Triple = [WATCHTOWER.x, WATCHTOWER.y, WATCHTOWER.z];
  const out = villageWalls(ground, top).map((w) => ({ in: (p: Point) => inWall(w, p), make: () => wallCollider(world, rapier, w) }));
  if (tower) out.push({ in: (p) => bodyInStone(tower, at, 0, p), make: () => modelCollider(world, rapier, tower, at, 0, 'wood') });
  if (roofs) out.push({ in: () => false, make: () => roofCollider(world, rapier, roofs) });
  return out;
}

/** Between these heights over the stone a house is a wall to a monster's feet: from more than a step under it, so a cellar
 *  dug below is open, to lower than every roof. A wall that a body steps over or walks under is none. */
const WALL_FOOT_M = -1, WALL_TOP_M = 3;
const STEP_M = 0.7, HEAD_M = 1.2;
/** The lodge is longer than a monster sees round (it looks four cells off, game/localPath.ts): one straight behind it would
 *  stand there all night, so to them its hall is open from the door to the back, this far either side of its middle. */
const HALL_M = 1;
/** The ground columns the village fills and the heights between which they are walls, for world/groundIndex.ts setWalls. */
export function villageColumns(ground: Ground = landDrawn, top = PAD_TOP): [columns: [x: number, z: number][], foot: number, top: number] {
  const tower = villageThings(ground, top).find((v) => v.kind === 'watchtower')!;
  const boxes = HUB_WALLS.watchtower.map((b): Wall => ({ p: new THREE.Vector3(...b.at).applyMatrix4(tower.matrix), q: new THREE.Quaternion(), half: b.half }));
  const lodge = HUB_BUILDINGS.find((b) => b.kind === 'lodge')!, { x, z } = standsAt(lodge), c = Math.cos(lodge.rot), s = Math.sin(lodge.rot);
  const inHall = ([cx, cz]: [number, number]) => Math.abs((cx + 0.5 - x) * c - (cz + 0.5 - z) * s) < HALL_M && Math.hypot(cx - x, cz - z) < 8;
  return [wallColumns([...villageWalls(ground, top), ...boxes], top + STEP_M, top + HEAD_M).filter((col) => !inHall(col)), top + WALL_FOOT_M, top + WALL_TOP_M];
}
