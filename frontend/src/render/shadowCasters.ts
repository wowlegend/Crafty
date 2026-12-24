// shadowCasters.ts — what throws a shadow and has moved since the frame before, and how far. The sun's map is drawn again once something in its reach has
// gone as far as it can show (shadowSchedule.ts), and stays as it is while nothing has. Nothing has to say so of itself: the frame's one walk through the
// world (oneWalk.ts) hands over all it found, and the crowd its bodies, whose own meshes are not drawn. So a bell that swings, a friend, a mount and the
// hero's breath are all seen, and four neighbours who breathe seven hundred metres off are not.
import { Matrix4, Vector3, type BufferAttribute, type InstancedMesh, type InterleavedBufferAttribute, type Mesh, type Object3D, type Skeleton, type SkinnedMesh } from 'three';
import { flatBonesOf } from './flatBones.ts';
import type { PiecedMesh } from './pieces.ts';
import { markShadowCastersChanged } from './shadowSchedule.ts';
import { wind, windBefore } from './wind.ts';

/** Where the sun's maps lie, as Atmosphere last said: the middle, the map's own two axes, and how far from there each still asks for what moves, nearest first. */
export const shade = { at: new Vector3(), right: new Vector3(1, 0, 0), up: new Vector3(0, 0, 1), ends: [0] as readonly number[] };
/** For each of the maps, how far what throws a shadow in it has gone since the visit began, metres: each frame adds the way of whatever went furthest. */
export const wayGone = [0, 0, 0];
const most = [0, 0, 0];

/** Where a thing stood when it was last looked at. `points`: a body's outermost joints; else its matrix. */
interface Stood { frame: number; points: Float64Array; version: number }
const stood = new WeakMap<object, Stood>();
let frame = 0, casting = 0, castBefore = 0;

/** The first of the maps whose reach a ball at (x, y, z) stands in, or how many there are when none is. The sun shines across the map's axes, so what stands
 *  far up its light is as near as what it falls on. */
function mapOf(x: number, y: number, z: number, r: number) {
  const { at, right, up, ends } = shade, dx = x - at.x, dy = y - at.y, dz = z - at.z;
  const d = Math.max(Math.abs(dx * right.x + dy * right.y + dz * right.z), Math.abs(dx * up.x + dy * up.y + dz * up.z)) - r;
  let i = 0;
  while (i < ends.length && !(d < ends[i]!)) i++;
  return i;
}
/** Something that stands in map `from` and all after it has gone `way` metres. Where it was before is not known when it was not there a frame ago. */
function went(it: Stood, from: number, way: number) {
  if (it.frame !== frame - 1) { if (from < shade.ends.length) markShadowCastersChanged(); }
  else for (let i = from; i < shade.ends.length; i++) if (way > most[i]!) most[i] = way;
  it.frame = frame;
}
function stoodOf(it: object, n: number) {
  let was = stood.get(it);
  if (!was) stood.set(it, was = { frame: -2, points: new Float64Array(n), version: 0 });
  return was;
}

/** A body's outermost joints, hands and feet, head, tail and hem, by how it was bound: as those go, so goes its shadow. */
interface Tips { bones: number[]; bound: Vector3[] }
const tipsOf = new WeakMap<Matrix4[], Tips>();
const _m = new Matrix4(), _v = new Vector3();
function tips({ boneInverses }: Skeleton): Tips {
  let it = tipsOf.get(boneInverses);
  if (it) return it;
  const at = boneInverses.map((inverse) => new Vector3().setFromMatrixPosition(_m.copy(inverse).invert())), bones = new Set<number>();
  for (let way = 0; way < 27; way++) {
    _v.set(way % 3 - 1, Math.floor(way / 3) % 3 - 1, Math.floor(way / 9) - 1);
    bones.add(at.reduce((best, p, i) => (p.dot(_v) > at[best]!.dot(_v) + 1e-6 ? i : best), 0));
  }
  if (bones.size === 1) at.forEach((_, i) => bones.add(i)); // each of its parts was made round its own joint, as the giant's are: any may be the one that goes
  tipsOf.set(boneInverses, it = { bones: [...bones], bound: [...bones].map((i) => at[i]!) });
  return it;
}
function pointWent({ points }: Stood, k: number, x: number, y: number, z: number) {
  const way = Math.hypot(x - points[k]!, y - points[k + 1]!, z - points[k + 2]!);
  points[k] = x; points[k + 1] = y; points[k + 2] = z;
  return way;
}
/** A body of the crowd's, whose bones lie in `rows` from `o` on as three rows each, from its bind to the world. */
export function crowdBody(it: object, skeleton: Skeleton, rows: Float32Array, o: number, { x, y, z }: Vector3) {
  casting += 1;
  const from = mapOf(x, y, z, 1);
  if (from === shade.ends.length) return;
  const { bones, bound } = tips(skeleton), was = stoodOf(it, bones.length * 3);
  let way = 0;
  for (let n = 0; n < bones.length; n++) {
    const p = bound[n]!, b = o + bones[n]! * 12;
    const on = (r: number) => rows[b + r]! * p.x + rows[b + r + 1]! * p.y + rows[b + r + 2]! * p.z + rows[b + r + 3]!;
    way = Math.max(way, pointWent(was, n * 3, on(0), on(4), on(8)));
  }
  went(was, from, way);
}
/** A body that is drawn by itself. */
function skinned(mesh: SkinnedMesh) {
  const { skeleton, matrixWorld } = mesh, { bones, bound } = tips(skeleton), was = stoodOf(mesh, bones.length * 3), flat = flatBonesOf(skeleton);
  if (flat) skeleton.update(); // its own is a copy, made once for each pose
  let way = 0, from = shade.ends.length;
  for (let n = 0; n < bones.length; n++) {
    if (flat) _v.copy(bound[n]!).applyMatrix4(_m.fromArray(skeleton.boneMatrices!, bones[n]! * 16)).applyMatrix4(matrixWorld);
    else _v.setFromMatrixPosition(skeleton.bones[bones[n]!]!.matrixWorld);
    way = Math.max(way, pointWent(was, n * 3, _v.x, _v.y, _v.z));
    from = Math.min(from, mapOf(_v.x, _v.y, _v.z, 2));
  }
  went(was, from, way);
}

/** How often its shape or its list has been written again. */
const versionOf = ({ geometry: { attributes: { position } }, instanceMatrix }: Listed) =>
  ((position as InterleavedBufferAttribute | undefined)?.data?.version ?? (position as BufferAttribute | undefined)?.version ?? 0) + (instanceMatrix?.version ?? 0);
type Listed = Mesh & Partial<Pick<InstancedMesh, 'instanceMatrix' | 'count'>>;
/** How far from its own place a list of things may lay them, metres. */
const LIST_M = 12;
/** Anything else: how far the furthest point of the ball that holds it can have gone. */
function rigid(mesh: Listed) {
  const { geometry, matrixWorld: { elements: e } } = mesh, was = stoodOf(mesh, 16), { points: p } = was, version = versionOf(mesh);
  if (was.frame === frame - 1 && version === was.version && e.every((n, i) => n === p[i])) { was.frame = frame; return; }
  if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
  const { center: c, radius: r } = geometry.boundingSphere!, place = (m: ArrayLike<number>, i: number) => m[i]! * c.x + m[4 + i]! * c.y + m[8 + i]! * c.z + m[12 + i]!;
  const x = place(e, 0), y = place(e, 1), z = place(e, 2);
  let from = mapOf(x, y, z, r * Math.hypot(e[0], e[1], e[2]) + (mesh.instanceMatrix ? LIST_M : 0)), turned = 0;
  for (let i = 0; i < 11; i++) turned += (e[i]! - p[i]!) ** 2;
  if (version !== was.version) {
    // Written again: how far what is in it went nobody knows, nor where it is when it stands at the world's own middle.
    if (e[12] === 0 && e[13] === 0 && e[14] === 0) from = 0;
    if (from < shade.ends.length) markShadowCastersChanged();
    was.version = version;
  }
  went(was, from, Math.hypot(x - place(p, 0), y - place(p, 1), z - place(p, 2)) + r * Math.sqrt(turned));
  p.set(e);
}

/** How far a crown goes for each metre of the wind's own strength and time: twice the mean of its sway (trees/treeNodeMaterial.ts), whose tips go further. */
const SWAY = 0.45;
/** Once a frame, with everything in the world that is seen, once it stands where it does. */
export function lookOver(things: readonly Object3D[]) {
  let sways = false;
  for (let i = 0; i < things.length; i++) {
    const it = things[i] as unknown as SkinnedMesh & Listed & Partial<Pick<PiecedMesh, 'pieces'>>;
    if (!it.castShadow || !it.isMesh || it.layers.mask === 0) continue;
    casting += 1;
    // What lies in one list is the crowd's, which has told its bodies, or what grows, which bends in its shader.
    if (it.pieces) sways ||= it.pieces.count > 0 && (it.material as { userData: { leafy?: boolean } }).userData.leafy === true;
    else if (it.isSkinnedMesh) skinned(it);
    else if (it.count !== 0) rigid(it);
  }
  if (casting !== castBefore) markShadowCastersChanged(); // something has gone
  const sway = sways ? SWAY * wind.strength * (wind.time - windBefore.time) : 0;
  for (let i = 0; i < most.length; i++) { wayGone[i]! += Math.max(most[i]!, sway); most[i] = 0; }
  castBefore = casting; casting = 0;
  frame += 1;
}
