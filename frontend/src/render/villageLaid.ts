// villageLaid.ts: the village's models laid where they stand (render/villageGeometry.ts says where) as a few merged geometries, with the light of its
// lanterns and its fire painted onto them. Pure but for three's math: a worker does it (render/place.worker.ts). On the page its half a second of small
// steps stood behind all else a first visit gets ready, and on a slow Mac the people stood on bare ground for twenty-five.
import * as THREE from 'three';
import { HUB_FIRE } from '../world/hubLayout.ts';
import { HUB_LIGHTS, HUB_WALLS } from '../world/hubDressing.ts';
import type { Part } from './villageGround.ts';
import type { Place } from './placeFile.ts';
import type { Thing, ThingKind } from './villageGeometry.ts';
import { grow } from './villageGreen.ts';

interface Lamp { p: THREE.Vector3; reach: number; power: number }
/** A kind's meshes: as it is seen close by, a simple one for far off, and what the player bumps into. */
export type Models = Partial<Record<string, { near?: THREE.BufferGeometry; far?: THREE.BufferGeometry; solid?: THREE.BufferGeometry }>>;

/** What lies flat under foot: drawn apart, since it throws no shadow. */
export const FLAT: ReadonlySet<ThingKind> = new Set<ThingKind>(['plaza', 'terrace', 'step', 'step2']);
const FIRE_LIGHT = { up: 1.5, reach: 15, power: 1.7 };
export const fireLight = (top: number): Lamp => ({ p: new THREE.Vector3(HUB_FIRE.x, top + FIRE_LIGHT.up, HUB_FIRE.z), reach: FIRE_LIGHT.reach, power: FIRE_LIGHT.power });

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

/**
 * The village's geometries. `models` has every prop under its own name; a kind that failed to load is left out. Each of `houses` is a geometry of its
 * own, so that one behind the eye is not drawn; `about` is all that stands between them, `far` the houses together, simply; `roofs` as villageRoofs says.
 */
export function layVillage(models: Models, things: readonly Thing[], top: number) {
  const lights = villageLights(things), fire = fireLight(top);
  const pick = (detail: 'near' | 'far', want: (kind: ThingKind) => boolean = () => true) => things.flatMap(({ kind, matrix }): Part[] => {
    const geometry = models[kind]?.[detail];
    return geometry && want(kind) ? [{ geometry, matrix }] : [];
  });
  const isHouse = (kind: ThingKind) => kind in HUB_WALLS, laid = (parts: readonly Part[]) => mergeVillage(parts, lights, fire);
  return {
    houses: things.flatMap(({ kind, matrix }) => { const geometry = isHouse(kind) && models[kind]?.near; return geometry ? [{ kind, geometry: laid([{ geometry, matrix }]) }] : []; }),
    about: laid(pick('near', (kind) => !FLAT.has(kind) && !isHouse(kind))),
    floor: laid(pick('near', (kind) => FLAT.has(kind))),
    far: laid(pick('far')),
    tower: models.watchtower?.solid ?? null,
    roofs: villageRoofs(models, things),
  };
}

/** A model file's meshes among the models: every prop under its own name, and what grows on each grown (villageGreen.ts). */
export function addModel(to: Models, kind: string, parts: Place, small: boolean) {
  if (kind === 'props') for (const [name, g] of Object.entries(parts)) to[name] = { near: g && grow(name, g, small) };
  else to[kind] = { ...parts, near: parts.near && grow(kind, parts.near, small) };
}

/** From here up a house is roof and beams, metres over its foot: over any head that walks in it. */
const EAVES_M = 2.2;
/** The village's roofs, in the world, as one shape: what a camera behind the hero must not go through, and what a glider lands on. A gable or a chimney
 *  drawn in one piece from the ground up is part of them from the eaves up: without it whoever flew at one ended inside the house. */
export function villageRoofs(models: Models, things: readonly Thing[]): THREE.BufferGeometry | null {
  const at: number[] = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], cut: number[] = [], q = new THREE.Vector3();
  for (const { kind, matrix } of things) {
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
