// villageGeometry.ts: the village (world/hubLayout.js) set out from its models as a few merged geometries, with the light
// of its lanterns and its fire painted onto them. Pure but for three's math: the models and the ground are handed in.
import * as THREE from 'three';
import { HUB_BUILDINGS, HUB_FIRE, HUB_FOOT_Y, standsAt } from '../world/hubLayout.ts';
import { villageGround } from './villageGround.ts';
import { HUB_PROPS, HUB_LIGHTS, HUB_WALLS, HUB_PROP_WALLS, HUB_SMOKE } from '../world/hubDressing.ts';
import { wallColumns } from '../world/structureColliders.ts';

const Y = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
/** What lies flat under foot: drawn apart, since it throws no shadow. */
const FLAT = new Set(['plaza', 'terrace', 'step', 'step2']);
const FLAGS_LONG = 7; // building-props.glb's bunting, end to end, metres
const FIRE_LIGHT = { up: 1.5, reach: 15, power: 1.7 };

/** Everything that stands in the village: [{ kind, model, matrix }], each `kind` a mesh of the props or a building.
 *  `ground(x, z)` is the drawn ground's height; `top` the stone's, on the square and the terraces. */
export function villageThings(ground, top: number) {
  const out = [];
  const stand = (kind: string, x, y, z, yaw: number) => out.push({ kind, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y, yaw), ONE) });
  stand('plaza', HUB_FIRE.x, top, HUB_FIRE.z, 0);
  stand('hearth', HUB_FIRE.x, top + 0.02, HUB_FIRE.z, 0);
  for (const b of HUB_BUILDINGS) {
    const { x, z } = standsAt(b);
    stand('terrace', b.pos[0] + 0.5, top, b.pos[1] + 0.5, 0);
    stand(b.kind, x, b.kind === 'watchtower' ? HUB_FOOT_Y : top + 0.04, z, b.rot);
  }
  for (const p of HUB_PROPS) {
    if (p.from) {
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

/** The night lights in the world: [{ p, reach, power }]. */
export function villageLights(things) {
  const out = [];
  for (const { kind, matrix } of things) {
    for (const l of HUB_LIGHTS[kind] || []) out.push({ p: new THREE.Vector3(...l.at).applyMatrix4(matrix), reach: l.reach, power: l.power });
  }
  return out;
}

/** A light's fall on a point with normal n: soft at the lamp, gone at its reach, wrapped a little round a form. */
function fall(l, x: number, y: number, z: number, nx: number, ny: number, nz: number) {
  const dx = l.p.x - x, dy = l.p.y - y, dz = l.p.z - z;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > l.reach * l.reach) return 0;
  const d = Math.sqrt(d2) || 1e-3;
  const facing = ((dx * nx + dy * ny + dz * nz) / d + 0.3) / 1.3;
  if (facing <= 0) return 0;
  const edge = 1 - d2 / (l.reach * l.reach);
  return l.power * facing * edge * edge / (1 + d2 * 0.22);
}

/** `parts` ([{ geometry, matrix }]) merged into one geometry in the world's own space, with the lights painted on. */
export function mergeVillage(parts, lights, fire) {
  let n = 0, m = 0;
  for (const { geometry: g } of parts) { n += g.getAttribute('position').count; m += g.index.count; }
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Uint8Array(n * 4), F = new Uint8Array(n * 4), L = new Float32Array(n * 2), A = new Float32Array(n * 3);
  const I = new Uint32Array(m);
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  let o = 0, io = 0;
  for (const { geometry: g, matrix } of parts) {
    const p = g.getAttribute('position'), q = g.getAttribute('normal');
    nm.getNormalMatrix(matrix);
    const box = new THREE.Box3().setFromBufferAttribute(p).applyMatrix4(matrix);
    const near = lights.filter((l) => box.distanceToPoint(l.p) < l.reach);
    for (let i = 0; i < p.count; i++) {
      const k = o + i;
      v.fromBufferAttribute(p, i).applyMatrix4(matrix).toArray(P, k * 3);
      v.fromBufferAttribute(q, i).applyMatrix3(nm).normalize().toArray(N, k * 3);
      const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2], a = N[k * 3], b = N[k * 3 + 1], c = N[k * 3 + 2];
      let s = 0;
      for (const l of near) s += fall(l, x, y, z, a, b, c);
      L[k * 2] = s;
      L[k * 2 + 1] = fall(fire, x, y, z, a, b, c);
    }
    C.set(g.getAttribute('color').array, o * 4);
    F.set(g.getAttribute('fx').array, o * 4);
    A.set((g.getAttribute('loc') || p).array, o * 3);
    for (let i = 0; i < g.index.count; i++) I[io + i] = g.index.array[i] + o;
    o += p.count; io += g.index.count;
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
  return out;
}

/**
 * The village's geometries: { near, floor, far, smoke }, and `ways`, which makes the lanes. `models` is { kind: { near, far? } } with every prop under its
 * own name as { near }; a kind that failed to load is left out. `far` is the houses alone, simply; `smoke` the chimney
 * mouths, [{ p, size }].
 */
export function buildVillage(models, ground, top: number) {
  const things = villageThings(ground, top);
  const lights = villageLights(things);
  const fire = { p: new THREE.Vector3(HUB_FIRE.x, top + FIRE_LIGHT.up, HUB_FIRE.z), reach: FIRE_LIGHT.reach, power: FIRE_LIGHT.power };
  const pick = (want, detail: string) => things.filter((t) => models[t.kind]?.[detail] && want(t)).map((t) => ({ geometry: models[t.kind][detail], matrix: t.matrix }));
  const smoke = things.filter((t) => HUB_SMOKE[t.kind] && models[t.kind]).map((t) => ({ p: new THREE.Vector3(...HUB_SMOKE[t.kind].at).applyMatrix4(t.matrix), size: HUB_SMOKE[t.kind].size }));
  return {
    /** The trodden ways, once the land they lie on is in: `drawn(x, z)` its own height. */
    ways: (drawn) => mergeVillage(villageGround(drawn), lights, fire),
    near: mergeVillage(pick((t) => !FLAT.has(t.kind), 'near'), lights, fire),
    floor: mergeVillage(pick((t) => FLAT.has(t.kind), 'near'), lights, fire),
    far: mergeVillage(pick((t) => !!models[t.kind].far, 'far'), lights, fire),
    smoke,
  };
}

/** The village's walls as boxes in the world: [{ p, q (quaternion), half: [x, y, z] }]. */
export function villageWalls(ground, top) {
  const out = [];
  const q0 = new THREE.Quaternion(), s = new THREE.Vector3(), t = new THREE.Vector3();
  for (const { kind, matrix } of villageThings(ground, top)) {
    const boxes = HUB_WALLS[kind] || HUB_PROP_WALLS[kind];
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

/** Between these heights over the stone a house is a wall to a monster's feet: from more than a step under it, so a cellar
 *  dug below is open, to lower than every roof. A wall that a body steps over or walks under is none. */
export const WALL_FOOT_M = -1, WALL_TOP_M = 3;
const STEP_M = 0.7, HEAD_M = 1.2;
/** The lodge is longer than a monster sees round (it looks four cells off, game/localPath.ts): one straight behind it would
 *  stand there all night, so to them its hall is open from the door to the back, this far either side of its middle. */
const HALL_M = 1;
/** The ground columns the village fills, for world/groundIndex.js setWalls. */
export function villageColumns(ground, top: number) {
  const tower = villageThings(ground, top).find((v) => v.kind === 'watchtower');
  const boxes = HUB_WALLS.watchtower.map((b) => ({ p: new THREE.Vector3(...b.at).applyMatrix4(tower.matrix), q: new THREE.Quaternion(), half: b.half }));
  const lodge = HUB_BUILDINGS.find((b) => b.kind === 'lodge'), { x, z } = standsAt(lodge), c = Math.cos(lodge.rot), s = Math.sin(lodge.rot);
  const inHall = ([cx, cz]) => Math.abs((cx + 0.5 - x) * c - (cz + 0.5 - z) * s) < HALL_M && Math.hypot(cx - x, cz - z) < 8;
  return wallColumns([...villageWalls(ground, top), ...boxes], top + STEP_M, top + HEAD_M).filter((col) => !inHall(col));
}
