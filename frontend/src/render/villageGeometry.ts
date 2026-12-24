// villageGeometry.ts: the village (world/hubLayout.ts) set out from its models as a few merged geometries, with the light
// of its lanterns and its fire painted onto them. Pure but for three's math: the models and the ground are handed in.
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { SMALL } from './sward/swardShaders.ts';
import type { Point, Triple } from '../types/place.ts';
import { HUB_BUILDINGS, HUB_FIRE, HUB_FOOT_Y, WATCHTOWER, standsAt, type BuildingKind } from '../world/hubLayout.ts';
import { villageGround, type Ground, type Part } from './villageGround.ts';
import { HUB_PROPS, HUB_LIGHTS, HUB_WALLS, HUB_PROP_WALLS, HUB_SMOKE, type Box, type PropKind } from '../world/hubDressing.ts';
import { bodyInStone, inWall, modelCollider, roofCollider, wallCollider, wallColumns, type Wall } from '../world/structureColliders.ts';

/** What stands in the village, by name: each a mesh of the props or a building. */
type ThingKind = BuildingKind | PropKind | 'bunting' | 'plaza' | 'hearth' | 'terrace';
interface Thing { kind: ThingKind; matrix: THREE.Matrix4 }
interface Lamp { p: THREE.Vector3; reach: number; power: number }
/** A kind's meshes: as it is seen close by, a simple one for far off, and what the player bumps into. */
export type Models = Partial<Record<string, { near?: THREE.BufferGeometry; far?: THREE.BufferGeometry; solid?: THREE.BufferGeometry }>>;

const Y = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
/** What lies flat under foot: drawn apart, since it throws no shadow. */
const FLAT: ReadonlySet<ThingKind> = new Set<ThingKind>(['plaza', 'terrace', 'step', 'step2']);
const FLAGS_LONG = 7; // building-props.glb's bunting, end to end, metres
/** Flowers, straw and the grass between the stones are drawn as such within this of a house. */
const GREEN_M = SMALL ? 22 : 40;
const FIRE_LIGHT = { up: 1.5, reach: 15, power: 1.7 };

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
      matrix.premultiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, up))).setPosition(x, ground(x, z) + 0.03, z);
    }
  }
  return out;
}

/** The night lights in the world. */
export function villageLights(things: readonly Thing[]) {
  const out: Lamp[] = [];
  for (const { kind, matrix } of things) {
    for (const l of HUB_LIGHTS[kind as keyof typeof HUB_LIGHTS] ?? []) out.push({ p: new THREE.Vector3(...l.at).applyMatrix4(matrix), reach: l.reach, power: l.power });
  }
  return out;
}

/** A light's fall on a point with normal n: soft at the lamp, gone at its reach, wrapped a little round a form. */
function fall(l: Lamp, x: number, y: number, z: number, nx: number, ny: number, nz: number) {
  const dx = l.p.x - x, dy = l.p.y - y, dz = l.p.z - z;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > l.reach * l.reach) return 0;
  const d = Math.sqrt(d2) || 1e-3;
  const facing = ((dx * nx + dy * ny + dz * nz) / d + 0.3) / 1.3;
  if (facing <= 0) return 0;
  const edge = 1 - d2 / (l.reach * l.reach);
  return l.power * facing * edge * edge / (1 + d2 * 0.22);
}

/** `parts` merged into one geometry in the world's own space, with the lights painted on. */
export function mergeVillage(parts: readonly Part[], lights: readonly Lamp[], fire: Lamp) {
  let n = 0, m = 0;
  for (const { geometry: g } of parts) { n += g.getAttribute('position').count; m += g.index!.count; }
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Uint8Array(n * 4), F = new Uint8Array(n * 4), L = new Float32Array(n * 2), A = new Float32Array(n * 3);
  const I = new Uint32Array(m);
  const nm = new THREE.Matrix3();
  // What is drawn from far off alone goes first, and what is drawn only close by last (villageGreen.ts).
  const cuts = parts.map(({ geometry: g }) => { const { marks = 0, own = g.index!.count - marks } = g.userData as { marks?: number; own?: number }; return [0, marks, marks + own, g.index!.count]; });
  const total = [0, 1, 2].map((k) => cuts.reduce((sum, cut) => sum + cut[k + 1] - cut[k], 0)), next = [0, total[0], total[0] + total[1]];
  let o = 0;
  for (const [at, { geometry: g, matrix }] of parts.entries()) {
    const p = g.getAttribute('position') as THREE.BufferAttribute, from = p.array, turned = g.getAttribute('normal').array;
    const t = matrix.elements, u = nm.getNormalMatrix(matrix).elements;
    const box = new THREE.Box3().setFromBufferAttribute(p).applyMatrix4(matrix);
    const near = lights.filter((l) => box.distanceToPoint(l.p) < l.reach);
    for (let i = 0; i < p.count; i++) {
      // By hand: a hundred thousand corners, and through three's vectors each took five times as long.
      const k = o + i, px = from[i * 3], py = from[i * 3 + 1], pz = from[i * 3 + 2], qx = turned[i * 3], qy = turned[i * 3 + 1], qz = turned[i * 3 + 2];
      const x = t[0] * px + t[4] * py + t[8] * pz + t[12], y = t[1] * px + t[5] * py + t[9] * pz + t[13], z = t[2] * px + t[6] * py + t[10] * pz + t[14];
      let a = u[0] * qx + u[3] * qy + u[6] * qz, b = u[1] * qx + u[4] * qy + u[7] * qz, c = u[2] * qx + u[5] * qy + u[8] * qz, s = 0;
      const long = Math.sqrt(a * a + b * b + c * c) || 1;
      a /= long; b /= long; c /= long;
      P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = z;
      N[k * 3] = a; N[k * 3 + 1] = b; N[k * 3 + 2] = c;
      for (const l of near) s += fall(l, x, y, z, a, b, c);
      L[k * 2] = s;
      L[k * 2 + 1] = fall(fire, x, y, z, a, b, c);
    }
    C.set(g.getAttribute('color').array, o * 4);
    F.set(g.getAttribute('fx').array, o * 4);
    A.set((g.getAttribute('loc') || p).array, o * 3);
    const index = g.index!;
    for (let k = 0; k < 3; k++) for (let i = cuts[at][k]; i < cuts[at][k + 1]; i++) I[next[k]++] = index.array[i] + o;
    o += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.BufferAttribute(C, 4, true));
  out.setAttribute('fx', new THREE.BufferAttribute(F, 4, true));
  out.setAttribute('lamp', new THREE.BufferAttribute(L, 2));
  out.setAttribute('loc', new THREE.BufferAttribute(A, 3));
  out.setIndex(new THREE.BufferAttribute(I, 1));
  out.computeBoundingSphere();
  out.userData.grown = { from: total[0], simple: total[0] + total[1] };
  return out;
}

/** Draws of a merged geometry what is for whoever stands `off` metres from it. */
export function drawFor(g: THREE.BufferGeometry, off: number) {
  const { from, simple } = g.userData.grown as { from: number; simple: number };
  if (off < GREEN_M) g.setDrawRange(from, Infinity); else g.setDrawRange(0, simple);
}

/**
 * The village's geometries, and `ways`, which makes the lanes. `models` has every prop under its own name; a kind that failed to
 * load is left out. Each of `houses` is a geometry of its own, so that one behind the eye is not drawn; `about` is all that stands
 * between them, `far` the houses together, simply; `smoke` the chimney mouths. `rest`: waited for before each piece of the work.
 */
export async function buildVillage(models: Models, ground: Ground, top: number, rest: () => Promise<void>) {
  const things = villageThings(ground, top);
  const lights = villageLights(things);
  const fire = { p: new THREE.Vector3(HUB_FIRE.x, top + FIRE_LIGHT.up, HUB_FIRE.z), reach: FIRE_LIGHT.reach, power: FIRE_LIGHT.power };
  const pick = (detail: 'near' | 'far', want: (kind: ThingKind) => boolean = () => true) => things.flatMap(({ kind, matrix }): Part[] => {
    const geometry = models[kind]?.[detail];
    return geometry && want(kind) ? [{ geometry, matrix }] : [];
  });
  const smoke = things.flatMap(({ kind, matrix }) => {
    const from = models[kind] && HUB_SMOKE[kind as BuildingKind];
    return from ? [{ p: new THREE.Vector3(...from.at).applyMatrix4(matrix), size: from.size }] : [];
  });
  const isHouse = (kind: ThingKind) => kind in HUB_WALLS;
  const laid = async (parts: readonly Part[]) => { await rest(); return mergeVillage(parts, lights, fire); };
  const houses: { kind: ThingKind; geometry: THREE.BufferGeometry }[] = [];
  for (const { kind, matrix } of things) if (isHouse(kind) && models[kind]?.near) houses.push({ kind, geometry: await laid([{ geometry: models[kind]!.near!, matrix }]) });
  return {
    /** The trodden ways, once the land they lie on is in: `drawn(x, z)` its own height. */
    ways: (drawn: Ground) => mergeVillage(villageGround(drawn), lights, fire),
    houses,
    about: await laid(pick('near', (kind) => !FLAT.has(kind) && !isHouse(kind))),
    floor: await laid(pick('near', (kind) => FLAT.has(kind))),
    far: await laid(pick('far')),
    smoke,
  };
}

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

/** From here up a house is roof and beams, metres over its foot: over any head that walks in it. */
const EAVES_M = 2.2;
/** The village's roofs, in the world, as one shape: what a camera behind the hero must not go through, and what a glider lands on. A gable or a chimney
 *  drawn in one piece from the ground up is part of them from the eaves up: without it whoever flew at one ended inside the house. */
export function villageRoofs(models: Models, ground: Ground, top: number): THREE.BufferGeometry | null {
  const at: number[] = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], cut: number[] = [], q = new THREE.Vector3();
  for (const { kind, matrix } of villageThings(ground, top)) {
    const far = kind in HUB_WALLS && kind !== 'watchtower' ? models[kind]?.far : null, p = far?.getAttribute('position');
    if (!far || !p) continue;
    const n = far.index?.count ?? p.count;
    for (let i = 0; i + 2 < n; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, far.index ? far.index.getX(i + k) : i + k);
      // What of it lies over the eaves: nothing, itself or a corner of it, or all but a corner.
      cut.length = 0;
      for (let k = 0; k < 3; k++) {
        const a = v[k], b = v[(k + 1) % 3];
        if (a.y >= EAVES_M) q.copy(a).applyMatrix4(matrix).toArray(cut, cut.length);
        if (a.y >= EAVES_M !== b.y >= EAVES_M) q.lerpVectors(a, b, (EAVES_M - a.y) / (b.y - a.y)).applyMatrix4(matrix).toArray(cut, cut.length);
      }
      for (let k = 3; k + 3 < cut.length; k += 3) at.push(cut[0], cut[1], cut[2], ...cut.slice(k, k + 6));
    }
  }
  return at.length ? new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)) : null;
}

/** What makes the village solid: each part with whether it would close on a body at `p`, whom it waits for (HubModels.tsx). */
export function villageSolids(world: RAPIER.World, rapier: typeof RAPIER, { tower, roofs }: { tower?: THREE.BufferGeometry; roofs: THREE.BufferGeometry | null }, ground: Ground, top: number) {
  const at: Triple = [WATCHTOWER.x, WATCHTOWER.y, WATCHTOWER.z];
  const out = villageWalls(ground, top).map((w) => ({ in: (p: Point) => inWall(w, p), make: () => wallCollider(world, rapier, w) }));
  if (tower) out.push({ in: (p) => bodyInStone(tower, at, 0, p), make: () => modelCollider(world, rapier, tower, at, 0, true) });
  if (roofs) out.push({ in: () => false, make: () => roofCollider(world, rapier, roofs) });
  return out;
}

/** Between these heights over the stone a house is a wall to a monster's feet: from more than a step under it, so a cellar
 *  dug below is open, to lower than every roof. A wall that a body steps over or walks under is none. */
export const WALL_FOOT_M = -1, WALL_TOP_M = 3;
const STEP_M = 0.7, HEAD_M = 1.2;
/** The lodge is longer than a monster sees round (it looks four cells off, game/localPath.ts): one straight behind it would
 *  stand there all night, so to them its hall is open from the door to the back, this far either side of its middle. */
const HALL_M = 1;
/** The ground columns the village fills, for world/groundIndex.ts setWalls. */
export function villageColumns(ground: Ground, top: number) {
  const tower = villageThings(ground, top).find((v) => v.kind === 'watchtower')!;
  const boxes = HUB_WALLS.watchtower.map((b): Wall => ({ p: new THREE.Vector3(...b.at).applyMatrix4(tower.matrix), q: new THREE.Quaternion(), half: b.half }));
  const lodge = HUB_BUILDINGS.find((b) => b.kind === 'lodge')!, { x, z } = standsAt(lodge), c = Math.cos(lodge.rot), s = Math.sin(lodge.rot);
  const inHall = ([cx, cz]: [number, number]) => Math.abs((cx + 0.5 - x) * c - (cz + 0.5 - z) * s) < HALL_M && Math.hypot(cx - x, cz - z) < 8;
  return wallColumns([...villageWalls(ground, top), ...boxes], top + STEP_M, top + HEAD_M).filter((col) => !inHall(col));
}
