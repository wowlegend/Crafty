// RankWear.tsx: a rank's pieces (rankPieces.ts) on an authored body. They are laid out on the model's own measured head and
// chest and follow that bone, so a crown sits on the skull it belongs to and turns with it. All of one stuff on one bone
// are one mesh, made once a model.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { flatBonesOf } from './flatBones.ts';
import { BodyWearNodeMaterial } from './mobNodeMaterials.ts';
import { STUFFS, rankPieces, type Piece, type Stuff, type WearDims } from './rankPieces.ts';

type Skinned = THREE.SkinnedMesh<THREE.BufferGeometry>;

const HEAD = new Set(['head', 'hood']);
const CHEST = new Set(['chest', 'body']); // a rig has one of these
const SKULL = 0.85; // this share of a head's vertices stand under its skull's top; the rest are spikes, which a crown sits among
const _v = new THREE.Vector3();

function measure(mesh: Skinned): WearDims | null {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
  const head = new THREE.Box3(), chest = new THREE.Box3(), ys: number[] = [];
  for (let i = 0; i < position.count; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
    const bone = mesh.skeleton.bones[skinIndex.getComponent(i, best)]?.name;
    const on = HEAD.has(bone) ? head : CHEST.has(bone) ? chest : null;
    if (!on) continue;
    on.expandByPoint(_v.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix));
    if (on === head) ys.push(_v.y);
  }
  if (head.isEmpty() || chest.isEmpty()) return null;
  return {
    headTop: ys.sort((a, b) => a - b)[Math.floor(ys.length * SKULL)],
    headW: head.max.x - head.min.x, headD: head.max.z - head.min.z, headZ: (head.min.z + head.max.z) / 2,
    chestTop: chest.max.y, chestW: chest.max.x - chest.min.x, chestBack: chest.min.z,
  };
}

const measured = new WeakMap<THREE.BufferGeometry, WearDims | null>();
/** An authored body's head and chest, or null for a rig without them; measured once a model, whose copies share it. */
export function wearDims(mesh: Skinned) {
  let d = measured.get(mesh.geometry);
  if (d === undefined) measured.set(mesh.geometry, (d = measure(mesh)));
  return d;
}

/** Everything of one stuff on one bone, in that bone's own frame, and how high it stands in the body's rest frame. */
interface Worn { bone: number; stuff: Stuff; geometry: THREE.BufferGeometry; top: number }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
function shape({ pos, box, rot = [0, 0, 0], shard }: Piece) {
  const g = shard ? new THREE.OctahedronGeometry(0.5, 0) : new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  return g.applyMatrix4(_m.compose(_v.set(...pos), _q.setFromEuler(_e.set(...rot)), _s.set(...box)));
}

const laid = new WeakMap<THREE.BufferGeometry, Map<string, Worn[]>>();
/** What `rank` puts on the body `mesh` draws, made once for each model and rank; empty for a rig with nowhere to wear it. */
export function rankWear(mesh: Skinned, rank: string): Worn[] {
  let byRank = laid.get(mesh.geometry);
  if (!byRank) laid.set(mesh.geometry, (byRank = new Map()));
  let worn = byRank.get(rank);
  if (worn) return worn;
  const d = wearDims(mesh), groups = new Map<string, Piece[]>();
  for (const p of d ? rankPieces(rank, d) : []) {
    const key = p.on + p.stuff;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  worn = [...groups.values()].map((pieces) => {
    const names = pieces[0].on === 'head' ? new Set(['head']) : CHEST;
    const bone = mesh.skeleton.bones.findIndex((b) => names.has(b.name));
    const geometry = mergeGeometries(pieces.map(shape));
    geometry.computeBoundingBox();
    return { bone, stuff: pieces[0].stuff, top: geometry.boundingBox!.max.y, geometry: geometry.applyMatrix4(mesh.skeleton.boneInverses[bone]) };
  });
  byRank.set(rank, worn);
  return worn;
}

/** How high `mesh` stands at rest, `worn` and all, over its own origin: where its nametag goes. */
export function drawnTop({ geometry }: Skinned, worn: Worn[] | null) {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return Math.max(geometry.boundingBox!.max.y, ...(worn ?? []).map((w) => w.top));
}

const made = new Map<Stuff, BodyWearNodeMaterial>();
/** One material of each stuff for the session. */
function material(stuff: Stuff) {
  let m = made.get(stuff);
  if (!m) made.set(stuff, (m = new BodyWearNodeMaterial(STUFFS[stuff])));
  return m;
}

/** Draws `piece` where `bone` stands. It is no child of the bone's: a body's bones are hidden (CharacterBody.jsx), and so would
 *  be all that hangs from them. The scene's walk reaches it right after the bones, so it is never a frame behind. */
function ride(piece: THREE.Mesh | null, { skeleton }: Skinned, bone: number) {
  const flat = flatBonesOf(skeleton);
  if (piece) piece.updateMatrixWorld = piece.updateWorldMatrix = () => { if (flat) flat.worldOf(skeleton, bone, piece.parent!.matrixWorld, piece.matrixWorld); else piece.matrixWorld.copy(skeleton.bones[bone].matrixWorld); return true; };
}

/** `worn` (rankWear) on `mesh`, a body's skinned mesh on its own copy of the bones, which come before this in the same group. */
export function RankWear({ mesh, worn }: { mesh: Skinned; worn: Worn[] }) {
  return worn.map(({ bone: i, stuff, geometry }) => {
    const bone = mesh.skeleton.bones[i];
    // No shadow: each piece is small, and would add a draw to the shadow map.
    return <mesh key={i + stuff} name={`rank-${bone.name}-${stuff}`} ref={(o) => ride(o, mesh, i)} geometry={geometry} material={material(stuff)} receiveShadow />;
  });
}
